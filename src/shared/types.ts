export type Language = 'ar' | 'en';

export type UserRole = 'super_admin' | 'data_analyst' | 'field_researcher' | 'participant';

export type SurveyCategory = 'farmer' | 'professional' | 'household' | 'custom';

export type SurveyStatus = 'draft' | 'published' | 'closed' | 'archived';

export type ResponseStatus = 'draft' | 'submitted' | 'verified' | 'flagged';

export type QuestionType =
  | 'text'
  | 'textarea'
  | 'number'
  | 'date'
  | 'single_choice'
  | 'multiple_choice'
  | 'dropdown'
  | 'file_upload';

export interface QuestionOption {
  value: string;
  labelAr: string;
  labelEn: string;
}

export interface ConditionRule {
  fieldId: string;
  operator: 'equals' | 'not_equals' | 'includes' | 'gt';
  value: string | number;
}

export interface SurveyQuestion {
  id: string;
  type: QuestionType;
  labelAr: string;
  labelEn: string;
  helpAr?: string;
  helpEn?: string;
  required: boolean;
  options?: QuestionOption[];
  min?: number;
  max?: number;
  unitAr?: string;
  unitEn?: string;
  referencePeriod?: string; // e.g., "last_12_months" | "last_24_hours" | "last_7_days"
  showIf?: ConditionRule;
}

export interface SurveySection {
  id: string;
  titleAr: string;
  titleEn: string;
  descriptionAr?: string;
  descriptionEn?: string;
  questions: SurveyQuestion[];
}

export interface SurveySchemaDefinition {
  sections: SurveySection[];
}

export interface LocalityItem {
  code: string;
  nameAr: string;
  nameEn: string;
}

export interface SudanState {
  stateCode: string;
  nameAr: string;
  nameEn: string;
  regionAr: string;
  regionEn: string;
  localities: LocalityItem[];
}

export interface SurveyRecord {
  id: number;
  slug: string;
  category: SurveyCategory;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  status: SurveyStatus;
  currentVersion: number;
  activeVersionId: number | null;
  schema: SurveySchemaDefinition;
  responseCount?: number;
  updatedAt: string;
}

export interface ComputedIndicators {
  fiesRawScore?: number; // 0-8
  fiesSeverity?: 'food_secure' | 'moderate' | 'severe';
  hddsScore?: number; // 0-12
  hddsCategory?: 'low' | 'medium' | 'high';
  rcsiScore?: number; // 0-56 weighted
  rcsiPhase?: 'minimal' | 'moderate' | 'high';
  yieldPerFeddan?: number;
  totalCostSdg?: number;
}

export interface SurveyResponseRecord {
  id: number;
  participantCode: string;
  surveyId: number;
  surveyVersionId: number;
  surveyVersionNumber: number;
  category: SurveyCategory;
  stateCode: string;
  locality: string | null;
  adminArea: string | null;
  gpsLat: number | null;
  gpsLng: number | null;
  gpsConsent: boolean;
  status: ResponseStatus;
  answersJson: Record<string, unknown>;
  computedIndicatorsJson: ComputedIndicators | null;
  qualityNotes: string | null;
  isDemo: boolean;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicOverviewPayload {
  includeDemo: boolean;
  hasProductionData: boolean;
  hasDemoData: boolean;
  totals: {
    responses: number;
    verifiedResponses: number;
    statesCovered: number;
    publishedSurveys: number;
    farmers: number;
    professionals: number;
    households: number;
  };
  indicators: {
    avgHdds: number | null;
    avgRcsi: number | null;
    avgFies: number | null;
    avgYieldPerFeddan: number | null;
    fiesSeverePct: number | null;
  };
  stateDistribution: Array<{
    stateCode: string;
    nameAr: string;
    nameEn: string;
    count: number;
    farmers: number;
    professionals: number;
    households: number;
  }>;
  categoryDistribution: Array<{
    category: string;
    count: number;
  }>;
  cropProduction: Array<{
    crop: string;
    responses: number;
    avgYieldPerFeddan: number;
  }>;
  monthlyTrends: Array<{
    month: string;
    count: number;
    avgHdds: number | null;
    avgRcsi: number | null;
  }>;
  publishedIndicators: Array<{
    id: number;
    code: string;
    titleAr: string;
    titleEn: string;
    category: string;
    valueText: string;
    unitAr: string | null;
    unitEn: string | null;
    periodLabelAr: string | null;
    periodLabelEn: string | null;
    methodologyNoteAr: string | null;
    methodologyNoteEn: string | null;
    sourceType: string;
    isApproved: boolean;
  }>;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  role: UserRole;
  preferredLang: Language;
  stateCode: string | null;
  organization: string | null;
}
