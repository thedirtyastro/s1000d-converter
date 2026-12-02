import { formatDmc } from './dmc';
import type {
  DataModuleCode,
  DataModuleRecord,
  NormalizedDocumentModel,
  ValidationResources,
  ValidationResult,
} from './types';
import { validateS1000dDocument } from './validator';
import { parseS1000dXml, sanitizeS1000dDoctype } from './xmlEngine';

export const MAX_XML_IMPORT_BYTES = 10 * 1024 * 1024;

export type XmlImportCandidateStatus = 'ready' | 'duplicate' | 'malformed_draft' | 'error';

export type XmlDuplicateStrategy = 'import_copy' | 'replace' | 'skip';

export interface XmlImportCandidate {
  id: string;
  filename: string;
  fileSizeBytes: number;
  xmlContent: string;
  doctypeStripped: boolean;
  status: XmlImportCandidateStatus;
  errorMessage: string | null;
  parseError: { message: string; line: number; column: number } | null;
  dmCode: string;
  dmType: DataModuleRecord['dmType'];
  techName: string;
  infoName: string;
  issueNumber: string;
  inWork: string;
  blockCount: number;
  model: NormalizedDocumentModel | null;
  validationResult: ValidationResult | null;
  duplicateModuleId: string | null;
}

function createEmptyDmCode(): DataModuleCode {
  return {
    modelIdentCode: '',
    systemDiffCode: '',
    systemCode: '',
    subSystemCode: '',
    subSubSystemCode: '',
    assyCode: '',
    disassyCode: '',
    disassyCodeVariant: '',
    infoCode: '',
    infoCodeVariant: '',
    itemLocationCode: '',
  };
}

function createFallbackDraftModel(filename: string): NormalizedDocumentModel {
  const stem = filename.replace(/\.(xml|sgm|dmodule)$/i, '') || 'Imported Draft';
  return {
    dmType: 'descriptive',
    schemaVersion: '4.2',
    namespaces: {},
    rootAttributes: {},
    dmCode: createEmptyDmCode(),
    language: { languageIsoCode: '', countryIsoCode: '' },
    issueInfo: { issueNumber: '001', inWork: '00' },
    issueDate: { year: '', month: '', day: '' },
    techName: stem,
    infoName: 'Malformed XML Draft (Repair Required)',
    security: { securityClassification: '' },
    responsiblePartnerCompany: { enterpriseCode: '', enterpriseName: '' },
    originator: { enterpriseCode: '', enterpriseName: '' },
    brexDmRef: null,
    preservedIdentXml: [],
    blocks: [],
  };
}

function deriveCandidateDisplayDmc(model: NormalizedDocumentModel, filename: string): string {
  const formatted = formatDmc(model.dmCode);
  const allPartsEmpty = Object.values(model.dmCode).every((v) => !v.trim());
  if (!allPartsEmpty) return formatted;
  const stem = filename.replace(/\.(xml|sgm|dmodule)$/i, '').trim();
  return stem ? `DMC-UNCONFIGURED (${stem})` : 'DMC-UNCONFIGURED';
}

