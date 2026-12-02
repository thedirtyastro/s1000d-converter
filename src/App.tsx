import { useEffect } from 'react';
import { AuthoringWorkspace } from './components/AuthoringWorkspace';
import { ConversionWorkspaceView } from './components/ConversionWorkspaceView';
import { DashboardView } from './components/DashboardView';
import { HumanReviewView } from './components/HumanReviewView';
import { LibraryView } from './components/LibraryView';
import { PdfImportView } from './components/PdfImportView';
import { ProjectsView } from './components/ProjectsView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { ShortcutsModal } from './components/ShortcutsModal';
import { Sidebar } from './components/Sidebar';
import { TopToolbar } from './components/TopToolbar';
import { ValidationCenterView } from './components/ValidationCenterView';
import { VersionHistoryView } from './components/VersionHistoryView';
import { XmlImportModal } from './components/XmlImportModal';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { parseS1000dXml } from './s1000d/xmlEngine';
import { validateS1000dDocument } from './s1000d/validator';
import { DEFAULT_EMPTY_RESOURCES } from './s1000d/sampleData';
import type { DataModuleRecord, ProjectConfig } from './s1000d/types';
import { useStudioStore } from './store/useStudioStore';

function StudioShell() {
  const { idToken } = useAuth();
  const activeNav = useStudioStore((s) => s.activeNav);
  const setCloudSyncData = useStudioStore((s) => s.setCloudSyncData);
  const cloudSynced = useStudioStore((s) => s.cloudSynced);

  // Global keyboard shortcuts for sidebar, panel minimize, tabs, and fullscreen XML / Visual Document
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const st = useStudioStore.getState();

      if (e.key === 'Escape') {
        if (st.xmlImportModalOpen) {
          e.preventDefault();
          st.setXmlImportModalOpen(false);
          return;
        }
        if (st.shortcutsModalOpen) {
          e.preventDefault();
          st.setShortcutsModalOpen(false);
          return;
        }
        if (st.fullscreenPanel !== 'none') {
          e.preventDefault();
          st.setFullscreenPanel('none');
          return;
        }
      }

      const mod = e.ctrlKey || e.metaKey;

      // Ctrl/Cmd + O -> Open / Import S1000D XML Files
      if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        e.stopPropagation();
        st.toggleXmlImportModal();
        return;
      }

      // Ctrl/Cmd + B -> Minimize / Expand Sidebar
      if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        e.stopPropagation();
        st.toggleSidebarMinimized();
        return;
      }

      // Ctrl/Cmd + J -> Minimize / Expand Bottom Inspector Panel
      if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        e.stopPropagation();
        st.toggleBottomInspector();
        return;
      }

      // Alt + Shift + 1..5 -> Switch & Expand Bottom Inspector Tabs
      if (e.altKey && e.shiftKey && !mod) {
        const tabByCode: Record<string, Parameters<typeof st.setInspectorTab>[0]> = {
          Digit1: 'validation',
          Digit2: 'tree',
          Digit3: 'traceability',
          Digit4: 'comments',
          Digit5: 'metadata',
        };
        const tab = tabByCode[e.code];
        if (tab) {
          e.preventDefault();
          e.stopPropagation();
          if (st.activeNav !== 'xml-editor' && st.activeNav !== 'visual-editor' && st.activeNav !== 'pdf-preview') {
            st.setActiveNav('xml-editor');
          }
          st.setInspectorTab(tab);
          return;
        }
      }

      // Alt + Key shortcuts (panels & fullscreen editors)
      if (e.altKey && !e.shiftKey && !mod) {
        const key = e.key.toLowerCase();
        if (key === '1' || e.code === 'Digit1') {
          e.preventDefault();
          e.stopPropagation();
          st.toggleLeftPanelMinimized();
          return;
        }
        if (key === '2' || e.code === 'Digit2') {
          e.preventDefault();
          e.stopPropagation();
          st.toggleRightPanelMinimized();
          return;
        }
        if (key === 'x') {
          e.preventDefault();
          e.stopPropagation();
          if (st.activeNav !== 'xml-editor' && st.activeNav !== 'pdf-preview') {
            st.setActiveNav('xml-editor');
          }
          st.toggleFullscreenPanel('xml');
          return;
        }
        if (key === 'v') {
          e.preventDefault();
          e.stopPropagation();
          if (st.activeNav !== 'xml-editor' && st.activeNav !== 'visual-editor') {
            st.setActiveNav('visual-editor');
          }
          st.toggleFullscreenPanel('visual');
          return;
        }
        if (key === 'p') {
          e.preventDefault();
          e.stopPropagation();
          if (st.activeNav !== 'pdf-preview' && st.activeNav !== 'visual-editor') {
            st.setActiveNav('pdf-preview');
          }
          st.toggleFullscreenPanel('pdf');
          return;
        }
        if (key === 'w') {
          e.preventDefault();
          e.stopPropagation();
          if (st.activeNav !== 'xml-editor' && st.activeNav !== 'visual-editor' && st.activeNav !== 'pdf-preview') {
            st.setActiveNav('xml-editor');
          }
          st.toggleFullscreenPanel('workspace');
          return;
        }
        if (key === 'r') {
          e.preventDefault();
          e.stopPropagation();
          st.restoreAllPanels();
          return;
        }
        if (key === '/' || key === '?') {
          e.preventDefault();
          e.stopPropagation();
          st.toggleShortcutsModal();
          return;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, []);

  // When authenticated with Firebase Google Sign-In, hydrate from Cloud SQL PostgreSQL
  useEffect(() => {
    if (!idToken || cloudSynced) return;
    let cancelled = false;
    (async () => {
      try {
        const headers = { Authorization: `Bearer ${idToken}` };
        await fetch('/api/projects/bootstrap-seed', { method: 'POST', headers });
        const projRes = await fetch('/api/projects', { headers });
        if (!projRes.ok || cancelled) return;
        const projRows = (await projRes.json()) as Array<Record<string, unknown>>;
        if (!Array.isArray(projRows) || projRows.length === 0) return;

        const firstId = String(projRows[0].id);
        const detailRes = await fetch(`/api/projects/${firstId}`, { headers });
        if (!detailRes.ok || cancelled) return;
        const detail = await detailRes.json();

        const mappedProjects: ProjectConfig[] = projRows.map((p) => ({
          id: String(p.id),
          name: String(p.name),
          description: String(p.description || ''),
          s1000dIssue: String(p.s1000dIssue || '4.2'),
          modelIdentCode: String(p.modelIdentCode || ''),
          systemDiffCode: String(p.systemDiffCode || ''),
          systemCode: String(p.systemCode || ''),
          snsConfig: (p.snsConfig as Record<string, string>) || {},
          responsiblePartnerCode: String(p.responsiblePartnerCode || ''),
          responsiblePartnerName: String(p.responsiblePartnerName || ''),
          originatorCode: String(p.originatorCode || ''),
          originatorName: String(p.originatorName || ''),
          languageIsoCode: String(p.languageIsoCode || 'en'),
          countryIsoCode: String(p.countryIsoCode || 'US'),
          securityClassification: String(p.securityClassification || '01'),
          applicableDmTypes: (p.applicableDmTypes as ProjectConfig['applicableDmTypes']) || ['descriptive', 'procedural'],
          officialSchemasLoaded: Boolean(detail.configuration?.officialSchemasLoaded),
          officialBrexLoaded: Boolean(detail.configuration?.officialBrexLoaded),
          brexDmCode: '',
          approvedStylesheetName: detail.configuration?.approvedStylesheetName || null,
        }));

        const mappedDms: DataModuleRecord[] = ((detail.dataModules || []) as Array<Record<string, unknown>>).map((dm) => {
          const xml = String(dm.xmlContent || '');
          const parsed = parseS1000dXml(xml);
          const valRes = validateS1000dDocument({ xmlContent: xml, resources: DEFAULT_EMPTY_RESOURCES });
          return {
            id: String(dm.id),
            projectId: String(dm.projectId),
            sourceDocumentId: dm.sourceDocumentId ? String(dm.sourceDocumentId) : null,
            dmCode: String(dm.dmCode),
            dmCodeParts: dm.dmCodeParts as DataModuleRecord['dmCodeParts'],
            dmType: dm.dmType as DataModuleRecord['dmType'],
            techName: String(dm.techName),
            infoName: String(dm.infoName),
            issueNumber: String(dm.issueNumber || '001'),
            inWork: String(dm.inWork || '00'),
            validationStatus: valRes.overallStatus,
            reviewStatus: (dm.reviewStatus as DataModuleRecord['reviewStatus']) || 'draft',
            currentVersionNumber: Number(dm.currentVersionNumber || 1),
            xmlContent: xml,
            documentModel: parsed.model!,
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
            updatedAt: String(dm.updatedAt || new Date().toISOString()),
          };
        });

        if (!cancelled && mappedProjects.length > 0 && mappedDms.length > 0) {
          setCloudSyncData(mappedProjects, useStudioStore.getState().sourceDocuments, mappedDms);
        }
      } catch (err) {
        console.error('Cloud SQL hydration skipped:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [idToken, cloudSynced, setCloudSyncData]);

  const isAuthoringView =
    activeNav === 'xml-editor' || activeNav === 'visual-editor' || activeNav === 'pdf-preview';

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 h-full">
        <TopToolbar />
        <main className={`flex-1 min-h-0 ${isAuthoringView ? 'overflow-hidden' : 'overflow-y-auto'}`}>
          {activeNav === 'dashboard' && <DashboardView />}
          {activeNav === 'projects' && <ProjectsView />}
          {activeNav === 'pdf-import' && <PdfImportView />}
          {activeNav === 'conversion' && <ConversionWorkspaceView />}
          {isAuthoringView && <AuthoringWorkspace />}
          {activeNav === 'validation' && <ValidationCenterView />}
          {activeNav === 'review' && <HumanReviewView />}
          {activeNav === 'library' && <LibraryView />}
          {activeNav === 'versions' && <VersionHistoryView />}
          {activeNav === 'reports' && <ReportsView />}
          {activeNav === 'settings' && <SettingsView />}
        </main>
      </div>
      <ShortcutsModal />
      <XmlImportModal />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <StudioShell />
    </AuthProvider>
  );
}
