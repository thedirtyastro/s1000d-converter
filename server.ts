import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { and, desc, eq } from 'drizzle-orm';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  approvalRecords,
  auditLogs,
  brexConfigurations,
  contentClassifications,
  conversionJobs,
  dataModules,
  documentModels,
  extractedBlocks,
  projectConfigurations,
  projects,
  publicationExports,
  reviewComments,
  reviewTasks,
  sourceDocuments,
  validationFindings,
  validationRuns,
  xmlTraceability,
  xmlVersions,
} from './src/db/schema.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { classifyExtractedBlocks } from './src/s1000d/classifier.ts';
import { formatDmc } from './src/s1000d/dmc.ts';
import { buildPublicationExportZip } from './src/s1000d/exportArchive.ts';
import { extractDigitalPdf, generateSampleTechnicalPdf } from './src/s1000d/pdfExtractor.ts';
import { generateS1000dPublicationPdf } from './src/s1000d/pdfPublisher.ts';
import { createSeedDataModules, createSeedProject, createSeedSourceDocument, DEFAULT_EMPTY_RESOURCES } from './src/s1000d/sampleData.ts';
import type { DataModuleType, NormalizedDocumentModel, ProjectConfig, ValidationResources } from './src/s1000d/types.ts';
import { validateS1000dDocument } from './src/s1000d/validator.ts';
import { generateDataModuleFromClassifiedBlocks, parseS1000dXml, serializeS1000dXml } from './src/s1000d/xmlEngine.ts';
import { inspectXmlImportCandidate, type XmlDuplicateStrategy } from './src/s1000d/xmlImporter.ts';

dotenv.config();

const PORT = 3000;
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf')) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are permitted.'));
    }
  },
});

function isPdfBuffer(buf: Buffer): boolean {
  return buf.byteLength >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
}

