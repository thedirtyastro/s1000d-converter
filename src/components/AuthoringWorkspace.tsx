import { useEffect, useRef, useState } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import {
  AlertCircle,
  Code2,
  Eye,
  FileText,
  Maximize2,
  Minimize2,
  Search,
  Sparkles,
} from 'lucide-react';
import type * as MonacoType from 'monaco-editor';
import { formatDmc } from '../s1000d/dmc';
import type { DataModuleCode } from '../s1000d/types';
import { useStudioStore, type WorkspaceMode } from '../store/useStudioStore';
import { LivePdfViewer } from './LivePdfViewer';
import { ValidationStateLabel } from './StatusBadge';
import { VisualDocEditor } from './VisualDocEditor';

type InspectorTab = 'tree' | 'validation' | 'traceability' | 'comments' | 'metadata';

export function AuthoringWorkspace() {
  const dataModules = useStudioStore((s) => s.dataModules);
  const activeProjectId = useStudioStore((s) => s.activeProjectId);
  const activeModuleId = useStudioStore((s) => s.activeModuleId);
  const setActiveModuleId = useStudioStore((s) => s.setActiveModuleId);
  const workspaceMode = useStudioStore((s) => s.workspaceMode);
  const setWorkspaceMode = useStudioStore((s) => s.setWorkspaceMode);
  const editorTheme = useStudioStore((s) => s.editorTheme);
  const xmlParseError = useStudioStore((s) => s.xmlParseError);
  const updateXmlFromMonaco = useStudioStore((s) => s.updateXmlFromMonaco);
  const updateModelFromVisual = useStudioStore((s) => s.updateModelFromVisual);
  const jumpToLineRequest = useStudioStore((s) => s.jumpToLineRequest);
  const requestJumpToLine = useStudioStore((s) => s.requestJumpToLine);
  const highlightedXmlId = useStudioStore((s) => s.highlightedXmlId);
  const setHighlightedElement = useStudioStore((s) => s.setHighlightedElement);
  const isFullscreenWorkspace = useStudioStore((s) => s.isFullscreenWorkspace);
  const setFullscreenWorkspace = useStudioStore((s) => s.setFullscreenWorkspace);
  const resources = useStudioStore((s) => s.resources);

  const [splitPercent, setSplitPercent] = useState(50);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('validation');
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const monacoEditorRef = useRef<MonacoType.editor.IStandaloneCodeEditor | null>(null);
  const monacoApiRef = useRef<typeof MonacoType | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const projectModules = dataModules.filter((m) => m.projectId === activeProjectId);
  const activeModule = projectModules.find((m) => m.id === activeModuleId) || projectModules[0];

  // Jump to requested XML line in Monaco when clicking findings or tree items
  useEffect(() => {
    if (!jumpToLineRequest || !monacoEditorRef.current) return;
    const editor = monacoEditorRef.current;
    editor.revealLineInCenter(jumpToLineRequest.line);
    editor.setPosition({ lineNumber: jumpToLineRequest.line, column: 1 });
    editor.focus();
  }, [jumpToLineRequest]);

  // Apply validation markers inside Monaco Editor
  useEffect(() => {
    const editor = monacoEditorRef.current;
    const monaco = monacoApiRef.current;
    if (!editor || !monaco || !activeModule) return;
    const model = editor.getModel();
    if (!model) return;

    const markers: MonacoType.editor.IMarkerData[] = [];
    if (xmlParseError) {
      markers.push({
        severity: monaco.MarkerSeverity.Error,
        message: xmlParseError.message,
        startLineNumber: xmlParseError.line,
        startColumn: xmlParseError.column,
        endLineNumber: xmlParseError.line,
        endColumn: xmlParseError.column + 10,
      });
    }
    for (const f of activeModule.validationResult?.findings || []) {
      if (f.xmlLineNumber) {
        markers.push({
          severity:
            f.severity === 'error'
              ? monaco.MarkerSeverity.Error
              : f.severity === 'warning'
                ? monaco.MarkerSeverity.Warning
                : monaco.MarkerSeverity.Info,
          message: `[${f.errorCode}] ${f.description}`,
          startLineNumber: f.xmlLineNumber,
          startColumn: 1,
          endLineNumber: f.xmlLineNumber,
          endColumn: 80,
        });
      }
    }
    monaco.editor.setModelMarkers(model, 's1000d-validator', markers);
  }, [activeModule, xmlParseError]);

  const handleMonacoMount: OnMount = (editor, monaco) => {
    monacoEditorRef.current = editor;
    monacoApiRef.current = monaco;

    // Register S1000D Issue 4.2 XML completion snippets
    monaco.languages.registerCompletionItemProvider('xml', {
      provideCompletionItems: (model: MonacoType.editor.ITextModel, position: MonacoType.Position) => {
        const word = model.getWordUntilPosition(position);
        const range = {
          startLineNumber: position.lineNumber,
          endLineNumber: position.lineNumber,
          startColumn: word.startColumn,
          endColumn: word.endColumn,
        };
        const snippets = [
          {
            label: 'warning',
            insertText: '<warning>\n  <warningAndCautionPara>${1:Hazard description}</warningAndCautionPara>\n</warning>',
            documentation: 'S1000D Issue 4.2 <warning>',
          },
          {
            label: 'caution',
            insertText: '<caution>\n  <warningAndCautionPara>${1:Equipment caution}</warningAndCautionPara>\n</caution>',
            documentation: 'S1000D Issue 4.2 <caution>',
          },
          {
            label: 'note',
            insertText: '<note>\n  <notePara>${1:Note content}</notePara>\n</note>',
            documentation: 'S1000D Issue 4.2 <note>',
          },
          {
            label: 'proceduralStep',
            insertText: '<proceduralStep>\n  <para>${1:Action instruction}</para>\n</proceduralStep>',
            documentation: 'S1000D Issue 4.2 <proceduralStep>',
          },
          {
            label: 'levelledPara',
            insertText: '<levelledPara>\n  <title>${1:Section Title}</title>\n  <para>${2:Content}</para>\n</levelledPara>',
            documentation: 'S1000D Issue 4.2 <levelledPara>',
          },
        ];
        return {
          suggestions: snippets.map((s) => ({
            ...s,
            kind: monaco.languages.CompletionItemKind.Snippet,
            insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
            range,
          })),
        };
      },
    });
  };

  // Drag-resize split pane
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!draggingRef.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setSplitPercent(Math.max(25, Math.min(75, Math.round(pct))));
    };
    const onUp = () => {
      draggingRef.current = false;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  if (!activeModule) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        No data module selected. Convert a PDF or select a module from the Data Module Library.
      </div>
    );
  }

  const handleXmlChange = (val: string | undefined) => {
    if (typeof val !== 'string') return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      updateXmlFromMonaco(val);
    }, 180);
  };

  const handleFormatXml = () => {
    if (!monacoEditorRef.current) return;
    monacoEditorRef.current.getAction('editor.action.formatDocument')?.run();
  };

  const handleFindInXml = () => {
    if (!monacoEditorRef.current) return;
    monacoEditorRef.current.getAction('actions.find')?.run();
  };

  const modes: Array<{ id: WorkspaceMode; label: string }> = [
    { id: 'xml-visual', label: 'Mode A: XML + Visual' },
    { id: 'xml-pdf', label: 'Mode B: XML + PDF' },
    { id: 'visual-pdf', label: 'Mode C: Visual + PDF' },
  ];

  const updateDmcField = (field: keyof DataModuleCode, val: string) => {
    const nextModel = {
      ...activeModule.documentModel,
      dmCode: { ...activeModule.documentModel.dmCode, [field]: val.toUpperCase() },
    };
    updateModelFromVisual(nextModel);
  };

  return (
    <div
      className={`flex flex-col h-full bg-slate-50 dark:bg-slate-950 ${
        isFullscreenWorkspace ? 'fixed inset-0 z-50' : ''
      }`}
    >
      {/* Workspace Control Strip */}
      <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <label htmlFor="workspace-dm-select" className="text-xs font-medium text-slate-500 whitespace-nowrap">
            Data Module:
          </label>
          <select
            id="workspace-dm-select"
            value={activeModule.id}
            onChange={(e) => setActiveModuleId(e.target.value)}
            className="h-8 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-xs font-mono text-slate-900 dark:text-slate-100 max-w-80"
          >
            {projectModules.map((m) => (
              <option key={m.id} value={m.id}>
                {m.dmCode} — {m.techName}
              </option>
            ))}
          </select>
          <ValidationStateLabel status={activeModule.validationStatus} />
        </div>

        <div className="flex items-center gap-2">
          {/* Mode Switcher */}
          <div className="inline-flex rounded border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
            {modes.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setWorkspaceMode(m.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  workspaceMode === m.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setInspectorOpen((o) => !o)}
            className="h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {inspectorOpen ? 'Hide Inspector' : 'Show Inspector'}
          </button>

          <button
            type="button"
            onClick={() => setFullscreenWorkspace(!isFullscreenWorkspace)}
            aria-label={isFullscreenWorkspace ? 'Exit fullscreen workspace' : 'Enter fullscreen workspace'}
            className="h-8 w-8 inline-flex items-center justify-center rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {isFullscreenWorkspace ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Malformed XML Alert (Preserves raw XML without overwriting last valid model) */}
      {xmlParseError && (
        <div className="px-4 py-2 bg-red-50 dark:bg-red-950/60 border-b border-red-200 dark:border-red-900 flex items-center justify-between gap-2 text-xs text-red-800 dark:text-red-300">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              <strong>XML Syntax Error (Line {xmlParseError.line}):</strong> {xmlParseError.message} — Raw XML preserved; visual model held at last valid state.
            </span>
          </div>
          <button
            type="button"
            onClick={() => requestJumpToLine(xmlParseError.line)}
            className="underline font-medium whitespace-nowrap"
          >
            Go to Line {xmlParseError.line}
          </button>
        </div>
      )}

      {/* Split Authoring Viewport */}
      <div className="flex-1 flex flex-col min-h-0">
        <div ref={containerRef} className="flex-1 flex min-h-0 overflow-hidden">
          {/* LEFT PANEL */}
          <div style={{ width: `${splitPercent}%` }} className="flex flex-col min-w-0 border-r border-slate-200 dark:border-slate-800">
            {workspaceMode === 'visual-pdf' ? (
              <>
                <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <FileText className="w-3.5 h-3.5" />
                  <span>Editable Visual Document (Single Source of Truth)</span>
                </div>
                <div className="flex-1 min-h-0">
                  <VisualDocEditor model={activeModule.documentModel} onChangeModel={updateModelFromVisual} />
                </div>
              </>
            ) : (
              <>
                <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <Code2 className="w-3.5 h-3.5" />
                    <span>S1000D Issue 4.2 XML Source</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleFindInXml}
                      className="h-6 px-2 inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Search className="w-3 h-3" /> Find
                    </button>
                    <button
                      type="button"
                      onClick={handleFormatXml}
                      className="h-6 px-2 inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Sparkles className="w-3 h-3" /> Format
                    </button>
                  </div>
                </div>
                <div className="flex-1 min-h-0" data-testid="monaco-xml-container">
                  <Editor
                    height="100%"
                    defaultLanguage="xml"
                    language="xml"
                    theme={editorTheme === 'dark' ? 'vs-dark' : 'vs'}
                    value={activeModule.xmlContent}
                    onChange={handleXmlChange}
                    onMount={handleMonacoMount}
                    options={{
                      minimap: { enabled: false },
                      fontSize: 12.5,
                      fontFamily: 'JetBrains Mono, monospace',
                      lineNumbers: 'on',
                      wordWrap: 'on',
                      formatOnPaste: true,
                      autoClosingBrackets: 'always',
                      scrollBeyondLastLine: false,
                      tabSize: 2,
                    }}
                  />
                </div>
              </>
            )}
          </div>

          {/* Resize Handle */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize editor panels"
            onMouseDown={() => {
              draggingRef.current = true;
            }}
            className="w-1.5 cursor-col-resize bg-slate-200 dark:bg-slate-800 hover:bg-blue-500 transition-colors shrink-0"
          />

          {/* RIGHT PANEL */}
          <div style={{ width: `${100 - splitPercent}%` }} className="flex flex-col min-w-0">
            {workspaceMode === 'xml-visual' ? (
              <>
                <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                  <span className="flex items-center gap-2">
                    <FileText className="w-3.5 h-3.5" />
                    <span>Editable Visual Document (Bidirectional Live Sync)</span>
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">{activeModule.dmType}</span>
                </div>
                <div className="flex-1 min-h-0">
                  <VisualDocEditor model={activeModule.documentModel} onChangeModel={updateModelFromVisual} />
                </div>
              </>
            ) : (
              <>
                <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <Eye className="w-3.5 h-3.5" />
                  <span>Live Publication PDF Preview</span>
                </div>
                <div className="flex-1 min-h-0">
                  <LivePdfViewer
                    model={activeModule.documentModel}
                    xmlContent={activeModule.xmlContent}
                    dmCode={activeModule.dmCode}
                    approvedStylesheetName={resources.approvedStylesheetName}
                    hasSyntaxError={Boolean(xmlParseError)}
                  />
                </div>
              </>
            )}
          </div>
        </div>

        {/* Secondary Inspector Panel */}
        {inspectorOpen && (
          <div className="h-52 shrink-0 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col">
            <div className="px-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-4 text-xs">
              {(
                [
                  ['validation', `Validation Findings (${activeModule.validationResult?.findings.length || 0})`],
                  ['tree', `XML Structure Tree (${activeModule.documentModel.blocks.length})`],
                  ['traceability', `Source Traceability (${activeModule.traceability.length})`],
                  ['comments', `Reviewer Comments (${activeModule.reviewComments.length})`],
                  ['metadata', 'DMC & Document Metadata'],
                ] as Array<[InspectorTab, string]>
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setInspectorTab(tabId)}
                  className={`py-2 font-medium border-b-2 transition-colors whitespace-nowrap ${
                    inspectorTab === tabId
                      ? 'border-blue-700 text-blue-800 dark:text-blue-400'
                      : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-3 text-xs">
              {inspectorTab === 'validation' && (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <th className="py-1.5 pr-3">Severity</th>
                      <th className="py-1.5 pr-3">Layer</th>
                      <th className="py-1.5 pr-3">Code</th>
                      <th className="py-1.5 pr-3">Description</th>
                      <th className="py-1.5 pr-3">Line</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(activeModule.validationResult?.findings || []).map((f) => (
                      <tr
                        key={f.id}
                        onClick={() => f.xmlLineNumber && requestJumpToLine(f.xmlLineNumber)}
                        className="border-b border-slate-100 dark:border-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                      >
                        <td className="py-1.5 pr-3 font-mono font-semibold uppercase">{f.severity}</td>
                        <td className="py-1.5 pr-3 font-mono text-slate-500">{f.layer}</td>
                        <td className="py-1.5 pr-3 font-mono">{f.errorCode}</td>
                        <td className="py-1.5 pr-3">{f.description}</td>
                        <td className="py-1.5 pr-3 font-mono tabular-nums text-blue-700 dark:text-blue-400">
                          {f.xmlLineNumber ? `L${f.xmlLineNumber}` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {inspectorTab === 'tree' && (
                <div className="space-y-1 font-mono">
                  {activeModule.documentModel.blocks.map((blk, i) => (
                    <button
                      key={blk.id}
                      type="button"
                      onClick={() => {
                        setHighlightedElement(blk.xmlId || null, null);
                        if (blk.xmlId) {
                          const lines = activeModule.xmlContent.split('\n');
                          const idx = lines.findIndex((l) => l.includes(`id="${blk.xmlId}"`));
                          if (idx >= 0) requestJumpToLine(idx + 1);
                        }
                      }}
                      className={`w-full text-left px-2 py-1 rounded flex items-center justify-between hover:bg-slate-100 dark:hover:bg-slate-800 ${
                        blk.xmlId && blk.xmlId === highlightedXmlId ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300' : ''
                      }`}
                    >
                      <span>
                        {i + 1}. &lt;{blk.type}&gt; {blk.xmlId ? `id="${blk.xmlId}"` : ''}
                      </span>
                      <span className="text-slate-400 truncate max-w-96">
                        {'title' in blk && blk.title ? blk.title : 'text' in blk ? blk.text : ''}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {inspectorTab === 'traceability' && (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <th className="py-1.5 pr-3">XML ID</th>
                      <th className="py-1.5 pr-3">Page &amp; BBox</th>
                      <th className="py-1.5 pr-3">Classification</th>
                      <th className="py-1.5 pr-3">Original PDF Text</th>
                      <th className="py-1.5 pr-3">Rule</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeModule.traceability.map((tr) => (
                      <tr
                        key={tr.id}
                        onClick={() => {
                          setHighlightedElement(tr.xmlElementId, tr.extractedBlockId);
                          const lines = activeModule.xmlContent.split('\n');
                          const idx = lines.findIndex((l) => l.includes(`id="${tr.xmlElementId}"`));
                          if (idx >= 0) requestJumpToLine(idx + 1);
                        }}
                        className={`border-b border-slate-100 dark:border-slate-800/60 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50 ${
                          highlightedXmlId === tr.xmlElementId ? 'bg-blue-50/70 dark:bg-blue-950/40' : ''
                        }`}
                      >
                        <td className="py-1.5 pr-3 font-mono text-blue-700 dark:text-blue-400">{tr.xmlElementId}</td>
                        <td className="py-1.5 pr-3 font-mono tabular-nums">
                          p.{tr.pageNumber} ({tr.bbox.x},{tr.bbox.y})
                        </td>
                        <td className="py-1.5 pr-3">{tr.classification}</td>
                        <td className="py-1.5 pr-3 max-w-md truncate">{tr.originalText}</td>
                        <td className="py-1.5 pr-3 font-mono text-slate-500">{tr.transformationRule}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {inspectorTab === 'comments' && (
                <div className="space-y-2">
                  {activeModule.reviewComments.length === 0 ? (
                    <p className="text-slate-500">No reviewer comments recorded for this data module yet.</p>
                  ) : (
                    activeModule.reviewComments.map((c) => (
                      <div key={c.id} className="p-2 rounded border border-slate-200 dark:border-slate-800">
                        <div className="text-slate-500 mb-1">
                          {c.authorEmail} · {c.stage} · {c.resolved ? 'Resolved' : 'Open'}
                        </div>
                        <div>{c.comment}</div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {inspectorTab === 'metadata' && (
                <div className="space-y-3">
                  <div className="font-mono text-xs text-slate-700 dark:text-slate-300">
                    Computed DMC: <strong>{formatDmc(activeModule.documentModel.dmCode)}</strong>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-11 gap-2">
                    {(
                      [
                        ['modelIdentCode', 'Model'],
                        ['systemDiffCode', 'Diff'],
                        ['systemCode', 'Sys'],
                        ['subSystemCode', 'Sub'],
                        ['subSubSystemCode', 'SubSub'],
                        ['assyCode', 'Assy'],
                        ['disassyCode', 'Disassy'],
                        ['disassyCodeVariant', 'DisVar'],
                        ['infoCode', 'Info'],
                        ['infoCodeVariant', 'InfoVar'],
                        ['itemLocationCode', 'Loc'],
                      ] as Array<[keyof DataModuleCode, string]>
                    ).map(([field, label]) => (
                      <div key={field}>
                        <label className="block text-[10px] text-slate-500 mb-0.5">{label}</label>
                        <input
                          type="text"
                          value={activeModule.documentModel.dmCode[field]}
                          onChange={(e) => updateDmcField(field, e.target.value)}
                          className="w-full h-7 px-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
