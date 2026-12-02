import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    displayName: text('display_name'),
    role: text('role').notNull().default('author'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('users_uid_idx').on(table.uid)]
);

export const projects = pgTable(
  'projects',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerId: uuid('owner_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    s1000dIssue: text('s1000d_issue').notNull().default('4.2'),
    modelIdentCode: text('model_ident_code').notNull().default(''),
    systemDiffCode: text('system_diff_code').notNull().default(''),
    systemCode: text('system_code').notNull().default(''),
    snsConfig: jsonb('sns_config').$type<Record<string, string>>().default({}),
    responsiblePartnerCode: text('responsible_partner_code').notNull().default(''),
    responsiblePartnerName: text('responsible_partner_name').notNull().default(''),
    originatorCode: text('originator_code').notNull().default(''),
    originatorName: text('originator_name').notNull().default(''),
    languageIsoCode: text('language_iso_code').notNull().default('en'),
    countryIsoCode: text('country_iso_code').notNull().default('US'),
    securityClassification: text('security_classification').notNull().default('01'),
    applicableDmTypes: jsonb('applicable_dm_types').$type<string[]>().default(['descriptive', 'procedural']),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('projects_owner_idx').on(table.ownerId)]
);

export const projectConfigurations = pgTable(
  'project_configurations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    dmcDefaults: jsonb('dmc_defaults').$type<Record<string, string>>().default({}),
    officialSchemasLoaded: boolean('official_schemas_loaded').notNull().default(false),
    officialBrexLoaded: boolean('official_brex_loaded').notNull().default(false),
    approvedStylesheetName: text('approved_stylesheet_name'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('proj_cfg_project_idx').on(table.projectId)]
);

export const brexConfigurations = pgTable(
  'brex_configurations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    brexDmCode: text('brex_dm_code').notNull().default(''),
    isOfficialDefault: boolean('is_official_default').notNull().default(false),
    brexXmlContent: text('brex_xml_content'),
    rulesCount: integer('rules_count').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('brex_project_idx').on(table.projectId)]
);

export const sourceDocuments = pgTable(
  'source_documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    filename: text('filename').notNull(),
    fileSizeBytes: integer('file_size_bytes').notNull(),
    checksumSha256: text('checksum_sha256').notNull(),
    storagePath: text('storage_path').notNull(),
    pageCount: integer('page_count').notNull().default(0),
    pdfTitle: text('pdf_title'),
    pdfAuthor: text('pdf_author'),
    pdfCreationDate: text('pdf_creation_date'),
    ocrRequired: boolean('ocr_required').notNull().default(false),
    extractionStatus: text('extraction_status').notNull().default('uploaded'),
    extractionReport: jsonb('extraction_report').$type<Record<string, unknown>>().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('src_docs_project_idx').on(table.projectId),
    index('src_docs_checksum_idx').on(table.checksumSha256),
  ]
);

export const conversionJobs = pgTable(
  'conversion_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    sourceDocumentId: uuid('source_document_id')
      .references(() => sourceDocuments.id, { onDelete: 'cascade' })
      .notNull(),
    status: text('status').notNull().default('pending'),
    targetDmType: text('target_dm_type').notNull().default('descriptive'),
    summary: jsonb('summary').$type<Record<string, unknown>>().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    completedAt: timestamp('completed_at'),
  },
  (table) => [index('conv_jobs_doc_idx').on(table.sourceDocumentId)]
);

export const extractedBlocks = pgTable(
  'extracted_blocks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sourceDocumentId: uuid('source_document_id')
      .references(() => sourceDocuments.id, { onDelete: 'cascade' })
      .notNull(),
    pageNumber: integer('page_number').notNull(),
    readingOrder: integer('reading_order').notNull(),
    bbox: jsonb('bbox').$type<{ x: number; y: number; width: number; height: number }>().notNull(),
    originalText: text('original_text').notNull(),
    rawCategory: text('raw_category').notNull(),
    confidence: real('confidence').notNull().default(0.8),
    isHeaderOrFooter: boolean('is_header_or_footer').notNull().default(false),
    measurements: jsonb('measurements').$type<string[]>().default([]),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('ext_blocks_doc_idx').on(table.sourceDocumentId)]
);

