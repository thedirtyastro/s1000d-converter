import React, { useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, ChevronDown, ChevronUp, FileText, Upload } from 'lucide-react';
import type { SourceDocumentRecord } from '../s1000d/types';
import { useStudioStore } from '../store/useStudioStore';

export function PdfImportView() {
  const activeProjectId = useStudioStore((s) => s.activeProjectId);
  const sourceDocuments = useStudioStore((s) => s.sourceDocuments);
  const activeDocumentId = useStudioStore((s) => s.activeDocumentId);
  const setActiveDocumentId = useStudioStore((s) => s.setActiveDocumentId);
  const addSourceDocument = useStudioStore((s) => s.addSourceDocument);
  const setActiveNav = useStudioStore((s) => s.setActiveNav);

  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [duplicateNotice, setDuplicateNotice] = useState<string | null>(null);
  const [docsMinimized, setDocsMinimized] = useState(false);
  const [previewMinimized, setPreviewMinimized] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const projectDocs = sourceDocuments.filter((d) => d.projectId === activeProjectId);
  const activeDoc = projectDocs.find((d) => d.id === activeDocumentId) || projectDocs[0];

  const processPdfFile = async (file: File) => {
    setUploadError(null);
    setDuplicateNotice(null);
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setUploadError('Only digital PDF (.pdf) documents are supported.');
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setUploadError('File exceeds maximum 25 MB upload limit.');
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/engine/extract-pdf', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'PDF extraction failed.');
      }

      const dup = projectDocs.find((d) => d.checksumSha256 === data.report.checksumSha256);
      if (dup) {
        setDuplicateNotice(
          `Duplicate checksum detected: "${dup.filename}" already exists in this project. Extracted copy added for comparison.`
        );
      }

      const newDoc: SourceDocumentRecord = {
        id: `doc-${Date.now()}`,
        projectId: activeProjectId,
        filename: file.name,
        fileSizeBytes: file.size,
        checksumSha256: data.report.checksumSha256,
        pageCount: data.report.pageCount,
        pdfTitle: data.report.pdfTitle,
        pdfAuthor: data.report.pdfAuthor,
        pdfCreationDate: data.report.pdfCreationDate,
        ocrRequired: data.report.ocrRequired,
        extractionStatus: data.report.ocrRequired ? 'ocr_required' : 'extracted',
        extractionReport: data.report,
        extractedBlocks: data.blocks,
        classifications: data.classifications,
        pdfBase64: data.pdfBase64,
        createdAt: new Date().toISOString(),
      };
      addSourceDocument(newDoc);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'PDF upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleLoadSamplePdf = async () => {
    setUploadError(null);
    setDuplicateNotice(null);
    setUploading(true);
    try {
      const res = await fetch('/api/engine/sample-pdf');
      if (!res.ok) throw new Error('Failed to fetch sample technical PDF.');
      const blob = await res.blob();
      const file = new File([blob], 'ATA-29-11-00-Hydraulic-Actuator-Sample.pdf', { type: 'application/pdf' });
      await processPdfFile(file);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Sample load failed');
      setUploading(false);
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold text-slate-900 dark:text-slate-100">
            Digital PDF Import &amp; Layout-Aware Extraction
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Extracts selectable text, page bounding boxes, reading order, tables, warnings, cautions, notes, and engineering measurements.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleLoadSamplePdf()}
          disabled={uploading}
          className="h-9 px-3.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          Load Sample Digital Technical PDF
        </button>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void processPdfFile(f);
        }}
        className={`rounded-lg border-2 border-dashed p-8 text-center transition-colors ${
          dragActive
            ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
        }`}
      >
        <Upload className="w-8 h-8 mx-auto text-slate-400 mb-3" />
        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
          Drag and drop a digital technical PDF here, or browse from disk
        </p>
        <p className="text-xs text-slate-500 mt-1">
          Max 25 MB · SHA-256 duplicate detection · Image-only PDFs automatically flagged for OCR
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void processPdfFile(f);
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="mt-4 h-9 px-4 rounded-md bg-blue-700 hover:bg-blue-800 text-xs font-medium text-white disabled:opacity-50"
        >
          {uploading ? 'Extracting PDF Content...' : 'Browse PDF File'}
        </button>
      </div>

      {uploadError && (
        <div className="rounded-lg border border-red-200 bg-red-50 dark:bg-red-950/40 dark:border-red-900 p-3.5 text-xs text-red-800 dark:text-red-300">
          {uploadError}
        </div>
      )}

      {duplicateNotice && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-900 p-3.5 text-xs text-amber-800 dark:text-amber-300">
          {duplicateNotice}
        </div>
      )}

      {/* Uploaded Documents & Extraction Report */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Source Documents</h2>
            <button
              type="button"
              onClick={() => setDocsMinimized((v) => !v)}
              aria-expanded={!docsMinimized}
              aria-label={docsMinimized ? 'Expand Source Documents panel' : 'Minimize Source Documents panel'}
              className="h-6 w-6 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {docsMinimized ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          </div>
          {!docsMinimized &&
            projectDocs.map((doc) => (
              <button
                key={doc.id}
                type="button"
                onClick={() => setActiveDocumentId(doc.id)}
                className={`w-full text-left p-3.5 rounded-lg border transition-colors ${
                  doc.id === activeDoc?.id
                    ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <FileText className="w-4 h-4 shrink-0 text-blue-700" />
                  <span className="truncate">{doc.filename}</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                  {doc.pageCount} pages · {doc.extractedBlocks.length} blocks · {(doc.fileSizeBytes / 1024).toFixed(1)} KB
                </div>
              </button>
            ))}
        </div>

        {activeDoc && (
          <div className="lg:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-display font-semibold">{activeDoc.filename}</h2>
                <div className="text-xs text-slate-500 font-mono mt-0.5">
                  SHA-256: {activeDoc.checksumSha256.slice(0, 24)}...
                </div>
              </div>
              <div className="flex items-center gap-2">
                {!activeDoc.ocrRequired && (
                  <button
                    type="button"
                    onClick={() => setActiveNav('conversion')}
                    className="h-8 px-3.5 inline-flex items-center gap-1.5 rounded bg-blue-700 hover:bg-blue-800 text-xs font-medium text-white whitespace-nowrap"
                  >
                    <span>Classify &amp; Convert</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewMinimized((v) => !v)}
                  aria-expanded={!previewMinimized}
                  aria-label={previewMinimized ? 'Expand Extraction Report panel' : 'Minimize Extraction Report panel'}
                  className="h-8 w-8 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {previewMinimized ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {!previewMinimized && (
              <>

            {activeDoc.ocrRequired ? (
              <div className="rounded border border-red-300 bg-red-50 dark:bg-red-950/50 dark:border-red-900 p-4 flex items-start gap-3 text-xs text-red-900 dark:text-red-200">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <div>
                  <div className="font-semibold">OCR Required — Image-Only PDF Detected</div>
                  <p className="mt-1">{activeDoc.extractionReport.ocrWarning}</p>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-500">Pages</div>
                    <div className="font-mono font-bold text-sm tabular-nums">{activeDoc.pageCount}</div>
                  </div>
                  <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-500">Extracted Blocks</div>
                    <div className="font-mono font-bold text-sm tabular-nums">{activeDoc.extractedBlocks.length}</div>
                  </div>
                  <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-500">Headers/Footers</div>
                    <div className="font-mono font-bold text-sm tabular-nums">
                      {activeDoc.extractionReport.repeatedHeadersFootersCount}
                    </div>
                  </div>
                  <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-500">Author</div>
                    <div className="font-medium truncate">{activeDoc.pdfAuthor || 'Unspecified'}</div>
                  </div>
                </div>

                <div className="overflow-x-auto max-h-80 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <tr>
                        <th className="py-2 px-3">Page</th>
                        <th className="py-2 px-3">BBox</th>
                        <th className="py-2 px-3">Detected Type</th>
                        <th className="py-2 px-3">Extracted Text</th>
                        <th className="py-2 px-3">Units</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeDoc.extractedBlocks.map((b) => (
                        <tr key={b.id} className="border-b border-slate-100 dark:border-slate-800/60">
                          <td className="py-2 px-3 font-mono tabular-nums">p.{b.pageNumber}</td>
                          <td className="py-2 px-3 font-mono text-[11px] tabular-nums text-slate-500">
                            {b.bbox.x},{b.bbox.y}
                          </td>
                          <td className="py-2 px-3 font-mono">{b.rawCategory}</td>
                          <td className="py-2 px-3 max-w-md">{b.originalText}</td>
                          <td className="py-2 px-3 font-mono text-[11px] text-blue-700 dark:text-blue-400">
                            {b.measurements.join(', ') || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Digital text extraction complete. Proceed to Conversion Workspace to verify classifications and generate S1000D XML.</span>
                </div>
              </>
            )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
