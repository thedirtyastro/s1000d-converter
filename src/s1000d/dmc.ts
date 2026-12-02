import type { DataModuleCode, DataModuleType } from './types';

export interface DmcValidationIssue {
  field: keyof DataModuleCode;
  code: string;
  severity: 'error' | 'warning';
  message: string;
}

const DMC_RULES: Array<{
  field: keyof DataModuleCode;
  pattern: RegExp;
  label: string;
  hint: string;
}> = [
  {
    field: 'modelIdentCode',
    pattern: /^[A-Z0-9]{2,14}$/,
    label: 'Model Identification Code',
    hint: '2 to 14 uppercase alphanumeric characters (e.g., S1000DBIKE or H145M)',
  },
  {
    field: 'systemDiffCode',
    pattern: /^[A-Z0-9]{1,4}$/,
    label: 'System Difference Code',
    hint: '1 to 4 uppercase alphanumeric characters (e.g., A)',
  },
  {
    field: 'systemCode',
    pattern: /^[A-Z0-9]{2,3}$/,
    label: 'System Code (SNS)',
    hint: '2 to 3 uppercase alphanumeric characters (e.g., 29)',
  },
  {
    field: 'subSystemCode',
    pattern: /^[A-Z0-9]{1}$/,
    label: 'Subsystem Code',
    hint: '1 uppercase alphanumeric character (e.g., 1)',
  },
  {
    field: 'subSubSystemCode',
    pattern: /^[A-Z0-9]{1}$/,
    label: 'Sub-subsystem Code',
    hint: '1 uppercase alphanumeric character (e.g., 1)',
  },
  {
    field: 'assyCode',
    pattern: /^[A-Z0-9]{2,4}$/,
    label: 'Assembly Code',
    hint: '2 to 4 uppercase alphanumeric characters (e.g., 00)',
  },
  {
    field: 'disassyCode',
    pattern: /^[A-Z0-9]{2}$/,
    label: 'Disassembly Code',
    hint: '2 uppercase alphanumeric characters (e.g., 00)',
  },
  {
    field: 'disassyCodeVariant',
    pattern: /^[A-Z0-9]{1,3}$/,
    label: 'Disassembly Code Variant',
    hint: '1 to 3 uppercase alphanumeric characters (e.g., A)',
  },
  {
    field: 'infoCode',
    pattern: /^[A-Z0-9]{3}$/,
    label: 'Information Code',
    hint: '3 uppercase alphanumeric characters (e.g., 040 for description, 520 for removal)',
  },
  {
    field: 'infoCodeVariant',
    pattern: /^[A-Z0-9]{1}$/,
    label: 'Information Code Variant',
    hint: '1 uppercase alphanumeric character (e.g., A)',
  },
  {
    field: 'itemLocationCode',
    pattern: /^[ABCDT]{1}$/,
    label: 'Item Location Code',
    hint: 'Single character A, B, C, D, or T',
  },
];

export function formatDmc(dmc: DataModuleCode): string {
  const m = dmc.modelIdentCode || '____';
  const sd = dmc.systemDiffCode || '_';
  const s = dmc.systemCode || '__';
  const ss = dmc.subSystemCode || '_';
  const sss = dmc.subSubSystemCode || '_';
  const a = dmc.assyCode || '__';
  const d = dmc.disassyCode || '__';
  const dv = dmc.disassyCodeVariant || '_';
  const ic = dmc.infoCode || '___';
  const icv = dmc.infoCodeVariant || '_';
  const ilc = dmc.itemLocationCode || '_';
  return `DMC-${m}-${sd}-${s}-${ss}${sss}-${a}-${d}${dv}-${ic}${icv}-${ilc}`;
}

export function validateDmc(dmc: DataModuleCode): DmcValidationIssue[] {
  const issues: DmcValidationIssue[] = [];
  for (const rule of DMC_RULES) {
    const val = (dmc[rule.field] || '').trim();
    if (!val || /^_+$/i.test(val) || /^X{2,}$/i.test(val) || val === 'UNSET') {
      issues.push({
        field: rule.field,
        code: `DMC_MISSING_${rule.field.toUpperCase()}`,
        severity: 'error',
        message: `Missing required DMC field "${rule.label}" (${rule.field}). ${rule.hint}.`,
      });
    } else if (!rule.pattern.test(val)) {
      issues.push({
        field: rule.field,
        code: `DMC_FORMAT_${rule.field.toUpperCase()}`,
        severity: 'error',
        message: `Invalid DMC field "${rule.label}" value "${val}". Expected ${rule.hint}.`,
      });
    }
  }
  return issues;
}

export function recommendInfoCodeForDmType(dmType: DataModuleType): { infoCode: string; infoName: string } {
  switch (dmType) {
    case 'descriptive':
      return { infoCode: '040', infoName: 'Description of how it is made and its function' };
    case 'procedural':
      return { infoCode: '520', infoName: 'Remove procedure' };
    case 'fault':
      return { infoCode: '410', infoName: 'Fault isolation' };
    case 'crew':
      return { infoCode: '130', infoName: 'Normal operation' };
    case 'ipd':
      return { infoCode: '941', infoName: 'Illustrated parts data' };
    case 'wiring':
      return { infoCode: '055', infoName: 'Wiring data' };
    case 'schematic':
      return { infoCode: '054', infoName: 'Schematic diagram' };
    case 'process':
      return { infoCode: '250', infoName: 'Process data' };
    case 'maintenance':
      return { infoCode: '300', infoName: 'Maintenance planning' };
  }
}

export function getSchemaRootElementForDmType(dmType: DataModuleType): string {
  switch (dmType) {
    case 'descriptive':
      return 'description';
    case 'procedural':
      return 'procedure';
    case 'fault':
      return 'faultIsolation';
    case 'crew':
      return 'crew';
    case 'ipd':
      return 'illustratedPartsCatalog';
    case 'wiring':
      return 'wiringData';
    case 'schematic':
      return 'wiringFields';
    case 'process':
      return 'process';
    case 'maintenance':
      return 'maintPlanning';
  }
}
