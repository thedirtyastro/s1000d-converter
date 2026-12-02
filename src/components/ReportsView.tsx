import { useState } from 'react';
import { AlertTriangle, Archive, Download, FileCode, FileText } from 'lucide-react';
import { buildPublicationExportZip } from '../s1000d/exportArchive';
import { useStudioStore } from '../store/useStudioStore';

export function ReportsView() {
  const projects = useStudioStore((s) => s.projects);
  const activeProjectId = useStudioStore((s) => s.activeProjectId);
  const dataModules = useStudioStore((s) => s.dataModules);
  const activeModuleId = useStudioStore((s) => s.activeModuleId);
  const resources = useStudioStore((s) => s.resources);
  const auditLogs = useStudioStore((s) => s.auditLogs);

  const [exporting, setExporting] = useState(false);
  const [missingDeps, setMissingDeps] = useState<string[]>([]);

  const project = projects.find((p) => p.id === activeProjectId) || projects[0];
  const modules = dataModules.filter((m) => m.projectId === project?.id);
  const activeModule = modules.find((m) => m.id === activeModuleId) || modules[0];

  const downloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportSingleXml = () => {
    if (!activeModule) return;
    downloadBlob(
      new Blob([activeModule.xmlContent], { type: 'application/xml;charset=utf-8' }),
      `${activeModule.dmCode}_iss${activeModule.issueNumber}-${activeModule.inWork}.xml`
    );
  };

  const handleExportPdf = async () => {
    if (!activeModule) return;
    const res = await fetch('/api/engine/publish-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: activeModule.documentModel,
        approvedStylesheetName: resources.approvedStylesheetName,
      }),
    });
    if (res.ok) {
      const blob = await res.blob();
      downloadBlob(blob, `${activeModule.dmCode}_publication.pdf`);
    }
  };

  const handleExportValidationReport = () => {
    const payload = modules.map((m) => ({
      dmCode: m.dmCode,
      validationStatus: m.validationStatus,
      validationResult: m.validationResult,
    }));
    downloadBlob(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      `${project?.modelIdentCode || 'S1000D'}_validation_report.json`
    );
  };

  const handleExportReviewReport = () => {
    const payload = modules.map((m) => ({
      dmCode: m.dmCode,
      reviewStatus: m.reviewStatus,
      reviewStages: m.reviewStages,
      comments: m.reviewComments,
      approvals: m.approvalRecords,
    }));
    downloadBlob(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      `${project?.modelIdentCode || 'S1000D'}_review_report.json`
    );
  };

  const handleExportTraceability = () => {
    const payload = modules.map((m) => ({
      dmCode: m.dmCode,
      traceability: m.traceability,
    }));
    downloadBlob(
      new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }),
      `${project?.modelIdentCode || 'S1000D'}_traceability_report.json`
    );
  };

  const handleExportFullZip = async () => {
    if (!project) return;
    setExporting(true);
    try {
      const pkg = await buildPublicationExportZip({
        project,
        modules,
        resources,
        includePdfs: true,
      });
      setMissingDeps(pkg.missingDependencies);
      downloadBlob(new Blob([pkg.zipBytes.slice().buffer], { type: 'application/zip' }), pkg.filename);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-display font-bold text-slate-900 dark:text-slate-100">
          Publication Export System &amp; Reports
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Export validated S1000D Issue 4.2 XML modules, generated PDFs, validation/review/traceability reports, or a complete ZIP publication archive.
        </p>
      </div>

      {missingDeps.length > 0 && (
        <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 space-y-1 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4" />
            <span>Incomplete Publication Package Dependencies Reported</span>
          </div>
          <ul className="list-disc pl-5 space-y-0.5">
            {missingDeps.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => void handleExportFullZip()}
          disabled={exporting}
          className="p-5 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/30 hover:bg-blue-50 dark:hover:bg-blue-950/50 text-left space-y-2"
        >
          <Archive className="w-5 h-5 text-blue-700 dark:text-blue-400" />
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {exporting ? 'Building ZIP Archive...' : 'Complete Project ZIP Archive'}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Includes all XML data modules, generated PDFs, manifest, validation, review, and traceability reports.
          </p>
        </button>

        <button
          type="button"
          onClick={handleExportSingleXml}
          disabled={!activeModule}
          className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left space-y-2"
        >
          <FileCode className="w-5 h-5 text-slate-700 dark:text-slate-300" />
          <div className="text-sm font-semibold">Individual S1000D XML</div>
          <p className="text-xs text-slate-500">
            Download {activeModule?.dmCode || 'selected module'} XML source.
          </p>
        </button>

        <button
          type="button"
          onClick={() => void handleExportPdf()}
          disabled={!activeModule}
          className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left space-y-2"
        >
          <FileText className="w-5 h-5 text-slate-700 dark:text-slate-300" />
          <div className="text-sm font-semibold">Generated Publication PDF</div>
          <p className="text-xs text-slate-500">Download live rendered PDF for active module.</p>
        </button>

        <button
          type="button"
          onClick={handleExportValidationReport}
          className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left space-y-2"
        >
          <Download className="w-5 h-5 text-slate-700 dark:text-slate-300" />
          <div className="text-sm font-semibold">Validation Report (JSON)</div>
          <p className="text-xs text-slate-500">All 5 validation layers and findings across project modules.</p>
        </button>

        <button
          type="button"
          onClick={handleExportReviewReport}
          className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left space-y-2"
        >
          <Download className="w-5 h-5 text-slate-700 dark:text-slate-300" />
          <div className="text-sm font-semibold">Human Review &amp; Approval Report</div>
          <p className="text-xs text-slate-500">Stage statuses, reviewer comments, and approval sign-offs.</p>
        </button>

        <button
          type="button"
          onClick={handleExportTraceability}
          className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left space-y-2"
        >
          <Download className="w-5 h-5 text-slate-700 dark:text-slate-300" />
          <div className="text-sm font-semibold">Source-to-XML Traceability Report</div>
          <p className="text-xs text-slate-500">Page, bounding box, original text, and transformation rules.</p>
        </button>
      </div>

      {/* Audit Log */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-display font-semibold">System Audit Trail</h2>
        </div>
        <div className="overflow-x-auto max-h-72 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
                <th className="py-2 px-4">Timestamp</th>
                <th className="py-2 px-4">Actor</th>
                <th className="py-2 px-4">Action</th>
                <th className="py-2 px-4">Target</th>
                <th className="py-2 px-4">Details</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((log) => (
                <tr key={log.id} className="border-b border-slate-100 dark:border-slate-800/60">
                  <td className="py-2 px-4 font-mono tabular-nums text-slate-500">
                    {log.timestamp.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="py-2 px-4">{log.actorEmail}</td>
                  <td className="py-2 px-4 font-mono font-semibold">{log.action}</td>
                  <td className="py-2 px-4 font-mono">{log.target}</td>
                  <td className="py-2 px-4 text-slate-600 dark:text-slate-400">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
