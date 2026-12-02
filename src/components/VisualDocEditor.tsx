import { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Image as ImageIcon,
  Info,
  Link2,
  List,
  Lock,
  Plus,
  Redo2,
  Table as TableIcon,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { DocumentBlock, NormalizedDocumentModel } from '../s1000d/types';
import { useStudioStore } from '../store/useStudioStore';

function InlineTipTapField({
  value,
  onChange,
  ariaLabel,
  className = '',
}: {
  value: string;
  onChange: (nextText: string) => void;
  ariaLabel: string;
  className?: string;
}) {
  const lastEmittedRef = useRef(value);

  const editor = useEditor({
    extensions: [StarterKit],
    content: value ? `<p>${value.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>` : '<p></p>',
    editorProps: {
      attributes: {
        'aria-label': ariaLabel,
        class: `outline-none text-sm leading-relaxed text-slate-900 dark:text-slate-100 ${className}`,
      },
    },
    onUpdate: ({ editor: ed }) => {
      const text = ed.getText();
      if (text !== lastEmittedRef.current) {
        lastEmittedRef.current = text;
        onChange(text);
      }
    },
  });

  useEffect(() => {
    if (!editor) return;
    if (value !== lastEmittedRef.current && value !== editor.getText()) {
      lastEmittedRef.current = value;
      editor.commands.setContent(value ? `<p>${value.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>` : '<p></p>', {
        emitUpdate: false,
      });
    }
  }, [value, editor]);

  return <EditorContent editor={editor} />;
}

export function VisualDocEditor({
  model,
  onChangeModel,
}: {
  model: NormalizedDocumentModel;
  onChangeModel: (next: NormalizedDocumentModel) => void;
}) {
  const [undoStack, setUndoStack] = useState<NormalizedDocumentModel[]>([]);
  const [redoStack, setRedoStack] = useState<NormalizedDocumentModel[]>([]);
  const highlightedXmlId = useStudioStore((s) => s.highlightedXmlId);
  const setHighlightedElement = useStudioStore((s) => s.setHighlightedElement);

  const commitChange = (next: NormalizedDocumentModel) => {
    setUndoStack((prev) => [...prev.slice(-24), model]);
    setRedoStack([]);
    onChangeModel(next);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r, model]);
    onChangeModel(prev);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, model]);
    onChangeModel(next);
  };

  const updateBlock = (index: number, patch: Partial<DocumentBlock>) => {
    const nextBlocks = model.blocks.map((b, i) => (i === index ? ({ ...b, ...patch } as DocumentBlock) : b));
    commitChange({ ...model, blocks: nextBlocks });
  };

  const moveBlock = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= model.blocks.length) return;
    const nextBlocks = [...model.blocks];
    const [item] = nextBlocks.splice(index, 1);
    nextBlocks.splice(target, 0, item);
    // Re-number procedural steps cleanly
    let stepNum = 0;
    const renumbered = nextBlocks.map((b) => {
      if (b.type === 'procedureStep') {
        stepNum += 1;
        return { ...b, stepNumber: String(stepNum) };
      }
      return b;
    });
    commitChange({ ...model, blocks: renumbered });
  };

  const deleteBlock = (index: number) => {
    const nextBlocks = model.blocks.filter((_, i) => i !== index);
    let stepNum = 0;
    const renumbered = nextBlocks.map((b) => {
      if (b.type === 'procedureStep') {
        stepNum += 1;
        return { ...b, stepNumber: String(stepNum) };
      }
      return b;
    });
    commitChange({ ...model, blocks: renumbered });
  };

  const addBlock = (type: DocumentBlock['type']) => {
    const id = `blk-${Date.now().toString(36)}`;
    let newBlock: DocumentBlock;
    if (type === 'heading') {
      newBlock = { id, xmlId: id, type: 'heading', level: 1, title: 'New Section Heading' };
    } else if (type === 'warning') {
      newBlock = { id, xmlId: id, type: 'warning', text: 'Specify hazard condition and preventive action.' };
    } else if (type === 'caution') {
      newBlock = { id, xmlId: id, type: 'caution', text: 'Specify equipment damage risk and precaution.' };
    } else if (type === 'note') {
      newBlock = { id, xmlId: id, type: 'note', text: 'Specify supplementary technical information.' };
    } else if (type === 'procedureStep') {
      const existingSteps = model.blocks.filter((b) => b.type === 'procedureStep').length;
      newBlock = {
        id,
        xmlId: id,
        type: 'procedureStep',
        stepNumber: String(existingSteps + 1),
        title: 'Procedure Action',
        text: 'Perform required maintenance action and verify tolerance.',
      };
    } else if (type === 'table') {
      newBlock = {
        id,
        xmlId: id,
        type: 'table',
        title: 'Technical Parameter Table',
        headers: ['Parameter', 'Specification'],
        rows: [['Operating Limit', 'Nominal']],
      };
    } else if (type === 'figure') {
      newBlock = {
        id,
        xmlId: id,
        type: 'figure',
        title: 'Component Illustration',
        icn: `ICN-${model.dmCode.modelIdentCode || 'MODEL'}-${model.dmCode.systemCode || '00'}-0001-A-001-01`,
        caption: 'Enter figure legend description.',
      };
    } else if (type === 'list') {
      newBlock = { id, xmlId: id, type: 'list', ordered: false, items: ['List item 1', 'List item 2'] };
    } else {
      newBlock = { id, xmlId: id, type: 'paragraph', text: 'Enter technical description paragraph.' };
    }

    // If user adds a procedure step to a descriptive module, promote model.dmType to procedural so valid S1000D XML <procedure> is emitted!
    const nextDmType =
      type === 'procedureStep' && model.dmType === 'descriptive' ? 'procedural' : model.dmType;

    commitChange({
      ...model,
      dmType: nextDmType,
      blocks: [...model.blocks, newBlock],
    });
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900">
      {/* Visual Editor Block Toolbar */}
      <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={handleUndo}
          disabled={undoStack.length === 0}
          aria-label="Undo visual edit"
          className="h-7 px-2 inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 disabled:opacity-40"
        >
          <Undo2 className="w-3.5 h-3.5" />
          <span>Undo</span>
        </button>
        <button
          type="button"
          onClick={handleRedo}
          disabled={redoStack.length === 0}
          aria-label="Redo visual edit"
          className="h-7 px-2 inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 disabled:opacity-40"
        >
          <Redo2 className="w-3.5 h-3.5" />
          <span>Redo</span>
        </button>

        <span className="mx-1 h-4 w-px bg-slate-300 dark:bg-slate-700" aria-hidden="true" />

        <button
          type="button"
          onClick={() => addBlock('heading')}
          className="h-7 px-2 inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 whitespace-nowrap"
        >
          <Plus className="w-3 h-3" /> Heading
        </button>
        <button
          type="button"
          onClick={() => addBlock('paragraph')}
          className="h-7 px-2 inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 whitespace-nowrap"
        >
          <Plus className="w-3 h-3" /> Paragraph
        </button>
        <button
          type="button"
          onClick={() => addBlock('procedureStep')}
          className="h-7 px-2 inline-flex items-center gap-1 rounded border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-xs font-medium text-blue-800 dark:text-blue-300 hover:bg-blue-100 whitespace-nowrap"
        >
          <Plus className="w-3 h-3" /> Procedure Step
        </button>
        <button
          type="button"
          onClick={() => addBlock('warning')}
          className="h-7 px-2 inline-flex items-center gap-1 rounded border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-xs font-medium text-red-800 dark:text-red-300 hover:bg-red-100 whitespace-nowrap"
        >
          <AlertOctagon className="w-3 h-3" /> Warning
        </button>
        <button
          type="button"
          onClick={() => addBlock('caution')}
          className="h-7 px-2 inline-flex items-center gap-1 rounded border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/50 text-xs font-medium text-amber-800 dark:text-amber-300 hover:bg-amber-100 whitespace-nowrap"
        >
          <AlertTriangle className="w-3 h-3" /> Caution
        </button>
        <button
          type="button"
          onClick={() => addBlock('note')}
          className="h-7 px-2 inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 whitespace-nowrap"
        >
          <Info className="w-3 h-3" /> Note
        </button>
        <button
          type="button"
          onClick={() => addBlock('table')}
          className="h-7 px-2 inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 whitespace-nowrap"
        >
          <TableIcon className="w-3 h-3" /> Table
        </button>
        <button
          type="button"
          onClick={() => addBlock('figure')}
          className="h-7 px-2 inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 whitespace-nowrap"
        >
          <ImageIcon className="w-3 h-3" /> Figure
        </button>
        <button
          type="button"
          onClick={() => addBlock('list')}
          className="h-7 px-2 inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 whitespace-nowrap"
        >
          <List className="w-3 h-3" /> List
        </button>
      </div>

      {/* Scrollable Structured Document Canvas */}
      <div className="flex-1 overflow-y-auto p-6 space-y-5">
        {/* Document Structural Metadata Header (Distinct from Content) */}
        <section
          aria-label="Document title and structural metadata"
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-4 space-y-3"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Structural Metadata · S1000D Issue {model.schemaVersion} · Schema: {model.dmType}</span>
            <span className="font-mono tabular-nums">
              Issue {model.issueInfo.issueNumber}-{model.issueInfo.inWork}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="visual-tech-name"
                className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
              >
                Technical Name (techName)
              </label>
              <input
                id="visual-tech-name"
                type="text"
                value={model.techName}
                onChange={(e) => commitChange({ ...model, techName: e.target.value })}
                className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>
            <div>
              <label
                htmlFor="visual-info-name"
                className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
              >
                Information Name (infoName)
              </label>
              <input
                id="visual-info-name"
                type="text"
                value={model.infoName}
                onChange={(e) => commitChange({ ...model, infoName: e.target.value })}
                className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-800 dark:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>
          </div>
        </section>

        {/* Editable Document Content Blocks */}
        <div className="space-y-3">
          {model.blocks.length === 0 && (
            <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500">
              No content blocks yet. Use the toolbar above to add headings, paragraphs, procedural steps, or safety notices.
            </div>
          )}

          {model.blocks.map((blk, index) => {
            const isHighlighted = Boolean(blk.xmlId && blk.xmlId === highlightedXmlId);
            const ringClass = isHighlighted
              ? 'ring-2 ring-blue-600 border-blue-400 dark:border-blue-500'
              : 'border-slate-200 dark:border-slate-800';

            return (
              <div
                key={blk.id}
                onClick={() => setHighlightedElement(blk.xmlId || null, null)}
                className={`group rounded-lg border p-3.5 transition-colors ${ringClass} ${
                  blk.type === 'warning'
                    ? 'bg-red-50/60 dark:bg-red-950/20 border-red-200 dark:border-red-900/60'
                    : blk.type === 'caution'
                      ? 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/60'
                      : blk.type === 'note'
                        ? 'bg-blue-50/50 dark:bg-blue-950/20 border-blue-200 dark:border-blue-900/60'
                        : blk.type === 'unsupportedXml'
                          ? 'bg-slate-100/80 dark:bg-slate-800/60'
                          : 'bg-white dark:bg-slate-900'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {blk.type === 'warning'
                        ? 'WARNING'
                        : blk.type === 'caution'
                          ? 'CAUTION'
                          : blk.type === 'note'
                            ? 'NOTE'
                            : blk.type === 'procedureStep'
                              ? `STEP ${blk.stepNumber}`
                              : blk.type === 'unsupportedXml'
                                ? `PROTECTED <${blk.tagName}>`
                                : blk.type.toUpperCase()}
                    </span>
                    {blk.xmlId && <span>#{blk.xmlId}</span>}
                  </div>

                  <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100">
                    {blk.xmlId && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setHighlightedElement(blk.xmlId || null, null);
                        }}
                        title="Highlight traceability mapping"
                        aria-label={`Trace ${blk.type} block`}
                        className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-500"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        moveBlock(index, -1);
                      }}
                      disabled={index === 0}
                      aria-label={`Move block ${index + 1} up`}
                      className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-500 disabled:opacity-30"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        moveBlock(index, 1);
                      }}
                      disabled={index === model.blocks.length - 1}
                      aria-label={`Move block ${index + 1} down`}
                      className="p-1 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-500 disabled:opacity-30"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    {blk.type !== 'unsupportedXml' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteBlock(index);
                        }}
                        aria-label={`Delete block ${index + 1}`}
                        className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-950 text-slate-500 hover:text-red-700"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {blk.type === 'heading' && (
                  <input
                    type="text"
                    aria-label={`Section heading ${index + 1}`}
                    value={blk.title}
                    onChange={(e) => updateBlock(index, { title: e.target.value })}
                    className="w-full font-display text-base font-semibold bg-transparent border-b border-transparent focus:border-blue-500 outline-none text-slate-900 dark:text-slate-100 pb-0.5"
                  />
                )}

                {(blk.type === 'paragraph' || blk.type === 'warning' || blk.type === 'caution' || blk.type === 'note') && (
                  <InlineTipTapField
                    value={blk.text}
                    ariaLabel={`${blk.type} text ${index + 1}`}
                    onChange={(nextText) => updateBlock(index, { text: nextText })}
                  />
                )}

                {blk.type === 'procedureStep' && (
                  <div className="space-y-2">
                    <input
                      type="text"
                      placeholder="Optional step title"
                      aria-label={`Step ${blk.stepNumber} title`}
                      value={blk.title || ''}
                      onChange={(e) => updateBlock(index, { title: e.target.value || undefined })}
                      className="w-full text-xs font-semibold bg-transparent border-b border-slate-200 dark:border-slate-700 focus:border-blue-500 outline-none text-slate-800 dark:text-slate-200 pb-1"
                    />
                    <InlineTipTapField
                      value={blk.text}
                      ariaLabel={`Step ${blk.stepNumber} instruction`}
                      onChange={(nextText) => updateBlock(index, { text: nextText })}
                    />
                  </div>
                )}

                {blk.type === 'table' && (
                  <div className="space-y-2">
                    <input
                      type="text"
                      placeholder="Table title"
                      aria-label={`Table title ${index + 1}`}
                      value={blk.title || ''}
                      onChange={(e) => updateBlock(index, { title: e.target.value || undefined })}
                      className="w-full text-xs font-semibold bg-transparent border-b border-slate-200 dark:border-slate-700 outline-none pb-1"
                    />
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse border border-slate-200 dark:border-slate-700">
                        <thead>
                          <tr className="bg-slate-100 dark:bg-slate-800">
                            {blk.headers.map((h, hIdx) => (
                              <th key={hIdx} className="border border-slate-200 dark:border-slate-700 p-1.5">
                                <input
                                  type="text"
                                  aria-label={`Table header ${hIdx + 1}`}
                                  value={h}
                                  onChange={(e) => {
                                    const nextHeaders = [...blk.headers];
                                    nextHeaders[hIdx] = e.target.value;
                                    updateBlock(index, { headers: nextHeaders });
                                  }}
                                  className="w-full bg-transparent font-semibold outline-none"
                                />
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {blk.rows.map((row, rIdx) => (
                            <tr key={rIdx}>
                              {row.map((cell, cIdx) => (
                                <td key={cIdx} className="border border-slate-200 dark:border-slate-700 p-1.5">
                                  <input
                                    type="text"
                                    aria-label={`Table row ${rIdx + 1} col ${cIdx + 1}`}
                                    value={cell}
                                    onChange={(e) => {
                                      const nextRows = blk.rows.map((r, ri) =>
                                        ri === rIdx ? r.map((c, ci) => (ci === cIdx ? e.target.value : c)) : r
                                      );
                                      updateBlock(index, { rows: nextRows });
                                    }}
                                    className="w-full bg-transparent outline-none"
                                  />
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateBlock(index, { rows: [...blk.rows, blk.headers.map(() => 'New value')] })
                      }
                      className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      + Add Row
                    </button>
                  </div>
                )}

                {blk.type === 'figure' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">Figure Title</label>
                      <input
                        type="text"
                        value={blk.title}
                        onChange={(e) => updateBlock(index, { title: e.target.value })}
                        className="w-full h-8 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">Graphic ICN</label>
                      <input
                        type="text"
                        value={blk.icn}
                        onChange={(e) => updateBlock(index, { icn: e.target.value })}
                        className="w-full h-8 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-[11px] text-slate-500 mb-0.5">Figure Caption</label>
                      <input
                        type="text"
                        value={blk.caption}
                        onChange={(e) => updateBlock(index, { caption: e.target.value })}
                        className="w-full h-8 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                  </div>
                )}

                {blk.type === 'list' && (
                  <div className="space-y-1.5">
                    {blk.items.map((item, iIdx) => (
                      <div key={iIdx} className="flex items-center gap-2 text-sm">
                        <span className="font-mono text-xs text-slate-400 w-5">{blk.ordered ? `${iIdx + 1}.` : '•'}</span>
                        <input
                          type="text"
                          value={item}
                          onChange={(e) => {
                            const nextItems = blk.items.map((x, xi) => (xi === iIdx ? e.target.value : x));
                            updateBlock(index, { items: nextItems });
                          }}
                          className="flex-1 bg-transparent border-b border-slate-200 dark:border-slate-800 focus:border-blue-500 outline-none py-0.5"
                        />
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => updateBlock(index, { items: [...blk.items, 'New list item'] })}
                      className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      + Add Item
                    </button>
                  </div>
                )}

                {blk.type === 'reference' && (
                  <div className="text-xs font-mono text-blue-700 dark:text-blue-400">
                    Reference ({blk.refType}): {blk.label} → {blk.targetId}
                  </div>
                )}

                {blk.type === 'unsupportedXml' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                      <Lock className="w-3.5 h-3.5" />
                      <span>Protected XML element preserved verbatim during serialization</span>
                    </div>
                    <pre className="text-[11px] font-mono bg-white dark:bg-slate-900 p-2 rounded border border-slate-200 dark:border-slate-700 overflow-x-auto text-slate-600 dark:text-slate-400">
                      {blk.rawXml}
                    </pre>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
