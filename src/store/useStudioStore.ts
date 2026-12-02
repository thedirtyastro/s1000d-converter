import { create } from 'zustand';
import { formatDmc } from '../s1000d/dmc';
import {
  createSeedDataModules,
  createSeedProject,
  createSeedSourceDocument,
  DEFAULT_EMPTY_RESOURCES,
} from '../s1000d/sampleData';
import type {
  ContentCategory,
  DataModuleCode,
  DataModuleRecord,
  DataModuleType,
  NormalizedDocumentModel,
  ProjectConfig,
  ReviewStage,
  SourceDocumentRecord,
  ValidationResources,
} from '../s1000d/types';
import { validateS1000dDocument } from '../s1000d/validator';
import { generateDataModuleFromClassifiedBlocks, parseS1000dXml, serializeS1000dXml } from '../s1000d/xmlEngine';
import {
  buildDataModuleFromXmlImport,
  type XmlDuplicateStrategy,
  type XmlImportCandidate,
} from '../s1000d/xmlImporter';

export type NavSection =
  | 'dashboard'
  | 'projects'
  | 'pdf-import'
  | 'conversion'
  | 'xml-editor'
  | 'visual-editor'
  | 'pdf-preview'
  | 'validation'
  | 'review'
  | 'library'
  | 'versions'
  | 'reports'
  | 'settings';

export type WorkspaceMode = 'xml-visual' | 'xml-pdf' | 'visual-pdf';
export type FullscreenPanel = 'none' | 'workspace' | 'xml' | 'visual' | 'pdf';
export type InspectorTab = 'validation' | 'tree' | 'traceability' | 'comments' | 'metadata';

export interface AuditEntry {
  id: string;
  timestamp: string;
  actorEmail: string;
  action: string;
  target: string;
  details: string;
}

interface XmlParseErrorState {
  message: string;
  line: number;
  column: number;
}

interface StudioState {
  activeNav: NavSection;
  workspaceMode: WorkspaceMode;
  editorTheme: 'light' | 'dark';
  projects: ProjectConfig[];
  activeProjectId: string;
  sourceDocuments: SourceDocumentRecord[];
  activeDocumentId: string;
  dataModules: DataModuleRecord[];
  activeModuleId: string;
  resources: ValidationResources;
  auditLogs: AuditEntry[];
  xmlParseError: XmlParseErrorState | null;
  lastSyncSource: 'xml' | 'visual' | 'system';
  jumpToLineRequest: { line: number; ts: number } | null;
  highlightedXmlId: string | null;
  highlightedSourceBlockId: string | null;
  isFullscreenWorkspace: boolean;
  fullscreenPanel: FullscreenPanel;
  sidebarMinimized: boolean;
  bottomInspectorMinimized: boolean;
  inspectorTab: InspectorTab;
  leftPanelMinimized: boolean;
  rightPanelMinimized: boolean;
  shortcutsModalOpen: boolean;
  xmlImportModalOpen: boolean;
  pendingXmlFiles: Array<{ filename: string; content: string; size: number }>;
  cloudSynced: boolean;

  setActiveNav: (nav: NavSection) => void;
  setWorkspaceMode: (mode: WorkspaceMode) => void;
  toggleEditorTheme: () => void;
  setActiveProjectId: (id: string) => void;
  setActiveDocumentId: (id: string) => void;
  setActiveModuleId: (id: string) => void;
  setFullscreenWorkspace: (v: boolean) => void;
  setFullscreenPanel: (panel: FullscreenPanel) => void;
  toggleFullscreenPanel: (panel: Exclude<FullscreenPanel, 'none'>) => void;
  toggleSidebarMinimized: () => void;
  setSidebarMinimized: (v: boolean) => void;
  toggleBottomInspector: () => void;
  setBottomInspectorMinimized: (v: boolean) => void;
  setInspectorTab: (tab: InspectorTab) => void;
  toggleLeftPanelMinimized: () => void;
  toggleRightPanelMinimized: () => void;
  setShortcutsModalOpen: (v: boolean) => void;
  toggleShortcutsModal: () => void;
  setXmlImportModalOpen: (v: boolean) => void;
  toggleXmlImportModal: () => void;
  openXmlImportWithFiles: (files: Array<{ filename: string; content: string; size: number }>) => void;
  clearPendingXmlFiles: () => void;
  restoreAllPanels: () => void;
  requestJumpToLine: (line: number) => void;
  setHighlightedElement: (xmlId: string | null, sourceBlockId?: string | null) => void;

