import { useState } from 'react';
import {
  BookOpen,
  CheckSquare,
  ChevronDown,
  ChevronRight,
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
  PanelLeftClose,
  PanelLeftOpen,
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
  const sidebarMinimized = useStudioStore((s) => s.sidebarMinimized);
  const toggleSidebarMinimized = useStudioStore((s) => s.toggleSidebarMinimized);

  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const projectModules = dataModules.filter((m) => m.projectId === activeProjectId);
  const failCount = projectModules.filter((m) => m.validationStatus === 'FAIL').length;

  const groups = ['Overview', 'Ingestion', 'Authoring', 'Assurance', 'Repository', 'System'];

  const toggleGroup = (group: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [group]: !prev[group] }));
  };

  return (
    <aside
      aria-label="Primary navigation"
      data-minimized={sidebarMinimized ? 'true' : 'false'}
      className={`${
        sidebarMinimized ? 'w-14' : 'w-62'
      } shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-full select-none transition-[width] duration-150`}
    >
      <div
        className={`h-14 flex items-center border-b border-slate-200 dark:border-slate-800 ${
          sidebarMinimized ? 'justify-center px-2' : 'justify-between px-3.5'
        }`}
      >
        {!sidebarMinimized && (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded bg-blue-700 text-white flex items-center justify-center shrink-0">
              <GitBranch className="w-4 h-4" />
            </div>
            <span className="font-display font-bold text-sm tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
              S1000D STUDIO
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={toggleSidebarMinimized}
          aria-label={sidebarMinimized ? 'Expand sidebar' : 'Minimize sidebar'}
          title={sidebarMinimized ? 'Expand sidebar (Ctrl+B)' : 'Minimize sidebar (Ctrl+B)'}
          className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          {sidebarMinimized ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      <nav className={`flex-1 overflow-y-auto py-3 ${sidebarMinimized ? 'px-1.5 space-y-1.5' : 'px-2.5 space-y-3'}`}>
        {groups.map((group) => {
          const items = NAV_ITEMS.filter((i) => i.group === group);
          const isGroupCollapsed = Boolean(collapsedGroups[group]);

          if (sidebarMinimized) {
            return (
              <ul key={group} className="space-y-1">
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeNav === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => setActiveNav(item.id)}
                        aria-label={item.label}
                        title={item.label}
                        aria-current={isActive ? 'page' : undefined}
                        className={`w-full h-9 flex items-center justify-center rounded-md transition-colors relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                          isActive
                            ? 'bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        {item.id === 'validation' && failCount > 0 && (
                          <span className="absolute top-1 right-1 text-[9px] font-mono font-bold text-red-700 dark:text-red-400">
                            {failCount}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            );
          }

          return (
            <div key={group}>
              <button
                type="button"
                onClick={() => toggleGroup(group)}
                aria-expanded={!isGroupCollapsed}
                aria-label={`${isGroupCollapsed ? 'Expand' : 'Minimize'} ${group} navigation group`}
                className="w-full px-2.5 pb-1 flex items-center justify-between text-[11px] font-medium text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
              >
                <span>{group}</span>
                {isGroupCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
              {!isGroupCollapsed && (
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
              )}
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
