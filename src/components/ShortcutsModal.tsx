import { Keyboard, X } from 'lucide-react';
import { useStudioStore } from '../store/useStudioStore';

const SHORTCUT_GROUPS: Array<{
  title: string;
  items: Array<{ keys: string[]; description: string }>;
}> = [
  {
    title: 'Panels & Navigation',
    items: [
      { keys: ['Ctrl / Cmd', 'O'], description: 'Open / Import S1000D XML Files' },
      { keys: ['Ctrl / Cmd', 'B'], description: 'Minimize / Expand Sidebar' },
      { keys: ['Ctrl / Cmd', 'J'], description: 'Minimize / Expand Bottom Inspector Panel' },
      { keys: ['Alt', '1'], description: 'Minimize / Restore Left Authoring Panel' },
      { keys: ['Alt', '2'], description: 'Minimize / Restore Right Authoring Panel' },
      { keys: ['Alt', 'R'], description: 'Restore All Minimized Panels & Exit Full Screen' },
    ],
  },
  {
    title: 'Full Screen Modes',
    items: [
      { keys: ['Alt', 'X'], description: 'Toggle Full Screen XML Editor' },
      { keys: ['Alt', 'V'], description: 'Toggle Full Screen Editable Visual Document' },
      { keys: ['Alt', 'P'], description: 'Toggle Full Screen Live PDF Preview' },
      { keys: ['Alt', 'W'], description: 'Toggle Full Screen Split Workspace' },
      { keys: ['Esc'], description: 'Exit Active Full Screen View' },
    ],
  },
  {
    title: 'Bottom Inspector Tabs',
    items: [
      { keys: ['Alt', 'Shift', '1'], description: 'Open Validation Findings Tab' },
      { keys: ['Alt', 'Shift', '2'], description: 'Open XML Structure Tree Tab' },
      { keys: ['Alt', 'Shift', '3'], description: 'Open Source Traceability Tab' },
      { keys: ['Alt', 'Shift', '4'], description: 'Open Reviewer Comments Tab' },
      { keys: ['Alt', 'Shift', '5'], description: 'Open DMC & Document Metadata Tab' },
      { keys: ['Alt', '/'], description: 'Open / Close Keyboard Shortcuts' },
    ],
  },
];

export function ShortcutsModal() {
  const open = useStudioStore((s) => s.shortcutsModalOpen);
  const setOpen = useStudioStore((s) => s.setShortcutsModalOpen);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 p-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-2xl rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h2 id="shortcuts-modal-title" className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              Workspace Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close keyboard shortcuts"
            className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[75vh] overflow-y-auto">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title} className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wide">
                {group.title}
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded border border-slate-200 dark:border-slate-800">
                {group.items.map((item) => (
                  <div key={item.description} className="px-3 py-2 flex items-center justify-between gap-4 text-xs">
                    <span className="text-slate-700 dark:text-slate-200">{item.description}</span>
                    <span className="inline-flex items-center gap-1 shrink-0">
                      {item.keys.map((k, idx) => (
                        <span key={k} className="inline-flex items-center gap-1">
                          {idx > 0 && <span className="text-slate-400">+</span>}
                          <kbd className="px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-[11px] text-slate-800 dark:text-slate-200">
                            {k}
                          </kbd>
                        </span>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