export function inspectXmlImportCandidate(params: {
  id?: string;
  filename: string;
  xmlContent: string;
  fileSizeBytes?: number;
  resources: ValidationResources;
  existingModules: DataModuleRecord[];
  projectId: string;
}): XmlImportCandidate {
  const raw = params.xmlContent.replace(/^\uFEFF/, '');
  const sizeBytes = params.fileSizeBytes ?? new TextEncoder().encode(raw).byteLength;
  const baseId = params.id || `xml-cand-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  if (!raw.trim()) {
    return {
      id: baseId,
      filename: params.filename,
      fileSizeBytes: sizeBytes,
      xmlContent: raw,
      doctypeStripped: false,
      status: 'error',
      errorMessage: 'XML file is empty.',
      parseError: null,
      dmCode: '',
      dmType: 'descriptive',
      techName: params.filename,
      infoName: '',
      issueNumber: '001',
      inWork: '00',
      blockCount: 0,
      model: null,
      validationResult: null,
      duplicateModuleId: null,
    };
  }

  if (sizeBytes > MAX_XML_IMPORT_BYTES) {
    return {
      id: baseId,
      filename: params.filename,
      fileSizeBytes: sizeBytes,
      xmlContent: '',
      doctypeStripped: false,
      status: 'error',
      errorMessage: `File exceeds ${Math.round(MAX_XML_IMPORT_BYTES / (1024 * 1024))} MB XML import limit.`,
      parseError: null,
      dmCode: '',
      dmType: 'descriptive',
      techName: params.filename,
      infoName: '',
      issueNumber: '001',
      inWork: '00',
      blockCount: 0,
      model: null,
      validationResult: null,
      duplicateModuleId: null,
    };
  }

  const sanitized = sanitizeS1000dDoctype(raw);
  if (!sanitized.safe) {
    const unsafeReason = sanitized.errorMessage || 'Unsafe XML rejected by XXE security policy.';
    return {
      id: baseId,
      filename: params.filename,
      fileSizeBytes: sizeBytes,
      xmlContent: '',
      doctypeStripped: false,
      status: 'error',
      errorMessage: unsafeReason,
      parseError: { message: unsafeReason, line: 1, column: 1 },
      dmCode: '',
      dmType: 'descriptive',
      techName: params.filename,
      infoName: '',
      issueNumber: '001',
      inWork: '00',
      blockCount: 0,
      model: null,
      validationResult: null,
      duplicateModuleId: null,
    };
  }

  const workingXml = sanitized.sanitizedXml;
  const parsed = parseS1000dXml(workingXml);
  const valRes = validateS1000dDocument({ xmlContent: workingXml, resources: params.resources });

  if (!parsed.ok || !parsed.model) {
    const looksLikeDmodule = /<(?:\w+:)?dmodule\b/i.test(workingXml);
    if (looksLikeDmodule) {
      const fallbackModel = createFallbackDraftModel(params.filename);
      return {
        id: baseId,
        filename: params.filename,
        fileSizeBytes: sizeBytes,
        xmlContent: workingXml,
        doctypeStripped: sanitized.strippedDoctype,
        status: 'malformed_draft',
        errorMessage: parsed.error?.message || 'Malformed S1000D XML — open in XML Editor to repair syntax.',
        parseError: parsed.error || { message: 'Malformed XML', line: 1, column: 1 },
        dmCode: params.filename.replace(/\.(xml|sgm|dmodule)$/i, '') || 'DMC-DRAFT',
        dmType: 'descriptive',
        techName: fallbackModel.techName,
        infoName: fallbackModel.infoName,
        issueNumber: '001',
        inWork: '00',
        blockCount: 0,
        model: fallbackModel,
        validationResult: valRes,
        duplicateModuleId: null,
      };
    }

    return {
      id: baseId,
      filename: params.filename,
      fileSizeBytes: sizeBytes,
      xmlContent: workingXml,
      doctypeStripped: sanitized.strippedDoctype,
      status: 'error',
      errorMessage:
        parsed.error?.message ||
        'File is not a valid S1000D <dmodule> XML document.',
      parseError: parsed.error || { message: 'Invalid XML', line: 1, column: 1 },
      dmCode: '',
      dmType: 'descriptive',
      techName: params.filename,
      infoName: '',
      issueNumber: '001',
      inWork: '00',
      blockCount: 0,
      model: null,
      validationResult: valRes,
      duplicateModuleId: null,
    };
  }

  const dmCode = deriveCandidateDisplayDmc(parsed.model, params.filename);
  const existing = params.existingModules.find(
    (m) => m.projectId === params.projectId && m.dmCode.toUpperCase() === dmCode.toUpperCase()
  );

  return {
    id: baseId,
    filename: params.filename,
    fileSizeBytes: sizeBytes,
    xmlContent: workingXml,
    doctypeStripped: sanitized.strippedDoctype,
    status: existing ? 'duplicate' : 'ready',
    errorMessage: null,
    parseError: null,
    dmCode,
    dmType: parsed.model.dmType,
    techName: parsed.model.techName || params.filename.replace(/\.(xml|sgm|dmodule)$/i, ''),
    infoName: parsed.model.infoName || 'Imported Data Module',
    issueNumber: parsed.model.issueInfo.issueNumber || '001',
    inWork: parsed.model.issueInfo.inWork || '00',
    blockCount: parsed.model.blocks.length,
    model: parsed.model,
    validationResult: valRes,
    duplicateModuleId: existing ? existing.id : null,
  };
}

export function buildDataModuleFromXmlImport(params: {
  candidate: XmlImportCandidate;
  projectId: string;
  actorEmail: string;
  existingModules: DataModuleRecord[];
  duplicateStrategy: XmlDuplicateStrategy;
  nowIso?: string;
}): {
  action: 'create' | 'replace' | 'skip';
  record: DataModuleRecord | null;
} {
  const { candidate, projectId, actorEmail, existingModules, duplicateStrategy } = params;
  if (candidate.status === 'error' || !candidate.model) {
    return { action: 'skip', record: null };
  }

  const now = params.nowIso || new Date().toISOString();
  const valRes =
    candidate.validationResult ||
    validateS1000dDocument({
      xmlContent: candidate.xmlContent,
      resources: {
        officialSchemas: {},
        officialBrexXml: null,
        officialBrexName: null,
        projectBrexXml: null,
        approvedStylesheetName: null,
      },
    });

  if (candidate.duplicateModuleId) {
    if (duplicateStrategy === 'skip') {
      return { action: 'skip', record: null };
    }

    const existing = existingModules.find((m) => m.id === candidate.duplicateModuleId);
    if (duplicateStrategy === 'replace' && existing) {
      const nextVer = existing.currentVersionNumber + 1;
      const replaced: DataModuleRecord = {
        ...existing,
        dmCode: candidate.dmCode,
        dmCodeParts: candidate.model.dmCode,
        dmType: candidate.dmType,
        techName: candidate.techName,
        infoName: candidate.infoName,
        issueNumber: candidate.issueNumber,
        inWork: candidate.inWork,
        validationStatus: candidate.status === 'malformed_draft' ? 'FAIL' : valRes.overallStatus,
        reviewStatus: existing.reviewStatus === 'approved' ? 'invalidated' : 'draft',
        currentVersionNumber: nextVer,
        xmlContent: candidate.xmlContent,
        documentModel: candidate.model,
        validationResult: valRes,
        versions: [
          {
            id: `ver-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            versionNumber: nextVer,
            authorEmail: actorEmail,
            changeSummary: `Replaced content via XML import (${candidate.filename})`,
            xmlContent: candidate.xmlContent,
            validationState: candidate.status === 'malformed_draft' ? 'FAIL' : valRes.overallStatus,
            reviewState: existing.reviewStatus === 'approved' ? 'invalidated' : 'draft',
            isApprovedSnapshot: false,
            createdAt: now,
          },
          ...existing.versions,
        ],
        approvalRecords:
          existing.reviewStatus === 'approved'
            ? existing.approvalRecords.map((a) => ({
                ...a,
                invalidated: true,
                invalidationReason: `Replaced by imported XML (${candidate.filename})`,
              }))
            : existing.approvalRecords,
        updatedAt: now,
      };
      return { action: 'replace', record: replaced };
    }
  }

  const newDm: DataModuleRecord = {
    id: `dm-xml-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    projectId,
    sourceDocumentId: null,
    dmCode: candidate.dmCode,
    dmCodeParts: candidate.model.dmCode,
    dmType: candidate.dmType,
    techName: candidate.techName,
    infoName: candidate.infoName,
    issueNumber: candidate.issueNumber,
    inWork: candidate.inWork,
    validationStatus: candidate.status === 'malformed_draft' ? 'FAIL' : valRes.overallStatus,
    reviewStatus: 'draft',
    currentVersionNumber: 1,
    xmlContent: candidate.xmlContent,
    documentModel: candidate.model,
    traceability: [],
    validationResult: valRes,
    versions: [
      {
        id: `ver-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        versionNumber: 1,
        authorEmail: actorEmail,
        changeSummary: `Imported S1000D XML file: ${candidate.filename}`,
        xmlContent: candidate.xmlContent,
        validationState: candidate.status === 'malformed_draft' ? 'FAIL' : valRes.overallStatus,
        reviewState: 'draft',
        isApprovedSnapshot: false,
        createdAt: now,
      },
    ],
    reviewStages: {
      pdf_extraction_review: 'accepted',
      content_classification_review: 'accepted',
      xml_structure_review: 'pending',
      technical_content_review: 'pending',
      schema_validation_review: 'pending',
      brex_validation_review: 'pending',
      final_approval: 'pending',
    },
    reviewComments: [],
    approvalRecords: [],
    updatedAt: now,
  };

  return { action: 'create', record: newDm };
}

