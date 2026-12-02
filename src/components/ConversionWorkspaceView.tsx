import { useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Code2 } from 'lucide-react';
import { formatDmc, recommendInfoCodeForDmType } from '../s1000d/dmc';
import type { ContentCategory, DataModuleType } from '../s1000d/types';
import { useStudioStore } from '../store/useStudioStore';

const CATEGORY_OPTIONS: ContentCategory[] = [
  'system_description',
  'component_description',
  'functional_description',
  'technical_spec',
  'general_info',
  'procedure_step',
  'maintenance',
  'inspection',
  'removal',
  'installation',
  'replacement',
  'cleaning',
  'testing',
  'troubleshooting',
  'warning',
  'caution',
  'note',
  'table',
  'figure',
  'reference',
  'list',
  'needs_review',
];

export function ConversionWorkspaceView() {
  const projects = useStudioStore((s) => s.projects);
  const activeProjectId = useStudioStore((s) => s.activeProjectId);
  const sourceDocuments = useStudioStore((s) => s.sourceDocuments);
  const activeDocumentId = useStudioStore((s) => s.activeDocumentId);
  const updateBlockClassification = useStudioStore((s) => s.updateBlockClassification);
  const updateExtractedBlockText = useStudioStore((s) => s.updateExtractedBlockText);
  const generateDataModule = useStudioStore((s) => s.generateDataModule);

  const project = projects.find((p) => p.id === activeProjectId) || projects[0];
  const docs = sourceDocuments.filter((d) => d.projectId === activeProjectId);
  const activeDoc = docs.find((d) => d.id === activeDocumentId) || docs[0];

  const [filterMode, setFilterMode] = useState<'all' | 'needs_review'>('all');
  const [dmType, setDmType] = useState<DataModuleType>('procedural');
  const [techName, setTechName] = useState(activeDoc?.pdfTitle || 'Main Hydraulic Actuator Assembly');
  const [subSystemCode, setSubSystemCode] = useState('1');
  const [subSubSystemCode, setSubSubSystemCode] = useState('1');
  const [assyCode, setAssyCode] = useState('00');
  const [infoCode, setInfoCode] = useState(recommendInfoCodeForDmType('procedural').infoCode);
  const [mappingMinimized, setMappingMinimized] = useState(false);

  if (!activeDoc) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        No source PDF uploaded yet. Go to PDF Import first.
      </div>
    );
  }

  const clsMap = new Map(activeDoc.classifications.map((c) => [c.blockId, c]));
  const needsReviewBlocks = activeDoc.extractedBlocks.filter((b) => clsMap.get(b.id)?.needsReview);
  const visibleBlocks =
    filterMode === 'needs_review' ? needsReviewBlocks : activeDoc.extractedBlocks;

  const previewDmc = formatDmc({
    modelIdentCode: project?.modelIdentCode || '',
    systemDiffCode: project?.systemDiffCode || '',
    systemCode: project?.systemCode || '',
    subSystemCode,
    subSubSystemCode,
    assyCode,
    disassyCode: '00',
    disassyCodeVariant: 'A',
    infoCode,
    infoCodeVariant: 'A',
    itemLocationCode: 'A',
  });

  const handleGenerate = () => {
    generateDataModule({
      docId: activeDoc.id,
      dmType,
      techName: techName.trim() || 'Unspecified System',
      dmCodeOverride: {
        subSystemCode,
        subSubSystemCode,
        assyCode,
        infoCode,
      },
    });
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold text-slate-900 dark:text-slate-100">
            Conversion Workspace &amp; Content Classification
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Source: {activeDoc.filename} · {activeDoc.extractedBlocks.length} blocks ·{' '}
            {needsReviewBlocks.length} flagged NEEDS REVIEW
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerate}
          disabled={activeDoc.ocrRequired}
          className="h-9 px-4 inline-flex items-center gap-2 rounded-md bg-blue-700 hover:bg-blue-800 text-xs font-medium text-white disabled:opacity-40 whitespace-nowrap"
        >
          <Code2 className="w-4 h-4" />
          <span>Generate S1000D Issue 4.2 XML</span>
        </button>
      </div>

      {/* Target Data Module Configuration */}
      <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-display font-semibold">Target S1000D Data Module Mapping</h2>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-blue-700 dark:text-blue-400">{previewDmc}</span>
            <button
              type="button"
              onClick={() => setMappingMinimized((m) => !m)}
              aria-expanded={!mappingMinimized}
              aria-label={mappingMinimized ? 'Expand Data Module Mapping panel' : 'Minimize Data Module Mapping panel'}
              className="h-6 w-6 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {mappingMinimized ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {!mappingMinimized && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
          <div className="lg:col-span-2">
            <label htmlFor="conv-tech-name" className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
              Technical Name (techName)
            </label>
            <input
              id="conv-tech-name"
              type="text"
              value={techName}
              onChange={(e) => setTechName(e.target.value)}
              className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
          </div>
          <div>
            <label htmlFor="conv-dm-type" className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
              Data Module Type
            </label>
            <select
              id="conv-dm-type"
              value={dmType}
              onChange={(e) => {
                const next = e.target.value as DataModuleType;
                setDmType(next);
                setInfoCode(recommendInfoCodeForDmType(next).infoCode);
              }}
              className="w-full h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 capitalize"
            >
              <option value="descriptive">Descriptive (040A)</option>
              <option value="procedural">Procedural (520A)</option>
              <option value="fault">Fault Isolation (410A)</option>
              <option value="crew">Crew/Operator (130A)</option>
              <option value="ipd">Illustrated Parts (941A)</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">Sub / SubSub</label>
            <div className="flex gap-1.5">
              <input
                type="text"
                maxLength={1}
                value={subSystemCode}
                onChange={(e) => setSubSystemCode(e.target.value.toUpperCase())}
                className="w-1/2 h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
              <input
                type="text"
                maxLength={1}
                value={subSubSystemCode}
                onChange={(e) => setSubSubSystemCode(e.target.value.toUpperCase())}
                className="w-1/2 h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">Assy Code</label>
            <input
              type="text"
              maxLength={4}
              value={assyCode}
              onChange={(e) => setAssyCode(e.target.value.toUpperCase())}
              className="w-full h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">Info Code</label>
            <input
              type="text"
              maxLength={3}
              value={infoCode}
              onChange={(e) => setInfoCode(e.target.value.toUpperCase())}
              className="w-full h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
            />
          </div>
          </div>
        )}
      </section>

      {/* Filter Tabs */}
      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex rounded border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`px-3 py-1 rounded font-medium ${
              filterMode === 'all'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            All Extracted Blocks ({activeDoc.extractedBlocks.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('needs_review')}
            className={`px-3 py-1 rounded font-medium ${
              filterMode === 'needs_review'
                ? 'bg-white dark:bg-slate-900 text-amber-800 dark:text-amber-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            NEEDS REVIEW ({needsReviewBlocks.length})
          </button>
        </div>

        {needsReviewBlocks.length === 0 ? (
          <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="w-4 h-4" /> All extracted blocks classified
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4" /> {needsReviewBlocks.length} uncertain block(s) flagged for review
          </span>
        )}
      </div>

      {/* Classification Table */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500">
              <th className="py-2.5 px-3">Page</th>
              <th className="py-2.5 px-3">Extracted Source Text (Editable)</th>
              <th className="py-2.5 px-3">Classification</th>
              <th className="py-2.5 px-3">Confidence</th>
              <th className="py-2.5 px-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {visibleBlocks.map((b) => {
              const cls = clsMap.get(b.id);
              const cat = cls?.category || 'general_info';
              return (
                <tr
                  key={b.id}
                  className={`border-b border-slate-100 dark:border-slate-800/60 ${
                    cls?.needsReview ? 'bg-amber-50/40 dark:bg-amber-950/20' : ''
                  }`}
                >
                  <td className="py-2.5 px-3 font-mono tabular-nums align-top">p.{b.pageNumber}</td>
                  <td className="py-2.5 px-3 align-top">
                    <textarea
                      rows={2}
                      value={b.originalText}
                      onChange={(e) => updateExtractedBlockText(activeDoc.id, b.id, e.target.value)}
                      className="w-full p-1.5 rounded border border-slate-200 dark:border-slate-700 bg-transparent text-xs focus:border-blue-500 outline-none"
                    />
                    {cls?.reviewerNote && (
                      <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">{cls.reviewerNote}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 align-top">
                    <select
                      aria-label={`Classification for block ${b.id}`}
                      value={cat}
                      onChange={(e) =>
                        updateBlockClassification(activeDoc.id, b.id, e.target.value as ContentCategory)
                      }
                      className="h-8 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                    >
                      {CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2.5 px-3 font-mono tabular-nums align-top">
                    {Math.round((cls?.confidence ?? b.confidence) * 100)}%
                  </td>
                  <td className="py-2.5 px-3 align-top whitespace-nowrap">
                    {cls?.needsReview ? (
                      <span className="text-amber-800 dark:text-amber-300 font-medium">NEEDS REVIEW</span>
                    ) : cls?.userCorrected ? (
                      <span className="text-blue-700 dark:text-blue-400 font-medium">Author Verified</span>
                    ) : (
                      <span className="text-emerald-700 dark:text-emerald-400">Classified</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
