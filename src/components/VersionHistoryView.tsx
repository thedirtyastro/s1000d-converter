import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { computeXmlDiff } from '../s1000d/xmlDiff';
import { useStudioStore } from '../store/useStudioStore';
import { ReviewStateLabel, ValidationStateLabel } from './StatusBadge';

export function VersionHistoryView() {
  const { user } = useAuth();
  const activeProjectId = useStudioStore((s) => s.activeProjectId);
  const dataModules = useStudioStore((s) => s.dataModules);
  const activeModuleId = useStudioStore((s) => s.activeModuleId);
  const setActiveModuleId = useStudioStore((s) => s.setActiveModuleId);
  const restoreVersion = useStudioStore((s) => s.restoreVersion);
  const saveVersionSnapshot = useStudioStore((s) => s.saveVersionSnapshot);

  const modules = dataModules.filter((m) => m.projectId === activeProjectId);
  const activeModule = modules.find((m) => m.id === activeModuleId) || modules[0];

  const [baseVerNum, setBaseVerNum] = useState<number | null>(null);
  const [targetVerNum, setTargetVerNum] = useState<number | null>(null);

  if (!activeModule) {
    return <div className="p-8 text-center text-sm text-slate-500">No data module selected.</div>;
  }

  const versions = activeModule.versions;
  const newestVer = versions[0];
  const oldestVer = versions[versions.length - 1];
  const leftVer = versions.find((v) => v.versionNumber === baseVerNum) || oldestVer;
  const rightVer = versions.find((v) => v.versionNumber === targetVerNum) || newestVer;

  const diffResult = computeXmlDiff(leftVer?.xmlContent || '', rightVer?.xmlContent || activeModule.xmlContent);

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold text-slate-900 dark:text-slate-100">
            Version History &amp; XML Comparison
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Immutable revision snapshots with line-level XML diffing and safe restoration without overwriting approved versions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={activeModule.id}
            onChange={(e) => setActiveModuleId(e.target.value)}
            className="h-9 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-xs font-mono"
          >
            {modules.map((m) => (
              <option key={m.id} value={m.id}>
                {m.dmCode}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => saveVersionSnapshot('Manual snapshot from Version History', user?.email || 'author@studio.local')}
            className="h-9 px-3.5 rounded bg-blue-700 hover:bg-blue-800 text-xs font-medium text-white whitespace-nowrap"
          >
            Commit Current Snapshot
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Version Timeline */}
        <div className="space-y-2.5">
          <h2 className="text-xs font-semibold text-slate-500 uppercase">Revisions ({versions.length})</h2>
          {versions.map((v) => (
            <div
              key={v.id}
              className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold">
                  v{v.versionNumber} {v.isApprovedSnapshot ? '· APPROVED SNAPSHOT' : ''}
                </span>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {v.createdAt.slice(0, 16).replace('T', ' ')}
                </span>
              </div>
              <div className="text-xs text-slate-700 dark:text-slate-300">{v.changeSummary}</div>
              <div className="flex items-center gap-2">
                <ValidationStateLabel status={v.validationState} />
                <ReviewStateLabel status={v.reviewState} />
              </div>
              <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500">
                <span>{v.authorEmail}</span>
                <button
                  type="button"
                  onClick={() => restoreVersion(v.versionNumber, user?.email || 'author@studio.local')}
                  className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 hover:underline font-medium"
                >
                  <RotateCcw className="w-3 h-3" /> Restore as New Version
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* XML Diff Viewer */}
        <div className="lg:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <span>Compare</span>
              <select
                aria-label="Base version"
                value={leftVer?.versionNumber || ''}
                onChange={(e) => setBaseVerNum(Number(e.target.value))}
                className="h-7 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.versionNumber}>
                    v{v.versionNumber}
                  </option>
                ))}
              </select>
              <span>→</span>
              <select
                aria-label="Target version"
                value={rightVer?.versionNumber || ''}
                onChange={(e) => setTargetVerNum(Number(e.target.value))}
                className="h-7 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              >
                {versions.map((v) => (
                  <option key={v.id} value={v.versionNumber}>
                    v{v.versionNumber}
                  </option>
                ))}
              </select>
            </div>
            <div className="font-mono text-xs tabular-nums">
              <span className="text-emerald-700 dark:text-emerald-400 mr-3">+{diffResult.addedLines} added</span>
              <span className="text-red-700 dark:text-red-400">-{diffResult.removedLines} removed</span>
            </div>
          </div>

          <div className="max-h-[480px] overflow-auto rounded border border-slate-200 dark:border-slate-800 font-mono text-[11px] bg-slate-50 dark:bg-slate-950">
            {diffResult.hunks.map((h, idx) => (
              <pre
                key={idx}
                className={`px-3 py-0.5 whitespace-pre-wrap ${
                  h.type === 'added'
                    ? 'bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : h.type === 'removed'
                      ? 'bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-300'
                      : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {h.value
                  .split('\n')
                  .filter((l, li, arr) => !(li === arr.length - 1 && l === ''))
                  .map((line) => `${h.type === 'added' ? '+ ' : h.type === 'removed' ? '- ' : '  '}${line}`)
                  .join('\n')}
              </pre>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
