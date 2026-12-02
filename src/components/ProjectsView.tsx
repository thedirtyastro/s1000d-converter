import React, { useState } from 'react';
import { AlertTriangle, Plus } from 'lucide-react';
import type { DataModuleType } from '../s1000d/types';
import { useStudioStore } from '../store/useStudioStore';

const DM_TYPE_OPTIONS: DataModuleType[] = [
  'descriptive',
  'procedural',
  'fault',
  'crew',
  'ipd',
  'wiring',
  'schematic',
  'process',
  'maintenance',
];

export function ProjectsView() {
  const projects = useStudioStore((s) => s.projects);
  const activeProjectId = useStudioStore((s) => s.activeProjectId);
  const setActiveProjectId = useStudioStore((s) => s.setActiveProjectId);
  const createProject = useStudioStore((s) => s.createProject);
  const updateProject = useStudioStore((s) => s.updateProject);
  const setActiveNav = useStudioStore((s) => s.setActiveNav);

  const activeProject = projects.find((p) => p.id === activeProjectId) || projects[0];
  const [showNewForm, setShowNewForm] = useState(false);

  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newModel, setNewModel] = useState('');
  const [newSysDiff, setNewSysDiff] = useState('A');
  const [newSysCode, setNewSysCode] = useState('');
  const [newRpcCode, setNewRpcCode] = useState('');
  const [newRpcName, setNewRpcName] = useState('');
  const [newOrigCode, setNewOrigCode] = useState('');
  const [newOrigName, setNewOrigName] = useState('');
  const [newBrexCode, setNewBrexCode] = useState('DMC-S1000D-A-04-10-0301-00A-022A-D');
  const [formError, setFormError] = useState<string | null>(null);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      setFormError('Project name is required.');
      return;
    }
    setFormError(null);
    createProject({
      name: newName.trim(),
      description: newDesc.trim(),
      s1000dIssue: '4.2',
      modelIdentCode: newModel.trim().toUpperCase(),
      systemDiffCode: newSysDiff.trim().toUpperCase(),
      systemCode: newSysCode.trim().toUpperCase(),
      snsConfig: {},
      responsiblePartnerCode: newRpcCode.trim().toUpperCase(),
      responsiblePartnerName: newRpcName.trim(),
      originatorCode: newOrigCode.trim().toUpperCase(),
      originatorName: newOrigName.trim(),
      languageIsoCode: 'en',
      countryIsoCode: 'US',
      securityClassification: '01',
      applicableDmTypes: ['descriptive', 'procedural', 'fault', 'ipd'],
      brexDmCode: newBrexCode.trim(),
    });
    setNewName('');
    setNewDesc('');
    setShowNewForm(false);
  };

  const configWarnings: string[] = [];
  if (activeProject) {
    if (!activeProject.modelIdentCode) configWarnings.push('Model Identification Code (modelIdentCode) is not configured.');
    if (!activeProject.systemCode) configWarnings.push('Default System Code (SNS) is not configured.');
    if (!activeProject.originatorCode || !activeProject.originatorName)
      configWarnings.push('Originator CAGE code or name is missing.');
    if (!activeProject.responsiblePartnerCode || !activeProject.responsiblePartnerName)
      configWarnings.push('Responsible Partner Company CAGE code or name is missing.');
    if (!activeProject.officialSchemasLoaded)
      configWarnings.push('Official S1000D Issue 4.2 XSD schemas are not loaded (Validation will report PENDING).');
    if (!activeProject.officialBrexLoaded)
      configWarnings.push('Official Generic Default BREX XML is not loaded (BREX gate will report PENDING).');
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold text-slate-900 dark:text-slate-100">
            S1000D Projects &amp; DMC Configuration
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Configure Issue 4.2 project identifiers, SNS structure, BREX reference, and security defaults. Missing identifiers are flagged rather than invented.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowNewForm((v) => !v)}
          className="h-9 px-4 inline-flex items-center gap-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-xs font-medium text-white whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>New S1000D Project</span>
        </button>
      </div>

      {showNewForm && (
        <form
          onSubmit={handleCreate}
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <h2 className="text-sm font-display font-semibold">Create New Technical Publication Project</h2>
          {formError && <p className="text-xs text-red-700">{formError}</p>}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="md:col-span-2">
              <label htmlFor="new-proj-name" className="block font-medium mb-1">
                Project Name *
              </label>
              <input
                id="new-proj-name"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g., H160 Avionics Maintenance Suite"
                className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label htmlFor="new-proj-model" className="block font-medium mb-1">
                Model Ident Code
              </label>
              <input
                id="new-proj-model"
                type="text"
                value={newModel}
                onChange={(e) => setNewModel(e.target.value)}
                placeholder="e.g., H160M"
                className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label htmlFor="new-proj-sysdiff" className="block font-medium mb-1">
                System Diff Code
              </label>
              <input
                id="new-proj-sysdiff"
                type="text"
                value={newSysDiff}
                onChange={(e) => setNewSysDiff(e.target.value)}
                className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label htmlFor="new-proj-syscode" className="block font-medium mb-1">
                System Code (SNS)
              </label>
              <input
                id="new-proj-syscode"
                type="text"
                value={newSysCode}
                onChange={(e) => setNewSysCode(e.target.value)}
                placeholder="e.g., 29"
                className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label htmlFor="new-proj-brex" className="block font-medium mb-1">
                Generic BREX DMC
              </label>
              <input
                id="new-proj-brex"
                type="text"
                value={newBrexCode}
                onChange={(e) => setNewBrexCode(e.target.value)}
                className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label htmlFor="new-proj-rpccode" className="block font-medium mb-1">
                Responsible Partner Code
              </label>
              <input
                id="new-proj-rpccode"
                type="text"
                value={newRpcCode}
                onChange={(e) => setNewRpcCode(e.target.value)}
                placeholder="e.g., CAGE1"
                className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label htmlFor="new-proj-rpcname" className="block font-medium mb-1">
                Responsible Partner Name
              </label>
              <input
                id="new-proj-rpcname"
                type="text"
                value={newRpcName}
                onChange={(e) => setNewRpcName(e.target.value)}
                className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label htmlFor="new-proj-origcode" className="block font-medium mb-1">
                Originator Code
              </label>
              <input
                id="new-proj-origcode"
                type="text"
                value={newOrigCode}
                onChange={(e) => setNewOrigCode(e.target.value)}
                placeholder="e.g., CAGE2"
                className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="new-proj-origname" className="block font-medium mb-1">
                Originator Name
              </label>
              <input
                id="new-proj-origname"
                type="text"
                value={newOrigName}
                onChange={(e) => setNewOrigName(e.target.value)}
                className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div className="md:col-span-3">
              <label htmlFor="new-proj-desc" className="block font-medium mb-1">
                Description
              </label>
              <input
                id="new-proj-desc"
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                className="w-full h-9 px-3 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="h-8 px-3 rounded border border-slate-300 text-xs font-medium"
            >
              Cancel
            </button>
            <button type="submit" className="h-8 px-4 rounded bg-blue-700 text-xs font-medium text-white">
              Create Project
            </button>
          </div>
        </form>
      )}

      {/* Project Selector List */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="space-y-2.5">
          {projects.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setActiveProjectId(p.id)}
              className={`w-full text-left p-4 rounded-lg border transition-colors ${
                p.id === activeProject?.id
                  ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{p.name}</div>
              <div className="text-xs text-slate-500 mt-1">
                Issue {p.s1000dIssue} · Model {p.modelIdentCode || 'Unset'} · Sys {p.systemCode || 'Unset'}
              </div>
            </button>
          ))}
        </div>

        {/* Active Project Configuration Editor */}
        {activeProject && (
          <div className="lg:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-display font-semibold">Project Configuration: {activeProject.name}</h2>
              <button
                type="button"
                onClick={() => setActiveNav('settings')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
              >
                Manage Schemas &amp; BREX Resources
              </button>
            </div>

            {configWarnings.length > 0 && (
              <div className="rounded border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 p-3 space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-300">
                  <AlertTriangle className="w-4 h-4" />
                  <span>Configuration Warnings</span>
                </div>
                <ul className="list-disc pl-5 text-xs text-amber-800 dark:text-amber-200 space-y-0.5">
                  {configWarnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">S1000D Issue</label>
                <input
                  type="text"
                  value={activeProject.s1000dIssue}
                  onChange={(e) => updateProject(activeProject.id, { s1000dIssue: e.target.value })}
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Model Identification Code
                </label>
                <input
                  type="text"
                  value={activeProject.modelIdentCode}
                  onChange={(e) =>
                    updateProject(activeProject.id, { modelIdentCode: e.target.value.toUpperCase() })
                  }
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">System Diff Code</label>
                <input
                  type="text"
                  value={activeProject.systemDiffCode}
                  onChange={(e) =>
                    updateProject(activeProject.id, { systemDiffCode: e.target.value.toUpperCase() })
                  }
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">System Code (SNS)</label>
                <input
                  type="text"
                  value={activeProject.systemCode}
                  onChange={(e) => updateProject(activeProject.id, { systemCode: e.target.value.toUpperCase() })}
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Responsible Partner CAGE
                </label>
                <input
                  type="text"
                  value={activeProject.responsiblePartnerCode}
                  onChange={(e) =>
                    updateProject(activeProject.id, { responsiblePartnerCode: e.target.value.toUpperCase() })
                  }
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Responsible Partner Name
                </label>
                <input
                  type="text"
                  value={activeProject.responsiblePartnerName}
                  onChange={(e) => updateProject(activeProject.id, { responsiblePartnerName: e.target.value })}
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">Originator CAGE</label>
                <input
                  type="text"
                  value={activeProject.originatorCode}
                  onChange={(e) =>
                    updateProject(activeProject.id, { originatorCode: e.target.value.toUpperCase() })
                  }
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">Originator Name</label>
                <input
                  type="text"
                  value={activeProject.originatorName}
                  onChange={(e) => updateProject(activeProject.id, { originatorName: e.target.value })}
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Language / Country
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={activeProject.languageIsoCode}
                    onChange={(e) => updateProject(activeProject.id, { languageIsoCode: e.target.value.toLowerCase() })}
                    className="w-1/2 h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                  />
                  <input
                    type="text"
                    value={activeProject.countryIsoCode}
                    onChange={(e) => updateProject(activeProject.id, { countryIsoCode: e.target.value.toUpperCase() })}
                    className="w-1/2 h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Security Classification
                </label>
                <select
                  value={activeProject.securityClassification}
                  onChange={(e) => updateProject(activeProject.id, { securityClassification: e.target.value })}
                  className="w-full h-8 px-2.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                >
                  <option value="01">01 — Unclassified</option>
                  <option value="02">02 — Restricted</option>
                  <option value="03">03 — Confidential</option>
                  <option value="04">04 — Secret</option>
                  <option value="05">05 — Top Secret</option>
                </select>
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
                Applicable S1000D Data Module Types
              </div>
              <div className="flex flex-wrap gap-2">
                {DM_TYPE_OPTIONS.map((t) => {
                  const checked = activeProject.applicableDmTypes.includes(t);
                  return (
                    <label
                      key={t}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const next = checked
                            ? activeProject.applicableDmTypes.filter((x) => x !== t)
                            : [...activeProject.applicableDmTypes, t];
                          updateProject(activeProject.id, { applicableDmTypes: next });
                        }}
                      />
                      <span className="capitalize">{t}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