  createProject: (proj: Omit<ProjectConfig, 'id' | 'officialSchemasLoaded' | 'officialBrexLoaded' | 'approvedStylesheetName'>) => ProjectConfig;
  updateProject: (id: string, patch: Partial<ProjectConfig>) => void;

  addSourceDocument: (doc: SourceDocumentRecord) => void;
  updateBlockClassification: (docId: string, blockId: string, category: ContentCategory, note?: string) => void;
  updateExtractedBlockText: (docId: string, blockId: string, text: string) => void;

  generateDataModule: (params: {
    docId: string;
    dmType: DataModuleType;
    techName: string;
    dmCodeOverride?: Partial<DataModuleCode>;
  }) => DataModuleRecord | null;

  importXmlDataModules: (params: {
    candidates: XmlImportCandidate[];
    duplicateStrategy: XmlDuplicateStrategy;
    openInEditor: boolean;
    actorEmail?: string;
  }) => {
    importedCount: number;
    replacedCount: number;
    skippedCount: number;
    openedModuleId: string | null;
  };

  updateXmlFromMonaco: (xml: string, actorEmail?: string) => void;
  updateModelFromVisual: (model: NormalizedDocumentModel, actorEmail?: string) => void;
  saveVersionSnapshot: (summary: string, actorEmail?: string) => void;
  restoreVersion: (versionNumber: number, actorEmail?: string) => void;
  runValidationForModule: (dmId: string) => void;
  revalidateAllModules: () => void;

  updateReviewStage: (dmId: string, stage: ReviewStage, status: 'pending' | 'accepted' | 'rejected', actorEmail?: string) => void;
  addReviewComment: (dmId: string, stage: ReviewStage, comment: string, xmlElementId?: string, actorEmail?: string) => void;
  toggleCommentResolved: (dmId: string, commentId: string) => void;
  submitApproval: (dmId: string, decision: 'approved' | 'rejected' | 'changes_requested', notes: string, actorEmail?: string) => void;

  loadOfficialSchemaFile: (filename: string, content: string) => void;
  loadOfficialBrexFile: (filename: string, xmlContent: string) => void;
  loadProjectBrexFile: (xmlContent: string) => void;
  setApprovedStylesheet: (name: string | null) => void;
  clearValidationResources: () => void;
  setCloudSyncData: (projects: ProjectConfig[], docs: SourceDocumentRecord[], dms: DataModuleRecord[]) => void;
}

const seedProject = createSeedProject();
const seedDoc = createSeedSourceDocument(seedProject.id);
const seedModules = createSeedDataModules(seedProject);

