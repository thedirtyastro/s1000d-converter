import { AlertTriangle, ArrowRight, CheckCircle2, FileCheck2, FileText, FolderKanban, FolderOpen, Upload } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import { ReviewStateLabel, ValidationStateLabel } from './StatusBadge';

export function DashboardView() {
  const projects = useStudioStore((s) => s.projects);
  const activeProjectId = useStudioStore((s) => s.activeProjectId);
  const dataModules = useStudioStore((s) => s.dataModules);
  const sourceDocuments = useStudioStore((s) => s.sourceDocuments);
  const auditLogs = useStudioStore((s) => s.auditLogs);
  const setActiveNav = useStudioStore((s) => s.setActiveNav);
  const setActiveModuleId = useStudioStore((s) => s.setActiveModuleId);
  const setXmlImportModalOpen = useStudioStore((s) => s.setXmlImportModalOpen);

  const project = projects.find((p) => p.id === activeProjectId) || projects[0];
  const modules = dataModules.filter((m) => m.projectId === project?.id);
  const docs = sourceDocuments.filter((d) => d.projectId === project?.id);

  const passedCount = modules.filter((m) => m.validationStatus === 'PASS').length;
  const failedCount = modules.filter((m) => m.validationStatus === 'FAIL').length;
  const pendingCount = modules.filter((m) => m.validationStatus === 'PENDING').length;
  const approvedCount = modules.filter((m) => m.reviewStatus === 'approved').length;
  const needsReviewBlocks = docs.reduce(
    (acc, d) => acc + d.classifications.filter((c) => c.needsReview).length,
    0
  );

  const missingProjectConfig =
    !project?.modelIdentCode ||
    !project?.systemCode ||
    !project?.originatorCode ||
    !project?.responsiblePartnerCode;

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-slate-100">
            {project ? project.name : 'S1000D STUDIO'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            S1000D Issue {project?.s1000dIssue || '4.2'} · Model {project?.modelIdentCode || 'Unconfigured'} ·{' '}
            {project?.originatorName || 'Originator Unconfigured'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setActiveNav('pdf-import')}
            className="h-9 px-4 inline-flex items-center gap-2 rounded-md bg-blue-700 hover:bg-blue-800 text-xs font-medium text-white whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>Import Technical PDF</span>
          </button>
          <button
            type="button"
            onClick={() => setXmlImportModalOpen(true)}
            className="h-9 px-4 inline-flex items-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FolderOpen className="w-4 h-4" />
            <span>Import XML Files</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveNav('xml-editor')}
            className="h-9 px-4 inline-flex items-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <span>Open Authoring Workspace</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {missingProjectConfig && (
        <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <span>
              Required project DMC or organization identifiers (Model, System, Originator, Responsible Partner) are missing.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveNav('projects')}
            className="px-3 py-1.5 rounded border border-amber-400 text-xs font-medium text-amber-950 dark:text-amber-100 hover:bg-amber-100 dark:hover:bg-amber-900/50 whitespace-nowrap"
          >
            Configure Project
          </button>
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Data Modules</div>
          <div className="text-2xl font-display font-bold tabular-nums mt-1 text-slate-900 dark:text-slate-100">
            {modules.length}
          </div>
          <div className="text-xs text-slate-500 mt-1">{docs.length} source PDF(s)</div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Validation Passed</div>
          <div className="text-2xl font-display font-bold tabular-nums mt-1 text-emerald-700 dark:text-emerald-400">
            {passedCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">All 5 gates verified</div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Validation Pending</div>
          <div className="text-2xl font-display font-bold tabular-nums mt-1 text-amber-700 dark:text-amber-400">
            {pendingCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">Awaiting official XSD/BREX</div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Blocking Errors</div>
          <div className="text-2xl font-display font-bold tabular-nums mt-1 text-red-700 dark:text-red-400">
            {failedCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {needsReviewBlocks} block(s) need review
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Human Approved</div>
          <div className="text-2xl font-display font-bold tabular-nums mt-1 text-slate-900 dark:text-slate-100">
            {approvedCount}
          </div>
          <div className="text-xs text-slate-500 mt-1">Mandatory review sign-off</div>
        </div>
      </div>

      {/* Active Data Modules Table */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
            Project Data Modules
          </h2>
          <button
            type="button"
            onClick={() => setActiveNav('validation')}
            className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
          >
            Open Validation Center
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-500">
                <th className="py-2.5 px-4 font-medium">Data Module Code</th>
                <th className="py-2.5 px-4 font-medium">Title</th>
                <th className="py-2.5 px-4 font-medium">Type</th>
                <th className="py-2.5 px-4 font-medium">Issue</th>
                <th className="py-2.5 px-4 font-medium">Validation</th>
                <th className="py-2.5 px-4 font-medium">Review</th>
                <th className="py-2.5 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {modules.map((m) => (
                <tr
                  key={m.id}
                  className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <td className="py-2.5 px-4 font-mono text-slate-800 dark:text-slate-200">{m.dmCode}</td>
                  <td className="py-2.5 px-4">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{m.techName}</div>
                    <div className="text-slate-500">{m.infoName}</div>
                  </td>
                  <td className="py-2.5 px-4 capitalize text-slate-600 dark:text-slate-300">{m.dmType}</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums">
                    {m.issueNumber}-{m.inWork}
                  </td>
                  <td className="py-2.5 px-4">
                    <ValidationStateLabel status={m.validationStatus} />
                  </td>
                  <td className="py-2.5 px-4">
                    <ReviewStateLabel status={m.reviewStatus} />
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModuleId(m.id);
                        setActiveNav('xml-editor');
                      }}
                      className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium whitespace-nowrap"
                    >
                      Edit Workspace
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Workflow Shortcuts & Recent Audit Trail */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
            Publication Pipeline Quick Actions
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setActiveNav('projects')}
              className="p-3 rounded border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left flex items-start gap-2.5"
            >
              <FolderKanban className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-semibold">1. Configure DMC &amp; BREX</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Set model, SNS, and originator</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setActiveNav('conversion')}
              className="p-3 rounded border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left flex items-start gap-2.5"
            >
              <FileText className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-semibold">2. Classify &amp; Convert PDF</div>
                <div className="text-[11px] text-slate-500 mt-0.5">Review NEEDS REVIEW blocks</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setActiveNav('validation')}
              className="p-3 rounded border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left flex items-start gap-2.5"
            >
              <FileCheck2 className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-semibold">3. Run 5-Layer Validation</div>
                <div className="text-[11px] text-slate-500 mt-0.5">XSD, BREX, Refs &amp; Completeness</div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setActiveNav('review')}
              className="p-3 rounded border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left flex items-start gap-2.5"
            >
              <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-semibold">4. Human Review Sign-off</div>
                <div className="text-[11px] text-slate-500 mt-0.5">7-stage review &amp; export archive</div>
              </div>
            </button>
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <h2 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
            Recent Audit Trail
          </h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
            {auditLogs.slice(0, 6).map((log) => (
              <div key={log.id} className="py-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">{log.action}</span>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {log.timestamp.slice(0, 19).replace('T', ' ')}
                  </span>
                </div>
                <div className="text-slate-600 dark:text-slate-400 mt-0.5">
                  {log.target} — {log.details}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