export const SAMPLE_IMPORTABLE_S1000D_XML = `<?xml version="1.0" encoding="UTF-8"?>
<dmodule xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:dc="http://www.purl.org/dc/elements/1.1/" xmlns:xlink="http://www.w3.org/1999/xlink">
  <identAndStatusSection>
    <dmAddress>
      <dmIdent>
        <dmCode modelIdentCode="AEROX7" systemDiffCode="A" systemCode="29" subSystemCode="2" subSubSystemCode="1" assyCode="00" disassyCode="00" disassyCodeVariant="A" infoCode="720" infoCodeVariant="A" itemLocationCode="A"/>
        <language languageIsoCode="en" countryIsoCode="US"/>
        <issueInfo issueNumber="001" inWork="00"/>
      </dmIdent>
      <dmAddressItems>
        <issueDate year="2026" month="12" day="02"/>
        <dmTitle>
          <techName>Auxiliary Hydraulic Reservoir Module</techName>
          <infoName>Install procedure</infoName>
        </dmTitle>
      </dmAddressItems>
    </dmAddress>
    <dmStatus issueType="new">
      <security securityClassification="01"/>
      <responsiblePartnerCompany enterpriseCode="CAGE1">
        <enterpriseName>AeroTech Defense &amp; Aerospace Systems</enterpriseName>
      </responsiblePartnerCompany>
      <originator enterpriseCode="CAGE2">
        <enterpriseName>AeroTech Technical Publications Dept</enterpriseName>
      </originator>
      <brexDmRef>
        <dmRef>
          <dmRefIdent>
            <dmCode modelIdentCode="S1000D" systemDiffCode="A" systemCode="04" subSystemCode="1" subSubSystemCode="0" assyCode="0301" disassyCode="00" disassyCodeVariant="A" infoCode="022" infoCodeVariant="A" itemLocationCode="D"/>
          </dmRefIdent>
        </dmRef>
      </brexDmRef>
      <qualityAssurance><unverified/></qualityAssurance>
    </dmStatus>
  </identAndStatusSection>
  <content>
    <procedure>
      <preliminaryRqmts>
        <reqCondGroup><noConds/></reqCondGroup>
        <reqSupportEquips>
          <supportEquipDescrGroup>
            <supportEquipDescr><name>Calibrated Torque Wrench (5-50 Nm)</name></supportEquipDescr>
            <supportEquipDescr><name>MIL-PRF-83282 Hydraulic Fluid Dispenser</name></supportEquipDescr>
          </supportEquipDescrGroup>
        </reqSupportEquips>
        <reqSupplies><noSupplies/></reqSupplies>
        <reqSpares><noSpares/></reqSpares>
        <reqSafety>
          <safetyRqmts>
            <warning id="warn-imp-01">
              <warningAndCautionPara>Verify hydraulic power carts are isolated and reservoir manifold pressure reads 0 psi before removing protective port caps.</warningAndCautionPara>
            </warning>
            <caution id="caut-imp-01">
              <warningAndCautionPara>Inspect all Viton O-rings for nicks and lubricate lightly with clean MIL-PRF-83282 fluid prior to fitting installation.</warningAndCautionPara>
            </caution>
          </safetyRqmts>
        </reqSafety>
      </preliminaryRqmts>
      <mainProcedure>
        <proceduralStep id="stp-imp-01">
          <title>Reservoir Mounting</title>
          <para>Position the auxiliary hydraulic reservoir onto the aft avionics bay vibration mounts and install four M8 mounting bolts.</para>
        </proceduralStep>
        <proceduralStep id="stp-imp-02">
          <title>Torque Verification</title>
          <para>Torque the four M8 mounting bolts evenly in a cross pattern to 24 Nm (17.7 ft-lb) and apply torque stripe lacquer.</para>
        </proceduralStep>
        <proceduralStep id="stp-imp-03">
          <title>Fluid Port Connection &amp; Leak Check</title>
          <para>Connect supply and return B-nuts, torque to 38 Nm, and pressurize system to 3000 psi for a 5-minute zero-leakage inspection.</para>
        </proceduralStep>
      </mainProcedure>
      <closeRqmts><reqCondGroup><noConds/></reqCondGroup></closeRqmts>
    </procedure>
  </content>
</dmodule>`;