export const useStudioStore = create<StudioState>((set, get) => ({
  activeNav: 'dashboard',
  workspaceMode: 'xml-visual',
  editorTheme: 'light',
  projects: [seedProject],
  activeProjectId: seedProject.id,
  sourceDocuments: [seedDoc],
  activeDocumentId: seedDoc.id,
  dataModules: seedModules,
  activeModuleId: seedModules[0].id,
  resources: DEFAULT_EMPTY_RESOURCES,
  auditLogs: [
    {
      id: 'aud-1',
      timestamp: '2026-11-28T09:15:00Z',
      actorEmail: 'publications@aerotech.example',
      action: 'PDF_EXTRACTED',
      target: seedDoc.filename,
      details: 'Extracted 8 blocks across 2 pages (ATA 29-11-00).',
    },
    {
      id: 'aud-2',
      timestamp: '2026-11-28T09:22:00Z',
      actorEmail: 'publications@aerotech.example',
      action: 'DATA_MODULE_GENERATED',
      target: seedModules[0].dmCode,
      details: 'Generated S1000D Issue 4.2 Descriptive Data Module.',
    },
  ],
  xmlParseError: null,
  lastSyncSource: 'system',
  jumpToLineRequest: null,
  highlightedXmlId: null,
  highlightedSourceBlockId: null,
  isFullscreenWorkspace: false,
  fullscreenPanel: 'none',
  sidebarMinimized: false,
  bottomInspectorMinimized: false,
  inspectorTab: 'validation',
  leftPanelMinimized: false,
  rightPanelMinimized: false,
  shortcutsModalOpen: false,
  xmlImportModalOpen: false,
  pendingXmlFiles: [],
  cloudSynced: false,

  setActiveNav: (nav) => {
    const modeUpdate =
      nav === 'xml-editor'
        ? { workspaceMode: 'xml-visual' as WorkspaceMode }
        : nav === 'visual-editor'
          ? { workspaceMode: 'visual-pdf' as WorkspaceMode }
          : nav === 'pdf-preview'
            ? { workspaceMode: 'xml-pdf' as WorkspaceMode }
            : {};
    set({ activeNav: nav, ...modeUpdate });
  },

  setWorkspaceMode: (mode) =>
    set({
      workspaceMode: mode,
      leftPanelMinimized: false,
      rightPanelMinimized: false,
    }),

  toggleEditorTheme: () => {
    const next = get().editorTheme === 'light' ? 'dark' : 'light';
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', next === 'dark');
    }
    set({ editorTheme: next });
  },

  setActiveProjectId: (id) => {
    const docs = get().sourceDocuments.filter((d) => d.projectId === id);
    const dms = get().dataModules.filter((m) => m.projectId === id);
    set({
      activeProjectId: id,
      activeDocumentId: docs[0]?.id || '',
      activeModuleId: dms[0]?.id || '',
      xmlParseError: null,
    });
  },

  setActiveDocumentId: (id) => set({ activeDocumentId: id }),
  setActiveModuleId: (id) => set({ activeModuleId: id, xmlParseError: null }),
  setFullscreenWorkspace: (v) =>
    set({ isFullscreenWorkspace: v, fullscreenPanel: v ? 'workspace' : 'none' }),
  setFullscreenPanel: (panel) =>
    set({ fullscreenPanel: panel, isFullscreenWorkspace: panel !== 'none' }),
  toggleFullscreenPanel: (panel) => {
    const current = get().fullscreenPanel;
    const next: FullscreenPanel = current === panel ? 'none' : panel;
    set({ fullscreenPanel: next, isFullscreenWorkspace: next !== 'none' });
  },
  toggleSidebarMinimized: () => set((s) => ({ sidebarMinimized: !s.sidebarMinimized })),
  setSidebarMinimized: (v) => set({ sidebarMinimized: v }),
  toggleBottomInspector: () => set((s) => ({ bottomInspectorMinimized: !s.bottomInspectorMinimized })),
  setBottomInspectorMinimized: (v) => set({ bottomInspectorMinimized: v }),
  setInspectorTab: (tab) => set({ inspectorTab: tab, bottomInspectorMinimized: false }),
  toggleLeftPanelMinimized: () => set((s) => ({ leftPanelMinimized: !s.leftPanelMinimized })),
  toggleRightPanelMinimized: () => set((s) => ({ rightPanelMinimized: !s.rightPanelMinimized })),
  setShortcutsModalOpen: (v) => set({ shortcutsModalOpen: v }),
  toggleShortcutsModal: () => set((s) => ({ shortcutsModalOpen: !s.shortcutsModalOpen })),
  setXmlImportModalOpen: (v) =>
    set((s) => ({
      xmlImportModalOpen: v,
      pendingXmlFiles: v ? s.pendingXmlFiles : [],
    })),
  toggleXmlImportModal: () =>
    set((s) => ({
      xmlImportModalOpen: !s.xmlImportModalOpen,
      pendingXmlFiles: !s.xmlImportModalOpen ? s.pendingXmlFiles : [],
    })),
  openXmlImportWithFiles: (files) =>
    set({
      xmlImportModalOpen: true,
      pendingXmlFiles: files,
    }),
  clearPendingXmlFiles: () => set({ pendingXmlFiles: [] }),
  restoreAllPanels: () =>
    set({
      sidebarMinimized: false,
      bottomInspectorMinimized: false,
      leftPanelMinimized: false,
      rightPanelMinimized: false,
      fullscreenPanel: 'none',
      isFullscreenWorkspace: false,
    }),
  requestJumpToLine: (line) => set({ jumpToLineRequest: { line, ts: Date.now() } }),
  setHighlightedElement: (xmlId, sourceBlockId = null) =>
    set({ highlightedXmlId: xmlId, highlightedSourceBlockId: sourceBlockId }),

  createProject: (input) => {
    const newProj: ProjectConfig = {
      ...input,
      id: `proj-${Date.now()}`,
      officialSchemasLoaded: Object.keys(get().resources.officialSchemas).length > 0,
      officialBrexLoaded: Boolean(get().resources.officialBrexXml),
      approvedStylesheetName: get().resources.approvedStylesheetName,
    };
    set((s) => ({
      projects: [newProj, ...s.projects],
      activeProjectId: newProj.id,
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          timestamp: new Date().toISOString(),
          actorEmail: 'author@studio.local',
          action: 'PROJECT_CREATED',
          target: newProj.name,
          details: `Created S1000D Issue ${newProj.s1000dIssue} project (${newProj.modelIdentCode || 'DMC Pending'}).`,
        },
        ...s.auditLogs,
      ],
    }));
    return newProj;
  },

  updateProject: (id, patch) => {
    set((s) => ({
      projects: s.projects.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          timestamp: new Date().toISOString(),
          actorEmail: 'author@studio.local',
          action: 'PROJECT_UPDATED',
          target: id,
          details: `Updated configuration fields: ${Object.keys(patch).join(', ')}`,
        },
        ...s.auditLogs,
      ],
    }));
  },

  addSourceDocument: (doc) => {
    set((s) => ({
      sourceDocuments: [doc, ...s.sourceDocuments],
      activeDocumentId: doc.id,
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          timestamp: new Date().toISOString(),
          actorEmail: 'author@studio.local',
          action: doc.ocrRequired ? 'PDF_OCR_REQUIRED' : 'PDF_EXTRACTED',
          target: doc.filename,
          details: doc.ocrRequired
            ? 'Image-only PDF detected — flagged for OCR preprocessing.'
            : `Extracted ${doc.extractedBlocks.length} blocks across ${doc.pageCount} pages.`,
        },
        ...s.auditLogs,
      ],
    }));
  },

  updateBlockClassification: (docId, blockId, category, note) => {
    set((s) => ({
      sourceDocuments: s.sourceDocuments.map((doc) => {
        if (doc.id !== docId) return doc;
        const nextCls = doc.classifications.map((c) =>
          c.blockId === blockId
            ? {
                ...c,
                category,
                needsReview: category === 'needs_review',
                userCorrected: true,
                confidence: 1.0,
                reviewerNote: note ?? c.reviewerNote,
              }
            : c
        );
        return { ...doc, classifications: nextCls };
      }),
    }));
  },

  updateExtractedBlockText: (docId, blockId, text) => {
    set((s) => ({
      sourceDocuments: s.sourceDocuments.map((doc) => {
        if (doc.id !== docId) return doc;
        return {
          ...doc,
          extractedBlocks: doc.extractedBlocks.map((b) => (b.id === blockId ? { ...b, originalText: text } : b)),
        };
      }),
    }));
  },

  generateDataModule: ({ docId, dmType, techName, dmCodeOverride }) => {
    const s = get();
    const doc = s.sourceDocuments.find((d) => d.id === docId);
    const proj = s.projects.find((p) => p.id === (doc?.projectId || s.activeProjectId));
    if (!doc || !proj) return null;

    const generated = generateDataModuleFromClassifiedBlocks({
      project: proj,
      sourceDocumentId: doc.id,
      techName,
      dmType,
      dmCodeOverride,
      extractedBlocks: doc.extractedBlocks,
      classifications: doc.classifications,
    });

    const valRes = validateS1000dDocument({
      xmlContent: generated.xmlContent,
      resources: s.resources,
      classifications: doc.classifications,
    });

    const now = new Date().toISOString();
    const newDm: DataModuleRecord = {
      id: `dm-${Date.now()}`,
      projectId: proj.id,
      sourceDocumentId: doc.id,
      dmCode: generated.dmCodeString,
      dmCodeParts: generated.model.dmCode,
      dmType: generated.model.dmType,
      techName: generated.model.techName,
      infoName: generated.model.infoName,
      issueNumber: generated.model.issueInfo.issueNumber,
      inWork: generated.model.issueInfo.inWork,
      validationStatus: valRes.overallStatus,
      reviewStatus: 'draft',
      currentVersionNumber: 1,
      xmlContent: generated.xmlContent,
      documentModel: generated.model,
      traceability: generated.traceability,
      validationResult: valRes,
      versions: [
        {
          id: `ver-${Date.now()}`,
          versionNumber: 1,
          authorEmail: 'author@studio.local',
          changeSummary: `Generated ${dmType} Data Module from ${doc.filename}`,
          xmlContent: generated.xmlContent,
          validationState: valRes.overallStatus,
          reviewState: 'draft',
          isApprovedSnapshot: false,
          createdAt: now,
        },
      ],
      reviewStages: {
        pdf_extraction_review: 'accepted',
        content_classification_review: doc.classifications.some((c) => c.needsReview) ? 'pending' : 'accepted',
        xml_structure_review: 'pending',
        technical_content_review: 'pending',
        schema_validation_review: 'pending',
        brex_validation_review: 'pending',
        final_approval: 'pending',
      },
      reviewComments: [],
      approvalRecords: [],
      updatedAt: now,
    };

    set((st) => ({
      dataModules: [newDm, ...st.dataModules],
      activeModuleId: newDm.id,
      activeNav: 'xml-editor',
      workspaceMode: 'xml-visual',
      xmlParseError: null,
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          timestamp: now,
          actorEmail: 'author@studio.local',
          action: 'DATA_MODULE_GENERATED',
          target: newDm.dmCode,
          details: `Converted ${doc.filename} into ${dmType} S1000D Issue 4.2 XML.`,
        },
        ...st.auditLogs,
      ],
    }));

    return newDm;
  },

  importXmlDataModules: ({ candidates, duplicateStrategy, openInEditor, actorEmail = 'author@studio.local' }) => {
    const s = get();
    const projectId = s.activeProjectId;
    const now = new Date().toISOString();

    let nextModules = [...s.dataModules];
    const newAuditEntries: AuditEntry[] = [];
    let importedCount = 0;
    let replacedCount = 0;
    let skippedCount = 0;
    let firstOpened: DataModuleRecord | null = null;
    let firstCandidateParseError: XmlParseErrorState | null = null;

    for (const cand of candidates) {
      const built = buildDataModuleFromXmlImport({
        candidate: cand,
        projectId,
        actorEmail,
        existingModules: nextModules,
        duplicateStrategy,
        nowIso: now,
      });

      if (built.action === 'skip' || !built.record) {
        skippedCount += 1;
        continue;
      }

      if (built.action === 'replace') {
        nextModules = nextModules.map((m) => (m.id === built.record!.id ? built.record! : m));
        replacedCount += 1;
      } else {
        nextModules = [built.record, ...nextModules];
        importedCount += 1;
      }

      if (!firstOpened) {
        firstOpened = built.record;
        firstCandidateParseError = cand.status === 'malformed_draft' ? cand.parseError : null;
      }

      newAuditEntries.push({
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now,
        actorEmail,
        action: built.action === 'replace' ? 'XML_FILE_REPLACED' : 'XML_FILE_IMPORTED',
        target: built.record.dmCode,
        details: `${built.action === 'replace' ? 'Replaced' : 'Imported'} ${cand.filename} (${built.record.dmType}, ${built.record.validationStatus}).`,
      });
    }

    set((st) => ({
      dataModules: nextModules,
      activeModuleId: firstOpened ? firstOpened.id : st.activeModuleId,
      activeNav: openInEditor && firstOpened ? 'xml-editor' : st.activeNav,
      workspaceMode: openInEditor && firstOpened ? 'xml-visual' : st.workspaceMode,
      xmlParseError: firstOpened ? firstCandidateParseError : st.xmlParseError,
      xmlImportModalOpen: false,
      pendingXmlFiles: [],
      auditLogs: [...newAuditEntries, ...st.auditLogs],
    }));

    return {
      importedCount,
      replacedCount,
      skippedCount,
      openedModuleId: firstOpened ? firstOpened.id : null,
    };
  },

  updateXmlFromMonaco: (xml, actorEmail = 'author@studio.local') => {
    const s = get();
    const dm = s.dataModules.find((m) => m.id === s.activeModuleId);
    if (!dm) return;

    const parsed = parseS1000dXml(xml);
    const valRes = validateS1000dDocument({ xmlContent: xml, resources: s.resources });
    const now = new Date().toISOString();

    const wasApproved = dm.reviewStatus === 'approved';
    const nextReviewStatus = wasApproved ? 'invalidated' : dm.reviewStatus;
    const nextApprovals = wasApproved
      ? dm.approvalRecords.map((a) => ({
          ...a,
          invalidated: true,
          invalidationReason: 'XML edited after approval',
        }))
      : dm.approvalRecords;

    if (!parsed.ok || !parsed.model) {
      // CRITICAL: Preserve raw malformed XML in Monaco AND preserve last valid documentModel!
      set((st) => ({
        xmlParseError: parsed.error || { message: 'Malformed XML', line: 1, column: 1 },
        lastSyncSource: 'xml',
        dataModules: st.dataModules.map((m) =>
          m.id === dm.id
            ? {
                ...m,
                xmlContent: xml,
                validationStatus: 'FAIL',
                validationResult: valRes,
                reviewStatus: nextReviewStatus,
                approvalRecords: nextApprovals,
                updatedAt: now,
              }
            : m
        ),
      }));
      return;
    }

    const model = parsed.model;
    set((st) => ({
      xmlParseError: null,
      lastSyncSource: 'xml',
      dataModules: st.dataModules.map((m) =>
        m.id === dm.id
          ? {
              ...m,
              dmCode: formatDmc(model.dmCode),
              dmCodeParts: model.dmCode,
              dmType: model.dmType,
              techName: model.techName,
              infoName: model.infoName,
              issueNumber: model.issueInfo.issueNumber,
              inWork: model.issueInfo.inWork,
              xmlContent: xml,
              documentModel: model,
              validationStatus: valRes.overallStatus,
              validationResult: valRes,
              reviewStatus: nextReviewStatus,
              approvalRecords: nextApprovals,
              updatedAt: now,
            }
          : m
      ),
      auditLogs: wasApproved
        ? [
            {
              id: `aud-${Date.now()}`,
              timestamp: now,
              actorEmail,
              action: 'APPROVAL_INVALIDATED',
              target: dm.dmCode,
              details: 'Previous approval invalidated due to XML modification.',
            },
            ...st.auditLogs,
          ]
        : st.auditLogs,
    }));
  },

  updateModelFromVisual: (model, actorEmail = 'author@studio.local') => {
    const s = get();
    const dm = s.dataModules.find((m) => m.id === s.activeModuleId);
    if (!dm) return;

    const xml = serializeS1000dXml(model);
    const valRes = validateS1000dDocument({ xmlContent: xml, resources: s.resources });
    const now = new Date().toISOString();

    const wasApproved = dm.reviewStatus === 'approved';
    const nextReviewStatus = wasApproved ? 'invalidated' : dm.reviewStatus;
    const nextApprovals = wasApproved
      ? dm.approvalRecords.map((a) => ({
          ...a,
          invalidated: true,
          invalidationReason: 'Visual document edited after approval',
        }))
      : dm.approvalRecords;

    set((st) => ({
      xmlParseError: null,
      lastSyncSource: 'visual',
      dataModules: st.dataModules.map((m) =>
        m.id === dm.id
          ? {
              ...m,
              dmCode: formatDmc(model.dmCode),
              dmCodeParts: model.dmCode,
              dmType: model.dmType,
              techName: model.techName,
              infoName: model.infoName,
              issueNumber: model.issueInfo.issueNumber,
              inWork: model.issueInfo.inWork,
              xmlContent: xml,
              documentModel: model,
              validationStatus: valRes.overallStatus,
              validationResult: valRes,
              reviewStatus: nextReviewStatus,
              approvalRecords: nextApprovals,
              updatedAt: now,
            }
          : m
      ),
      auditLogs: wasApproved
        ? [
            {
              id: `aud-${Date.now()}`,
              timestamp: now,
              actorEmail,
              action: 'APPROVAL_INVALIDATED',
              target: dm.dmCode,
              details: 'Previous approval invalidated due to visual editor modification.',
            },
            ...st.auditLogs,
          ]
        : st.auditLogs,
    }));
  },

  saveVersionSnapshot: (summary, actorEmail = 'author@studio.local') => {
    const s = get();
    const dm = s.dataModules.find((m) => m.id === s.activeModuleId);
    if (!dm) return;

    const nextVer = dm.currentVersionNumber + 1;
    const now = new Date().toISOString();

    set((st) => ({
      dataModules: st.dataModules.map((m) =>
        m.id === dm.id
          ? {
              ...m,
              currentVersionNumber: nextVer,
              versions: [
                {
                  id: `ver-${Date.now()}`,
                  versionNumber: nextVer,
                  authorEmail: actorEmail,
                  changeSummary: summary || `Saved revision v${nextVer}`,
                  xmlContent: dm.xmlContent,
                  validationState: dm.validationStatus,
                  reviewState: dm.reviewStatus,
                  isApprovedSnapshot: false,
                  createdAt: now,
                },
                ...m.versions,
              ],
            }
          : m
      ),
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          timestamp: now,
          actorEmail,
          action: 'VERSION_SAVED',
          target: `${dm.dmCode} v${nextVer}`,
          details: summary || `Saved revision v${nextVer}`,
        },
        ...st.auditLogs,
      ],
    }));
  },

  restoreVersion: (versionNumber, actorEmail = 'author@studio.local') => {
    const s = get();
    const dm = s.dataModules.find((m) => m.id === s.activeModuleId);
    if (!dm) return;
    const targetVer = dm.versions.find((v) => v.versionNumber === versionNumber);
    if (!targetVer) return;

    const parsed = parseS1000dXml(targetVer.xmlContent);
    const valRes = validateS1000dDocument({ xmlContent: targetVer.xmlContent, resources: s.resources });
    const nextVer = dm.currentVersionNumber + 1;
    const now = new Date().toISOString();

    set((st) => ({
      xmlParseError: parsed.ok ? null : parsed.error || null,
      dataModules: st.dataModules.map((m) =>
        m.id === dm.id
          ? {
              ...m,
              dmCode: parsed.ok && parsed.model ? formatDmc(parsed.model.dmCode) : m.dmCode,
              techName: parsed.ok && parsed.model ? parsed.model.techName : m.techName,
              infoName: parsed.ok && parsed.model ? parsed.model.infoName : m.infoName,
              xmlContent: targetVer.xmlContent,
              documentModel: parsed.ok && parsed.model ? parsed.model : m.documentModel,
              validationStatus: valRes.overallStatus,
              validationResult: valRes,
              reviewStatus: m.reviewStatus === 'approved' ? 'invalidated' : m.reviewStatus,
              currentVersionNumber: nextVer,
              versions: [
                {
                  id: `ver-${Date.now()}`,
                  versionNumber: nextVer,
                  authorEmail: actorEmail,
                  changeSummary: `Restored content from v${versionNumber}`,
                  xmlContent: targetVer.xmlContent,
                  validationState: valRes.overallStatus,
                  reviewState: m.reviewStatus === 'approved' ? 'invalidated' : m.reviewStatus,
                  isApprovedSnapshot: false,
                  createdAt: now,
                },
                ...m.versions,
              ],
              updatedAt: now,
            }
          : m
      ),
      auditLogs: [
        {
          id: `aud-${Date.now()}`,
          timestamp: now,
          actorEmail,
          action: 'VERSION_RESTORED',
          target: dm.dmCode,
          details: `Restored v${versionNumber} as new v${nextVer} while preserving history.`,
        },
        ...st.auditLogs,
      ],
    }));
  },

  runValidationForModule: (dmId) => {
    const s = get();
    const dm = s.dataModules.find((m) => m.id === dmId);
    if (!dm) return;
    const doc = s.sourceDocuments.find((d) => d.id === dm.sourceDocumentId);
    const valRes = validateS1000dDocument({
      xmlContent: dm.xmlContent,
      resources: s.resources,
      classifications: doc?.classifications || [],
    });
    set((st) => ({
      dataModules: st.dataModules.map((m) =>
        m.id === dmId ? { ...m, validationStatus: valRes.overallStatus, validationResult: valRes } : m
      ),
    }));
  },

  revalidateAllModules: () => {
    const s = get();
    set({
      dataModules: s.dataModules.map((dm) => {
        const doc = s.sourceDocuments.find((d) => d.id === dm.sourceDocumentId);
        const valRes = validateS1000dDocument({
          xmlContent: dm.xmlContent,
          resources: s.resources,
          classifications: doc?.classifications || [],
        });
        return { ...dm, validationStatus: valRes.overallStatus, validationResult: valRes };
      }),
    });
  },

  updateReviewStage: (dmId, stage, status, actorEmail = 'reviewer@studio.local') => {
    const now = new Date().toISOString();
    set((st) => {
      const targetDmc = st.dataModules.find((m) => m.id === dmId)?.dmCode || dmId;
      return {
        dataModules: st.dataModules.map((m) =>
          m.id === dmId
            ? {
                ...m,
                reviewStages: { ...m.reviewStages, [stage]: status },
                reviewStatus: m.reviewStatus === 'draft' ? 'in_review' : m.reviewStatus,
                updatedAt: now,
              }
            : m
        ),
        auditLogs: [
          {
            id: `aud-${Date.now()}`,
            timestamp: now,
            actorEmail,
            action: 'REVIEW_STAGE_UPDATED',
            target: targetDmc,
            details: `Stage ${stage} marked ${status}.`,
          },
          ...st.auditLogs,
        ],
      };
    });
  },

  addReviewComment: (dmId, stage, comment, xmlElementId, actorEmail = 'reviewer@studio.local') => {
    const now = new Date().toISOString();
    set((st) => ({
      dataModules: st.dataModules.map((m) =>
        m.id === dmId
          ? {
              ...m,
              reviewComments: [
                {
                  id: `rc-${Date.now()}`,
                  authorEmail: actorEmail,
                  stage,
                  xmlElementId,
                  comment,
                  resolved: false,
                  createdAt: now,
                },
                ...m.reviewComments,
              ],
            }
          : m
      ),
    }));
  },

  toggleCommentResolved: (dmId, commentId) => {
    set((st) => ({
      dataModules: st.dataModules.map((m) =>
        m.id === dmId
          ? {
              ...m,
              reviewComments: m.reviewComments.map((c) => (c.id === commentId ? { ...c, resolved: !c.resolved } : c)),
            }
          : m
      ),
    }));
  },

  submitApproval: (dmId, decision, notes, actorEmail = 'reviewer@studio.local') => {
    const now = new Date().toISOString();
    set((st) => {
      const targetDmc = st.dataModules.find((m) => m.id === dmId)?.dmCode || dmId;
      return {
        dataModules: st.dataModules.map((m) => {
          if (m.id !== dmId) return m;
          const nextStatus = decision === 'approved' ? 'approved' : 'changes_requested';
          const updatedVersions =
            decision === 'approved'
              ? m.versions.map((v) =>
                  v.versionNumber === m.currentVersionNumber
                    ? { ...v, isApprovedSnapshot: true, reviewState: 'approved' as const }
                    : v
                )
              : m.versions;
          return {
            ...m,
            reviewStatus: nextStatus,
            reviewStages:
              decision === 'approved'
                ? { ...m.reviewStages, final_approval: 'accepted' }
                : { ...m.reviewStages, final_approval: 'rejected' },
            versions: updatedVersions,
            approvalRecords: [
              {
                id: `app-${Date.now()}`,
                versionNumber: m.currentVersionNumber,
                reviewerEmail: actorEmail,
                decision,
                notes,
                invalidated: false,
                createdAt: now,
              },
              ...m.approvalRecords,
            ],
            updatedAt: now,
          };
        }),
        auditLogs: [
          {
            id: `aud-${Date.now()}`,
            timestamp: now,
            actorEmail,
            action: `APPROVAL_${decision.toUpperCase()}`,
            target: targetDmc,
            details: notes || `Reviewer decision: ${decision}`,
          },
          ...st.auditLogs,
        ],
      };
    });
  },

  loadOfficialSchemaFile: (filename, content) => {
    set((s) => ({
      resources: {
        ...s.resources,
        officialSchemas: { ...s.resources.officialSchemas, [filename]: content },
      },
      projects: s.projects.map((p) =>
        p.id === s.activeProjectId ? { ...p, officialSchemasLoaded: true } : p
      ),
    }));
    get().revalidateAllModules();
  },

  loadOfficialBrexFile: (filename, xmlContent) => {
    set((s) => ({
      resources: {
        ...s.resources,
        officialBrexName: filename,
        officialBrexXml: xmlContent,
      },
      projects: s.projects.map((p) =>
        p.id === s.activeProjectId ? { ...p, officialBrexLoaded: true } : p
      ),
    }));
    get().revalidateAllModules();
  },

  loadProjectBrexFile: (xmlContent) => {
    set((s) => ({
      resources: {
        ...s.resources,
        projectBrexXml: xmlContent,
      },
    }));
    get().revalidateAllModules();
  },

  setApprovedStylesheet: (name) => {
    set((s) => ({
      resources: { ...s.resources, approvedStylesheetName: name },
      projects: s.projects.map((p) =>
        p.id === s.activeProjectId ? { ...p, approvedStylesheetName: name } : p
      ),
    }));
  },

  clearValidationResources: () => {
    set((s) => ({
      resources: DEFAULT_EMPTY_RESOURCES,
      projects: s.projects.map((p) =>
        p.id === s.activeProjectId
          ? { ...p, officialSchemasLoaded: false, officialBrexLoaded: false, approvedStylesheetName: null }
          : p
      ),
    }));
    get().revalidateAllModules();
  },

  setCloudSyncData: (projects, docs, dms) => {
    set({
      projects,
      activeProjectId: projects[0]?.id || '',
      sourceDocuments: docs,
      activeDocumentId: docs[0]?.id || '',
      dataModules: dms,
      activeModuleId: dms[0]?.id || '',
      cloudSynced: true,
    });
  },
}));
