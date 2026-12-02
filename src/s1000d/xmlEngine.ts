import { DOMParser, XMLSerializer, type Document as XmlDocument, type Element as XmlElement, type Node as XmlNode } from '@xmldom/xmldom';
import { formatDmc, getSchemaRootElementForDmType, recommendInfoCodeForDmType } from './dmc';
import type {
  ClassifiedBlock,
  DataModuleCode,
  DataModuleType,
  DocumentBlock,
  ExtractedBlock,
  NormalizedDocumentModel,
  ProjectConfig,
  TraceabilityMapping,
} from './types';

export interface XmlParseResult {
  ok: boolean;
  model?: NormalizedDocumentModel;
  error?: {
    message: string;
    line: number;
    column: number;
  };
}

export interface DoctypeSanitizeResult {
  safe: boolean;
  sanitizedXml: string;
  strippedDoctype: boolean;
  errorMessage: string | null;
}

function findDoctypeEnd(xml: string, startIdx: number): number {
  let quote: '"' | "'" | null = null;
  let bracketDepth = 0;
  for (let i = startIdx; i < xml.length; i++) {
    const ch = xml[i];
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === '<' && xml.slice(i, i + 4) === '<!--') {
      const commentEnd = xml.indexOf('-->', i + 4);
      if (commentEnd === -1) return -1;
      i = commentEnd + 2;
      continue;
    }
    if (ch === '[') {
      bracketDepth += 1;
      continue;
    }
    if (ch === ']') {
      if (bracketDepth > 0) bracketDepth -= 1;
      continue;
    }
    if (ch === '>' && bracketDepth === 0) {
      return i;
    }
  }
  return -1;
}

function isSafeS1000dInternalSubset(subset: string): boolean {
  // Strip comments and whitespace, then verify only <!NOTATION ...> and unparsed <!ENTITY ... NDATA ...> exist
  let remaining = subset.replace(/<!--[\s\S]*?-->/g, '').trim();
  const safeNotationRe = /^<!NOTATION\s+[A-Za-z0-9._:-]+\s+(?:PUBLIC\s+(?:"[^"]*"|'[^']*')(?:\s+(?:"[^"]*"|'[^']*'))?|SYSTEM\s+(?:"[^"]*"|'[^']*'))\s*>/i;
  const safeNdataEntityRe = /^<!ENTITY\s+(?!%)[A-Za-z0-9._:-]+\s+(?:SYSTEM\s+(?:"[^"]*"|'[^']*')|PUBLIC\s+(?:"[^"]*"|'[^']*')\s+(?:"[^"]*"|'[^']*'))\s+NDATA\s+[A-Za-z0-9._:-]+\s*>/i;

  while (remaining.length > 0) {
    const nMatch = safeNotationRe.exec(remaining);
    if (nMatch) {
      remaining = remaining.slice(nMatch[0].length).trim();
      continue;
    }
    const eMatch = safeNdataEntityRe.exec(remaining);
    if (eMatch) {
      remaining = remaining.slice(eMatch[0].length).trim();
      continue;
    }
    return false;
  }
  return true;
}

export function sanitizeS1000dDoctype(xml: string): DoctypeSanitizeResult {
  const doctypeMatch = /<!DOCTYPE\b/i.exec(xml);
  let workingXml = xml;
  let strippedDoctype = false;

  if (doctypeMatch) {
    const startIdx = doctypeMatch.index;
    const endIdx = findDoctypeEnd(xml, startIdx);
    if (endIdx === -1) {
      return {
        safe: false,
        sanitizedXml: xml,
        strippedDoctype: false,
        errorMessage: 'Malformed <!DOCTYPE> declaration.',
      };
    }

    const fullDecl = xml.slice(startIdx, endIdx + 1);
    const bracketStart = fullDecl.indexOf('[');
    const bracketEnd = fullDecl.lastIndexOf(']');
    const headerPart = (bracketStart >= 0 ? fullDecl.slice(0, bracketStart) : fullDecl.slice(0, -1)).trim();
    const validHeader = /^<!DOCTYPE\s+dmodule(?:\s+(?:SYSTEM\s+(?:"[^"]*"|'[^']*')|PUBLIC\s+(?:"[^"]*"|'[^']*')\s+(?:"[^"]*"|'[^']*')))?\s*$/i.test(
      headerPart
    );

    if (!validHeader) {
      return {
        safe: false,
        sanitizedXml: xml,
        strippedDoctype: false,
        errorMessage:
          'Only standard S1000D <!DOCTYPE dmodule> declarations are permitted; custom DOCTYPE declarations are blocked by XXE security policy.',
      };
    }

    if (bracketStart >= 0) {
      if (bracketEnd <= bracketStart) {
        return {
          safe: false,
          sanitizedXml: xml,
          strippedDoctype: false,
          errorMessage: 'Malformed <!DOCTYPE> internal subset.',
        };
      }
      const subset = fullDecl.slice(bracketStart + 1, bracketEnd);
      if (!isSafeS1000dInternalSubset(subset)) {
        return {
          safe: false,
          sanitizedXml: xml,
          strippedDoctype: false,
          errorMessage:
            'XML ENTITY / DTD declarations inside DOCTYPE are prohibited by security policy (XXE protection). Only <!NOTATION> and unparsed NDATA graphic entities are allowed.',
        };
      }
    }

    // Safely strip the S1000D <!DOCTYPE dmodule ...> prolog so the parser never resolves external DTDs/entities
    workingXml = (xml.slice(0, startIdx) + xml.slice(endIdx + 1)).replace(/\n{3,}/g, '\n\n');
    strippedDoctype = true;
  }

  // Ensure no remaining DOCTYPE, ENTITY, ELEMENT, or ATTLIST declarations exist
  if (/<!DOCTYPE\b/i.test(workingXml)) {
    return {
      safe: false,
      sanitizedXml: xml,
      strippedDoctype: false,
      errorMessage: 'Multiple XML DOCTYPE declarations are prohibited by security policy (XXE protection).',
    };
  }
  if (/<!ENTITY\b/i.test(workingXml)) {
    return {
      safe: false,
      sanitizedXml: xml,
      strippedDoctype: false,
      errorMessage: 'XML ENTITY declarations are prohibited by security policy (XXE protection).',
    };
  }
  if (/<!ELEMENT\b/i.test(workingXml) || /<!ATTLIST\b/i.test(workingXml)) {
    return {
      safe: false,
      sanitizedXml: xml,
      strippedDoctype: false,
      errorMessage: 'Inline DTD declarations are prohibited by security policy.',
    };
  }

  return {
    safe: true,
    sanitizedXml: workingXml,
    strippedDoctype,
    errorMessage: null,
  };
}