export const contentClassifications = pgTable(
  'content_classifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    conversionJobId: uuid('conversion_job_id')
      .references(() => conversionJobs.id, { onDelete: 'cascade' })
      .notNull(),
    extractedBlockId: uuid('extracted_block_id')
      .references(() => extractedBlocks.id, { onDelete: 'cascade' })
      .notNull(),
    category: text('category').notNull(),
    confidence: real('confidence').notNull(),
    needsReview: boolean('needs_review').notNull().default(false),
    userCorrected: boolean('user_corrected').notNull().default(false),
    reviewerNote: text('reviewer_note'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('cls_job_idx').on(table.conversionJobId)]
);

export const dataModules = pgTable(
  'data_modules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    sourceDocumentId: uuid('source_document_id').references(() => sourceDocuments.id, {
      onDelete: 'set null',
    }),
    dmCode: text('dm_code').notNull(),
    dmCodeParts: jsonb('dm_code_parts').$type<Record<string, string>>().notNull(),
    dmType: text('dm_type').notNull(),
    techName: text('tech_name').notNull(),
    infoName: text('info_name').notNull(),
    issueNumber: text('issue_number').notNull().default('001'),
    inWork: text('in_work').notNull().default('00'),
    validationStatus: text('validation_status').notNull().default('PENDING'),
    reviewStatus: text('review_status').notNull().default('draft'),
    currentVersionNumber: integer('current_version_number').notNull().default(1),
    xmlContent: text('xml_content').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('dm_project_idx').on(table.projectId),
    index('dm_code_idx').on(table.dmCode),
  ]
);

export const xmlVersions = pgTable(
  'xml_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    dataModuleId: uuid('data_module_id')
      .references(() => dataModules.id, { onDelete: 'cascade' })
      .notNull(),
    versionNumber: integer('version_number').notNull(),
    authorEmail: text('author_email').notNull(),
    changeSummary: text('change_summary').notNull(),
    xmlContent: text('xml_content').notNull(),
    validationState: text('validation_state').notNull().default('PENDING'),
    reviewState: text('review_state').notNull().default('draft'),
    isApprovedSnapshot: boolean('is_approved_snapshot').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('xml_ver_dm_idx').on(table.dataModuleId)]
);

export const documentModels = pgTable(
  'document_models',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    dataModuleId: uuid('data_module_id')
      .references(() => dataModules.id, { onDelete: 'cascade' })
      .notNull(),
    modelJson: jsonb('model_json').$type<Record<string, unknown>>().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('doc_model_dm_idx').on(table.dataModuleId)]
);

export const xmlTraceability = pgTable(
  'xml_traceability',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    dataModuleId: uuid('data_module_id')
      .references(() => dataModules.id, { onDelete: 'cascade' })
      .notNull(),
    sourceDocumentId: uuid('source_document_id').references(() => sourceDocuments.id, {
      onDelete: 'set null',
    }),
    extractedBlockId: uuid('extracted_block_id').references(() => extractedBlocks.id, {
      onDelete: 'set null',
    }),
    xmlElementId: text('xml_element_id').notNull(),
    xmlPath: text('xml_path').notNull(),
    pageNumber: integer('page_number').notNull(),
    bbox: jsonb('bbox').$type<{ x: number; y: number; width: number; height: number }>().notNull(),
    originalText: text('original_text').notNull(),
    classification: text('classification').notNull(),
    transformationRule: text('transformation_rule').notNull(),
    confidence: real('confidence').notNull(),
    reviewerCorrection: text('reviewer_correction'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('trace_dm_idx').on(table.dataModuleId)]
);

export const validationRuns = pgTable(
  'validation_runs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    dataModuleId: uuid('data_module_id')
      .references(() => dataModules.id, { onDelete: 'cascade' })
      .notNull(),
    overallStatus: text('overall_status').notNull(),
    wellFormednessStatus: text('well_formedness_status').notNull(),
    schemaStatus: text('schema_status').notNull(),
    brexStatus: text('brex_status').notNull(),
    referenceStatus: text('reference_status').notNull(),
    completenessStatus: text('completeness_status').notNull(),
    errorCount: integer('error_count').notNull().default(0),
    warningCount: integer('warning_count').notNull().default(0),
    executedAt: timestamp('executed_at').defaultNow().notNull(),
  },
  (table) => [index('val_runs_dm_idx').on(table.dataModuleId)]
);

