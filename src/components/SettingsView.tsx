import React, { useRef, useState } from 'react';
import { CheckCircle2, Clock, Trash2, Upload } from 'lucide-react';
import { extractBrexRulesFromXml } from '../s1000d/validator';
import { useStudioStore } from '../store/useStudioStore';

export function SettingsView() {
  const resources = useStudioStore((s) => s.resources);
  const loadOfficialSchemaFile = useStudioStore((s) => s.loadOfficialSchemaFile);
  const loadOfficialBrexFile = useStudioStore((s) => s.loadOfficialBrexFile);
  const loadProjectBrexFile = useStudioStore((s) => s.loadProjectBrexFile);
  const setApprovedStylesheet = useStudioStore((s) => s.setApprovedStylesheet);
  const clearValidationResources = useStudioStore((s) => s.clearValidationResources);

  const [stylesheetInput, setStylesheetInput] = useState(resources.approvedStylesheetName || '');
  const [resourceStatusMsg, setResourceStatusMsg] = useState<string | null>(null);
  const xsdInputRef = useRef<HTMLInputElement>(null);
  const officialBrexInputRef = useRef<HTMLInputElement>(null);
  const projectBrexInputRef = useRef<HTMLInputElement>(null);

  const handleXsdUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    for (const f of files) {
      const text = await f.text();
      loadOfficialSchemaFile(f.name, text);
    }
    if (files.length > 0) {
      setResourceStatusMsg(`Loaded ${files.length} official S1000D Issue 4.2 XSD file(s) and revalidated modules.`);
    }
  };

  const handleBrexUpload = async (e: React.ChangeEvent<HTMLInputElement>, isOfficial: boolean) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    if (isOfficial) {
      loadOfficialBrexFile(file.name, text);
      setResourceStatusMsg(`Loaded Official Generic BREX "${file.name}" and executed XPath rules.`);
    } else {
      loadProjectBrexFile(text);
      setResourceStatusMsg(`Loaded Project BREX "${file.name}" and executed XPath rules.`);
    }
  };

  const loadedBrexRules = resources.officialBrexXml
    ? extractBrexRulesFromXml(resources.officialBrexXml).rules
    : resources.projectBrexXml
      ? extractBrexRulesFromXml(resources.projectBrexXml).rules
      : [];

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold text-slate-900 dark:text-slate-100">
            Official S1000D Issue 4.2 Resources &amp; Settings
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Import official S1000D Issue 4.2 XSD schemas (ProductID=33) and Generic Default BREX XML to activate full compliance verification.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            clearValidationResources();
            setStylesheetInput('');
            setResourceStatusMsg('Cleared loaded XSD/BREX resources. Compliance gates returned to VALIDATION PENDING.');
          }}
          className="h-8 px-3 inline-flex items-center gap-1.5 rounded border border-slate-300 dark:border-slate-700 text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <Trash2 className="w-3.5 h-3.5" /> Reset Resources
        </button>
      </div>

      {resourceStatusMsg && (
        <div className="rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/40 p-3 text-xs text-blue-900 dark:text-blue-200">
          {resourceStatusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Official XSD Upload */}
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-display font-semibold">Official Issue 4.2 XSD Schemas</h2>
            {Object.keys(resources.officialSchemas).length > 0 ? (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4" /> Loaded
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
                <Clock className="w-4 h-4" /> Pending
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            Upload official S1000D Issue 4.2 schema files (e.g., <code className="font-mono">descript.xsd</code>,{' '}
            <code className="font-mono">proced.xsd</code>) from the official S1000D distribution. Never fabricated locally.
          </p>
          <button
            type="button"
            onClick={() => xsdInputRef.current?.click()}
            className="inline-flex items-center gap-2 h-8 px-3 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import .xsd Schema Files</span>
          </button>
          <input
            ref={xsdInputRef}
            type="file"
            multiple
            accept=".xsd,.dtd,.xml"
            aria-label="Import official Issue 4.2 XSD schema files"
            onChange={(e) => void handleXsdUpload(e)}
            className="hidden"
          />
          {Object.keys(resources.officialSchemas).length > 0 && (
            <div className="text-xs font-mono text-slate-600 dark:text-slate-300">
              Loaded: {Object.keys(resources.officialSchemas).join(', ')}
            </div>
          )}
        </section>

        {/* Official Generic BREX Upload */}
        <section className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-display font-semibold">Official Generic Default BREX (4.2)</h2>
            {resources.officialBrexXml ? (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4" /> Loaded
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
                <Clock className="w-4 h-4" /> Pending
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            Upload the official Issue 4.2 generic BREX data module XML (<code className="font-mono">022A</code>). Rules are evaluated via XPath against every data module.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => officialBrexInputRef.current?.click()}
              className="inline-flex items-center gap-2 h-8 px-3 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import Official BREX XML</span>
            </button>
            <input
              ref={officialBrexInputRef}
              type="file"
              accept=".xml"
              aria-label="Import official Generic BREX XML"
              onChange={(e) => void handleBrexUpload(e, true)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => projectBrexInputRef.current?.click()}
              className="inline-flex items-center gap-2 h-8 px-3 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import Project BREX XML</span>
            </button>
            <input
              ref={projectBrexInputRef}
              type="file"
              accept=".xml"
              aria-label="Import project BREX XML"
              onChange={(e) => void handleBrexUpload(e, false)}
              className="hidden"
            />
          </div>
          {loadedBrexRules.length > 0 && (
            <div className="text-xs text-slate-600 dark:text-slate-300">
              Parsed {loadedBrexRules.length} executable XPath <code className="font-mono">structureObjectRule</code> entries.
            </div>
          )}
        </section>

        {/* Publication XSLT Stylesheet Configuration */}
        <section className="md:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="text-sm font-display font-semibold">Publication Stylesheet Configuration</h2>
          <p className="text-xs text-slate-500">
            When no project-approved XSLT stylesheet is specified, generated PDFs are clearly marked as non-approved development previews.
          </p>
          <div className="flex gap-2 max-w-xl">
            <input
              type="text"
              value={stylesheetInput}
              onChange={(e) => setStylesheetInput(e.target.value)}
              placeholder="e.g., S1000D-4.2-FO-Approved-RevB.xsl"
              className="flex-1 h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono"
            />
            <button
              type="button"
              onClick={() => {
                setApprovedStylesheet(stylesheetInput.trim() || null);
                setResourceStatusMsg(
                  stylesheetInput.trim()
                    ? `Configured approved stylesheet: ${stylesheetInput.trim()}`
                    : 'Cleared approved stylesheet; PDF viewer will show development preview label.'
                );
              }}
              className="h-8 px-3 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium whitespace-nowrap"
            >
              Save Stylesheet Setting
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
