import xpath from 'xpath';
import type { Document as XmlDocument, Element as XmlElement, Node as XmlNode } from '@xmldom/xmldom';
import { validateDmc } from './dmc';
import { parseS1000dXml, parseXmlDomSafe } from './xmlEngine';
import type {
  ClassifiedBlock,
  ValidationFinding,
  ValidationResources,
  ValidationResult,
  ValidationStatus,
} from './types';

function findElementLine(xml: string, elementName: string, attrMatch?: string): number {
  const lines = xml.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].includes(`<${elementName}`) && (!attrMatch || lines[i].includes(attrMatch))) {
      return i + 1;
    }
  }
  return 1;
}

function collectElementsByTag(rootNode: XmlDocument | XmlElement | null | undefined, tagName: string): XmlElement[] {
  const out: XmlElement[] = [];
  if (!rootNode) return out;
  const startNode: XmlNode | null = 'documentElement' in rootNode ? rootNode.documentElement : rootNode;
  const walk = (node: XmlNode | null) => {
    if (!node) return;
    if (node.nodeType === 1) {
      const el = node as XmlElement;
      if (el.localName === tagName || el.nodeName === tagName) out.push(el);
    }
    for (let i = 0; i < node.childNodes.length; i++) {
      walk(node.childNodes[i]);
    }
  };
  walk(startNode);
  return out;
}

interface BrexRule {
  id: string;
  objectPath: string;
  allowedObjectFlag: '0' | '1' | '2';
  objectUse: string;
}

export function extractBrexRulesFromXml(brexXml: string): { valid: boolean; rules: BrexRule[]; error?: string } {
  const { doc, errors } = parseXmlDomSafe(brexXml);
  if (!doc || errors.some((e) => e.level === 'fatal' || e.level === 'error')) {
    return { valid: false, rules: [], error: errors[0]?.message || 'Invalid BREX XML' };
  }

  const rules: BrexRule[] = [];
  const ruleEls = collectElementsByTag(doc, 'structureObjectRule');
  ruleEls.forEach((ruleEl, idx) => {
    const pathEl = collectElementsByTag(ruleEl, 'objectPath')[0];
    const useEl = collectElementsByTag(ruleEl, 'objectUse')[0];
    const objectPath = (pathEl?.textContent || '').trim();
    const flagAttr = pathEl?.getAttribute('allowedObjectFlag') || '1';
    const flag = flagAttr === '0' || flagAttr === '1' || flagAttr === '2' ? flagAttr : '1';
    if (objectPath) {
      rules.push({
        id: ruleEl.getAttribute('id') || `BREX-RULE-${idx + 1}`,
        objectPath,
        allowedObjectFlag: flag,
        objectUse: (useEl?.textContent || '').trim() || 'Business rule object constraint',
      });
    }
  });

  return { valid: true, rules };
}

