import { useState } from 'react';
import { ChevronDown, ChevronUp, Play, RefreshCw } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import { ValidationStateLabel } from './StatusBadge';

export function ValidationCenterView() {
  const activeProjectId = useStudioStore((s) => s.activeProjectId);
  const dataModules = useStudioStore((s) => s.dataModules);
  const activeModuleId = useStudioStore((s) => s.activeModuleId);
  const setActiveModuleId = useStudioStore((s) => s.setActiveModuleId);
  const revalidateAllModules = useStudioStore((s) => s.revalidateAllModules);
  const runValidationForModule = useStudioStore((s) => s.runValidationForModule);
  const setActiveNav = useStudioStore((s) => s.setActiveNav);
  const requestJumpToLine = useStudioStore((s) => s.requestJumpToLine);
  const resources = useStudioStore((s) => s.resources);

  const modules = dataModules.filter((m) => m.projectId === activeProjectId);
  const activeModule = modules.find((m) => m.id === activeModuleId) || modules[0];

  const totalCount = modules.length;
  const passedCount = modules.filter((m) => m.validationStatus === 'PASS').length;
  const failedCount = modules.filter((m) => m.validationStatus === 'FAIL').length;
  const pendingCount = modules.filter((m) => m.validationStatus === 'PENDING').length;
  const [detailMinimized, setDetailMinimized] = useState(false);

  const val = activeModule?.validationResult;

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold text-slate-900 dark:text-slate-100">
            Validation Center (S1000D Issue 4.2 &amp; BREX)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            5-layer strict verification: Well-Formedness, Issue 4.2 XSD, Generic BREX XPath Rules, Referential Integrity, and Completeness.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => revalidateAllModules()}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Validate All Modules</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveNav('settings')}
            className="h-9 px-3.5 rounded-md bg-blue-700 hover:bg-blue-800 text-xs font-medium text-white whitespace-nowrap"
          >
            Configure Official XSD / BREX
          </button>
        </div>
      </div>

      {/* Aggregate Counts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500">Total Modules</div>
          <div className="text-2xl font-display font-bold tabular-nums mt-1">{totalCount}</div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500">Passed</div>
          <div className="text-2xl font-display font-bold tabular-nums mt-1 text-emerald-700 dark:text-emerald-400">
            {passedCount}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500">Failed</div>
          <div className="text-2xl font-display font-bold tabular-nums mt-1 text-red-700 dark:text-red-400">
            {failedCount}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="text-xs text-slate-500">Validation Pending</div>
          <div className="text-2xl font-display font-bold tabular-nums mt-1 text-amber-700 dark:text-amber-400">
            {pendingCount}
          </div>
        </div>
      </div>

      {/* Resource Status Banner */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div>
          <span className="font-semibold">Official Issue 4.2 Resources: </span>
          <span>
            XSD Schemas ({Object.keys(resources.officialSchemas).length} loaded) · Generic BREX (
            {resources.officialBrexName || 'Not Loaded'})
          </span>
        </div>
        <span className="text-slate-500">
          Compliance is reported as PENDING whenever official schemas or BREX rules are absent.
        </span>
      </div>

      {/* Module Selector & Layer Breakdown */}
      {activeModule && (
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <select
                aria-label="Select data module for validation"
                value={activeModule.id}
                onChange={(e) => setActiveModuleId(e.target.value)}
                className="h-8 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs font-mono"
              >
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.dmCode} — {m.techName}
                  </option>
                ))}
              </select>
              <ValidationStateLabel status={activeModule.validationStatus} />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => runValidationForModule(activeModule.id)}
                className="h-8 px-3 inline-flex items-center gap-1.5 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Play className="w-3.5 h-3.5" /> Re-run Validation
              </button>
              <button
                type="button"
                onClick={() => setDetailMinimized((v) => !v)}
                aria-expanded={!detailMinimized}
                aria-label={detailMinimized ? 'Expand validation findings panel' : 'Minimize validation findings panel'}
                className="h-8 w-8 inline-flex items-center justify-center rounded border border-slate-300 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {detailMinimized ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {!detailMinimized && (
            <>

          {val && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              {(
                [
                  ['Well-Formedness', val.layers.wellFormedness],
                  ['Official XSD Schema', val.layers.schema],
                  ['BREX Rules', val.layers.brex],
                  ['References / ICN', val.layers.reference],
                  ['Completeness', val.layers.completeness],
                ] as const
              ).map(([label, status]) => (
                <div key={label} className="p-3 rounded border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="text-slate-500">{label}</div>
                  <ValidationStateLabel status={status} />
                </div>
              ))}
            </div>
          )}

          {/* Findings Table */}
          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
                  <th className="py-2 px-3">Code</th>
                  <th className="py-2 px-3">Severity</th>
                  <th className="py-2 px-3">Layer</th>
                  <th className="py-2 px-3">Finding &amp; Suggested Correction</th>
                  <th className="py-2 px-3">Rule</th>
                  <th className="py-2 px-3">XML Location</th>
                </tr>
              </thead>
              <tbody>
                {(val?.findings || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-500">
                      Zero findings detected across all configured gates.
                    </td>
                  </tr>
                ) : (
                  (val?.findings || []).map((f) => (
                    <tr key={f.id} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className="py-2.5 px-3 font-mono font-semibold align-top">{f.errorCode}</td>
                      <td className="py-2.5 px-3 font-mono uppercase align-top">{f.severity}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-500 align-top">{f.layer}</td>
                      <td className="py-2.5 px-3 align-top max-w-lg">
                        <div className="text-slate-900 dark:text-slate-100">{f.description}</div>
                        {f.suggestedCorrection && (
                          <div className="text-slate-500 mt-0.5">Suggested: {f.suggestedCorrection}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 align-top">
                        {f.ruleReference || '—'}
                      </td>
                      <td className="py-2.5 px-3 align-top whitespace-nowrap">
                        {f.xmlLineNumber ? (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveNav('xml-editor');
                              requestJumpToLine(f.xmlLineNumber!);
                            }}
                            className="font-mono text-blue-700 dark:text-blue-400 hover:underline"
                          >
                            Line {f.xmlLineNumber} →
                          </button>
                        ) : (
                          <span className="font-mono text-slate-400">{f.xmlElementPath || '—'}</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
