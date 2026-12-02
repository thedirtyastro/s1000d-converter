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
import { Sidebar } from './components/Sidebar';
import { TopToolbar } from './components/TopToolbar';
import { ValidationCenterView } from './components/ValidationCenterView';
import { VersionHistoryView } from './components/VersionHistoryView';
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
