import {
  BookOpen,
  CheckSquare,
  Code2,
  FileCheck2,
  FileOutput,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  GitBranch,
  History,
  LayoutDashboard,
  Layers,
  Settings,
  Upload,
} from 'lucide-react';
import type { NavSection } from '../store/useStudioStore';
import { useStudioStore } from '../store/useStudioStore';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard; group: string }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Overview' },
  { id: 'projects', label: 'Projects', icon: FolderKanban, group: 'Overview' },
  { id: 'pdf-import', label: 'PDF Import', icon: Upload, group: 'Ingestion' },
  { id: 'conversion', label: 'Conversion Workspace', icon: Layers, group: 'Ingestion' },
  { id: 'xml-editor', label: 'XML Editor', icon: Code2, group: 'Authoring' },
  { id: 'visual-editor', label: 'Visual Document Editor', icon: FileText, group: 'Authoring' },
  { id: 'pdf-preview', label: 'PDF Preview', icon: BookOpen, group: 'Authoring' },
  { id: 'validation', label: 'Validation Center', icon: FileCheck2, group: 'Assurance' },
  { id: 'review', label: 'Human Review', icon: CheckSquare, group: 'Assurance' },
  { id: 'library', label: 'Data Module Library', icon: FileSpreadsheet, group: 'Repository' },
  { id: 'versions', label: 'Version History', icon: History, group: 'Repository' },
  { id: 'reports', label: 'Reports', icon: FileOutput, group: 'Repository' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'System' },
];

export function Sidebar() {
  const activeNav = useStudioStore((s) => s.activeNav);
  const setActiveNav = useStudioStore((s) => s.setActiveNav);
  const dataModules = useStudioStore((s) => s.dataModules);
  const activeProjectId = useStudioStore((s) => s.activeProjectId);

  const projectModules = dataModules.filter((m) => m.projectId === activeProjectId);
  const failCount = projectModules.filter((m) => m.validationStatus === 'FAIL').length;

  const groups = ['Overview', 'Ingestion', 'Authoring', 'Assurance', 'Repository', 'System'];

  return (
    <aside
      aria-label="Primary navigation"
      className="w-62 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-full select-none"
    >
      <div className="h-14 px-4 flex items-center gap-2.5 border-b border-slate-200 dark:border-slate-800">
        <div className="w-7 h-7 rounded bg-blue-700 text-white flex items-center justify-center shrink-0">
          <GitBranch className="w-4 h-4" />
        </div>
        <span className="font-display font-bold text-sm tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
          S1000D STUDIO
        </span>
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        {groups.map((group) => {
          const items = NAV_ITEMS.filter((i) => i.group === group);
          return (
            <div key={group}>
              <div className="px-2.5 pb-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {group}
              </div>
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeNav === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => setActiveNav(item.id)}
                        aria-current={isActive ? 'page' : undefined}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          isActive
                            ? 'bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.id === 'validation' && failCount > 0 && (
                          <span className="font-mono text-[11px] tabular-nums text-red-700 dark:text-red-400 shrink-0">
                            {failCount}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