export function detectUnsafeXml(xml: string): string | null {
  const res = sanitizeS1000dDoctype(xml);
  return res.safe ? null : res.errorMessage;
}

export function parseXmlDomSafe(xml: string): {
  doc: XmlDocument | null;
  errors: Array<{ level: 'warning' | 'error' | 'fatal'; message: string; line: number; column: number }>;
  sanitizedXml?: string;
  strippedDoctype?: boolean;
} {
  const sanitized = sanitizeS1000dDoctype(xml);
  if (!sanitized.safe) {
    return {
      doc: null,
      errors: [{ level: 'fatal', message: sanitized.errorMessage || 'Unsafe XML rejected (XXE protection).', line: 1, column: 1 }],
    };
  }

  const errors: Array<{ level: 'warning' | 'error' | 'fatal'; message: string; line: number; column: number }> = [];
  const parser = new DOMParser({
    onError: (level, msg, locator) => {
      const lineMatch = /line:\s*(\d+)/i.exec(msg) || /@\[#line:(\d+)/i.exec(msg);
      const colMatch = /col(?:umn)?:\s*(\d+)/i.exec(msg) || /,col:(\d+)/i.exec(msg);
      const line = locator?.lineNumber ?? (lineMatch ? Number(lineMatch[1]) : 1);
      const column = locator?.columnNumber ?? (colMatch ? Number(colMatch[1]) : 1);
      errors.push({
        level: level === 'warning' ? 'warning' : level === 'fatalError' ? 'fatal' : 'error',
        message: String(msg).replace(/\s*@\[#.*$/, '').trim(),
        line,
        column,
      });
    },
  });

  try {
    const doc = parser.parseFromString(sanitized.sanitizedXml, 'text/xml');
    if (!doc || !doc.documentElement) {
      if (errors.length === 0) {
        errors.push({ level: 'fatal', message: 'Empty or invalid XML document root.', line: 1, column: 1 });
      }
      return { doc: null, errors };
    }
    return { doc, errors, sanitizedXml: sanitized.sanitizedXml, strippedDoctype: sanitized.strippedDoctype };
  } catch (err) {
    errors.push({
      level: 'fatal',
      message: err instanceof Error ? err.message : 'XML parse failure',
      line: 1,
      column: 1,
    });
    return { doc: null, errors };
  }
}

function getDirectChild(parent: XmlElement | null | undefined, tagName: string): XmlElement | null {
  if (!parent) return null;
  for (let i = 0; i < parent.childNodes.length; i++) {
    const child = parent.childNodes[i];
    if (child.nodeType === 1 && (child as XmlElement).localName === tagName) {
      return child as XmlElement;
    }
  }
  return null;
}

function getDirectChildren(parent: XmlElement | null | undefined, tagName?: string): XmlElement[] {
  if (!parent) return [];
  const out: XmlElement[] = [];
  for (let i = 0; i < parent.childNodes.length; i++) {
    const child = parent.childNodes[i];
    if (child.nodeType === 1) {
      const el = child as XmlElement;
      if (!tagName || el.localName === tagName) {
        out.push(el);
      }
    }
  }
  return out;
}

function getTextTrim(el: XmlElement | null | undefined): string {
  if (!el) return '';
  return (el.textContent || '').replace(/\s+/g, ' ').trim();
}

function serializeNode(node: XmlNode): string {
  return new XMLSerializer().serializeToString(node);
}

function extractDmCodeFromElement(el: XmlElement | null): DataModuleCode {
  return {
    modelIdentCode: el?.getAttribute('modelIdentCode') || '',
    systemDiffCode: el?.getAttribute('systemDiffCode') || '',
    systemCode: el?.getAttribute('systemCode') || '',
    subSystemCode: el?.getAttribute('subSystemCode') || '',
    subSubSystemCode: el?.getAttribute('subSubSystemCode') || '',
    assyCode: el?.getAttribute('assyCode') || '',
    disassyCode: el?.getAttribute('disassyCode') || '',
    disassyCodeVariant: el?.getAttribute('disassyCodeVariant') || '',
    infoCode: el?.getAttribute('infoCode') || '',
    infoCodeVariant: el?.getAttribute('infoCodeVariant') || '',
    itemLocationCode: el?.getAttribute('itemLocationCode') || '',
  };
}

function inferDmTypeFromContent(contentEl: XmlElement | null): DataModuleType {
  if (!contentEl) return 'descriptive';
  if (getDirectChild(contentEl, 'procedure')) return 'procedural';
  if (getDirectChild(contentEl, 'faultIsolation')) return 'fault';
  if (getDirectChild(contentEl, 'crew')) return 'crew';
  if (getDirectChild(contentEl, 'illustratedPartsCatalog')) return 'ipd';
  if (getDirectChild(contentEl, 'wiringData')) return 'wiring';
  if (getDirectChild(contentEl, 'wiringFields')) return 'schematic';
  if (getDirectChild(contentEl, 'process')) return 'process';
  if (getDirectChild(contentEl, 'maintPlanning')) return 'maintenance';
  return 'descriptive';
}

function parseWarningCautionNote(el: XmlElement, idx: number): DocumentBlock | null {
  const name = el.localName;
  const xmlId = el.getAttribute('id') || undefined;
  const paras = getDirectChildren(el, 'warningAndCautionPara')
    .concat(getDirectChildren(el, 'notePara'))
    .concat(getDirectChildren(el, 'para'));
  const text = paras.length > 0 ? paras.map(getTextTrim).join(' ') : getTextTrim(el);

  if (name === 'warning') {
    return {
      id: xmlId || `blk-warn-${idx}`,
      type: 'warning',
      text,
      warningIdentNumber: el.getAttribute('warningIdentNumber') || undefined,
      xmlId,
    };
  }
  if (name === 'caution') {
    return {
      id: xmlId || `blk-caut-${idx}`,
      type: 'caution',
      text,
      cautionIdentNumber: el.getAttribute('cautionIdentNumber') || undefined,
      xmlId,
    };
  }
  if (name === 'note') {
    return {
      id: xmlId || `blk-note-${idx}`,
      type: 'note',
      text,
      noteType: el.getAttribute('noteType') || undefined,
      xmlId,
    };
  }
  return null;
}

function parseTableElement(el: XmlElement, idx: number): DocumentBlock {
  const xmlId = el.getAttribute('id') || undefined;
  const titleEl = getDirectChild(el, 'title');
  const tgroup = getDirectChild(el, 'tgroup');
  const thead = getDirectChild(tgroup, 'thead');
  const tbody = getDirectChild(tgroup, 'tbody');

  const headers: string[] = [];
  if (thead) {
    const headerRow = getDirectChild(thead, 'row');
    for (const entry of getDirectChildren(headerRow, 'entry')) {
      headers.push(getTextTrim(entry));
    }
  }

  const rows: string[][] = [];
  if (tbody) {
    for (const row of getDirectChildren(tbody, 'row')) {
      const cells = getDirectChildren(row, 'entry').map((entry) => getTextTrim(entry));
      rows.push(cells);
    }
  }

  return {
    id: xmlId || `blk-tbl-${idx}`,
    type: 'table',
    title: titleEl ? getTextTrim(titleEl) : undefined,
    headers: headers.length > 0 ? headers : ['Column 1', 'Column 2'],
    rows: rows.length > 0 ? rows : [['', '']],
    xmlId,
  };
}

function parseFigureElement(el: XmlElement, idx: number): DocumentBlock {
  const xmlId = el.getAttribute('id') || undefined;
  const title = getTextTrim(getDirectChild(el, 'title')) || 'Illustration';
  const graphic = getDirectChild(el, 'graphic');
  const icn = graphic?.getAttribute('infoEntityIdent') || '';
  const legend = getDirectChild(el, 'legend');
  const caption = legend ? getTextTrim(legend) : title;
  return {
    id: xmlId || `blk-fig-${idx}`,
    type: 'figure',
    title,
    icn,
    caption,
    xmlId,
  };
}

function parseContentChildren(container: XmlElement, blocks: DocumentBlock[], counter: { n: number }, level = 1): void {
  for (const child of getDirectChildren(container)) {
    const tag = child.localName;
    const xmlId = child.getAttribute('id') || undefined;

    if (tag === 'levelledPara') {
      const titleEl = getDirectChild(child, 'title');
      if (titleEl) {
        blocks.push({
          id: xmlId || `blk-hd-${++counter.n}`,
          type: 'heading',
          level,
          title: getTextTrim(titleEl),
          xmlId,
        });
      }
      for (const inner of getDirectChildren(child)) {
        const innerTag = inner.localName;
        if (innerTag === 'title') continue;
        if (innerTag === 'para') {
          const innerId = inner.getAttribute('id') || undefined;
          const refEl = getDirectChild(inner, 'internalRef') || getDirectChild(inner, 'externalPubRef');
          if (refEl && getTextTrim(inner) === getTextTrim(refEl)) {
            blocks.push({
              id: innerId || `blk-ref-${++counter.n}`,
              type: 'reference',
              refType: refEl.localName === 'internalRef' ? 'internal' : 'external',
              targetId: refEl.getAttribute('internalRefId') || refEl.getAttribute('href') || '',
              label: getTextTrim(refEl),
              xmlId: innerId,
            });
          } else {
            blocks.push({
              id: innerId || `blk-p-${++counter.n}`,
              type: 'paragraph',
              text: getTextTrim(inner),
              xmlId: innerId,
            });
          }
        } else if (innerTag === 'warning' || innerTag === 'caution' || innerTag === 'note') {
          const safety = parseWarningCautionNote(inner, ++counter.n);
          if (safety) blocks.push(safety);
        } else if (innerTag === 'table') {
          blocks.push(parseTableElement(inner, ++counter.n));
        } else if (innerTag === 'figure') {
          blocks.push(parseFigureElement(inner, ++counter.n));
        } else if (innerTag === 'randomList' || innerTag === 'sequentialList') {
          const items = getDirectChildren(inner, 'listItem').map((li) => getTextTrim(li));
          blocks.push({
            id: inner.getAttribute('id') || `blk-list-${++counter.n}`,
            type: 'list',
            ordered: innerTag === 'sequentialList',
            items,
            xmlId: inner.getAttribute('id') || undefined,
          });
        } else if (innerTag === 'levelledPara') {
          const wrap = inner;
          parseContentChildren({ childNodes: [wrap] } as unknown as XmlElement, blocks, counter, Math.min(level + 1, 4));
        } else {
          blocks.push({
            id: inner.getAttribute('id') || `blk-raw-${++counter.n}`,
            type: 'unsupportedXml',
            tagName: innerTag || inner.nodeName || 'element',
            rawXml: serializeNode(inner),
            xmlId: inner.getAttribute('id') || undefined,
          });
        }
      }
    } else if (tag === 'warning' || tag === 'caution' || tag === 'note') {
      const safety = parseWarningCautionNote(child, ++counter.n);
      if (safety) blocks.push(safety);
    } else if (tag === 'para') {
      blocks.push({
        id: xmlId || `blk-p-${++counter.n}`,
        type: 'paragraph',
        text: getTextTrim(child),
        xmlId,
      });
    } else if (tag === 'table') {
      blocks.push(parseTableElement(child, ++counter.n));
    } else if (tag === 'figure') {
      blocks.push(parseFigureElement(child, ++counter.n));
    } else if (tag === 'randomList' || tag === 'sequentialList') {
      const items = getDirectChildren(child, 'listItem').map((li) => getTextTrim(li));
      blocks.push({
        id: xmlId || `blk-list-${++counter.n}`,
        type: 'list',
        ordered: tag === 'sequentialList',
        items,
        xmlId,
      });
    } else if (tag === 'title') {
      blocks.push({
        id: xmlId || `blk-hd-${++counter.n}`,
        type: 'heading',
        level,
        title: getTextTrim(child),
        xmlId,
      });
    } else {
      blocks.push({
        id: xmlId || `blk-raw-${++counter.n}`,
        type: 'unsupportedXml',
        tagName: tag || child.nodeName || 'element',
        rawXml: serializeNode(child),
        xmlId,
      });
    }
  }
}

export function parseS1000dXml(xml: string): XmlParseResult {
  const { doc, errors } = parseXmlDomSafe(xml);
  const fatal = errors.find((e) => e.level === 'fatal' || e.level === 'error');
  if (!doc || !doc.documentElement || fatal) {
    return {
      ok: false,
      error: fatal || { message: 'Malformed XML document', line: 1, column: 1 },
    };
  }

  const root = doc.documentElement;
  if (root.localName !== 'dmodule') {
    return {
      ok: false,
      error: {
        message: `Expected S1000D root element <dmodule>, found <${root.localName}>.`,
        line: 1,
        column: 1,
      },
    };
  }

  const namespaces: Record<string, string> = {};
  const rootAttributes: Record<string, string> = {};
  for (let i = 0; i < root.attributes.length; i++) {
    const attr = root.attributes[i];
    if (attr.name === 'xmlns' || attr.name.startsWith('xmlns:')) {
      namespaces[attr.name] = attr.value;
    } else {
      rootAttributes[attr.name] = attr.value;
    }
  }

  const identAndStatus = getDirectChild(root, 'identAndStatusSection');
  const dmAddress = getDirectChild(identAndStatus, 'dmAddress');
  const dmIdent = getDirectChild(dmAddress, 'dmIdent');
  const dmCodeEl = getDirectChild(dmIdent, 'dmCode');
  const langEl = getDirectChild(dmIdent, 'language');
  const issueInfoEl = getDirectChild(dmIdent, 'issueInfo');
  const dmAddressItems = getDirectChild(dmAddress, 'dmAddressItems');
  const issueDateEl = getDirectChild(dmAddressItems, 'issueDate');
  const dmTitleEl = getDirectChild(dmAddressItems, 'dmTitle');

  const dmStatus = getDirectChild(identAndStatus, 'dmStatus');
  const securityEl = getDirectChild(dmStatus, 'security');
  const rpcEl = getDirectChild(dmStatus, 'responsiblePartnerCompany');
  const origEl = getDirectChild(dmStatus, 'originator');
  const brexRefEl = getDirectChild(dmStatus, 'brexDmRef');
  const brexDmCodeEl = getDirectChild(getDirectChild(getDirectChild(brexRefEl, 'dmRef'), 'dmRefIdent'), 'dmCode');

  const preservedIdentXml: string[] = [];
  if (identAndStatus) {
    for (const child of getDirectChildren(identAndStatus)) {
      if (child.localName !== 'dmAddress' && child.localName !== 'dmStatus') {
        preservedIdentXml.push(serializeNode(child));
      }
    }
  }

  const contentEl = getDirectChild(root, 'content');
  const dmType = inferDmTypeFromContent(contentEl);
  const blocks: DocumentBlock[] = [];
  const counter = { n: 0 };

  let preliminaryRequirements: NormalizedDocumentModel['preliminaryRequirements'];
  let closeoutRequirements: string[] | undefined;

  if (contentEl) {
    const descEl = getDirectChild(contentEl, 'description');
    const procEl = getDirectChild(contentEl, 'procedure');
    if (descEl) {
      parseContentChildren(descEl, blocks, counter, 1);
    } else if (procEl) {
      const prelimEl = getDirectChild(procEl, 'preliminaryRqmts');
      if (prelimEl) {
        const safetyEl = getDirectChild(prelimEl, 'reqSafety');
        const safetySafety = getDirectChild(safetyEl, 'safetyRqmts');
        if (safetySafety) {
          for (const child of getDirectChildren(safetySafety)) {
            const safety = parseWarningCautionNote(child, ++counter.n);
            if (safety) blocks.push(safety);
          }
        }
        const supportEl = getDirectChild(prelimEl, 'reqSupportEquips');
        const supportItems = supportEl
          ? getDirectChildren(getDirectChild(supportEl, 'supportEquipDescrGroup'), 'supportEquipDescr').map((s) =>
              getTextTrim(getDirectChild(s, 'name') || s)
            )
          : [];
        preliminaryRequirements = {
          supportEquips: supportItems.length > 0 ? supportItems : undefined,
        };
      }

      const mainProc = getDirectChild(procEl, 'mainProcedure');
      if (mainProc) {
        const steps = getDirectChildren(mainProc, 'proceduralStep');
        steps.forEach((stepEl, idx) => {
          const stepId = stepEl.getAttribute('id') || undefined;
          const titleEl = getDirectChild(stepEl, 'title');
          // Extract inline warnings/cautions/notes inside step before step text
          for (const inner of getDirectChildren(stepEl)) {
            if (inner.localName === 'warning' || inner.localName === 'caution' || inner.localName === 'note') {
              const safety = parseWarningCautionNote(inner, ++counter.n);
              if (safety) blocks.push(safety);
            }
          }
          const paras = getDirectChildren(stepEl, 'para').map(getTextTrim);
          const subSteps = getDirectChildren(stepEl, 'proceduralStep').map((sub) =>
            getDirectChildren(sub, 'para').map(getTextTrim).join(' ') || getTextTrim(sub)
          );
          blocks.push({
            id: stepId || `blk-step-${++counter.n}`,
            type: 'procedureStep',
            stepNumber: String(idx + 1),
            title: titleEl ? getTextTrim(titleEl) : undefined,
            text: paras.join(' '),
            subSteps: subSteps.length > 0 ? subSteps : undefined,
            xmlId: stepId,
          });
          for (const inner of getDirectChildren(stepEl)) {
            if (inner.localName === 'table') blocks.push(parseTableElement(inner, ++counter.n));
            if (inner.localName === 'figure') blocks.push(parseFigureElement(inner, ++counter.n));
          }
        });
      }

      const closeEl = getDirectChild(procEl, 'closeRqmts');
      if (closeEl) {
        const condEl = getDirectChild(closeEl, 'reqCondGroup');
        if (condEl) {
          closeoutRequirements = getDirectChildren(condEl).map(getTextTrim).filter(Boolean);
        }
      }
    } else {
      for (const child of getDirectChildren(contentEl)) {
        blocks.push({
          id: child.getAttribute('id') || `blk-raw-${++counter.n}`,
          type: 'unsupportedXml',
          tagName: child.localName || child.nodeName || 'element',
          rawXml: serializeNode(child),
          xmlId: child.getAttribute('id') || undefined,
        });
      }
    }
  }

  const model: NormalizedDocumentModel = {
    dmType,
    schemaVersion: '4.2',
    namespaces,
    rootAttributes,
    dmCode: extractDmCodeFromElement(dmCodeEl),
    language: {
      languageIsoCode: langEl?.getAttribute('languageIsoCode') || '',
      countryIsoCode: langEl?.getAttribute('countryIsoCode') || '',
    },
    issueInfo: {
      issueNumber: issueInfoEl?.getAttribute('issueNumber') || '',
      inWork: issueInfoEl?.getAttribute('inWork') || '',
    },
    issueDate: {
      year: issueDateEl?.getAttribute('year') || '',
      month: issueDateEl?.getAttribute('month') || '',
      day: issueDateEl?.getAttribute('day') || '',
    },
    techName: getTextTrim(getDirectChild(dmTitleEl, 'techName')),
    infoName: getTextTrim(getDirectChild(dmTitleEl, 'infoName')),
    security: {
      securityClassification: securityEl?.getAttribute('securityClassification') || '',
      commercialClassification: securityEl?.getAttribute('commercialClassification') || undefined,
    },
    responsiblePartnerCompany: {
      enterpriseCode: rpcEl?.getAttribute('enterpriseCode') || '',
      enterpriseName: getTextTrim(getDirectChild(rpcEl, 'enterpriseName') || rpcEl),
    },
    originator: {
      enterpriseCode: origEl?.getAttribute('enterpriseCode') || '',
      enterpriseName: getTextTrim(getDirectChild(origEl, 'enterpriseName') || origEl),
    },
    brexDmRef: brexDmCodeEl ? extractDmCodeFromElement(brexDmCodeEl) : null,
    preservedIdentXml,
    preliminaryRequirements,
    closeoutRequirements,
    blocks,
  };

  return { ok: true, model };
}

function esc(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function serializeDmCodeAttrs(dmc: DataModuleCode): string {
  return [
    `modelIdentCode="${esc(dmc.modelIdentCode)}"`,
    `systemDiffCode="${esc(dmc.systemDiffCode)}"`,
    `systemCode="${esc(dmc.systemCode)}"`,
    `subSystemCode="${esc(dmc.subSystemCode)}"`,
    `subSubSystemCode="${esc(dmc.subSubSystemCode)}"`,
    `assyCode="${esc(dmc.assyCode)}"`,
    `disassyCode="${esc(dmc.disassyCode)}"`,
    `disassyCodeVariant="${esc(dmc.disassyCodeVariant)}"`,
    `infoCode="${esc(dmc.infoCode)}"`,
    `infoCodeVariant="${esc(dmc.infoCodeVariant)}"`,
    `itemLocationCode="${esc(dmc.itemLocationCode)}"`,
  ].join(' ');
}

function serializeBlockXml(block: DocumentBlock, indent: string): string {
  const idAttr = block.xmlId ? ` id="${esc(block.xmlId)}"` : '';
  switch (block.type) {
    case 'paragraph':
      return `${indent}<para${idAttr}>${esc(block.text)}</para>`;
    case 'warning': {
      const numAttr = block.warningIdentNumber ? ` warningIdentNumber="${esc(block.warningIdentNumber)}"` : '';
      return `${indent}<warning${idAttr}${numAttr}>\n${indent}  <warningAndCautionPara>${esc(block.text)}</warningAndCautionPara>\n${indent}</warning>`;
    }
    case 'caution': {
      const numAttr = block.cautionIdentNumber ? ` cautionIdentNumber="${esc(block.cautionIdentNumber)}"` : '';
      return `${indent}<caution${idAttr}${numAttr}>\n${indent}  <warningAndCautionPara>${esc(block.text)}</warningAndCautionPara>\n${indent}</caution>`;
    }
    case 'note': {
      const typeAttr = block.noteType ? ` noteType="${esc(block.noteType)}"` : '';
      return `${indent}<note${idAttr}${typeAttr}>\n${indent}  <notePara>${esc(block.text)}</notePara>\n${indent}</note>`;
    }
    case 'table': {
      const cols = Math.max(block.headers.length, 1);
      const colSpecs = Array.from({ length: cols }, (_, i) => `${indent}      <colspec colname="col${i + 1}"/>`).join('\n');
      const headEntries = block.headers.map((h) => `${indent}          <entry><para>${esc(h)}</para></entry>`).join('\n');
      const bodyRows = block.rows
        .map(
          (row) =>
            `${indent}        <row>\n${row.map((cell) => `${indent}          <entry><para>${esc(cell)}</para></entry>`).join('\n')}\n${indent}        </row>`
        )
        .join('\n');
      const titleTag = block.title ? `\n${indent}  <title>${esc(block.title)}</title>` : '';
      return [
        `${indent}<table${idAttr}>${titleTag}`,
        `${indent}  <tgroup cols="${cols}">`,
        colSpecs,
        `${indent}    <thead>`,
        `${indent}      <row>`,
        headEntries,
        `${indent}      </row>`,
        `${indent}    </thead>`,
        `${indent}    <tbody>`,
        bodyRows,
        `${indent}    </tbody>`,
        `${indent}  </tgroup>`,
        `${indent}</table>`,
      ].join('\n');
    }
    case 'figure':
      return [
        `${indent}<figure${idAttr}>`,
        `${indent}  <title>${esc(block.title)}</title>`,
        `${indent}  <graphic infoEntityIdent="${esc(block.icn || 'ICN-UNASSIGNED-0001')}"/>`,
        block.caption && block.caption !== block.title ? `${indent}  <legend><definitionList><definitionListItem><listItemTerm>Caption</listItemTerm><listItemDefinition><para>${esc(block.caption)}</para></listItemDefinition></definitionListItem></definitionList></legend>` : '',
        `${indent}</figure>`,
      ]
        .filter(Boolean)
        .join('\n');
    case 'reference':
      if (block.refType === 'internal') {
        return `${indent}<para${idAttr}><internalRef internalRefId="${esc(block.targetId)}">${esc(block.label)}</internalRef></para>`;
      }
      return `${indent}<para${idAttr}><externalPubRef><externalPubRefIdent><externalPubTitle>${esc(block.label)}</externalPubTitle></externalPubRefIdent></externalPubRef></para>`;
    case 'list': {
      const listTag = block.ordered ? 'sequentialList' : 'randomList';
      const items = block.items
        .map((it) => `${indent}  <listItem><para>${esc(it)}</para></listItem>`)
        .join('\n');
      return `${indent}<${listTag}${idAttr}>\n${items}\n${indent}</${listTag}>`;
    }
    case 'unsupportedXml':
      return `${indent}${block.rawXml}`;
    case 'heading':
      return '';
  }
  return '';
}

export function serializeS1000dXml(model: NormalizedDocumentModel): string {
  const nsEntries = Object.entries(
    Object.keys(model.namespaces).length > 0
      ? model.namespaces
      : {
          'xmlns:xsi': 'http://www.w3.org/2001/XMLSchema-instance',
          'xmlns:rdf': 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
          'xmlns:dc': 'http://www.purl.org/dc/elements/1.1/',
          'xmlns:xlink': 'http://www.w3.org/1999/xlink',
        }
  )
    .map(([k, v]) => `${k}="${esc(v)}"`)
    .join(' ');

  const rootAttrEntries = Object.entries(model.rootAttributes)
    .map(([k, v]) => `${k}="${esc(v)}"`)
    .join(' ');

  const rootOpen = ['<dmodule', nsEntries, rootAttrEntries].filter(Boolean).join(' ') + '>';

  const brexXml = model.brexDmRef
    ? [
        `      <brexDmRef>`,
        `        <dmRef>`,
        `          <dmRefIdent>`,
        `            <dmCode ${serializeDmCodeAttrs(model.brexDmRef)}/>`,
        `          </dmRefIdent>`,
        `        </dmRef>`,
        `      </brexDmRef>`,
      ].join('\n')
    : '';

  const preservedIdent = model.preservedIdentXml.length > 0 ? '\n' + model.preservedIdentXml.map((x) => `    ${x}`).join('\n') : '';

  const securityComm = model.security.commercialClassification
    ? ` commercialClassification="${esc(model.security.commercialClassification)}"`
    : '';

  const identAndStatusXml = [
    `  <identAndStatusSection>`,
    `    <dmAddress>`,
    `      <dmIdent>`,
    `        <dmCode ${serializeDmCodeAttrs(model.dmCode)}/>`,
    `        <language languageIsoCode="${esc(model.language.languageIsoCode)}" countryIsoCode="${esc(model.language.countryIsoCode)}"/>`,
    `        <issueInfo issueNumber="${esc(model.issueInfo.issueNumber)}" inWork="${esc(model.issueInfo.inWork)}"/>`,
    `      </dmIdent>`,
    `      <dmAddressItems>`,
    `        <issueDate year="${esc(model.issueDate.year)}" month="${esc(model.issueDate.month)}" day="${esc(model.issueDate.day)}"/>`,
    `        <dmTitle>`,
    `          <techName>${esc(model.techName)}</techName>`,
    `          <infoName>${esc(model.infoName)}</infoName>`,
    `        </dmTitle>`,
    `      </dmAddressItems>`,
    `    </dmAddress>`,
    `    <dmStatus issueType="new">`,
    `      <security securityClassification="${esc(model.security.securityClassification)}"${securityComm}/>`,
    `      <responsiblePartnerCompany enterpriseCode="${esc(model.responsiblePartnerCompany.enterpriseCode)}">`,
    `        <enterpriseName>${esc(model.responsiblePartnerCompany.enterpriseName)}</enterpriseName>`,
    `      </responsiblePartnerCompany>`,
    `      <originator enterpriseCode="${esc(model.originator.enterpriseCode)}">`,
    `        <enterpriseName>${esc(model.originator.enterpriseName)}</enterpriseName>`,
    `      </originator>`,
    brexXml,
    `      <qualityAssurance><unverified/></qualityAssurance>`,
    `    </dmStatus>${preservedIdent}`,
    `  </identAndStatusSection>`,
  ]
    .filter(Boolean)
    .join('\n');

  let contentInnerXml = '';

  if (model.dmType === 'procedural') {
    const safetyBlocks: DocumentBlock[] = [];
    const stepItems: Array<{ step: Extract<DocumentBlock, { type: 'procedureStep' }>; attached: DocumentBlock[] }> = [];
    const looseBlocks: DocumentBlock[] = [];

    for (const blk of model.blocks) {
      if (blk.type === 'procedureStep') {
        stepItems.push({ step: blk, attached: [] });
      } else if ((blk.type === 'warning' || blk.type === 'caution' || blk.type === 'note') && stepItems.length === 0) {
        safetyBlocks.push(blk);
      } else if (stepItems.length > 0 && (blk.type === 'warning' || blk.type === 'caution' || blk.type === 'note' || blk.type === 'table' || blk.type === 'figure')) {
        stepItems[stepItems.length - 1].attached.push(blk);
      } else {
        looseBlocks.push(blk);
      }
    }

    const supportItems = model.preliminaryRequirements?.supportEquips || [];
    const prelimParts: string[] = [
      `      <preliminaryRqmts>`,
      `        <reqCondGroup><noConds/></reqCondGroup>`,
      supportItems.length > 0
        ? `        <reqSupportEquips><supportEquipDescrGroup>${supportItems.map((s) => `<supportEquipDescr><name>${esc(s)}</name></supportEquipDescr>`).join('')}</supportEquipDescrGroup></reqSupportEquips>`
        : `        <reqSupportEquips><noSupportEquips/></reqSupportEquips>`,
      `        <reqSupplies><noSupplies/></reqSupplies>`,
      `        <reqSpares><noSpares/></reqSpares>`,
      safetyBlocks.length > 0
        ? `        <reqSafety>\n          <safetyRqmts>\n${safetyBlocks.map((b) => serializeBlockXml(b, '            ')).join('\n')}\n          </safetyRqmts>\n        </reqSafety>`
        : `        <reqSafety><noSafety/></reqSafety>`,
      `      </preliminaryRqmts>`,
    ];

    const stepsXml = stepItems
      .map(({ step, attached }) => {
        const stepIdAttr = step.xmlId ? ` id="${esc(step.xmlId)}"` : '';
        const titleXml = step.title ? `\n          <title>${esc(step.title)}</title>` : '';
        const preSafety = attached
          .filter((a) => a.type === 'warning' || a.type === 'caution' || a.type === 'note')
          .map((a) => serializeBlockXml(a, '          '))
          .join('\n');
        const postMedia = attached
          .filter((a) => a.type === 'table' || a.type === 'figure')
          .map((a) => serializeBlockXml(a, '          '))
          .join('\n');
        const subStepsXml = (step.subSteps || [])
          .map((sub) => `          <proceduralStep><para>${esc(sub)}</para></proceduralStep>`)
          .join('\n');
        return [
          `        <proceduralStep${stepIdAttr}>${titleXml}`,
          preSafety,
          `          <para>${esc(step.text)}</para>`,
          subStepsXml,
          postMedia,
          `        </proceduralStep>`,
        ]
          .filter(Boolean)
          .join('\n');
      })
      .join('\n');

    const extraStepsFromLoose = looseBlocks
      .filter((b) => b.type !== 'heading')
      .map((b) => `        <proceduralStep>\n${serializeBlockXml(b, '          ')}\n        </proceduralStep>`)
      .join('\n');

    const closeXml =
      model.closeoutRequirements && model.closeoutRequirements.length > 0
        ? `      <closeRqmts>\n        <reqCondGroup>${model.closeoutRequirements.map((c) => `<reqCondNoRef><reqCond>${esc(c)}</reqCond></reqCondNoRef>`).join('')}</reqCondGroup>\n      </closeRqmts>`
        : `      <closeRqmts><reqCondGroup><noConds/></reqCondGroup></closeRqmts>`;

    contentInnerXml = [
      `    <procedure>`,
      prelimParts.join('\n'),
      `      <mainProcedure>`,
      stepsXml || `        <proceduralStep><para></para></proceduralStep>`,
      extraStepsFromLoose,
      `      </mainProcedure>`,
      closeXml,
      `    </procedure>`,
    ]
      .filter(Boolean)
      .join('\n');
  } else if (model.dmType === 'descriptive') {
    const sections: Array<{ heading?: Extract<DocumentBlock, { type: 'heading' }>; children: DocumentBlock[] }> = [];
    let currentSection: { heading?: Extract<DocumentBlock, { type: 'heading' }>; children: DocumentBlock[] } | null = null;

    for (const blk of model.blocks) {
      if (blk.type === 'heading') {
        currentSection = { heading: blk, children: [] };
        sections.push(currentSection);
      } else if (blk.type === 'unsupportedXml' && !currentSection) {
        sections.push({ children: [blk] });
      } else {
        if (!currentSection) {
          currentSection = { children: [] };
          sections.push(currentSection);
        }
        currentSection.children.push(blk);
      }
    }

    const sectionXml = sections
      .map((sec) => {
        if (!sec.heading && sec.children.length === 1 && sec.children[0].type === 'unsupportedXml') {
          return `      ${sec.children[0].rawXml}`;
        }
        const idAttr = sec.heading?.xmlId ? ` id="${esc(sec.heading.xmlId)}"` : '';
        const titleXml = sec.heading ? `\n        <title>${esc(sec.heading.title)}</title>` : '';
        const bodyXml = sec.children.map((c) => serializeBlockXml(c, '        ')).filter(Boolean).join('\n');
        return `      <levelledPara${idAttr}>${titleXml}${bodyXml ? '\n' + bodyXml : '\n        <para></para>'}\n      </levelledPara>`;
      })
      .join('\n');

    contentInnerXml = `    <description>\n${sectionXml || '      <levelledPara><para></para></levelledPara>'}\n    </description>`;
  } else {
    const rootTag = getSchemaRootElementForDmType(model.dmType);
    const rawBlocks = model.blocks
      .map((b) => (b.type === 'unsupportedXml' ? `      ${b.rawXml}` : serializeBlockXml(b, '      ')))
      .filter(Boolean)
      .join('\n');
    contentInnerXml = `    <${rootTag}>\n${rawBlocks}\n    </${rootTag}>`;
  }

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    rootOpen,
    identAndStatusXml,
    `  <content>`,
    contentInnerXml,
    `  </content>`,
    `</dmodule>`,
  ].join('\n');
}

export function generateDataModuleFromClassifiedBlocks(params: {
  project: ProjectConfig;
  sourceDocumentId: string;
  techName: string;
  dmType: DataModuleType;
  dmCodeOverride?: Partial<DataModuleCode>;
  extractedBlocks: ExtractedBlock[];
  classifications: ClassifiedBlock[];
}): {
  model: NormalizedDocumentModel;
  xmlContent: string;
  dmCodeString: string;
  traceability: TraceabilityMapping[];
} {
  const { project, sourceDocumentId, techName, dmType, dmCodeOverride, extractedBlocks, classifications } = params;
  const info = recommendInfoCodeForDmType(dmType);

  // Never invent missing project-specific values — keep empty if unconfigured so completeness gate catches them
  const dmCode: DataModuleCode = {
    modelIdentCode: dmCodeOverride?.modelIdentCode ?? project.modelIdentCode ?? '',
    systemDiffCode: dmCodeOverride?.systemDiffCode ?? project.systemDiffCode ?? '',
    systemCode: dmCodeOverride?.systemCode ?? project.systemCode ?? '',
    subSystemCode: dmCodeOverride?.subSystemCode ?? '0',
    subSubSystemCode: dmCodeOverride?.subSubSystemCode ?? '0',
    assyCode: dmCodeOverride?.assyCode ?? '00',
    disassyCode: dmCodeOverride?.disassyCode ?? '00',
    disassyCodeVariant: dmCodeOverride?.disassyCodeVariant ?? 'A',
    infoCode: dmCodeOverride?.infoCode ?? info.infoCode,
    infoCodeVariant: dmCodeOverride?.infoCodeVariant ?? 'A',
    itemLocationCode: dmCodeOverride?.itemLocationCode ?? 'A',
  };

  const clsMap = new Map(classifications.map((c) => [c.blockId, c]));
  const blocks: DocumentBlock[] = [];
  const traceability: TraceabilityMapping[] = [];
  let stepCounter = 0;

  for (let i = 0; i < extractedBlocks.length; i++) {
    const eb = extractedBlocks[i];
    if (eb.isHeaderOrFooter) continue;
    const cls = clsMap.get(eb.id);
    const cat = cls?.category || 'general_info';
    const xmlId = `el-${String(i + 1).padStart(4, '0')}`;
    let block: DocumentBlock;
    let xmlPath = `/dmodule/content/description/levelledPara/para[@id='${xmlId}']`;
    let rule = 'MAP_PARA_GENERAL';

    if (cat === 'warning') {
      block = {
        id: xmlId,
        type: 'warning',
        text: eb.originalText.replace(/^WARNING\s*[:\-–]?\s*/i, ''),
        xmlId,
        sourceBlockIds: [eb.id],
      };
      xmlPath = `//warning[@id='${xmlId}']`;
      rule = 'MAP_SAFETY_WARNING';
    } else if (cat === 'caution') {
      block = {
        id: xmlId,
        type: 'caution',
        text: eb.originalText.replace(/^CAUTION\s*[:\-–]?\s*/i, ''),
        xmlId,
        sourceBlockIds: [eb.id],
      };
      xmlPath = `//caution[@id='${xmlId}']`;
      rule = 'MAP_SAFETY_CAUTION';
    } else if (cat === 'note') {
      block = {
        id: xmlId,
        type: 'note',
        text: eb.originalText.replace(/^NOTE\s*[:\-–]?\s*/i, ''),
        xmlId,
        sourceBlockIds: [eb.id],
      };
      xmlPath = `//note[@id='${xmlId}']`;
      rule = 'MAP_SAFETY_NOTE';
    } else if (
      dmType === 'procedural' &&
      (cat === 'procedure_step' ||
        cat === 'removal' ||
        cat === 'installation' ||
        cat === 'inspection' ||
        cat === 'testing' ||
        cat === 'cleaning' ||
        cat === 'replacement')
    ) {
      stepCounter += 1;
      block = {
        id: xmlId,
        type: 'procedureStep',
        stepNumber: String(stepCounter),
        text: eb.originalText.replace(/^(\d+(?:\.\d+)*[.)]\s*)/, ''),
        xmlId,
        sourceBlockIds: [eb.id],
      };
      xmlPath = `/dmodule/content/procedure/mainProcedure/proceduralStep[@id='${xmlId}']`;
      rule = `MAP_PROCEDURAL_STEP_${cat.toUpperCase()}`;
    } else if (eb.rawCategory === 'heading') {
      block = {
        id: xmlId,
        type: 'heading',
        level: 1,
        title: eb.originalText,
        xmlId,
        sourceBlockIds: [eb.id],
      };
      xmlPath = `/dmodule/content/description/levelledPara[@id='${xmlId}']/title`;
      rule = 'MAP_LEVELLED_PARA_HEADING';
    } else if (cat === 'figure') {
      block = {
        id: xmlId,
        type: 'figure',
        title: eb.originalText,
        icn: `ICN-${dmCode.modelIdentCode || 'UNSET'}-${dmCode.systemCode || '00'}-0001-A-001-01`,
        caption: eb.originalText,
        xmlId,
        sourceBlockIds: [eb.id],
      };
      xmlPath = `//figure[@id='${xmlId}']`;
      rule = 'MAP_FIGURE_ICN';
    } else if (cat === 'table') {
      const lines = eb.originalText.split('\n').filter(Boolean);
      const parsedRows = lines.map((l) => l.split(/\s{2,}|\t|\|/).map((c) => c.trim()).filter(Boolean));
      const headers = parsedRows[0] && parsedRows[0].length > 1 ? parsedRows[0] : ['Parameter', 'Value'];
      const rows = parsedRows.length > 1 ? parsedRows.slice(1) : [[eb.originalText, '']];
      block = {
        id: xmlId,
        type: 'table',
        headers,
        rows,
        xmlId,
        sourceBlockIds: [eb.id],
      };
      xmlPath = `//table[@id='${xmlId}']`;
      rule = 'MAP_CALS_TABLE';
    } else if (cat === 'list') {
      const items = eb.originalText
        .split('\n')
        .map((s) => s.replace(/^[-•*]\s*/, '').trim())
        .filter(Boolean);
      block = {
        id: xmlId,
        type: 'list',
        ordered: false,
        items: items.length > 0 ? items : [eb.originalText],
        xmlId,
        sourceBlockIds: [eb.id],
      };
      xmlPath = `//randomList[@id='${xmlId}']`;
      rule = 'MAP_RANDOM_LIST';
    } else {
      block = {
        id: xmlId,
        type: 'paragraph',
        text: eb.originalText,
        xmlId,
        sourceBlockIds: [eb.id],
      };
    }

    blocks.push(block);
    traceability.push({
      id: `tr-${xmlId}`,
      xmlElementId: xmlId,
      xmlPath,
      sourceDocumentId,
      extractedBlockId: eb.id,
      pageNumber: eb.pageNumber,
      bbox: eb.bbox,
      originalText: eb.originalText,
      classification: cat,
      transformationRule: rule,
      confidence: cls?.confidence ?? eb.confidence,
      reviewerCorrection: cls?.userCorrected ? `Reclassified by author to ${cat}` : undefined,
    });
  }

  const now = new Date();
  const model: NormalizedDocumentModel = {
    dmType,
    schemaVersion: '4.2',
    namespaces: {
      'xmlns:xsi': 'http://www.w3.org/2001/XMLSchema-instance',
      'xmlns:rdf': 'http://www.w3.org/1999/02/22-rdf-syntax-ns#',
      'xmlns:dc': 'http://www.purl.org/dc/elements/1.1/',
      'xmlns:xlink': 'http://www.w3.org/1999/xlink',
    },
    rootAttributes: {},
    dmCode,
    language: {
      languageIsoCode: project.languageIsoCode || 'en',
      countryIsoCode: project.countryIsoCode || 'US',
    },
    issueInfo: {
      issueNumber: '001',
      inWork: '00',
    },
    issueDate: {
      year: String(now.getUTCFullYear()),
      month: String(now.getUTCMonth() + 1).padStart(2, '0'),
      day: String(now.getUTCDate()).padStart(2, '0'),
    },
    techName: techName || 'Unspecified System',
    infoName: info.infoName,
    security: {
      securityClassification: project.securityClassification || '01',
    },
    responsiblePartnerCompany: {
      enterpriseCode: project.responsiblePartnerCode || '',
      enterpriseName: project.responsiblePartnerName || '',
    },
    originator: {
      enterpriseCode: project.originatorCode || '',
      enterpriseName: project.originatorName || '',
    },
    brexDmRef: project.brexDmCode
      ? {
          modelIdentCode: project.modelIdentCode || 'S1000D',
          systemDiffCode: 'A',
          systemCode: '04',
          subSystemCode: '1',
          subSubSystemCode: '0',
          assyCode: '0301',
          disassyCode: '00',
          disassyCodeVariant: 'A',
          infoCode: '022',
          infoCodeVariant: 'A',
          itemLocationCode: 'D',
        }
      : null,
    preservedIdentXml: [],
    blocks,
  };

  const xmlContent = serializeS1000dXml(model);
  return {
    model,
    xmlContent,
    dmCodeString: formatDmc(dmCode),
    traceability,
  };
}