function safeUploadPath(filename: string): string {
  const clean = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
  const unique = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${clean}`;
  const resolved = path.resolve(UPLOADS_DIR, unique);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Invalid storage path.');
  }
  return resolved;
}

const ProjectSchema = z.object({
  name: z.string().min(2).max(160),
  description: z.string().max(2000).optional().default(''),
  s1000dIssue: z.string().optional().default('4.2'),
  modelIdentCode: z.string().max(14).optional().default(''),
  systemDiffCode: z.string().max(4).optional().default(''),
  systemCode: z.string().max(3).optional().default(''),
  snsConfig: z.record(z.string(), z.string()).optional().default({}),
  responsiblePartnerCode: z.string().max(16).optional().default(''),
  responsiblePartnerName: z.string().max(200).optional().default(''),
  originatorCode: z.string().max(16).optional().default(''),
  originatorName: z.string().max(200).optional().default(''),
  languageIsoCode: z.string().max(4).optional().default('en'),
  countryIsoCode: z.string().max(4).optional().default('US'),
  securityClassification: z.string().max(4).optional().default('01'),
  applicableDmTypes: z.array(z.string()).optional().default(['descriptive', 'procedural']),
  brexDmCode: z.string().max(64).optional().default(''),
});

async function writeAuditLog(params: {
  projectId?: string | null;
  dataModuleId?: string | null;
  actorEmail: string;
  action: string;
  details?: Record<string, unknown>;
}) {
  try {
    await db.insert(auditLogs).values({
      projectId: params.projectId ?? null,
      dataModuleId: params.dataModuleId ?? null,
      actorEmail: params.actorEmail,
      action: params.action,
      details: params.details ?? {},
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

async function getProjectValidationResources(projectId: string): Promise<ValidationResources> {
  const [cfg] = await db.select().from(projectConfigurations).where(eq(projectConfigurations.projectId, projectId)).limit(1);
  const brexs = await db.select().from(brexConfigurations).where(eq(brexConfigurations.projectId, projectId));
  const officialBrex = brexs.find((b) => b.isOfficialDefault);
  const projectBrex = brexs.find((b) => !b.isOfficialDefault);
  const meta = (cfg?.metadata || {}) as Record<string, unknown>;
  const officialSchemas = (meta.officialSchemas as Record<string, string>) || {};

  return {
    officialSchemas,
    officialBrexXml: officialBrex?.brexXmlContent || null,
    officialBrexName: officialBrex?.name || null,
    projectBrexXml: projectBrex?.brexXmlContent || null,
    approvedStylesheetName: cfg?.approvedStylesheetName || null,
  };
}

async function verifyProjectOwnership(projectId: string, dbUserId: string) {
  const [proj] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.ownerId, dbUserId)))
    .limit(1);
  return proj || null;
}

async function verifyDataModuleOwnership(dmId: string, dbUserId: string) {
  const [dm] = await db.select().from(dataModules).where(eq(dataModules.id, dmId)).limit(1);
  if (!dm) return null;
  const proj = await verifyProjectOwnership(dm.projectId, dbUserId);
  if (!proj) return null;
  return { dm, proj };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 's1000d-studio' });
  });

  // ---------------------------------------------------------------------------
  // STATELESS S1000D ENGINE ENDPOINTS (No DB access — safe for Sandbox & Auth)
  // ---------------------------------------------------------------------------
  app.get('/api/engine/sample-pdf', async (_req: Request, res: Response) => {
    try {
      const pdfBytes = await generateSampleTechnicalPdf();
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="ATA-29-11-00-Hydraulic-Actuator-Sample.pdf"');
      res.send(Buffer.from(pdfBytes));
    } catch (err) {
      console.error('Sample PDF generation failed:', err);
      res.status(500).json({ error: 'Failed to generate sample technical PDF.' });
    }
  });

  app.post('/api/engine/extract-pdf', upload.single('file'), async (req: Request, res: Response) => {
    try {
      if (!req.file || !req.file.buffer) {
        return res.status(400).json({ error: 'No PDF file uploaded.' });
      }
      if (!isPdfBuffer(req.file.buffer)) {
        return res.status(400).json({ error: 'Invalid PDF file header (%PDF- signature missing).' });
      }
      const { report, blocks } = await extractDigitalPdf(new Uint8Array(req.file.buffer), req.file.originalname);
      const { classifications, recommendedDmType, needsReviewCount } = classifyExtractedBlocks(blocks);
      res.json({
        report,
        blocks,
        classifications,
        recommendedDmType,
        needsReviewCount,
        pdfBase64: req.file.buffer.toString('base64'),
      });
    } catch (err) {
      console.error('PDF extraction error:', err);
      res.status(500).json({ error: 'Failed to extract content from uploaded PDF.' });
    }
  });

  app.post('/api/engine/validate', (req: Request, res: Response) => {
    try {
      const { xmlContent, resources, classifications, availableIcns } = req.body || {};
      if (typeof xmlContent !== 'string') {
        return res.status(400).json({ error: 'xmlContent string is required.' });
      }
      const result = validateS1000dDocument({
        xmlContent,
        resources: resources || DEFAULT_EMPTY_RESOURCES,
        classifications: Array.isArray(classifications) ? classifications : [],
        availableIcns: Array.isArray(availableIcns) ? availableIcns : [],
      });
      res.json(result);
    } catch (err) {
      console.error('Validation error:', err);
      res.status(500).json({ error: 'Validation engine error.' });
    }
  });

  app.post('/api/engine/publish-pdf', async (req: Request, res: Response) => {
    try {
      const { xmlContent, model, approvedStylesheetName } = req.body || {};
      let targetModel: NormalizedDocumentModel | undefined = model;
      if (!targetModel && typeof xmlContent === 'string') {
        const parsed = parseS1000dXml(xmlContent);
        if (!parsed.ok || !parsed.model) {
          return res.status(400).json({ error: parsed.error?.message || 'Cannot publish malformed XML.' });
        }
        targetModel = parsed.model;
      }
      if (!targetModel) {
        return res.status(400).json({ error: 'Either valid xmlContent or model is required.' });
      }
      const pdfBytes = await generateS1000dPublicationPdf({
        model: targetModel,
        approvedStylesheetName: approvedStylesheetName || null,
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.send(Buffer.from(pdfBytes));
    } catch (err) {
      console.error('PDF publish error:', err);
      res.status(500).json({ error: 'Failed to render publication PDF.' });
    }
  });

  app.post('/api/engine/export-zip', async (req: Request, res: Response) => {
    try {
      const { project, modules, resources } = req.body || {};
      if (!project || !Array.isArray(modules)) {
        return res.status(400).json({ error: 'project and modules array are required.' });
      }
      const pkg = await buildPublicationExportZip({
        project,
        modules,
        resources: resources || DEFAULT_EMPTY_RESOURCES,
        includePdfs: true,
      });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${pkg.filename}"`);
      res.setHeader('X-Missing-Dependencies', JSON.stringify(pkg.missingDependencies));
      res.send(Buffer.from(pkg.zipBytes));
    } catch (err) {
      console.error('Archive export error:', err);
      res.status(500).json({ error: 'Failed to build S1000D archive package.' });
    }
  });

  // ---------------------------------------------------------------------------
  // AUTHENTICATED CLOUD SQL POSTGRESQL REST APIs
  // ---------------------------------------------------------------------------

  // Bootstrap demo project for a newly signed-in user if they have no projects yet
  app.post('/api/projects/bootstrap-seed', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const existing = await db.select().from(projects).where(eq(projects.ownerId, req.dbUserId!)).limit(1);
      if (existing.length > 0) {
        return res.json({ projectId: existing[0].id, created: false });
      }
      const seedProj = createSeedProject();
      const [insertedProj] = await db
        .insert(projects)
        .values({
          ownerId: req.dbUserId!,
          name: seedProj.name,
          description: seedProj.description,
          s1000dIssue: seedProj.s1000dIssue,
          modelIdentCode: seedProj.modelIdentCode,
          systemDiffCode: seedProj.systemDiffCode,
          systemCode: seedProj.systemCode,
          snsConfig: seedProj.snsConfig,
          responsiblePartnerCode: seedProj.responsiblePartnerCode,
          responsiblePartnerName: seedProj.responsiblePartnerName,
          originatorCode: seedProj.originatorCode,
          originatorName: seedProj.originatorName,
          languageIsoCode: seedProj.languageIsoCode,
          countryIsoCode: seedProj.countryIsoCode,
          securityClassification: seedProj.securityClassification,
          applicableDmTypes: seedProj.applicableDmTypes,
        })
        .returning();

      await db.insert(projectConfigurations).values({
        projectId: insertedProj.id,
        dmcDefaults: { modelIdentCode: seedProj.modelIdentCode, systemDiffCode: seedProj.systemDiffCode },
        officialSchemasLoaded: false,
        officialBrexLoaded: false,
      });

      const seedDoc = createSeedSourceDocument(insertedProj.id);
      const [insertedDoc] = await db
        .insert(sourceDocuments)
        .values({
          projectId: insertedProj.id,
          filename: seedDoc.filename,
          fileSizeBytes: seedDoc.fileSizeBytes,
          checksumSha256: seedDoc.checksumSha256,
          storagePath: 'seed://ATA-29-11-00',
          pageCount: seedDoc.pageCount,
          pdfTitle: seedDoc.pdfTitle,
          pdfAuthor: seedDoc.pdfAuthor,
          pdfCreationDate: seedDoc.pdfCreationDate,
          ocrRequired: false,
          extractionStatus: 'extracted',
          extractionReport: seedDoc.extractionReport as unknown as Record<string, unknown>,
        })
        .returning();

      for (const blk of seedDoc.extractedBlocks) {
        await db.insert(extractedBlocks).values({
          sourceDocumentId: insertedDoc.id,
          pageNumber: blk.pageNumber,
          readingOrder: blk.readingOrder,
          bbox: blk.bbox,
          originalText: blk.originalText,
          rawCategory: blk.rawCategory,
          confidence: blk.confidence,
          isHeaderOrFooter: blk.isHeaderOrFooter,
          measurements: blk.measurements,
        });
      }

      const seedDms = createSeedDataModules(seedProj);
      for (const dm of seedDms) {
        const [insertedDm] = await db
          .insert(dataModules)
          .values({
            projectId: insertedProj.id,
            sourceDocumentId: insertedDoc.id,
            dmCode: dm.dmCode,
            dmCodeParts: dm.dmCodeParts as unknown as Record<string, string>,
            dmType: dm.dmType,
            techName: dm.techName,
            infoName: dm.infoName,
            issueNumber: dm.issueNumber,
            inWork: dm.inWork,
            validationStatus: dm.validationStatus,
            reviewStatus: dm.reviewStatus,
            currentVersionNumber: dm.currentVersionNumber,
            xmlContent: dm.xmlContent,
          })
          .returning();

        await db.insert(documentModels).values({
          dataModuleId: insertedDm.id,
          modelJson: dm.documentModel as unknown as Record<string, unknown>,
        });

        await db.insert(xmlVersions).values({
          dataModuleId: insertedDm.id,
          versionNumber: 1,
          authorEmail: req.user?.email || 'system',
          changeSummary: dm.versions[0]?.changeSummary || 'Initial seed version',
          xmlContent: dm.xmlContent,
          validationState: dm.validationStatus,
          reviewState: dm.reviewStatus,
          isApprovedSnapshot: false,
        });
      }

      await writeAuditLog({
        projectId: insertedProj.id,
        actorEmail: req.user?.email || 'user',
        action: 'PROJECT_BOOTSTRAPPED',
        details: { projectName: insertedProj.name },
      });

      res.status(201).json({ projectId: insertedProj.id, created: true });
    } catch (err) {
      console.error('Bootstrap seed error:', err);
      res.status(500).json({ error: 'Failed to initialize project workspace.' });
    }
  });

  app.get('/api/projects', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const list = await db
        .select()
        .from(projects)
        .where(eq(projects.ownerId, req.dbUserId!))
        .orderBy(desc(projects.updatedAt));
      res.json(list);
    } catch (err) {
      console.error('GET /api/projects error:', err);
      res.status(500).json({ error: 'Failed to load projects.' });
    }
  });

  app.post('/api/projects', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const parsed = ProjectSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid project payload.', details: parsed.error.flatten() });
      }
      const d = parsed.data;
      const [created] = await db
        .insert(projects)
        .values({
          ownerId: req.dbUserId!,
          name: d.name,
          description: d.description,
          s1000dIssue: d.s1000dIssue,
          modelIdentCode: d.modelIdentCode,
          systemDiffCode: d.systemDiffCode,
          systemCode: d.systemCode,
          snsConfig: d.snsConfig,
          responsiblePartnerCode: d.responsiblePartnerCode,
          responsiblePartnerName: d.responsiblePartnerName,
          originatorCode: d.originatorCode,
          originatorName: d.originatorName,
          languageIsoCode: d.languageIsoCode,
          countryIsoCode: d.countryIsoCode,
          securityClassification: d.securityClassification,
          applicableDmTypes: d.applicableDmTypes,
        })
        .returning();

      await db.insert(projectConfigurations).values({
        projectId: created.id,
        dmcDefaults: { modelIdentCode: d.modelIdentCode, systemDiffCode: d.systemDiffCode, systemCode: d.systemCode },
      });

      await writeAuditLog({
        projectId: created.id,
        actorEmail: req.user?.email || 'user',
        action: 'PROJECT_CREATED',
        details: { name: created.name },
      });

      res.status(201).json(created);
    } catch (err) {
      console.error('POST /api/projects error:', err);
      res.status(500).json({ error: 'Failed to create project.' });
    }
  });

  app.get('/api/projects/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const proj = await verifyProjectOwnership(String(req.params.id), req.dbUserId!);
      if (!proj) return res.status(404).json({ error: 'Project not found.' });
      const [cfg] = await db.select().from(projectConfigurations).where(eq(projectConfigurations.projectId, proj.id)).limit(1);
      const dms = await db.select().from(dataModules).where(eq(dataModules.projectId, proj.id)).orderBy(desc(dataModules.updatedAt));
      const docs = await db.select().from(sourceDocuments).where(eq(sourceDocuments.projectId, proj.id)).orderBy(desc(sourceDocuments.createdAt));
      const brexs = await db.select().from(brexConfigurations).where(eq(brexConfigurations.projectId, proj.id));
      res.json({ project: proj, configuration: cfg || null, dataModules: dms, sourceDocuments: docs, brexConfigurations: brexs });
    } catch (err) {
      console.error('GET /api/projects/:id error:', err);
      res.status(500).json({ error: 'Failed to fetch project details.' });
    }
  });

  app.put('/api/projects/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const proj = await verifyProjectOwnership(String(req.params.id), req.dbUserId!);
      if (!proj) return res.status(404).json({ error: 'Project not found.' });
      const parsed = ProjectSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid project update payload.' });
      }
      const [updated] = await db
        .update(projects)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(projects.id, proj.id))
        .returning();

      await writeAuditLog({
        projectId: proj.id,
        actorEmail: req.user?.email || 'user',
        action: 'PROJECT_UPDATED',
      });
      res.json(updated);
    } catch (err) {
      console.error('PUT /api/projects/:id error:', err);
      res.status(500).json({ error: 'Failed to update project.' });
    }
  });

  app.get('/api/projects/:id/audit-logs', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const proj = await verifyProjectOwnership(String(req.params.id), req.dbUserId!);
      if (!proj) return res.status(404).json({ error: 'Project not found.' });
      const logs = await db.select().from(auditLogs).where(eq(auditLogs.projectId, proj.id)).orderBy(desc(auditLogs.createdAt)).limit(100);
      res.json(logs);
    } catch (err) {
      console.error('GET audit-logs error:', err);
      res.status(500).json({ error: 'Failed to load audit logs.' });
    }
  });

  // Document APIs
  app.post('/api/documents/upload', requireAuth, upload.single('file'), async (req: AuthRequest, res: Response) => {
    try {
      const projectId = String(req.body?.projectId || '');
      const proj = await verifyProjectOwnership(projectId, req.dbUserId!);
      if (!proj) return res.status(404).json({ error: 'Project not found.' });
      if (!req.file || !req.file.buffer) return res.status(400).json({ error: 'No PDF file uploaded.' });
      if (!isPdfBuffer(req.file.buffer)) return res.status(400).json({ error: 'Uploaded file is not a valid PDF.' });

      const checksum = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
      const dup = await db
        .select()
        .from(sourceDocuments)
        .where(and(eq(sourceDocuments.projectId, proj.id), eq(sourceDocuments.checksumSha256, checksum)))
        .limit(1);

      const storagePath = safeUploadPath(req.file.originalname);
      await fs.promises.writeFile(storagePath, req.file.buffer);

      const { report, blocks } = await extractDigitalPdf(new Uint8Array(req.file.buffer), req.file.originalname);

      const [docRecord] = await db
        .insert(sourceDocuments)
        .values({
          projectId: proj.id,
          filename: req.file.originalname,
          fileSizeBytes: req.file.size,
          checksumSha256: checksum,
          storagePath,
          pageCount: report.pageCount,
          pdfTitle: report.pdfTitle,
          pdfAuthor: report.pdfAuthor,
          pdfCreationDate: report.pdfCreationDate,
          ocrRequired: report.ocrRequired,
          extractionStatus: report.ocrRequired ? 'ocr_required' : 'extracted',
          extractionReport: report as unknown as Record<string, unknown>,
        })
        .returning();

      const insertedBlocks = [];
      for (const b of blocks) {
        const [ib] = await db
          .insert(extractedBlocks)
          .values({
            sourceDocumentId: docRecord.id,
            pageNumber: b.pageNumber,
            readingOrder: b.readingOrder,
            bbox: b.bbox,
            originalText: b.originalText,
            rawCategory: b.rawCategory,
            confidence: b.confidence,
            isHeaderOrFooter: b.isHeaderOrFooter,
            measurements: b.measurements,
          })
          .returning();
        insertedBlocks.push(ib);
      }

      await writeAuditLog({
        projectId: proj.id,
        actorEmail: req.user?.email || 'user',
        action: 'PDF_UPLOADED_AND_EXTRACTED',
        details: { filename: req.file.originalname, pageCount: report.pageCount, duplicateFound: dup.length > 0 },
      });

      res.status(201).json({
        document: docRecord,
        duplicateDetected: dup.length > 0,
        report,
        blocks: insertedBlocks,
      });
    } catch (err) {
      console.error('POST /api/documents/upload error:', err);
      res.status(500).json({ error: 'Failed to process PDF upload.' });
    }
  });

  app.get('/api/documents/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const [doc] = await db.select().from(sourceDocuments).where(eq(sourceDocuments.id, String(req.params.id))).limit(1);
      if (!doc) return res.status(404).json({ error: 'Source document not found.' });
      const proj = await verifyProjectOwnership(doc.projectId, req.dbUserId!);
      if (!proj) return res.status(403).json({ error: 'Access denied.' });
      res.json(doc);
    } catch (err) {
      console.error('GET /api/documents/:id error:', err);
      res.status(500).json({ error: 'Failed to fetch source document.' });
    }
  });

  app.get('/api/documents/:id/extraction', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const [doc] = await db.select().from(sourceDocuments).where(eq(sourceDocuments.id, String(req.params.id))).limit(1);
      if (!doc) return res.status(404).json({ error: 'Source document not found.' });
      const proj = await verifyProjectOwnership(doc.projectId, req.dbUserId!);
      if (!proj) return res.status(403).json({ error: 'Access denied.' });
      const blocks = await db.select().from(extractedBlocks).where(eq(extractedBlocks.sourceDocumentId, doc.id));
      res.json({ document: doc, report: doc.extractionReport, blocks });
    } catch (err) {
      console.error('GET /api/documents/:id/extraction error:', err);
      res.status(500).json({ error: 'Failed to fetch extraction results.' });
    }
  });

  // Conversion APIs
  app.post('/api/conversions', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { projectId, sourceDocumentId, targetDmType } = req.body || {};
      const proj = await verifyProjectOwnership(String(projectId), req.dbUserId!);
      if (!proj) return res.status(404).json({ error: 'Project not found.' });

      const [job] = await db
        .insert(conversionJobs)
        .values({
          projectId: proj.id,
          sourceDocumentId: String(sourceDocumentId),
          status: 'created',
          targetDmType: targetDmType || 'descriptive',
        })
        .returning();

      res.status(201).json(job);
    } catch (err) {
      console.error('POST /api/conversions error:', err);
      res.status(500).json({ error: 'Failed to create conversion job.' });
    }
  });

  app.get('/api/conversions/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const [job] = await db.select().from(conversionJobs).where(eq(conversionJobs.id, String(req.params.id))).limit(1);
      if (!job) return res.status(404).json({ error: 'Conversion job not found.' });
      const proj = await verifyProjectOwnership(job.projectId, req.dbUserId!);
      if (!proj) return res.status(403).json({ error: 'Access denied.' });
      const cls = await db.select().from(contentClassifications).where(eq(contentClassifications.conversionJobId, job.id));
      res.json({ job, classifications: cls });
    } catch (err) {
      console.error('GET /api/conversions/:id error:', err);
      res.status(500).json({ error: 'Failed to load conversion job.' });
    }
  });

  app.post('/api/conversions/:id/classify', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const [job] = await db.select().from(conversionJobs).where(eq(conversionJobs.id, String(req.params.id))).limit(1);
      if (!job) return res.status(404).json({ error: 'Conversion job not found.' });
      const proj = await verifyProjectOwnership(job.projectId, req.dbUserId!);
      if (!proj) return res.status(403).json({ error: 'Access denied.' });

      const rawBlocks = await db.select().from(extractedBlocks).where(eq(extractedBlocks.sourceDocumentId, job.sourceDocumentId));
      const { classifications, recommendedDmType, needsReviewCount } = classifyExtractedBlocks(
        rawBlocks.map((b) => ({
          id: b.id,
          pageNumber: b.pageNumber,
          readingOrder: b.readingOrder,
          bbox: b.bbox,
          originalText: b.originalText,
          rawCategory: b.rawCategory as never,
          confidence: b.confidence,
          isHeaderOrFooter: b.isHeaderOrFooter,
          measurements: b.measurements || [],
        }))
      );

      for (const c of classifications) {
        await db.insert(contentClassifications).values({
          conversionJobId: job.id,
          extractedBlockId: c.blockId,
          category: c.category,
          confidence: c.confidence,
          needsReview: c.needsReview,
          userCorrected: c.userCorrected,
          reviewerNote: c.reviewerNote ?? null,
        });
      }

      await db
        .update(conversionJobs)
        .set({ status: 'classified', targetDmType: recommendedDmType, summary: { needsReviewCount } })
        .where(eq(conversionJobs.id, job.id));

      res.json({ classifications, recommendedDmType, needsReviewCount });
    } catch (err) {
      console.error('POST /api/conversions/:id/classify error:', err);
      res.status(500).json({ error: 'Failed to classify document content.' });
    }
  });

  app.post('/api/conversions/:id/generate-xml', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const [job] = await db.select().from(conversionJobs).where(eq(conversionJobs.id, String(req.params.id))).limit(1);
      if (!job) return res.status(404).json({ error: 'Conversion job not found.' });
      const proj = await verifyProjectOwnership(job.projectId, req.dbUserId!);
      if (!proj) return res.status(403).json({ error: 'Access denied.' });

      const rawBlocks = await db.select().from(extractedBlocks).where(eq(extractedBlocks.sourceDocumentId, job.sourceDocumentId));
      const clsRows = await db.select().from(contentClassifications).where(eq(contentClassifications.conversionJobId, job.id));

      const projectCfg: ProjectConfig = {
        id: proj.id,
        name: proj.name,
        description: proj.description,
        s1000dIssue: proj.s1000dIssue,
        modelIdentCode: proj.modelIdentCode,
        systemDiffCode: proj.systemDiffCode,
        systemCode: proj.systemCode,
        snsConfig: proj.snsConfig || {},
        responsiblePartnerCode: proj.responsiblePartnerCode,
        responsiblePartnerName: proj.responsiblePartnerName,
        originatorCode: proj.originatorCode,
        originatorName: proj.originatorName,
        languageIsoCode: proj.languageIsoCode,
        countryIsoCode: proj.countryIsoCode,
        securityClassification: proj.securityClassification,
        applicableDmTypes: (proj.applicableDmTypes || []) as DataModuleType[],
        officialSchemasLoaded: false,
        officialBrexLoaded: false,
        brexDmCode: '',
        approvedStylesheetName: null,
      };

      const dmType = (req.body?.dmType || job.targetDmType || 'descriptive') as DataModuleType;
      const techName = String(req.body?.techName || 'Extracted System Module');

      const generated = generateDataModuleFromClassifiedBlocks({
        project: projectCfg,
        sourceDocumentId: job.sourceDocumentId,
        techName,
        dmType,
        dmCodeOverride: req.body?.dmCodeOverride,
        extractedBlocks: rawBlocks.map((b) => ({
          id: b.id,
          pageNumber: b.pageNumber,
          readingOrder: b.readingOrder,
          bbox: b.bbox,
          originalText: b.originalText,
          rawCategory: b.rawCategory as never,
          confidence: b.confidence,
          isHeaderOrFooter: b.isHeaderOrFooter,
          measurements: b.measurements || [],
        })),
        classifications: clsRows.map((c) => ({
          blockId: c.extractedBlockId,
          category: c.category as never,
          confidence: c.confidence,
          needsReview: c.needsReview,
          userCorrected: c.userCorrected,
          reviewerNote: c.reviewerNote ?? undefined,
        })),
      });

      const resources = await getProjectValidationResources(proj.id);
      const valRes = validateS1000dDocument({ xmlContent: generated.xmlContent, resources });

      const [dm] = await db
        .insert(dataModules)
        .values({
          projectId: proj.id,
          sourceDocumentId: job.sourceDocumentId,
          dmCode: generated.dmCodeString,
          dmCodeParts: generated.model.dmCode as unknown as Record<string, string>,
          dmType: generated.model.dmType,
          techName: generated.model.techName,
          infoName: generated.model.infoName,
          issueNumber: generated.model.issueInfo.issueNumber,
          inWork: generated.model.issueInfo.inWork,
          validationStatus: valRes.overallStatus,
          reviewStatus: 'draft',
          currentVersionNumber: 1,
          xmlContent: generated.xmlContent,
        })
        .returning();

      await db.insert(documentModels).values({
        dataModuleId: dm.id,
        modelJson: generated.model as unknown as Record<string, unknown>,
      });

      await db.insert(xmlVersions).values({
        dataModuleId: dm.id,
        versionNumber: 1,
        authorEmail: req.user?.email || 'user',
        changeSummary: 'Generated S1000D Issue 4.2 XML from PDF conversion job',
        xmlContent: generated.xmlContent,
        validationState: valRes.overallStatus,
        reviewState: 'draft',
        isApprovedSnapshot: false,
      });

      for (const tr of generated.traceability) {
        await db.insert(xmlTraceability).values({
          dataModuleId: dm.id,
          sourceDocumentId: job.sourceDocumentId,
          extractedBlockId: tr.extractedBlockId,
          xmlElementId: tr.xmlElementId,
          xmlPath: tr.xmlPath,
          pageNumber: tr.pageNumber,
          bbox: tr.bbox,
          originalText: tr.originalText,
          classification: tr.classification,
          transformationRule: tr.transformationRule,
          confidence: tr.confidence,
          reviewerCorrection: tr.reviewerCorrection ?? null,
        });
      }

      await db
        .update(conversionJobs)
        .set({ status: 'completed', completedAt: new Date() })
        .where(eq(conversionJobs.id, job.id));

      await writeAuditLog({
        projectId: proj.id,
        dataModuleId: dm.id,
        actorEmail: req.user?.email || 'user',
        action: 'DATA_MODULE_GENERATED',
        details: { dmCode: dm.dmCode },
      });

      res.status(201).json({ dataModule: dm, model: generated.model, validation: valRes, traceability: generated.traceability });
    } catch (err) {
      console.error('POST /api/conversions/:id/generate-xml error:', err);
      res.status(500).json({ error: 'Failed to generate S1000D XML.' });
    }
  });

  app.post('/api/projects/:id/import-xml', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const proj = await verifyProjectOwnership(String(req.params.id), req.dbUserId!);
      if (!proj) return res.status(404).json({ error: 'Project not found.' });

      const files = Array.isArray(req.body?.files) ? req.body.files : [];
      if (files.length === 0) {
        return res.status(400).json({ error: 'files array is required.' });
      }
      const duplicateStrategy: XmlDuplicateStrategy =
        req.body?.duplicateStrategy === 'replace' || req.body?.duplicateStrategy === 'skip'
          ? req.body.duplicateStrategy
          : 'import_copy';

      const resources = await getProjectValidationResources(proj.id);
      const existingRows = await db.select().from(dataModules).where(eq(dataModules.projectId, proj.id));
      const existingDms = existingRows.map((row) => ({
        id: row.id,
        projectId: row.projectId,
        sourceDocumentId: row.sourceDocumentId,
        dmCode: row.dmCode,
        dmCodeParts: row.dmCodeParts as never,
        dmType: row.dmType as DataModuleType,
        techName: row.techName,
        infoName: row.infoName,
        issueNumber: row.issueNumber,
        inWork: row.inWork,
        validationStatus: row.validationStatus as never,
        reviewStatus: row.reviewStatus as never,
        currentVersionNumber: row.currentVersionNumber,
        xmlContent: row.xmlContent,
        documentModel: {} as never,
        traceability: [],
        validationResult: null,
        versions: [],
        reviewStages: {} as never,
        reviewComments: [],
        approvalRecords: [],
        updatedAt: row.updatedAt.toISOString(),
      }));

      const results: Array<{ filename: string; status: string; dmCode?: string; error?: string }> = [];

      for (const item of files) {
        const filename = String(item?.filename || 'imported.xml');
        const xmlContent = typeof item?.xmlContent === 'string' ? item.xmlContent : '';
        const cand = inspectXmlImportCandidate({
          filename,
          xmlContent,
          resources,
          existingModules: existingDms,
          projectId: proj.id,
        });

        if (cand.status === 'error' || !cand.model) {
          results.push({ filename, status: 'rejected', error: cand.errorMessage || 'Invalid XML' });
          continue;
        }

        if (cand.duplicateModuleId && duplicateStrategy === 'skip') {
          results.push({ filename, status: 'skipped', dmCode: cand.dmCode });
          continue;
        }

        const valStatus = cand.status === 'malformed_draft' ? 'FAIL' : cand.validationResult?.overallStatus || 'PENDING';

        if (cand.duplicateModuleId && duplicateStrategy === 'replace') {
          const existing = existingRows.find((r) => r.id === cand.duplicateModuleId);
          const nextVer = (existing?.currentVersionNumber || 1) + 1;
          await db
            .update(dataModules)
            .set({
              dmCode: cand.dmCode,
              dmCodeParts: cand.model.dmCode as unknown as Record<string, string>,
              dmType: cand.dmType,
              techName: cand.techName,
              infoName: cand.infoName,
              issueNumber: cand.issueNumber,
              inWork: cand.inWork,
              validationStatus: valStatus,
              reviewStatus: existing?.reviewStatus === 'approved' ? 'invalidated' : 'draft',
              currentVersionNumber: nextVer,
              xmlContent: cand.xmlContent,
              updatedAt: new Date(),
            })
            .where(eq(dataModules.id, cand.duplicateModuleId));

          await db
            .update(documentModels)
            .set({ modelJson: cand.model as unknown as Record<string, unknown>, updatedAt: new Date() })
            .where(eq(documentModels.dataModuleId, cand.duplicateModuleId));

          await db.insert(xmlVersions).values({
            dataModuleId: cand.duplicateModuleId,
            versionNumber: nextVer,
            authorEmail: req.user?.email || 'user',
            changeSummary: `Replaced via XML import (${filename})`,
            xmlContent: cand.xmlContent,
            validationState: valStatus,
            reviewState: existing?.reviewStatus === 'approved' ? 'invalidated' : 'draft',
            isApprovedSnapshot: false,
          });

          results.push({ filename, status: 'replaced', dmCode: cand.dmCode });
          continue;
        }

        const [inserted] = await db
          .insert(dataModules)
          .values({
            projectId: proj.id,
            sourceDocumentId: null,
            dmCode: cand.dmCode,
            dmCodeParts: cand.model.dmCode as unknown as Record<string, string>,
            dmType: cand.dmType,
            techName: cand.techName,
            infoName: cand.infoName,
            issueNumber: cand.issueNumber,
            inWork: cand.inWork,
            validationStatus: valStatus,
            reviewStatus: 'draft',
            currentVersionNumber: 1,
            xmlContent: cand.xmlContent,
          })
          .returning();

        await db.insert(documentModels).values({
          dataModuleId: inserted.id,
          modelJson: cand.model as unknown as Record<string, unknown>,
        });

        await db.insert(xmlVersions).values({
          dataModuleId: inserted.id,
          versionNumber: 1,
          authorEmail: req.user?.email || 'user',
          changeSummary: `Imported S1000D XML file: ${filename}`,
          xmlContent: cand.xmlContent,
          validationState: valStatus,
          reviewState: 'draft',
          isApprovedSnapshot: false,
        });

        await writeAuditLog({
          projectId: proj.id,
          dataModuleId: inserted.id,
          actorEmail: req.user?.email || 'user',
          action: 'XML_FILE_IMPORTED',
          details: { filename, dmCode: cand.dmCode },
        });

        results.push({ filename, status: 'imported', dmCode: cand.dmCode });
      }

      res.status(201).json({ results });
    } catch (err) {
      console.error('POST /api/projects/:id/import-xml error:', err);
      res.status(500).json({ error: 'Failed to import S1000D XML files.' });
    }
  });

  // Editor & Data Module APIs
  app.get('/api/data-modules/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const own = await verifyDataModuleOwnership(String(req.params.id), req.dbUserId!);
      if (!own) return res.status(404).json({ error: 'Data module not found.' });
      const { dm } = own;
      const [dmModel] = await db.select().from(documentModels).where(eq(documentModels.dataModuleId, dm.id)).limit(1);
      const versions = await db.select().from(xmlVersions).where(eq(xmlVersions.dataModuleId, dm.id)).orderBy(desc(xmlVersions.versionNumber));
      const trace = await db.select().from(xmlTraceability).where(eq(xmlTraceability.dataModuleId, dm.id));
      const comments = await db.select().from(reviewComments).where(eq(reviewComments.dataModuleId, dm.id));
      const approvals = await db.select().from(approvalRecords).where(eq(approvalRecords.dataModuleId, dm.id));
      const tasks = await db.select().from(reviewTasks).where(eq(reviewTasks.dataModuleId, dm.id));
      res.json({ dataModule: dm, documentModel: dmModel?.modelJson || null, versions, traceability: trace, comments, approvals, tasks });
    } catch (err) {
      console.error('GET /api/data-modules/:id error:', err);
      res.status(500).json({ error: 'Failed to load data module.' });
    }
  });

  app.put('/api/data-modules/:id/xml', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const own = await verifyDataModuleOwnership(String(req.params.id), req.dbUserId!);
      if (!own) return res.status(404).json({ error: 'Data module not found.' });
      const { dm } = own;
      const { xmlContent, changeSummary } = req.body || {};
      if (typeof xmlContent !== 'string') return res.status(400).json({ error: 'xmlContent string required.' });

      const parsed = parseS1000dXml(xmlContent);
      const resources = await getProjectValidationResources(dm.projectId);
      const valRes = validateS1000dDocument({ xmlContent, resources });

      // Never overwrite last valid document_model if XML is malformed
      let updatedDmCode = dm.dmCode;
      let updatedTechName = dm.techName;
      let updatedInfoName = dm.infoName;
      if (parsed.ok && parsed.model) {
        updatedDmCode = formatDmc(parsed.model.dmCode);
        updatedTechName = parsed.model.techName;
        updatedInfoName = parsed.model.infoName;
        await db
          .update(documentModels)
          .set({ modelJson: parsed.model as unknown as Record<string, unknown>, updatedAt: new Date() })
          .where(eq(documentModels.dataModuleId, dm.id));
      }

      // Modification after approval invalidates previous approval
      const nextReviewStatus = dm.reviewStatus === 'approved' ? 'invalidated' : dm.reviewStatus;
      if (dm.reviewStatus === 'approved') {
        await db
          .update(approvalRecords)
          .set({ invalidated: true, invalidationReason: 'XML modified after approval' })
          .where(eq(approvalRecords.dataModuleId, dm.id));
      }

      const nextVer = dm.currentVersionNumber + 1;
      const [updated] = await db
        .update(dataModules)
        .set({
          dmCode: updatedDmCode,
          techName: updatedTechName,
          infoName: updatedInfoName,
          xmlContent,
          validationStatus: valRes.overallStatus,
          reviewStatus: nextReviewStatus,
          currentVersionNumber: nextVer,
          updatedAt: new Date(),
        })
        .where(eq(dataModules.id, dm.id))
        .returning();

      await db.insert(xmlVersions).values({
        dataModuleId: dm.id,
        versionNumber: nextVer,
        authorEmail: req.user?.email || 'user',
        changeSummary: changeSummary || 'Updated XML source',
        xmlContent,
        validationState: valRes.overallStatus,
        reviewState: nextReviewStatus,
        isApprovedSnapshot: false,
      });

      await writeAuditLog({
        projectId: dm.projectId,
        dataModuleId: dm.id,
        actorEmail: req.user?.email || 'user',
        action: 'XML_UPDATED',
        details: { versionNumber: nextVer, parseOk: parsed.ok },
      });

      res.json({ dataModule: updated, parsed, validation: valRes });
    } catch (err) {
      console.error('PUT /api/data-modules/:id/xml error:', err);
      res.status(500).json({ error: 'Failed to save XML.' });
    }
  });

  app.put('/api/data-modules/:id/document-model', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const own = await verifyDataModuleOwnership(String(req.params.id), req.dbUserId!);
      if (!own) return res.status(404).json({ error: 'Data module not found.' });
      const { dm } = own;
      const { model, changeSummary } = req.body || {};
      if (!model) return res.status(400).json({ error: 'model object required.' });

      const xmlContent = serializeS1000dXml(model as NormalizedDocumentModel);
      const resources = await getProjectValidationResources(dm.projectId);
      const valRes = validateS1000dDocument({ xmlContent, resources });
      const nextReviewStatus = dm.reviewStatus === 'approved' ? 'invalidated' : dm.reviewStatus;
      if (dm.reviewStatus === 'approved') {
        await db
          .update(approvalRecords)
          .set({ invalidated: true, invalidationReason: 'Visual document modified after approval' })
          .where(eq(approvalRecords.dataModuleId, dm.id));
      }

      const nextVer = dm.currentVersionNumber + 1;
      await db
        .update(documentModels)
        .set({ modelJson: model as Record<string, unknown>, updatedAt: new Date() })
        .where(eq(documentModels.dataModuleId, dm.id));

      const [updated] = await db
        .update(dataModules)
        .set({
          dmCode: formatDmc(model.dmCode),
          techName: model.techName,
          infoName: model.infoName,
          xmlContent,
          validationStatus: valRes.overallStatus,
          reviewStatus: nextReviewStatus,
          currentVersionNumber: nextVer,
          updatedAt: new Date(),
        })
        .where(eq(dataModules.id, dm.id))
        .returning();

      await db.insert(xmlVersions).values({
        dataModuleId: dm.id,
        versionNumber: nextVer,
        authorEmail: req.user?.email || 'user',
        changeSummary: changeSummary || 'Updated via Visual Document Editor',
        xmlContent,
        validationState: valRes.overallStatus,
        reviewState: nextReviewStatus,
        isApprovedSnapshot: false,
      });

      res.json({ dataModule: updated, xmlContent, validation: valRes });
    } catch (err) {
      console.error('PUT /api/data-modules/:id/document-model error:', err);
      res.status(500).json({ error: 'Failed to save document model.' });
    }
  });

  app.post('/api/data-modules/:id/synchronize', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const own = await verifyDataModuleOwnership(String(req.params.id), req.dbUserId!);
      if (!own) return res.status(404).json({ error: 'Data module not found.' });
      const { direction, xmlContent, model } = req.body || {};
      if (direction === 'xml-to-visual') {
        const parsed = parseS1000dXml(String(xmlContent || ''));
        return res.json(parsed);
      }
      if (direction === 'visual-to-xml' && model) {
        const serialized = serializeS1000dXml(model as NormalizedDocumentModel);
        return res.json({ ok: true, xmlContent: serialized });
      }
      res.status(400).json({ error: 'Invalid synchronize direction or payload.' });
    } catch (err) {
      console.error('POST /api/data-modules/:id/synchronize error:', err);
      res.status(500).json({ error: 'Synchronization failed.' });
    }
  });

  // Validation APIs
  app.post('/api/data-modules/:id/validate', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const own = await verifyDataModuleOwnership(String(req.params.id), req.dbUserId!);
      if (!own) return res.status(404).json({ error: 'Data module not found.' });
      const { dm } = own;
      const resources = await getProjectValidationResources(dm.projectId);
      const valRes = validateS1000dDocument({ xmlContent: dm.xmlContent, resources });

      const [run] = await db
        .insert(validationRuns)
        .values({
          dataModuleId: dm.id,
          overallStatus: valRes.overallStatus,
          wellFormednessStatus: valRes.layers.wellFormedness,
          schemaStatus: valRes.layers.schema,
          brexStatus: valRes.layers.brex,
          referenceStatus: valRes.layers.reference,
          completenessStatus: valRes.layers.completeness,
          errorCount: valRes.errorCount,
          warningCount: valRes.warningCount,
        })
        .returning();

      for (const f of valRes.findings) {
        await db.insert(validationFindings).values({
          validationRunId: run.id,
          layer: f.layer,
          errorCode: f.errorCode,
          severity: f.severity,
          description: f.description,
          xmlLineNumber: f.xmlLineNumber,
          xmlElementPath: f.xmlElementPath,
          suggestedCorrection: f.suggestedCorrection,
          ruleReference: f.ruleReference,
        });
      }

      await db.update(dataModules).set({ validationStatus: valRes.overallStatus }).where(eq(dataModules.id, dm.id));
      res.json({ run, result: valRes });
    } catch (err) {
      console.error('POST /api/data-modules/:id/validate error:', err);
      res.status(500).json({ error: 'Failed to execute validation.' });
    }
  });

  app.get('/api/data-modules/:id/validation', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const own = await verifyDataModuleOwnership(String(req.params.id), req.dbUserId!);
      if (!own) return res.status(404).json({ error: 'Data module not found.' });
      const runs = await db
        .select()
        .from(validationRuns)
        .where(eq(validationRuns.dataModuleId, own.dm.id))
        .orderBy(desc(validationRuns.executedAt))
        .limit(5);
      const latestRun = runs[0] || null;
      const findings = latestRun
        ? await db.select().from(validationFindings).where(eq(validationFindings.validationRunId, latestRun.id))
        : [];
      res.json({ latestRun, findings, history: runs });
    } catch (err) {
      console.error('GET /api/data-modules/:id/validation error:', err);
      res.status(500).json({ error: 'Failed to fetch validation findings.' });
    }
  });

  // Review & Approval APIs
  app.post('/api/data-modules/:id/review', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const own = await verifyDataModuleOwnership(String(req.params.id), req.dbUserId!);
      if (!own) return res.status(404).json({ error: 'Data module not found.' });
      const { dm } = own;
      const { stage, status, comment, xmlElementId } = req.body || {};

      if (stage && status) {
        await db.insert(reviewTasks).values({
          dataModuleId: dm.id,
          stage: String(stage),
          status: String(status),
          assignedTo: req.user?.email || 'reviewer',
        });
      }
      if (comment) {
        await db.insert(reviewComments).values({
          dataModuleId: dm.id,
          authorEmail: req.user?.email || 'reviewer',
          stage: String(stage || 'technical_content_review'),
          xmlElementId: xmlElementId || null,
          comment: String(comment),
        });
      }

      await writeAuditLog({
        projectId: dm.projectId,
        dataModuleId: dm.id,
        actorEmail: req.user?.email || 'user',
        action: 'REVIEW_UPDATED',
        details: { stage, status, hasComment: Boolean(comment) },
      });

      res.json({ ok: true });
    } catch (err) {
      console.error('POST /api/data-modules/:id/review error:', err);
      res.status(500).json({ error: 'Failed to record review action.' });
    }
  });

  app.post('/api/data-modules/:id/approve', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const own = await verifyDataModuleOwnership(String(req.params.id), req.dbUserId!);
      if (!own) return res.status(404).json({ error: 'Data module not found.' });
      const { dm } = own;
      const { decision, notes } = req.body || {};
      const validDecision = decision === 'approved' || decision === 'rejected' || decision === 'changes_requested' ? decision : 'approved';

      const [record] = await db
        .insert(approvalRecords)
        .values({
          dataModuleId: dm.id,
          versionNumber: dm.currentVersionNumber,
          reviewerEmail: req.user?.email || 'reviewer',
          decision: validDecision,
          notes: String(notes || ''),
        })
        .returning();

      const nextReviewStatus = validDecision === 'approved' ? 'approved' : validDecision === 'rejected' ? 'changes_requested' : 'in_review';
      await db.update(dataModules).set({ reviewStatus: nextReviewStatus, updatedAt: new Date() }).where(eq(dataModules.id, dm.id));

      await writeAuditLog({
        projectId: dm.projectId,
        dataModuleId: dm.id,
        actorEmail: req.user?.email || 'user',
        action: `APPROVAL_${validDecision.toUpperCase()}`,
        details: { versionNumber: dm.currentVersionNumber, notes },
      });

      res.json({ approval: record, reviewStatus: nextReviewStatus });
    } catch (err) {
      console.error('POST /api/data-modules/:id/approve error:', err);
      res.status(500).json({ error: 'Failed to record approval decision.' });
    }
  });

  // Publication & Export APIs
  app.post('/api/data-modules/:id/publish', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const own = await verifyDataModuleOwnership(String(req.params.id), req.dbUserId!);
      if (!own) return res.status(404).json({ error: 'Data module not found.' });
      const { dm } = own;
      const parsed = parseS1000dXml(dm.xmlContent);
      if (!parsed.ok || !parsed.model) {
        return res.status(400).json({ error: parsed.error?.message || 'Cannot publish malformed XML.' });
      }
      const resources = await getProjectValidationResources(dm.projectId);
      const pdfBytes = await generateS1000dPublicationPdf({
        model: parsed.model,
        approvedStylesheetName: resources.approvedStylesheetName,
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.send(Buffer.from(pdfBytes));
    } catch (err) {
      console.error('POST /api/data-modules/:id/publish error:', err);
      res.status(500).json({ error: 'Failed to publish PDF.' });
    }
  });

  app.get('/api/data-modules/:id/export', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const own = await verifyDataModuleOwnership(String(req.params.id), req.dbUserId!);
      if (!own) return res.status(404).json({ error: 'Data module not found.' });
      const { dm, proj } = own;
      const format = String(req.query.format || 'xml');
      if (format === 'xml') {
        res.setHeader('Content-Type', 'application/xml; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${dm.dmCode}.xml"`);
        return res.send(dm.xmlContent);
      }

      const parsed = parseS1000dXml(dm.xmlContent);
      if (!parsed.ok || !parsed.model) {
        return res.status(400).json({ error: 'XML is malformed and cannot be packaged.' });
      }
      const resources = await getProjectValidationResources(dm.projectId);
      const valRes = validateS1000dDocument({ xmlContent: dm.xmlContent, resources });
      const pkg = await buildPublicationExportZip({
        project: {
          id: proj.id,
          name: proj.name,
          description: proj.description,
          s1000dIssue: proj.s1000dIssue,
          modelIdentCode: proj.modelIdentCode,
          systemDiffCode: proj.systemDiffCode,
          systemCode: proj.systemCode,
          snsConfig: proj.snsConfig || {},
          responsiblePartnerCode: proj.responsiblePartnerCode,
          responsiblePartnerName: proj.responsiblePartnerName,
          originatorCode: proj.originatorCode,
          originatorName: proj.originatorName,
          languageIsoCode: proj.languageIsoCode,
          countryIsoCode: proj.countryIsoCode,
          securityClassification: proj.securityClassification,
          applicableDmTypes: (proj.applicableDmTypes || []) as DataModuleType[],
          officialSchemasLoaded: Boolean(Object.keys(resources.officialSchemas).length),
          officialBrexLoaded: Boolean(resources.officialBrexXml),
          brexDmCode: '',
          approvedStylesheetName: resources.approvedStylesheetName,
        },
        modules: [
          {
            id: dm.id,
            projectId: dm.projectId,
            sourceDocumentId: dm.sourceDocumentId,
            dmCode: dm.dmCode,
            dmCodeParts: dm.dmCodeParts as never,
            dmType: dm.dmType as DataModuleType,
            techName: dm.techName,
            infoName: dm.infoName,
            issueNumber: dm.issueNumber,
            inWork: dm.inWork,
            validationStatus: valRes.overallStatus,
            reviewStatus: dm.reviewStatus as never,
            currentVersionNumber: dm.currentVersionNumber,
            xmlContent: dm.xmlContent,
            documentModel: parsed.model,
            traceability: [],
            validationResult: valRes,
            versions: [],
            reviewStages: {
              pdf_extraction_review: 'pending',
              content_classification_review: 'pending',
              xml_structure_review: 'pending',
              technical_content_review: 'pending',
              schema_validation_review: 'pending',
              brex_validation_review: 'pending',
              final_approval: 'pending',
            },
            reviewComments: [],
            approvalRecords: [],
            updatedAt: dm.updatedAt.toISOString(),
          },
        ],
        resources,
      });

      await db.insert(publicationExports).values({
        projectId: proj.id,
        dataModuleId: dm.id,
        exportType: 'zip_archive',
        filename: pkg.filename,
        missingDependencies: pkg.missingDependencies,
        createdBy: req.user?.email || 'user',
      });

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${pkg.filename}"`);
      res.send(Buffer.from(pkg.zipBytes));
    } catch (err) {
      console.error('GET /api/data-modules/:id/export error:', err);
      res.status(500).json({ error: 'Export failed.' });
    }
  });

  // Vite middleware in dev, static build in prod
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`S1000D STUDIO running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
