import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  role: text('role').notNull().default('participant'), // super_admin | data_analyst | field_researcher | participant
  preferredLang: text('preferred_lang').notNull().default('ar'),
  stateCode: text('state_code'),
  organization: text('organization'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const locations = pgTable('locations', {
  id: serial('id').primaryKey(),
  stateCode: text('state_code').notNull().unique(),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  regionAr: text('region_ar').notNull(),
  regionEn: text('region_en').notNull(),
  localitiesJson: jsonb('localities_json').notNull(),
});

export const surveys = pgTable('surveys', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  category: text('category').notNull(), // farmer | professional | household | custom
  titleAr: text('title_ar').notNull(),
  titleEn: text('title_en').notNull(),
  descriptionAr: text('description_ar').notNull(),
  descriptionEn: text('description_en').notNull(),
  status: text('status').notNull().default('draft'), // draft | published | closed | archived
  currentVersion: integer('current_version').notNull().default(1),
  createdByUid: text('created_by_uid'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const surveyVersions = pgTable('survey_versions', {
  id: serial('id').primaryKey(),
  surveyId: integer('survey_id')
    .references(() => surveys.id, { onDelete: 'cascade' })
    .notNull(),
  versionNumber: integer('version_number').notNull(),
  schemaJson: jsonb('schema_json').notNull(),
  changelog: text('changelog'),
  publishedAt: timestamp('published_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const surveyResponses = pgTable('survey_responses', {
  id: serial('id').primaryKey(),
  participantCode: text('participant_code').notNull(),
  respondentUid: text('respondent_uid'), // Kept strictly private, omitted from public & export research sheets
  surveyId: integer('survey_id')
    .references(() => surveys.id)
    .notNull(),
  surveyVersionId: integer('survey_version_id')
    .references(() => surveyVersions.id)
    .notNull(),
  surveyVersionNumber: integer('survey_version_number').notNull(),
  category: text('category').notNull(),
  stateCode: text('state_code').notNull(),
  locality: text('locality'),
  adminArea: text('admin_area'),
  gpsLat: doublePrecision('gps_lat'),
  gpsLng: doublePrecision('gps_lng'),
  gpsConsent: boolean('gps_consent').notNull().default(false),
  status: text('status').notNull().default('submitted'), // draft | submitted | verified | flagged
  answersJson: jsonb('answers_json').notNull(),
  computedIndicatorsJson: jsonb('computed_indicators_json'),
  qualityNotes: text('quality_notes'),
  isDemo: boolean('is_demo').notNull().default(false),
  verifiedByUid: text('verified_by_uid'),
  verifiedAt: timestamp('verified_at'),
  submittedAt: timestamp('submitted_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const consentRecords = pgTable('consent_records', {
  id: serial('id').primaryKey(),
  participantCode: text('participant_code').notNull(),
  respondentUid: text('respondent_uid'),
  surveyId: integer('survey_id')
    .references(() => surveys.id)
    .notNull(),
  dataConsent: boolean('data_consent').notNull(),
  gpsConsent: boolean('gps_consent').notNull().default(false),
  researchUseConsent: boolean('research_use_consent').notNull(),
  consentVersion: text('consent_version').notNull().default('1.0'),
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
});

export const publishedIndicators = pgTable('published_indicators', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  titleAr: text('title_ar').notNull(),
  titleEn: text('title_en').notNull(),
  category: text('category').notNull(),
  valueText: text('value_text').notNull(),
  unitAr: text('unit_ar'),
  unitEn: text('unit_en'),
  periodLabelAr: text('period_label_ar'),
  periodLabelEn: text('period_label_en'),
  methodologyNoteAr: text('methodology_note_ar'),
  methodologyNoteEn: text('methodology_note_en'),
  sourceType: text('source_type').notNull().default('production'), // production | demo
  isApproved: boolean('is_approved').notNull().default(false),
  approvedByUid: text('approved_by_uid'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorUid: text('actor_uid'),
  actorEmail: text('actor_email'),
  actorRole: text('actor_role'),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  detailsJson: jsonb('details_json'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============================================================
// Food & Agricultural Support Services Module Tables
// ============================================================

export const supportApplications = pgTable('support_applications', {
  id: serial('id').primaryKey(),
  referenceNumber: text('reference_number').notNull().unique(),
  serviceType: text('service_type').notNull(), // household_food | agricultural_inputs
  applicantUid: text('applicant_uid'),
  applicantName: text('applicant_name').notNull(),
  applicantEmail: text('applicant_email').notNull(),
  applicantPhone: text('applicant_phone'),
  stateCode: text('state_code').notNull(),
  locality: text('locality').notNull(),
  areaOrFarmLocation: text('area_or_farm_location'),
  language: text('language').notNull().default('ar'),
  status: text('status').notNull().default('submitted'), // submitted | under_review | additional_info_required | approved | rejected | assistance_scheduled | completed
  consentGiven: boolean('consent_given').notNull().default(false),
  payloadJson: jsonb('payload_json').notNull(),
  adminNotes: text('admin_notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const householdAssessments = pgTable('household_assessments', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .references(() => supportApplications.id, { onDelete: 'cascade' })
    .notNull(),
  adultEquivalent: doublePrecision('adult_equivalent').notNull(),
  estimatedFoodJson: jsonb('estimated_food_json').notNull(),
  priorityFlagsJson: jsonb('priority_flags_json').notNull(),
  consistencyWarningsJson: jsonb('consistency_warnings_json').notNull(),
  aiSummaryText: text('ai_summary_text'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const agriculturalAssessments = pgTable('agricultural_assessments', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .references(() => supportApplications.id, { onDelete: 'cascade' })
    .notNull(),
  farmSizeFeddan: doublePrecision('farm_size_feddan').notNull(),
  cropType: text('crop_type').notNull(),
  seedReferenceRange: text('seed_reference_range'),
  seedPlausibilityStatus: text('seed_plausibility_status').notNull(),
  warningsJson: jsonb('warnings_json').notNull(),
  aiSummaryText: text('ai_summary_text'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const supportApplicationDocuments = pgTable('support_application_documents', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .references(() => supportApplications.id, { onDelete: 'cascade' })
    .notNull(),
  documentKind: text('document_kind').notNull().default('id_proof'), // id_proof | supporting_doc
  fileName: text('file_name').notNull(),
  fileType: text('file_type'),
  fileDataUrl: text('file_data_url'),
  uploadedByUid: text('uploaded_by_uid'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const supportStatusHistory = pgTable('support_status_history', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .references(() => supportApplications.id, { onDelete: 'cascade' })
    .notNull(),
  previousStatus: text('previous_status'),
  newStatus: text('new_status').notNull(),
  note: text('note'),
  changedByUid: text('changed_by_uid'),
  changedByEmail: text('changed_by_email'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const supportDecisions = pgTable('support_decisions', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .references(() => supportApplications.id, { onDelete: 'cascade' })
    .notNull(),
  decision: text('decision').notNull(), // approved | rejected | additional_info_required
  reason: text('reason').notNull(),
  decidedByUid: text('decided_by_uid').notNull(),
  decidedByEmail: text('decided_by_email'),
  decidedAt: timestamp('decided_at').defaultNow().notNull(),
});

export const assistanceRecords = pgTable('assistance_records', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .references(() => supportApplications.id, { onDelete: 'cascade' })
    .notNull(),
  assistanceType: text('assistance_type').notNull(),
  deliveredItemsJson: jsonb('delivered_items_json').notNull(),
  deliveryDate: text('delivery_date').notNull(),
  deliveryLocation: text('delivery_location'),
  recordedByUid: text('recorded_by_uid').notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const emailNotifications = pgTable('email_notifications', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .references(() => supportApplications.id, { onDelete: 'cascade' })
    .notNull(),
  recipientEmail: text('recipient_email').notNull(),
  subject: text('subject').notNull(),
  bodyText: text('body_text').notNull(),
  triggerEvent: text('trigger_event').notNull(),
  deliveryStatus: text('delivery_status').notNull(), // sent | queued_unconfigured | failed
  provider: text('provider'),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const aiAssessmentLogs = pgTable('ai_assessment_logs', {
  id: serial('id').primaryKey(),
  applicationId: integer('application_id')
    .references(() => supportApplications.id, { onDelete: 'cascade' })
    .notNull(),
  serviceType: text('service_type').notNull(),
  modelName: text('model_name').notNull(),
  promptLanguage: text('prompt_language').notNull(),
  outputText: text('output_text').notNull(),
  triggeredByUid: text('triggered_by_uid'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ============================================================
// Cooperation System: Products & Project Financing (General)
// ============================================================

export const cooperationRequests = pgTable('cooperation_requests', {
  id: serial('id').primaryKey(),
  referenceNumber: text('reference_number').notNull().unique(),
  cooperationType: text('cooperation_type').notNull(), // products_household | products_farm | finance_individual | finance_company
  applicantUid: text('applicant_uid'),
  applicantName: text('applicant_name').notNull(),
  applicantEmail: text('applicant_email').notNull(),
  applicantPhone: text('applicant_phone'),
  organizationName: text('organization_name'), // For companies/institutions
  stateCode: text('state_code').notNull(),
  locality: text('locality').notNull(),
  projectSector: text('project_sector'), // General sectors (trade, tech, services, manufacturing, health, etc.)
  projectTitle: text('project_title'),
  householdSize: integer('household_size'),
  cultivatedAreaFeddan: doublePrecision('cultivated_area_feddan'),
  requestedAmountSdg: doublePrecision('requested_amount_sdg'),
  partnerContributionSdg: doublePrecision('partner_contribution_sdg'),
  repaymentPeriodMonths: integer('repayment_period_months'),
  calculatedTierJson: jsonb('calculated_tier_json').notNull(),
  status: text('status').notNull().default('submitted'), // submitted | under_review | approved | rejected | active | completed
  adminDecisionReason: text('admin_decision_reason'),
  emailDeliveryStatus: text('email_delivery_status'),
  consentGiven: boolean('consent_given').notNull().default(false),
  language: text('language').notNull().default('ar'),
  payloadJson: jsonb('payload_json').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const cooperationDocuments = pgTable('cooperation_documents', {
  id: serial('id').primaryKey(),
  requestId: integer('request_id')
    .references(() => cooperationRequests.id, { onDelete: 'cascade' })
    .notNull(),
  documentKind: text('document_kind').notNull().default('id_proof'), // id_proof | commercial_reg | project_plan
  fileName: text('file_name').notNull(),
  fileType: text('file_type'),
  fileDataUrl: text('file_data_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});


