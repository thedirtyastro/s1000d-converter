export type DataModuleType =
  | 'descriptive'
  | 'procedural'
  | 'fault'
  | 'crew'
  | 'ipd'
  | 'wiring'
  | 'schematic'
  | 'process'
  | 'maintenance';

export type ValidationStatus = 'PASS' | 'FAIL' | 'PENDING' | 'WARNING';

export type ReviewStage =
  | 'pdf_extraction_review'
  | 'content_classification_review'
  | 'xml_structure_review'
  | 'technical_content_review'
  | 'schema_validation_review'
  | 'brex_validation_review'
  | 'final_approval';

export type ReviewStatus =
  | 'draft'
  | 'in_review'
  | 'changes_requested'
  | 'approved'
  | 'invalidated';

export interface DataModuleCode {
  modelIdentCode: string;
  systemDiffCode: string;
  systemCode: string;
  subSystemCode: string;
  subSubSystemCode: string;
  assyCode: string;
  disassyCode: string;
  disassyCodeVariant: string;
  infoCode: string;
  infoCodeVariant: string;
  itemLocationCode: string;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExtractedBlock {
  id: string;
  pageNumber: number;
  readingOrder: number;
  bbox: BoundingBox;
  originalText: string;
  rawCategory: 'heading' | 'paragraph' | 'list' | 'procedure' | 'table' | 'warning' | 'caution' | 'note' | 'figure' | 'reference' | 'footnote' | 'header' | 'footer';
  confidence: number;
  fontSize?: number;
  isBold?: boolean;
  columnIndex?: number;
  isHeaderOrFooter: boolean;
  measurements: string[];
}

export interface ExtractionReport {
  filename: string;
  fileSizeBytes: number;
  checksumSha256: string;
  pageCount: number;
  pdfTitle: string | null;
  pdfAuthor: string | null;
  pdfCreationDate: string | null;
  ocrRequired: boolean;
  ocrWarning: string | null;
  totalBlocks: number;
  categoryCounts: Record<string, number>;
  unresolvedBlockIds: string[];
  repeatedHeadersFootersCount: number;
}

export type ContentCategory =
  | 'system_description'
  | 'component_description'
  | 'functional_description'
  | 'technical_spec'
  | 'general_info'
  | 'procedure_step'
  | 'maintenance'
  | 'inspection'
  | 'removal'
  | 'installation'
  | 'replacement'
  | 'cleaning'
  | 'testing'
  | 'troubleshooting'
  | 'warning'
  | 'caution'
  | 'note'
  | 'table'
  | 'figure'
  | 'reference'
  | 'list'
  | 'needs_review';

export interface ClassifiedBlock {
  blockId: string;
  category: ContentCategory;
  confidence: number;
  needsReview: boolean;
  userCorrected: boolean;
  reviewerNote?: string;
}

export type DocumentBlock =
  | {
      id: string;
      type: 'heading';
      level: number;
      title: string;
      xmlId?: string;
      sourceBlockIds?: string[];
    }
  | {
      id: string;
      type: 'paragraph';
      text: string;
      xmlId?: string;
      sourceBlockIds?: string[];
    }
  | {
      id: string;
      type: 'warning';
      text: string;
      warningIdentNumber?: string;
      xmlId?: string;
      sourceBlockIds?: string[];
    }
  | {
      id: string;
      type: 'caution';
      text: string;
      cautionIdentNumber?: string;
      xmlId?: string;
      sourceBlockIds?: string[];
    }
  | {
      id: string;
      type: 'note';
      text: string;
      noteType?: string;
      xmlId?: string;
      sourceBlockIds?: string[];
    }
  | {
      id: string;
      type: 'procedureStep';
      stepNumber: string;
      title?: string;
      text: string;
      subSteps?: string[];
      xmlId?: string;
      sourceBlockIds?: string[];
    }
  | {
      id: string;
      type: 'table';
      title?: string;
      headers: string[];
      rows: string[][];
      xmlId?: string;
      sourceBlockIds?: string[];
    }
  | {
      id: string;
      type: 'figure';
      title: string;
      icn: string;
      caption: string;
      xmlId?: string;
      sourceBlockIds?: string[];
    }
  | {
      id: string;
      type: 'reference';
      refType: 'internal' | 'external' | 'dmRef';
      targetId: string;
      label: string;
      xmlId?: string;
      sourceBlockIds?: string[];
    }
  | {
      id: string;
      type: 'list';
      ordered: boolean;
      items: string[];
      xmlId?: string;
      sourceBlockIds?: string[];
    }
  | {
      id: string;
      type: 'unsupportedXml';
      tagName: string;
      rawXml: string;
      xmlId?: string;
    };

export interface NormalizedDocumentModel {
  dmType: DataModuleType;
  schemaVersion: '4.2';
  namespaces: Record<string, string>;
  rootAttributes: Record<string, string>;
  dmCode: DataModuleCode;
  language: {
    languageIsoCode: string;
    countryIsoCode: string;
  };
  issueInfo: {
    issueNumber: string;
    inWork: string;
  };
  issueDate: {
    year: string;
    month: string;
    day: string;
  };
  techName: string;
  infoName: string;
  security: {
    securityClassification: string;
    commercialClassification?: string;
  };
  responsiblePartnerCompany: {
    enterpriseCode: string;
    enterpriseName: string;
  };
  originator: {
    enterpriseCode: string;
    enterpriseName: string;
  };
  brexDmRef: DataModuleCode | null;
  preservedIdentXml: string[];
  preliminaryRequirements?: {
    reqTechInfo?: string[];
    supportEquips?: string[];
    supplies?: string[];
    spares?: string[];
    safetyConditions?: string[];
  };
  closeoutRequirements?: string[];
  blocks: DocumentBlock[];
}

export interface TraceabilityMapping {
  id: string;
  xmlElementId: string;
  xmlPath: string;
  sourceDocumentId: string;
  extractedBlockId: string;
  pageNumber: number;
  bbox: BoundingBox;
  originalText: string;
  classification: ContentCategory;
  transformationRule: string;
  confidence: number;
  reviewerCorrection?: string;
}

export interface ValidationFinding {
  id: string;
  layer: 'well_formedness' | 'schema' | 'brex' | 'reference' | 'completeness';
  errorCode: string;
  severity: 'error' | 'warning' | 'pending' | 'info';
  description: string;
  xmlLineNumber: number | null;
  xmlElementPath: string | null;
  suggestedCorrection: string | null;
  ruleReference: string | null;
}

export interface ValidationResult {
  overallStatus: ValidationStatus;
  layers: {
    wellFormedness: ValidationStatus;
    schema: ValidationStatus;
    brex: ValidationStatus;
    reference: ValidationStatus;
    completeness: ValidationStatus;
  };
  errorCount: number;
  warningCount: number;
  pendingCount: number;
  findings: ValidationFinding[];
  executedAt: string;
}

export interface ValidationResources {
  officialSchemas: Record<string, string>;
  officialBrexXml: string | null;
  officialBrexName: string | null;
  projectBrexXml: string | null;
  approvedStylesheetName: string | null;
}

export interface ReviewComment {
  id: string;
  authorEmail: string;
  stage: ReviewStage;
  xmlElementId?: string;
  comment: string;
  resolved: boolean;
  createdAt: string;
}

export interface ApprovalRecord {
  id: string;
  versionNumber: number;
  reviewerEmail: string;
  decision: 'approved' | 'rejected' | 'changes_requested';
  notes: string;
  invalidated: boolean;
  invalidationReason?: string;
  createdAt: string;
}

export interface XmlVersionRecord {
  id: string;
  versionNumber: number;
  authorEmail: string;
  changeSummary: string;
  xmlContent: string;
  validationState: ValidationStatus;
  reviewState: ReviewStatus;
  isApprovedSnapshot: boolean;
  createdAt: string;
}

export interface ProjectConfig {
  id: string;
  name: string;
  description: string;
  s1000dIssue: string;
  modelIdentCode: string;
  systemDiffCode: string;
  systemCode: string;
  snsConfig: Record<string, string>;
  responsiblePartnerCode: string;
  responsiblePartnerName: string;
  originatorCode: string;
  originatorName: string;
  languageIsoCode: string;
  countryIsoCode: string;
  securityClassification: string;
  applicableDmTypes: DataModuleType[];
  officialSchemasLoaded: boolean;
  officialBrexLoaded: boolean;
  brexDmCode: string;
  approvedStylesheetName: string | null;
}

export interface DataModuleRecord {
  id: string;
  projectId: string;
  sourceDocumentId: string | null;
  dmCode: string;
  dmCodeParts: DataModuleCode;
  dmType: DataModuleType;
  techName: string;
  infoName: string;
  issueNumber: string;
  inWork: string;
  validationStatus: ValidationStatus;
  reviewStatus: ReviewStatus;
  currentVersionNumber: number;
  xmlContent: string;
  documentModel: NormalizedDocumentModel;
  traceability: TraceabilityMapping[];
  validationResult: ValidationResult | null;
  versions: XmlVersionRecord[];
  reviewStages: Record<ReviewStage, 'pending' | 'accepted' | 'rejected'>;
  reviewComments: ReviewComment[];
  approvalRecords: ApprovalRecord[];
  updatedAt: string;
}

export interface SourceDocumentRecord {
  id: string;
  projectId: string;
  filename: string;
  fileSizeBytes: number;
  checksumSha256: string;
  pageCount: number;
  pdfTitle: string | null;
  pdfAuthor: string | null;
  pdfCreationDate: string | null;
  ocrRequired: boolean;
  extractionStatus: 'uploaded' | 'extracted' | 'ocr_required' | 'error';
  extractionReport: ExtractionReport;
  extractedBlocks: ExtractedBlock[];
  classifications: ClassifiedBlock[];
  pdfBase64?: string;
  createdAt: string;
}