export function validateS1000dDocument(params: {
  xmlContent: string;
  resources: ValidationResources;
  classifications?: ClassifiedBlock[];
  availableIcns?: string[];
}): ValidationResult {
  const { xmlContent, resources, classifications = [], availableIcns = [] } = params;
  const findings: ValidationFinding[] = [];
  let fCounter = 0;
  const nextId = () => `vf-${++fCounter}`;

  // LAYER 1: XML Well-Formedness
  let wellFormedness: ValidationStatus = 'PASS';
  if (!xmlContent.trim().startsWith('<?xml')) {
    findings.push({
      id: nextId(),
      layer: 'well_formedness',
      errorCode: 'XML_DECL_MISSING',
      severity: 'warning',
      description: 'XML declaration <?xml version="1.0" encoding="UTF-8"?> is missing at top of file.',
      xmlLineNumber: 1,
      xmlElementPath: '/',
      suggestedCorrection: 'Add <?xml version="1.0" encoding="UTF-8"?> on line 1.',
      ruleReference: 'W3C XML 1.0 §2.8',
    });
    wellFormedness = 'WARNING';
  }

  const { doc, errors: domErrors } = parseXmlDomSafe(xmlContent);
  for (const err of domErrors) {
    findings.push({
      id: nextId(),
      layer: 'well_formedness',
      errorCode: err.level === 'warning' ? 'XML_PARSER_WARNING' : 'XML_SYNTAX_ERROR',
      severity: err.level === 'warning' ? 'warning' : 'error',
      description: err.message,
      xmlLineNumber: err.line,
      xmlElementPath: null,
      suggestedCorrection: 'Fix mismatched tags, unescaped characters (&, <), or malformed attributes.',
      ruleReference: 'W3C XML 1.0 Well-Formedness',
    });
    if (err.level !== 'warning') {
      wellFormedness = 'FAIL';
    } else if (wellFormedness === 'PASS') {
      wellFormedness = 'WARNING';
    }
  }

  // Check duplicate IDs
  if (doc && doc.documentElement) {
    const seenIds = new Map<string, number>();
    const walkIds = (node: XmlNode | null) => {
      if (!node) return;
      if (node.nodeType === 1) {
        const el = node as XmlElement;
        const idVal = el.getAttribute('id');
        if (idVal) {
          seenIds.set(idVal, (seenIds.get(idVal) || 0) + 1);
          if ((seenIds.get(idVal) || 0) === 2) {
            const name = el.localName || el.nodeName || 'element';
            findings.push({
              id: nextId(),
              layer: 'well_formedness',
              errorCode: 'XML_DUPLICATE_ID',
              severity: 'error',
              description: `Duplicate XML id attribute "${idVal}" detected.`,
              xmlLineNumber: findElementLine(xmlContent, name, `id="${idVal}"`),
              xmlElementPath: `//${name}[@id='${idVal}']`,
              suggestedCorrection: `Assign a unique id value instead of "${idVal}".`,
              ruleReference: 'S1000D Issue 4.2 Chap 3.9.5',
            });
            wellFormedness = 'FAIL';
          }
        }
      }
      for (let i = 0; i < node.childNodes.length; i++) walkIds(node.childNodes[i]);
    };
    walkIds(doc.documentElement);
  }

  // If XML is malformed, return early for schema/brex/reference while marking them PENDING
  if (!doc || wellFormedness === 'FAIL') {
    const errorCount = findings.filter((f) => f.severity === 'error').length;
    const warningCount = findings.filter((f) => f.severity === 'warning').length;
    return {
      overallStatus: 'FAIL',
      layers: {
        wellFormedness: 'FAIL',
        schema: 'PENDING',
        brex: 'PENDING',
        reference: 'PENDING',
        completeness: 'PENDING',
      },
      errorCount,
      warningCount,
      pendingCount: 4,
      findings,
      executedAt: new Date().toISOString(),
    };
  }

  // Parse into normalized model to inspect S1000D structure
  const parsed = parseS1000dXml(xmlContent);
  const model = parsed.model;

  // LAYER 2: S1000D Issue 4.2 Schema Structural Validation + Official XSD Gate
  let schemaStatus: ValidationStatus = 'PASS';
  const root = doc.documentElement;
  if (!root || root.localName !== 'dmodule') {
    const rootName = root?.localName || root?.nodeName || 'unknown';
    findings.push({
      id: nextId(),
      layer: 'schema',
      errorCode: 'XSD_ROOT_INVALID',
      severity: 'error',
      description: `Root element must be <dmodule>, found <${rootName}>.`,
      xmlLineNumber: 1,
      xmlElementPath: `/${rootName}`,
      suggestedCorrection: 'Wrap document in S1000D Issue 4.2 <dmodule> root element.',
      ruleReference: 'S1000D Issue 4.2 Schema',
    });
    schemaStatus = 'FAIL';
  }

  const ident = collectElementsByTag(doc, 'identAndStatusSection')[0];
  const content = collectElementsByTag(doc, 'content')[0];
  if (!ident) {
    findings.push({
      id: nextId(),
      layer: 'schema',
      errorCode: 'XSD_MISSING_IDENT_AND_STATUS',
      severity: 'error',
      description: 'Mandatory element <identAndStatusSection> is missing.',
      xmlLineNumber: 2,
      xmlElementPath: '/dmodule/identAndStatusSection',
      suggestedCorrection: 'Add <identAndStatusSection> containing <dmAddress> and <dmStatus>.',
      ruleReference: 'S1000D 4.2 Chap 3.9.2',
    });
    schemaStatus = 'FAIL';
  }
  if (!content) {
    findings.push({
      id: nextId(),
      layer: 'schema',
      errorCode: 'XSD_MISSING_CONTENT',
      severity: 'error',
      description: 'Mandatory element <content> is missing.',
      xmlLineNumber: findElementLine(xmlContent, 'dmodule'),
      xmlElementPath: '/dmodule/content',
      suggestedCorrection: 'Add <content> element after <identAndStatusSection>.',
      ruleReference: 'S1000D 4.2 Chap 3.9.2',
    });
    schemaStatus = 'FAIL';
  }

  if (model) {
    const dmcIssues = validateDmc(model.dmCode);
    for (const issue of dmcIssues) {
      findings.push({
        id: nextId(),
        layer: 'schema',
        errorCode: issue.code,
        severity: 'error',
        description: issue.message,
        xmlLineNumber: findElementLine(xmlContent, 'dmCode'),
        xmlElementPath: '/dmodule/identAndStatusSection/dmAddress/dmIdent/dmCode',
        suggestedCorrection: `Configure valid ${issue.field} in Document Metadata or Project DMC settings.`,
        ruleReference: 'S1000D 4.2 DMC Specification',
      });
      schemaStatus = 'FAIL';
    }

    if (!model.language.languageIsoCode || !model.language.countryIsoCode) {
      findings.push({
        id: nextId(),
        layer: 'schema',
        errorCode: 'XSD_LANGUAGE_ATTR_MISSING',
        severity: 'error',
        description: 'Mandatory <language> attributes languageIsoCode and countryIsoCode must be populated.',
        xmlLineNumber: findElementLine(xmlContent, 'language'),
        xmlElementPath: '/dmodule/identAndStatusSection/dmAddress/dmIdent/language',
        suggestedCorrection: 'Set languageIsoCode="en" and countryIsoCode="US" (or project locale).',
        ruleReference: 'S1000D 4.2 ISO 639/3166',
      });
      schemaStatus = 'FAIL';
    }

    if (!/^\d{3}$/.test(model.issueInfo.issueNumber) || !/^\d{2}$/.test(model.issueInfo.inWork)) {
      findings.push({
        id: nextId(),
        layer: 'schema',
        errorCode: 'XSD_ISSUE_INFO_FORMAT',
        severity: 'error',
        description: `Invalid <issueInfo> values (issueNumber="${model.issueInfo.issueNumber}", inWork="${model.issueInfo.inWork}"). Must be 3-digit issueNumber and 2-digit inWork.`,
        xmlLineNumber: findElementLine(xmlContent, 'issueInfo'),
        xmlElementPath: '/dmodule/identAndStatusSection/dmAddress/dmIdent/issueInfo',
        suggestedCorrection: 'Use format issueNumber="001" inWork="00".',
        ruleReference: 'S1000D 4.2 Chap 3.9.2.1',
      });
      schemaStatus = 'FAIL';
    }

    if (!['01', '02', '03', '04', '05'].includes(model.security.securityClassification)) {
      findings.push({
        id: nextId(),
        layer: 'schema',
        errorCode: 'XSD_SECURITY_CLASS_INVALID',
        severity: 'error',
        description: `Invalid securityClassification "${model.security.securityClassification}". Allowed Issue 4.2 values: 01..05.`,
        xmlLineNumber: findElementLine(xmlContent, 'security'),
        xmlElementPath: '/dmodule/identAndStatusSection/dmStatus/security',
        suggestedCorrection: 'Set securityClassification to "01" (Unclassified) through "05".',
        ruleReference: 'S1000D 4.2 Chap 3.9.2.2',
      });
      schemaStatus = 'FAIL';
    }
  }

  // Check whether Official Issue 4.2 XSD Schema files are actually loaded
  const hasOfficialXsd = Object.keys(resources.officialSchemas || {}).length > 0;
  if (!hasOfficialXsd) {
    findings.push({
      id: nextId(),
      layer: 'schema',
      errorCode: 'XSD_OFFICIAL_RESOURCE_MISSING',
      severity: 'pending',
      description:
        'Official S1000D Issue 4.2 XSD schema files (ProductID=33) are not loaded. Structural checks ran, but full XSD compliance remains VALIDATION PENDING.',
      xmlLineNumber: null,
      xmlElementPath: '/dmodule',
      suggestedCorrection: 'Import the official S1000D Issue 4.2 XSD schema bundle in Settings -> Validation Resources.',
      ruleReference: 'https://users.s1000d.org/ProductDescription.aspx?ProductID=33',
    });
    if (schemaStatus !== 'FAIL') {
      schemaStatus = 'PENDING';
    }
  } else {
    // Verify the matching schema resource exists for this DM type
    const schemaKeys = Object.keys(resources.officialSchemas);
    const matchedSchema = schemaKeys.find((k) =>
      model?.dmType === 'procedural' ? /proced/i.test(k) : /descript/i.test(k)
    );
    if (!matchedSchema) {
      findings.push({
        id: nextId(),
        layer: 'schema',
        errorCode: 'XSD_DM_SCHEMA_MISSING',
        severity: 'pending',
        description: `No matching XSD schema file found in loaded resources for data module type "${model?.dmType}".`,
        xmlLineNumber: null,
        xmlElementPath: '/dmodule/content',
        suggestedCorrection: 'Upload the corresponding Issue 4.2 XSD schema (e.g., descript.xsd or proced.xsd).',
        ruleReference: 'S1000D Issue 4.2 Schema Set',
      });
      if (schemaStatus !== 'FAIL') {
        schemaStatus = 'PENDING';
      }
    }
  }

  // LAYER 3: BREX Validation (Real XPath BREX Rule Engine)
  let brexStatus: ValidationStatus = 'PASS';
  const activeBrexXml = resources.projectBrexXml || resources.officialBrexXml;

  if (!resources.officialBrexXml && !resources.projectBrexXml) {
    findings.push({
      id: nextId(),
      layer: 'brex',
      errorCode: 'BREX_OFFICIAL_RESOURCE_MISSING',
      severity: 'pending',
      description:
        'Official S1000D Issue 4.2 Generic Default BREX XML is not loaded. BREX compliance cannot be certified and remains VALIDATION PENDING.',
      xmlLineNumber: findElementLine(xmlContent, 'dmStatus'),
      xmlElementPath: '/dmodule/identAndStatusSection/dmStatus/brexDmRef',
      suggestedCorrection: 'Import the official S1000D Issue 4.2 generic BREX XML file in Settings -> Validation Resources.',
      ruleReference: 'S1000D Issue 4.2 Generic BREX (022A)',
    });
    brexStatus = 'PENDING';
  } else if (activeBrexXml) {
    const extracted = extractBrexRulesFromXml(activeBrexXml);
    if (!extracted.valid) {
      findings.push({
        id: nextId(),
        layer: 'brex',
        errorCode: 'BREX_FILE_INVALID',
        severity: 'error',
        description: `Loaded BREX XML failed parsing: ${extracted.error}`,
        xmlLineNumber: null,
        xmlElementPath: null,
        suggestedCorrection: 'Re-upload a valid S1000D Issue 4.2 BREX XML file.',
        ruleReference: 'S1000D 4.2 BREX Schema',
      });
      brexStatus = 'FAIL';
    } else {
      for (const rule of extracted.rules) {
        try {
          const matches = xpath.select(rule.objectPath, doc as unknown as Node) as unknown as XmlElement[];
          if (rule.allowedObjectFlag === '0' && Array.isArray(matches) && matches.length > 0) {
            const firstNode = matches[0];
            const nodeName = firstNode.localName || firstNode.nodeName || 'element';
            findings.push({
              id: nextId(),
              layer: 'brex',
              errorCode: `BREX_PROHIBITED_${rule.id}`,
              severity: 'error',
              description: `BREX rule violated (${rule.objectUse}): Prohibited object matched "${rule.objectPath}".`,
              xmlLineNumber: findElementLine(xmlContent, nodeName),
              xmlElementPath: rule.objectPath,
              suggestedCorrection: `Remove or refactor the element matching ${rule.objectPath}.`,
              ruleReference: `${resources.officialBrexName || 'BREX'} (${rule.id})`,
            });
            brexStatus = 'FAIL';
          } else if (rule.allowedObjectFlag === '2' && (!Array.isArray(matches) || matches.length === 0)) {
            findings.push({
              id: nextId(),
              layer: 'brex',
              errorCode: `BREX_MANDATORY_${rule.id}`,
              severity: 'error',
              description: `BREX mandatory rule missing (${rule.objectUse}): Required XPath "${rule.objectPath}" returned 0 matches.`,
              xmlLineNumber: 1,
              xmlElementPath: rule.objectPath,
              suggestedCorrection: `Add required element/attribute satisfying ${rule.objectPath}.`,
              ruleReference: `${resources.officialBrexName || 'BREX'} (${rule.id})`,
            });
            brexStatus = 'FAIL';
          }
        } catch {
          findings.push({
            id: nextId(),
            layer: 'brex',
            errorCode: `BREX_XPATH_UNSUPPORTED_${rule.id}`,
            severity: 'warning',
            description: `Could not evaluate BREX XPath expression "${rule.objectPath}" in rule ${rule.id}.`,
            xmlLineNumber: null,
            xmlElementPath: rule.objectPath,
            suggestedCorrection: 'Verify XPath 1.0 compatibility in BREX objectPath.',
            ruleReference: rule.id,
          });
          if (brexStatus === 'PASS') brexStatus = 'WARNING';
        }
      }
    }
  }

  // LAYER 4: Reference Validation
  let referenceStatus: ValidationStatus = 'PASS';
  const allIds = new Set<string>();
  const walkAllIds = (node: XmlNode | null) => {
    if (!node) return;
    if (node.nodeType === 1) {
      const id = (node as XmlElement).getAttribute('id');
      if (id) allIds.add(id);
    }
    for (let i = 0; i < node.childNodes.length; i++) walkAllIds(node.childNodes[i]);
  };
  walkAllIds(doc.documentElement);

  for (const refEl of collectElementsByTag(doc, 'internalRef')) {
    const target = refEl.getAttribute('internalRefId') || '';
    if (!target || !allIds.has(target)) {
      findings.push({
        id: nextId(),
        layer: 'reference',
        errorCode: 'REF_INTERNAL_BROKEN',
        severity: 'error',
        description: `Broken <internalRef>: target id "${target}" does not exist in this data module.`,
        xmlLineNumber: findElementLine(xmlContent, 'internalRef', target),
        xmlElementPath: `//internalRef[@internalRefId='${target}']`,
        suggestedCorrection: 'Update internalRefId to an existing element id or add the target element.',
        ruleReference: 'S1000D 4.2 Chap 3.9.5.2.1.2',
      });
      referenceStatus = 'FAIL';
    }
  }

  for (const graphicEl of collectElementsByTag(doc, 'graphic')) {
    const icn = graphicEl.getAttribute('infoEntityIdent') || '';
    if (!icn || /UNASSIGNED/i.test(icn)) {
      findings.push({
        id: nextId(),
        layer: 'reference',
        errorCode: 'REF_ICN_UNASSIGNED',
        severity: 'warning',
        description: `Graphic element uses unassigned or placeholder ICN "${icn}".`,
        xmlLineNumber: findElementLine(xmlContent, 'graphic', icn),
        xmlElementPath: `//graphic[@infoEntityIdent='${icn}']`,
        suggestedCorrection: 'Assign a valid S1000D Information Control Number (ICN) and upload the graphic asset.',
        ruleReference: 'S1000D 4.2 Chap 4.4',
      });
      if (referenceStatus === 'PASS') referenceStatus = 'WARNING';
    } else if (availableIcns.length > 0 && !availableIcns.includes(icn)) {
      findings.push({
        id: nextId(),
        layer: 'reference',
        errorCode: 'REF_ICN_ASSET_MISSING',
        severity: 'warning',
        description: `Graphic ICN "${icn}" is not present in the project's uploaded graphic assets.`,
        xmlLineNumber: findElementLine(xmlContent, 'graphic', icn),
        xmlElementPath: `//graphic[@infoEntityIdent='${icn}']`,
        suggestedCorrection: 'Upload the ICN illustration file in Data Module Library / Assets.',
        ruleReference: 'S1000D 4.2 CSDB Integrity',
      });
      if (referenceStatus === 'PASS') referenceStatus = 'WARNING';
    }
  }

  // LAYER 5: Completeness Validation
  let completenessStatus: ValidationStatus = 'PASS';
  if (model) {
    if (!model.techName.trim() || /unspecified/i.test(model.techName)) {
      findings.push({
        id: nextId(),
        layer: 'completeness',
        errorCode: 'COMP_TECH_NAME_MISSING',
        severity: 'error',
        description: 'Data module <techName> is missing or placeholder.',
        xmlLineNumber: findElementLine(xmlContent, 'techName'),
        xmlElementPath: '/dmodule/identAndStatusSection/dmAddress/dmAddressItems/dmTitle/techName',
        suggestedCorrection: 'Provide the technical system/equipment name in <techName>.',
        ruleReference: 'S1000D 4.2 dmTitle',
      });
      completenessStatus = 'FAIL';
    }
    if (!model.infoName.trim()) {
      findings.push({
        id: nextId(),
        layer: 'completeness',
        errorCode: 'COMP_INFO_NAME_MISSING',
        severity: 'warning',
        description: 'Data module <infoName> is empty.',
        xmlLineNumber: findElementLine(xmlContent, 'infoName'),
        xmlElementPath: '/dmodule/identAndStatusSection/dmAddress/dmAddressItems/dmTitle/infoName',
        suggestedCorrection: 'Provide the S1000D information name matching the infoCode.',
        ruleReference: 'S1000D 4.2 dmTitle',
      });
      if (completenessStatus === 'PASS') completenessStatus = 'WARNING';
    }
    if (!model.originator.enterpriseCode.trim() || !model.originator.enterpriseName.trim()) {
      findings.push({
        id: nextId(),
        layer: 'completeness',
        errorCode: 'COMP_ORIGINATOR_MISSING',
        severity: 'error',
        description: 'Originator enterpriseCode or enterpriseName is missing. Never fabricate organization codes.',
        xmlLineNumber: findElementLine(xmlContent, 'originator'),
        xmlElementPath: '/dmodule/identAndStatusSection/dmStatus/originator',
        suggestedCorrection: 'Configure Originator CAGE/NCAGE code and name in Project Settings.',
        ruleReference: 'S1000D 4.2 dmStatus',
      });
      completenessStatus = 'FAIL';
    }
    if (!model.responsiblePartnerCompany.enterpriseCode.trim() || !model.responsiblePartnerCompany.enterpriseName.trim()) {
      findings.push({
        id: nextId(),
        layer: 'completeness',
        errorCode: 'COMP_RPC_MISSING',
        severity: 'error',
        description: 'Responsible Partner Company enterpriseCode or enterpriseName is missing.',
        xmlLineNumber: findElementLine(xmlContent, 'responsiblePartnerCompany'),
        xmlElementPath: '/dmodule/identAndStatusSection/dmStatus/responsiblePartnerCompany',
        suggestedCorrection: 'Configure Responsible Partner Company in Project Settings.',
        ruleReference: 'S1000D 4.2 dmStatus',
      });
      completenessStatus = 'FAIL';
    }
  }

  const unresolvedBlocks = classifications.filter((c) => c.needsReview);
  if (unresolvedBlocks.length > 0) {
    findings.push({
      id: nextId(),
      layer: 'completeness',
      errorCode: 'COMP_UNCLASSIFIED_SOURCE_BLOCKS',
      severity: 'warning',
      description: `${unresolvedBlocks.length} extracted PDF block(s) are still flagged NEEDS REVIEW and require author verification.`,
      xmlLineNumber: null,
      xmlElementPath: '/dmodule/content',
      suggestedCorrection: 'Review and classify flagged blocks in Conversion Workspace or Human Review.',
      ruleReference: 'S1000D STUDIO Traceability Policy',
    });
    if (completenessStatus === 'PASS') completenessStatus = 'WARNING';
  }

  // Overall status computation: NEVER turn PENDING into PASS!
  const layerStatuses = [wellFormedness, schemaStatus, brexStatus, referenceStatus, completenessStatus];
  let overallStatus: ValidationStatus = 'PASS';
  if (layerStatuses.includes('FAIL')) {
    overallStatus = 'FAIL';
  } else if (layerStatuses.includes('PENDING')) {
    overallStatus = 'PENDING';
  } else if (layerStatuses.includes('WARNING')) {
    overallStatus = 'WARNING';
  }

  return {
    overallStatus,
    layers: {
      wellFormedness,
      schema: schemaStatus,
      brex: brexStatus,
      reference: referenceStatus,
      completeness: completenessStatus,
    },
    errorCount: findings.filter((f) => f.severity === 'error').length,
    warningCount: findings.filter((f) => f.severity === 'warning').length,
    pendingCount: findings.filter((f) => f.severity === 'pending').length,
    findings,
    executedAt: new Date().toISOString(),
  };
}
