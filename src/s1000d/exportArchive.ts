import JSZip from 'jszip';
import { generateS1000dPublicationPdf } from './pdfPublisher';
import type { DataModuleRecord, ProjectConfig, ValidationResources } from './types';

export interface ExportPackageResult {
  zipBytes: Uint8Array;
  filename: string;
  missingDependencies: string[];
  manifest: Record<string, unknown>;
}

export async function buildPublicationExportZip(params: {
  project: ProjectConfig;
  modules: DataModuleRecord[];
  resources: ValidationResources;
  includePdfs?: boolean;
}): Promise<ExportPackageResult> {
  const { project, modules, resources, includePdfs = true } = params;
  const zip = new JSZip();
  const missingDependencies: string[] = [];

  if (Object.keys(resources.officialSchemas || {}).length === 0) {
    missingDependencies.push('Official S1000D Issue 4.2 XSD schemas not loaded (XSD validation PENDING)');
  }
  if (!resources.officialBrexXml && !resources.projectBrexXml) {
    missingDependencies.push('Official S1000D Issue 4.2 Generic Default BREX XML not loaded (BREX validation PENDING)');
  }
  if (!resources.approvedStylesheetName) {
    missingDependencies.push('Project-approved XSLT publication stylesheet not loaded (PDFs rendered with fallback preview stylesheet)');
  }

  const xmlFolder = zip.folder('xml')!;
  const pdfFolder = zip.folder('pdf')!;
  const reportsFolder = zip.folder('reports')!;

  const validationSummary: Array<Record<string, unknown>> = [];
  const reviewRecords: Array<Record<string, unknown>> = [];
  const traceabilityReport: Array<Record<string, unknown>> = [];

  for (const dm of modules) {
    const safeName = `${dm.dmCode}_iss${dm.issueNumber}-${dm.inWork}`;
    xmlFolder.file(`${safeName}.xml`, dm.xmlContent);

    if (includePdfs) {
      const pdfBytes = await generateS1000dPublicationPdf({
        model: dm.documentModel,
        approvedStylesheetName: resources.approvedStylesheetName,
      });
      pdfFolder.file(`${safeName}.pdf`, pdfBytes);
    }

    // Check unassigned ICN references
    for (const blk of dm.documentModel.blocks) {
      if (blk.type === 'figure' && (!blk.icn || /UNASSIGNED/i.test(blk.icn))) {
        missingDependencies.push(`${dm.dmCode}: Unassigned graphic ICN "${blk.icn || 'empty'}"`);
      }
    }

    validationSummary.push({
      dmCode: dm.dmCode,
      dmType: dm.dmType,
      validationStatus: dm.validationStatus,
      layers: dm.validationResult?.layers ?? null,
      errorCount: dm.validationResult?.errorCount ?? 0,
      warningCount: dm.validationResult?.warningCount ?? 0,
      pendingCount: dm.validationResult?.pendingCount ?? 0,
      findings: dm.validationResult?.findings ?? [],
    });

    reviewRecords.push({
      dmCode: dm.dmCode,
      reviewStatus: dm.reviewStatus,
      stages: dm.reviewStages,
      comments: dm.reviewComments,
      approvals: dm.approvalRecords,
      versionsCount: dm.versions.length,
      currentVersionNumber: dm.currentVersionNumber,
    });

    traceabilityReport.push({
      dmCode: dm.dmCode,
      mappingsCount: dm.traceability.length,
      mappings: dm.traceability,
    });
  }

  const manifest = {
    packageFormat: 'S1000D-STUDIO-EXPORT-1.0',
    s1000dIssue: project.s1000dIssue,
    projectName: project.name,
    modelIdentCode: project.modelIdentCode,
    exportedAt: new Date().toISOString(),
    moduleCount: modules.length,
    packageComplete: missingDependencies.length === 0 && modules.every((m) => m.validationStatus === 'PASS'),
    missingDependencies,
    modules: modules.map((m) => ({
      dmCode: m.dmCode,
      techName: m.techName,
      infoName: m.infoName,
      issueNumber: m.issueNumber,
      inWork: m.inWork,
      validationStatus: m.validationStatus,
      reviewStatus: m.reviewStatus,
    })),
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  reportsFolder.file('validation-report.json', JSON.stringify(validationSummary, null, 2));
  reportsFolder.file('review-records.json', JSON.stringify(reviewRecords, null, 2));
  reportsFolder.file('traceability-report.json', JSON.stringify(traceabilityReport, null, 2));

  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  const slug = (project.modelIdentCode || project.name || 's1000d').replace(/[^a-zA-Z0-9_-]/g, '_');

  return {
    zipBytes,
    filename: `${slug}_S1000D_4.2_Package.zip`,
    missingDependencies,
    manifest,
  };
}
