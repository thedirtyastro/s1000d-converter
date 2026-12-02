import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Code2,
  FileCode2,
  FolderOpen,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  inspectXmlImportCandidate,
  SAMPLE_IMPORTABLE_S1000D_XML,
  type XmlDuplicateStrategy,
  type XmlImportCandidate,
} from '../s1000d/xmlImporter';
import { useStudioStore } from '../store/useStudioStore';
import { ValidationStateLabel } from './StatusBadge';

export function XmlImportModal() {
  const { user, idToken } = useAuth();
  const open = useStudioStore((s) => s.xmlImportModalOpen);
  const setOpen = useStudioStore((s) => s.setXmlImportModalOpen);
  const pendingXmlFiles = useStudioStore((s) => s.pendingXmlFiles);
  const clearPendingXmlFiles = useStudioStore((s) => s.clearPendingXmlFiles);
  const activeProjectId = useStudioStore((s) => s.activeProjectId);
  const projects = useStudioStore((s) => s.projects);
  const resources = useStudioStore((s) => s.resources);
  const dataModules = useStudioStore((s) => s.dataModules);
  const importXmlDataModules = useStudioStore((s) => s.importXmlDataModules);

  const [mode, setMode] = useState<'files' | 'paste'>('files');
  const [candidates, setCandidates] = useState<XmlImportCandidate[]>([]);
  const [duplicateStrategy, setDuplicateStrategy] = useState<XmlDuplicateStrategy>('import_copy');
  const [dragActive, setDragActive] = useState(false);
  const [pasteFilename, setPasteFilename] = useState('imported-data-module.xml');
  const [pasteContent, setPasteContent] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeProject = projects.find((p) => p.id === activeProjectId);

  const addXmlInputs = (items: Array<{ filename: string; content: string; size?: number }>) => {
    setNotice(null);
    const inspected = items.map((item) =>
      inspectXmlImportCandidate({
        filename: item.filename,
        xmlContent: item.content,
        fileSizeBytes: item.size,
        resources,
        existingModules: dataModules,
        projectId: activeProjectId,
      })
    );
    setCandidates((prev) => [...prev, ...inspected]);
  };

  // Pick up any XML files dropped directly onto the workspace
  useEffect(() => {
    if (!open || pendingXmlFiles.length === 0) return;
    addXmlInputs(pendingXmlFiles);
    clearPendingXmlFiles();
  }, [open, pendingXmlFiles]);

  // Reset transient state when modal closes
  useEffect(() => {
    if (!open) {
      setCandidates([]);
      setNotice(null);
      setPasteContent('');
      setMode('files');
      setDragActive(false);
      setImporting(false);
    }
  }, [open]);

  if (!open) return null;

  const handleFileList = async (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (arr.length === 0) return;
    const loaded: Array<{ filename: string; content: string; size: number }> = [];
    const rejectedNames: string[] = [];

    for (const file of arr) {
      const lower = file.name.toLowerCase();
      const isXmlLike =
        lower.endsWith('.xml') ||
        lower.endsWith('.sgm') ||
        lower.endsWith('.dmodule') ||
        file.type === 'text/xml' ||
        file.type === 'application/xml';
      if (!isXmlLike) {
        rejectedNames.push(file.name);
        continue;
      }
      const text = await file.text();
      loaded.push({ filename: file.name, content: text, size: file.size });
    }

    if (rejectedNames.length > 0) {
      setNotice(`Skipped non-XML file(s): ${rejectedNames.join(', ')}. Only .xml, .sgm, or .dmodule files are supported.`);
    }
    if (loaded.length > 0) {
      addXmlInputs(loaded);
    }
  };

  const handleLoadSampleXml = () => {
    addXmlInputs([
      {
        filename: 'DMC-AEROX7-A-29-21-00-00A-720A-A.xml',
        content: SAMPLE_IMPORTABLE_S1000D_XML,
      },
    ]);
  };

  const handleInspectPastedXml = () => {
    if (!pasteContent.trim()) {
      setNotice('Paste S1000D XML source before inspecting.');
      return;
    }
    const cleanName = pasteFilename.trim() || 'pasted-data-module.xml';
    addXmlInputs([{ filename: cleanName.endsWith('.xml') ? cleanName : `${cleanName}.xml`, content: pasteContent }]);
    setPasteContent('');
    setMode('files');
  };

  const removeCandidate = (id: string) => {
    setCandidates((prev) => prev.filter((c) => c.id !== id));
  };

  const importableCandidates = candidates.filter((c) => c.status !== 'error');
  const hasDuplicates = candidates.some((c) => c.status === 'duplicate');
  const errorCount = candidates.filter((c) => c.status === 'error').length;

  const handleCommitImport = async (openInEditor: boolean) => {
    if (importableCandidates.length === 0) return;
    setImporting(true);
    try {
      const summary = importXmlDataModules({
        candidates: importableCandidates,
        duplicateStrategy,
        openInEditor,
        actorEmail: user?.email || 'author@studio.local',
      });

      if (idToken && activeProjectId && (summary.importedCount > 0 || summary.replacedCount > 0)) {
        void fetch(`/api/projects/${activeProjectId}/import-xml`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            files: importableCandidates.map((c) => ({
              filename: c.filename,
              xmlContent: c.xmlContent,
            })),
            duplicateStrategy,
          }),
        }).catch(() => undefined);
      }
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="xml-import-modal-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 p-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-3xl rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
              <h2
                id="xml-import-modal-title"
                className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100 truncate"
              >
                Open &amp; Import S1000D XML Files
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              Target Project: {activeProject?.name || 'Active Project'} · Issue {activeProject?.s1000dIssue || '4.2'} · XXE-safe parser
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close XML import dialog"
            className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher + Sample Action */}
        <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="inline-flex rounded border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
            <button
              type="button"
              onClick={() => setMode('files')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                mode === 'files'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Upload / Drop XML Files
            </button>
            <button
              type="button"
              onClick={() => setMode('paste')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                mode === 'paste'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Paste XML Source
            </button>
          </div>

          <button
            type="button"
            onClick={handleLoadSampleXml}
            className="h-7 px-2.5 inline-flex items-center gap-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileCode2 className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
            <span>Load Sample S1000D XML</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0">
          {notice && (
            <div className="rounded border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {mode === 'files' ? (
            <div
              data-testid="xml-dropzone"
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                if (e.dataTransfer.files?.length) {
                  void handleFileList(e.dataTransfer.files);
                }
              }}
              className={`rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
                dragActive
                  ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/30'
              }`}
            >
              <Upload className="w-7 h-7 mx-auto text-slate-400 mb-2" />
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Drag and drop one or more S1000D XML files here
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Accepts .xml, .sgm, and .dmodule files · Max 10 MB per file · Parses DMC, title, blocks, and validation status
              </p>
              <input
                ref={fileInputRef}
                data-testid="xml-file-input"
                type="file"
                accept=".xml,.sgm,.dmodule,text/xml,application/xml"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void handleFileList(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-3.5 h-8 px-4 rounded-md bg-blue-700 hover:bg-blue-800 text-xs font-medium text-white whitespace-nowrap"
              >
                Browse XML Files
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label htmlFor="paste-xml-filename" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Virtual Filename
                </label>
                <input
                  id="paste-xml-filename"
                  type="text"
                  value={pasteFilename}
                  onChange={(e) => setPasteFilename(e.target.value)}
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="paste-xml-content" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  S1000D &lt;dmodule&gt; XML Source
                </label>
                <textarea
                  id="paste-xml-content"
                  rows={8}
                  value={pasteContent}
                  onChange={(e) => setPasteContent(e.target.value)}
                  placeholder='<?xml version="1.0" encoding="UTF-8"?>&#10;<dmodule>...</dmodule>'
                  className="w-full p-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleInspectPastedXml}
                  className="h-8 px-3.5 inline-flex items-center gap-1.5 rounded bg-blue-700 hover:bg-blue-800 text-xs font-medium text-white"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Add &amp; Inspect XML</span>
                </button>
              </div>
            </div>
          )}

          {/* Inspected Candidate Queue */}
          {candidates.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                  Queued XML Files ({candidates.length})
                  {errorCount > 0 && (
                    <span className="ml-2 font-normal text-red-700 dark:text-red-400">
                      · {errorCount} rejected
                    </span>
                  )}
                </div>

                {hasDuplicates && (
                  <div className="flex items-center gap-2 text-xs">
                    <label htmlFor="xml-duplicate-strategy" className="text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      Duplicate DMC Handling:
                    </label>
                    <select
                      id="xml-duplicate-strategy"
                      value={duplicateStrategy}
                      onChange={(e) => setDuplicateStrategy(e.target.value as XmlDuplicateStrategy)}
                      className="h-7 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="import_copy">Import as New Copy</option>
                      <option value="replace">Replace Existing DMC</option>
                      <option value="skip">Skip Duplicates</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                {candidates.map((c) => (
                  <div
                    key={c.id}
                    data-testid="xml-import-candidate"
                    className="p-3 bg-white dark:bg-slate-900 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {c.status === 'error' ? (
                          <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                        ) : c.status === 'duplicate' || c.status === 'malformed_draft' ? (
                          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {c.filename}
                        </span>
                        <span className="text-slate-400 tabular-nums">
                          {(c.fileSizeBytes / 1024).toFixed(1)} KB
                        </span>
                        {c.validationResult && <ValidationStateLabel status={c.status === 'malformed_draft' ? 'FAIL' : c.validationResult.overallStatus} />}
                      </div>

                      {c.status === 'error' ? (
                        <div className="pl-6 space-y-1">
                          <p className="text-red-700 dark:text-red-400">{c.errorMessage}</p>
                          {/XXE|DOCTYPE|ENTITY/i.test(c.errorMessage || '') && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-400">
                              Tip: Remove custom &lt;!ENTITY&gt; expansion or non-S1000D &lt;!DOCTYPE&gt; headers; standard &lt;!DOCTYPE dmodule&gt; and unparsed ICN NDATA declarations are auto-sanitized.
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="pl-6 text-slate-600 dark:text-slate-400 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-slate-800 dark:text-slate-200">{c.dmCode}</span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize">{c.dmType}</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{c.blockCount} blocks</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              Issue {c.issueNumber}-{c.inWork}
                            </span>
                          </div>
                          <div className="text-slate-700 dark:text-slate-300 truncate">{c.techName}</div>
                          {c.doctypeStripped && (
                            <div className="text-[11px] text-blue-700 dark:text-blue-400">
                              Standard S1000D &lt;!DOCTYPE dmodule&gt; / ICN notation prolog safely stripped for XXE &amp; Issue 4.2 compliance.
                            </div>
                          )}
                          {c.status === 'duplicate' && (
                            <div className="text-amber-700 dark:text-amber-400">
                              Duplicate DMC already exists in this project — will follow selected duplicate policy.
                            </div>
                          )}
                          {c.status === 'malformed_draft' && (
                            <div className="text-amber-700 dark:text-amber-400">
                              Syntax issue ({c.errorMessage}) — can be opened in XML Editor for repair.
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => removeCandidate(c.id)}
                      aria-label={`Remove ${c.filename}`}
                      className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {importableCandidates.length} ready to import
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="h-8 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleCommitImport(false)}
              disabled={importableCandidates.length === 0 || importing}
              className="h-8 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
            >
              Import to Library
            </button>
            <button
              type="button"
              onClick={() => void handleCommitImport(true)}
              disabled={importableCandidates.length === 0 || importing}
              className="h-8 px-3.5 rounded bg-blue-700 hover:bg-blue-800 text-xs font-medium text-white disabled:opacity-40 whitespace-nowrap"
            >
              {importing ? 'Importing...' : 'Import & Open in Editor'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
