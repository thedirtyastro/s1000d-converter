import { useState } from 'react';
import { FolderOpen, Search } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';
import { ReviewStateLabel, ValidationStateLabel } from './StatusBadge';

export function LibraryView() {
  const activeProjectId = useStudioStore((s) => s.activeProjectId);
  const dataModules = useStudioStore((s) => s.dataModules);
  const setActiveModuleId = useStudioStore((s) => s.setActiveModuleId);
  const setActiveNav = useStudioStore((s) => s.setActiveNav);
  const setXmlImportModalOpen = useStudioStore((s) => s.setXmlImportModalOpen);

  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');

  const modules = dataModules
    .filter((m) => m.projectId === activeProjectId)
    .filter((m) => (typeFilter === 'all' ? true : m.dmType === typeFilter))
    .filter(
      (m) =>
        !query.trim() ||
        m.dmCode.toLowerCase().includes(query.toLowerCase()) ||
        m.techName.toLowerCase().includes(query.toLowerCase()) ||
        m.infoName.toLowerCase().includes(query.toLowerCase())
    );

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold text-slate-900 dark:text-slate-100">
            Data Module Library (CSDB)
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Searchable repository of all S1000D Issue 4.2 data modules in the active publication project.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search DMC or title..."
              className="h-8 pl-8 pr-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          >
            <option value="all">All DM Types</option>
            <option value="descriptive">Descriptive</option>
            <option value="procedural">Procedural</option>
            <option value="fault">Fault Isolation</option>
            <option value="ipd">IPD</option>
          </select>
          <button
            type="button"
            onClick={() => setXmlImportModalOpen(true)}
            className="h-8 px-3 inline-flex items-center gap-1.5 rounded bg-blue-700 hover:bg-blue-800 text-xs font-medium text-white whitespace-nowrap"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>Import XML Files</span>
          </button>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
              <th className="py-2.5 px-4">DMC</th>
              <th className="py-2.5 px-4">Title</th>
              <th className="py-2.5 px-4">Schema Type</th>
              <th className="py-2.5 px-4">Version</th>
              <th className="py-2.5 px-4">Validation</th>
              <th className="py-2.5 px-4">Review</th>
              <th className="py-2.5 px-4 text-right">Open</th>
            </tr>
          </thead>
          <tbody>
            {modules.map((m) => (
              <tr key={m.id} className="border-b border-slate-100 dark:border-slate-800/60">
                <td className="py-2.5 px-4 font-mono">{m.dmCode}</td>
                <td className="py-2.5 px-4">
                  <div className="font-medium text-slate-900 dark:text-slate-100">{m.techName}</div>
                  <div className="text-slate-500">{m.infoName}</div>
                </td>
                <td className="py-2.5 px-4 capitalize">{m.dmType}</td>
                <td className="py-2.5 px-4 font-mono tabular-nums">
                  v{m.currentVersionNumber} ({m.issueNumber}-{m.inWork})
                </td>
                <td className="py-2.5 px-4">
                  <ValidationStateLabel status={m.validationStatus} />
                </td>
                <td className="py-2.5 px-4">
                  <ReviewStateLabel status={m.reviewStatus} />
                </td>
                <td className="py-2.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveModuleId(m.id);
                      setActiveNav('xml-editor');
                    }}
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    XML + Visual
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveModuleId(m.id);
                      setActiveNav('review');
                    }}
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Review
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