export const validationFindings = pgTable(
  'validation_findings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    validationRunId: uuid('validation_run_id')
      .references(() => validationRuns.id, { onDelete: 'cascade' })
      .notNull(),
    layer: text('layer').notNull(),
    errorCode: text('error_code').notNull(),
    severity: text('severity').notNull(),
    description: text('description').notNull(),
    xmlLineNumber: integer('xml_line_number'),
    xmlElementPath: text('xml_element_path'),
    suggestedCorrection: text('suggested_correction'),
    ruleReference: text('rule_reference'),
  },
  (table) => [index('val_find_run_idx').on(table.validationRunId)]
);

export const reviewTasks = pgTable(
  'review_tasks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    dataModuleId: uuid('data_module_id')
      .references(() => dataModules.id, { onDelete: 'cascade' })
      .notNull(),
    stage: text('stage').notNull(),
    status: text('status').notNull().default('pending'),
    assignedTo: text('assigned_to'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('rev_tasks_dm_idx').on(table.dataModuleId)]
);

export const reviewComments = pgTable(
  'review_comments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    dataModuleId: uuid('data_module_id')
      .references(() => dataModules.id, { onDelete: 'cascade' })
      .notNull(),
    authorEmail: text('author_email').notNull(),
    stage: text('stage').notNull(),
    xmlElementId: text('xml_element_id'),
    comment: text('comment').notNull(),
    resolved: boolean('resolved').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('rev_comm_dm_idx').on(table.dataModuleId)]
);

export const approvalRecords = pgTable(
  'approval_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    dataModuleId: uuid('data_module_id')
      .references(() => dataModules.id, { onDelete: 'cascade' })
      .notNull(),
    versionNumber: integer('version_number').notNull(),
    reviewerEmail: text('reviewer_email').notNull(),
    decision: text('decision').notNull(),
    notes: text('notes').notNull().default(''),
    invalidated: boolean('invalidated').notNull().default(false),
    invalidationReason: text('invalidation_reason'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('app_rec_dm_idx').on(table.dataModuleId)]
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
    dataModuleId: uuid('data_module_id').references(() => dataModules.id, { onDelete: 'set null' }),
    actorEmail: text('actor_email').notNull(),
    action: text('action').notNull(),
    details: jsonb('details').$type<Record<string, unknown>>().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_project_idx').on(table.projectId)]
);

export const publicationExports = pgTable(
  'publication_exports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    dataModuleId: uuid('data_module_id').references(() => dataModules.id, { onDelete: 'set null' }),
    exportType: text('export_type').notNull(),
    filename: text('filename').notNull(),
    missingDependencies: jsonb('missing_dependencies').$type<string[]>().default([]),
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('pub_exp_project_idx').on(table.projectId)]
);

export const fileAssets = pgTable(
  'file_assets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    projectId: uuid('project_id')
      .references(() => projects.id, { onDelete: 'cascade' })
      .notNull(),
    assetType: text('asset_type').notNull(),
    icnCode: text('icn_code'),
    filename: text('filename').notNull(),
    mimeType: text('mime_type').notNull(),
    storagePath: text('storage_path').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('file_assets_project_idx').on(table.projectId)]
);

export const projectsRelations = relations(projects, ({ one, many }) => ({
  owner: one(users, { fields: [projects.ownerId], references: [users.id] }),
  dataModules: many(dataModules),
  sourceDocuments: many(sourceDocuments),
}));

export const dataModulesRelations = relations(dataModules, ({ one, many }) => ({
  project: one(projects, { fields: [dataModules.projectId], references: [projects.id] }),
  versions: many(xmlVersions),
  validationRuns: many(validationRuns),
  reviewComments: many(reviewComments),
  approvalRecords: many(approvalRecords),
}));
