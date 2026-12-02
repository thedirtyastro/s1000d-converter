import { Download, Eye, FileCheck2, FolderOpen, Keyboard, LogIn, LogOut, Moon, PanelLeftClose, PanelLeftOpen, Save, Sun } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useStudioStore } from '../store/useStudioStore';
import { ReviewStateLabel, ValidationStateLabel } from './StatusBadge';

export function TopToolbar() {
  const { user, signInWithGoogle, logout } = useAuth();
  const projects = useStudioStore((s) => s.projects);
  const activeProjectId = useStudioStore((s) => s.activeProjectId);
  const setActiveProjectId = useStudioStore((s) => s.setActiveProjectId);
  const dataModules = useStudioStore((s) => s.dataModules);
  const activeModuleId = useStudioStore((s) => s.activeModuleId);
  const editorTheme = useStudioStore((s) => s.editorTheme);
  const toggleEditorTheme = useStudioStore((s) => s.toggleEditorTheme);
  const saveVersionSnapshot = useStudioStore((s) => s.saveVersionSnapshot);
  const runValidationForModule = useStudioStore((s) => s.runValidationForModule);
  const setActiveNav = useStudioStore((s) => s.setActiveNav);
  const setWorkspaceMode = useStudioStore((s) => s.setWorkspaceMode);
  const resources = useStudioStore((s) => s.resources);
  const sidebarMinimized = useStudioStore((s) => s.sidebarMinimized);
  const toggleSidebarMinimized = useStudioStore((s) => s.toggleSidebarMinimized);
  const toggleShortcutsModal = useStudioStore((s) => s.toggleShortcutsModal);
  const setXmlImportModalOpen = useStudioStore((s) => s.setXmlImportModalOpen);

  const activeProject = projects.find((p) => p.id === activeProjectId);
  const activeModule = dataModules.find((m) => m.id === activeModuleId);

  const handleQuickExportXml = () => {
    if (!activeModule) return;
    const blob = new Blob([activeModule.xmlContent], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeModule.dmCode}_iss${activeModule.issueNumber}-${activeModule.inWork}.xml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSave = () => {
    if (!activeModule) return;
    saveVersionSnapshot(`Manual checkpoint save (${activeModule.dmCode})`, user?.email || 'author@studio.local');
  };

  const handleValidate = () => {
    if (!activeModule) return;
    runValidationForModule(activeModule.id);
    setActiveNav('validation');
  };

  const handlePreview = () => {
    setWorkspaceMode('xml-pdf');
    setActiveNav('pdf-preview');
  };

  return (
    <header className="h-14 shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 flex items-center justify-between gap-3">
      <div className="flex flex-1 items-center gap-2 min-w-0 overflow-hidden">
        <button
          type="button"
          onClick={toggleSidebarMinimized}
          aria-label={sidebarMinimized ? 'Expand sidebar' : 'Minimize sidebar'}
          title={sidebarMinimized ? 'Expand sidebar (Ctrl+B)' : 'Minimize sidebar (Ctrl+B)'}
          className="h-8 w-8 shrink-0 inline-flex items-center justify-center rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
        >
          {sidebarMinimized ? <PanelLeftOpen className="w-3.5 h-3.5" /> : <PanelLeftClose className="w-3.5 h-3.5" />}
        </button>

        <label htmlFor="project-selector" className="sr-only">
          Active Project
        </label>
        <select
          id="project-selector"
          value={activeProjectId}
          onChange={(e) => setActiveProjectId(e.target.value)}
          className="h-8 max-w-44 shrink-0 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-xs font-medium text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        {activeModule && (
          <div className="hidden lg:flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 min-w-0 overflow-hidden">
            <span aria-hidden="true" className="shrink-0">/</span>
            <span className="hidden 2xl:inline font-medium text-slate-900 dark:text-slate-100 truncate max-w-44">
              {activeModule.techName}
            </span>
            <span aria-hidden="true" className="hidden 2xl:inline shrink-0">·</span>
            <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 truncate min-w-0">
              {activeModule.dmCode}
            </span>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {activeModule && (
          <div className="hidden xl:flex items-center gap-1.5 mr-0.5">
            <ValidationStateLabel status={activeModule.validationStatus} />
            <ReviewStateLabel status={activeModule.reviewStatus} />
          </div>
        )}

        <button
          type="button"
          onClick={handleSave}
          disabled={!activeModule}
          className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          <Save className="w-3.5 h-3.5" />
          <span>Save</span>
        </button>

        <button
          type="button"
          onClick={handleValidate}
          disabled={!activeModule}
          className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          <FileCheck2 className="w-3.5 h-3.5" />
          <span>Validate</span>
        </button>

        <button
          type="button"
          onClick={handlePreview}
          disabled={!activeModule}
          className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Preview</span>
        </button>

        <button
          type="button"
          onClick={() => setXmlImportModalOpen(true)}
          title="Open or import S1000D XML files (Ctrl+O)"
          className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          <span>Open XML</span>
        </button>

        <button
          type="button"
          onClick={handleQuickExportXml}
          disabled={!activeModule}
          className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded bg-blue-700 hover:bg-blue-800 text-xs font-medium text-white disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export XML</span>
        </button>

        <button
          type="button"
          onClick={toggleShortcutsModal}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (Alt+/)"
          className="h-8 w-8 inline-flex items-center justify-center rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 shrink-0"
        >
          <Keyboard className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={toggleEditorTheme}
          aria-label={editorTheme === 'light' ? 'Switch to dark editor theme' : 'Switch to light editor theme'}
          className="h-8 w-8 inline-flex items-center justify-center rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 shrink-0"
        >
          {editorTheme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
        </button>

        {user ? (
          <button
            type="button"
            onClick={() => void logout()}
            title={`Signed in as ${user.email}`}
            className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="max-w-28 truncate">{user.email}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            title={`Local Sandbox (${activeProject?.s1000dIssue || '4.2'}) — Sign in to persist to Cloud SQL`}
            className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{Object.keys(resources.officialSchemas).length ? 'Sign in' : 'Sign in (Cloud SQL)'}</span>
          </button>
        )}
      </div>
    </header>
  );
}
