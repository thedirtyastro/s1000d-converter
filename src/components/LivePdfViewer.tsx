import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { ChevronLeft, ChevronRight, Download, Maximize2, Printer, Search, ZoomIn, ZoomOut } from 'lucide-react';
import type { NormalizedDocumentModel } from '../s1000d/types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export function LivePdfViewer({
  model,
  xmlContent,
  dmCode,
  approvedStylesheetName,
  hasSyntaxError,
}: {
  model: NormalizedDocumentModel;
  xmlContent: string;
  dmCode: string;
  approvedStylesheetName: string | null;
  hasSyntaxError: boolean;
}) {
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [numPages, setNumPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [scale, setScale] = useState(1.1);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState<number[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Fetch freshly generated PDF from server whenever XML/model updates
  useEffect(() => {
    if (hasSyntaxError) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch('/api/engine/publish-pdf', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, approvedStylesheetName }),
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || 'PDF publication rendering failed.');
        }
        const buf = new Uint8Array(await res.arrayBuffer());
        if (!cancelled) {
          setPdfBytes(buf);
          setCurrentPage(1);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'PDF generation failed');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [model, xmlContent, approvedStylesheetName, hasSyntaxError]);

  // Render active page via PDF.js
  useEffect(() => {
    if (!pdfBytes || !canvasRef.current) return;
    let cancelled = false;
    let renderTask: { cancel?: () => void } | null = null;

    (async () => {
      try {
        const doc = await pdfjsLib.getDocument({ data: new Uint8Array(pdfBytes) }).promise;
        if (cancelled) return;
        setNumPages(doc.numPages);
        const safePage = Math.min(Math.max(currentPage, 1), doc.numPages);
        const page = await doc.getPage(safePage);
        if (cancelled || !canvasRef.current) return;

        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const task = page.render({ canvasContext: ctx, viewport, canvas });
        renderTask = task;
        await task.promise;
      } catch (err) {
        if (!cancelled && !(err instanceof Error && err.name === 'RenderingCancelledException')) {
          setError(err instanceof Error ? err.message : 'PDF.js render failure');
        }
      }
    })();

    return () => {
      cancelled = true;
      if (renderTask?.cancel) renderTask.cancel();
    };
  }, [pdfBytes, currentPage, scale]);

  // Search text across PDF pages
  const handleSearch = async () => {
    if (!pdfBytes || !searchQuery.trim()) {
      setSearchMatches([]);
      return;
    }
    const q = searchQuery.toLowerCase();
    const doc = await pdfjsLib.getDocument({ data: new Uint8Array(pdfBytes) }).promise;
    const matchedPages: number[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const text = tc.items.map((it) => ('str' in it ? it.str : '')).join(' ').toLowerCase();
      if (text.includes(q)) matchedPages.push(p);
    }
    setSearchMatches(matchedPages);
    if (matchedPages.length > 0) setCurrentPage(matchedPages[0]);
  };

  const handleFitWidth = () => {
    if (!containerRef.current) return;
    const avail = containerRef.current.clientWidth - 48;
    setScale(Math.max(0.6, Math.min(2.0, avail / 595.28)));
  };

  const handleFitPage = () => {
    if (!containerRef.current) return;
    const availH = containerRef.current.clientHeight - 48;
    setScale(Math.max(0.5, Math.min(1.6, availH / 841.89)));
  };

  const handleDownload = () => {
    if (!pdfBytes) return;
    const blob = new Blob([pdfBytes.slice().buffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${dmCode}_preview.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrint = () => {
    if (!pdfBytes) return;
    const blob = new Blob([pdfBytes.slice().buffer], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    iframe.src = url;
    document.body.appendChild(iframe);
    iframe.onload = () => {
      iframe.contentWindow?.print();
      setTimeout(() => {
        document.body.removeChild(iframe);
        URL.revokeObjectURL(url);
      }, 1500);
    };
  };

  return (
    <div className="flex flex-col h-full bg-slate-100 dark:bg-slate-950">
      {/* PDF Viewer Controls */}
      <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={currentPage <= 1}
            aria-label="Previous PDF page"
            className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-mono text-xs tabular-nums px-1.5 text-slate-700 dark:text-slate-300">
            Page {currentPage} / {numPages}
          </span>
          <button
            type="button"
            onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
            disabled={currentPage >= numPages}
            aria-label="Next PDF page"
            className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <span className="mx-1 h-4 w-px bg-slate-300 dark:bg-slate-700" aria-hidden="true" />

          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.5, Math.round((s - 0.15) * 100) / 100))}
            aria-label="Zoom out PDF"
            className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-xs tabular-nums w-12 text-center text-slate-700 dark:text-slate-300">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(2.2, Math.round((s + 0.15) * 100) / 100))}
            aria-label="Zoom in PDF"
            className="h-7 w-7 inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFitWidth}
            className="h-7 px-2 rounded border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 whitespace-nowrap"
          >
            Fit Width
          </button>
          <button
            type="button"
            onClick={handleFitPage}
            className="h-7 px-2 rounded border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 whitespace-nowrap inline-flex items-center gap-1"
          >
            <Maximize2 className="w-3 h-3" /> Fit Page
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded overflow-hidden">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleSearch();
              }}
              placeholder="Search PDF..."
              aria-label="Search PDF text"
              className="h-7 w-28 px-2 text-xs bg-white dark:bg-slate-800 outline-none"
            />
            <button
              type="button"
              onClick={() => void handleSearch()}
              aria-label="Run PDF search"
              className="h-7 px-2 bg-slate-50 dark:bg-slate-800 border-l border-slate-200 dark:border-slate-700 hover:bg-slate-100"
            >
              <Search className="w-3.5 h-3.5" />
            </button>
          </div>
          {searchMatches.length > 0 && (
            <span className="text-[11px] font-mono text-blue-700 dark:text-blue-400">
              p.{searchMatches.join(',')}
            </span>
          )}
          <button
            type="button"
            onClick={handlePrint}
            disabled={!pdfBytes}
            aria-label="Print PDF"
            className="h-7 px-2 inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-100 disabled:opacity-40"
          >
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
          <button
            type="button"
            onClick={handleDownload}
            disabled={!pdfBytes}
            className="h-7 px-2.5 inline-flex items-center gap-1 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:opacity-90 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> PDF
          </button>
        </div>
      </div>

      {/* Preview compliance banner */}
      <div className="px-3 py-1.5 border-b border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 text-[11px] text-amber-900 dark:text-amber-300 flex items-center justify-between">
        <span>
          {approvedStylesheetName
            ? `Active Stylesheet: ${approvedStylesheetName}`
            : 'Non-Approved Development Preview Renderer (S1000D 4.2 fallback stylesheet active)'}
        </span>
        {loading && <span className="font-mono">Rendering PDF...</span>}
      </div>

      {hasSyntaxError && (
        <div className="px-3 py-2 bg-red-50 dark:bg-red-950/60 border-b border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-300">
          XML contains syntax errors — showing last valid published PDF until XML is repaired.
        </div>
      )}

      {error && (
        <div className="p-4 m-4 rounded border border-red-200 bg-red-50 text-xs text-red-800">{error}</div>
      )}

      {/* PDF Canvas Viewport */}
      <div ref={containerRef} className="flex-1 overflow-auto p-6 flex justify-center items-start">
        <div className="bg-white shadow-sm border border-slate-200">
          <canvas ref={canvasRef} data-testid="live-pdf-canvas" />
        </div>
      </div>
    </div>
  );
}
