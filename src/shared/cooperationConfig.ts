import type { Language } from './types.ts';

export type CooperationType =
  | 'products_household'
  | 'products_farm'
  | 'finance_individual'
  | 'finance_company'
  | 'customer_service'
  | 'community_service'
  | 'program_submission';

export type CooperationStatus =
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'active'
  | 'completed';

export const COOPERATION_TYPE_LABELS: Record<CooperationType, { ar: string; en: string }> = {
  products_household: {
    ar: 'منتجات تعاونية حسب حجم الأسرة',
    en: 'Household Products Cooperation',
  },
  products_farm: {
    ar: 'منتجات تعاونية حسب المساحة المزروعة',
    en: 'Farm-Area Products Cooperation',
  },
  finance_individual: {
    ar: 'تمويل مشاريع — أفراد',
    en: 'Project Financing — Individuals',
  },
  finance_company: {
    ar: 'تمويل مشاريع — شركات ومؤسسات',
    en: 'Project Financing — Companies',
  },
  customer_service: {
    ar: 'خدمات العملاء والاستفسارات',
    en: 'Customer Services & Inquiries',
  },
  community_service: {
    ar: 'الخدمات والمبادرات المجتمعية',
    en: 'Community Services & Initiatives',
  },
  program_submission: {
    ar: 'تقديم البرامج (Word / PDF)',
    en: 'Program Submissions (Word / PDF)',
  },
};

export const COOPERATION_STATUS_LABELS: Record<CooperationStatus, { ar: string; en: string }> = {
  submitted: { ar: 'مقدّم / قيد الانتظار', en: 'Submitted' },
  under_review: { ar: 'قيد المراجعة', en: 'Under Review' },
  approved: { ar: 'مقبول', en: 'Approved' },
  rejected: { ar: 'مرفوض', en: 'Rejected' },
  active: { ar: 'نشط / جاري التنفيذ', en: 'Active' },
  completed: { ar: 'مكتمل', en: 'Completed' },
};

export function getCooperationStatusLabel(status: string, lang: Language): string {
  const entry = COOPERATION_STATUS_LABELS[status as CooperationStatus];
  return entry ? entry[lang] : status;
}

export function getCooperationTypeLabel(type: string, lang: Language): string {
  const entry = COOPERATION_TYPE_LABELS[type as CooperationType];
  return entry ? entry[lang] : type;
}

// General project sectors (NOT restricted to food/agriculture)
export const PROJECT_SECTORS: Array<{ value: string; ar: string; en: string }> = [
  { value: 'trade_retail', ar: 'تجارة وتوزيع', en: 'Trade & Retail' },
  { value: 'services', ar: 'خدمات عامة وتقنية', en: 'Services & Technology' },
  { value: 'manufacturing', ar: 'صناعة وتصنيع خفيف', en: 'Manufacturing & Processing' },
  { value: 'crafts_workshops', ar: 'حِرف وورش مهنية', en: 'Crafts & Workshops' },
  { value: 'energy_solar', ar: 'طاقة متجددة وكهرباء', en: 'Renewable Energy & Power' },
  { value: 'transport_logistics', ar: 'نقل ولوجستيات', en: 'Transport & Logistics' },
  { value: 'education_training', ar: 'تعليم وتدريب', en: 'Education & Training' },
  { value: 'healthcare', ar: 'صحة وصيدليات ومعدات طبية', en: 'Healthcare & Medical' },
  { value: 'construction', ar: 'مقاولات وإنشاءات', en: 'Construction & Contracting' },
  { value: 'agriculture_food', ar: 'زراعة وإنتاج غذائي', en: 'Agriculture & Food Production' },
  { value: 'other', ar: 'قطاع آخر', en: 'Other Sector' },
];

export function generateCooperationRef(type: CooperationType): string {
  const tagMap: Record<CooperationType, string> = {
    products_household: 'PH',
    products_farm: 'PF',
    finance_individual: 'FI',
    finance_company: 'FC',
    customer_service: 'CS',
    community_service: 'CM',
    program_submission: 'PR',
  };
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `SFSO-C${tagMap[type]}-2026-${rand}`;
}

export interface HouseholdPackageCalc {
  tierCode: string;
  tierAr: string;
  tierEn: string;
  householdSize: number;
  monthlyUnits: number;
  indicativeBasketNoteAr: string;
  indicativeBasketNoteEn: string;
}

export function calculateHouseholdProductPackage(rawSize: number): HouseholdPackageCalc {
  const size = Math.max(1, Math.floor(Number.isFinite(rawSize) ? rawSize : 1));
  if (size <= 3) {
    return {
      tierCode: 'HH_SMALL',
      tierAr: 'فئة الأسرة الصغيرة (1–3 أفراد)',
      tierEn: 'Small Household Tier (1–3 members)',
      householdSize: size,
      monthlyUnits: 1,
      indicativeBasketNoteAr: 'حصة تعاونية شهرية أساسية (وحدة واحدة) — تخضع لمراجعة الشريك وتوفر المنتجات.',
      indicativeBasketNoteEn: 'Indicative 1 monthly cooperation unit — subject to partner review and availability.',
    };
  }
  if (size <= 6) {
    return {
      tierCode: 'HH_MEDIUM',
      tierAr: 'فئة الأسرة المتوسطة (4–6 أفراد)',
      tierEn: 'Medium Household Tier (4–6 members)',
      householdSize: size,
      monthlyUnits: 2,
      indicativeBasketNoteAr: 'حصة تعاونية شهرية متوسطة (وحدتان) — تخضع لمراجعة الشريك وتوفر المنتجات.',
      indicativeBasketNoteEn: 'Indicative 2 monthly cooperation units — subject to partner review and availability.',
    };
  }
  if (size <= 9) {
    return {
      tierCode: 'HH_LARGE',
      tierAr: 'فئة الأسرة الكبيرة (7–9 أفراد)',
      tierEn: 'Large Household Tier (7–9 members)',
      householdSize: size,
      monthlyUnits: 3,
      indicativeBasketNoteAr: 'حصة تعاونية شهرية كبيرة (3 وحدات) — تخضع لمراجعة الشريك وتوفر المنتجات.',
      indicativeBasketNoteEn: 'Indicative 3 monthly cooperation units — subject to partner review and availability.',
    };
  }
  return {
    tierCode: 'HH_EXTENDED',
    tierAr: 'فئة الأسرة الممتدة (10 أفراد فأكثر)',
    tierEn: 'Extended Household Tier (10+ members)',
    householdSize: size,
    monthlyUnits: 4,
    indicativeBasketNoteAr: 'حصة تعاونية شهرية موسّعة (4 وحدات أو أكثر حسب التقييم الميداني).',
    indicativeBasketNoteEn: 'Indicative 4+ monthly cooperation units pending field verification.',
  };
}

export interface FarmPackageCalc {
  tierCode: string;
  tierAr: string;
  tierEn: string;
  cultivatedAreaFeddan: number;
  cooperationUnits: number;
  noteAr: string;
  noteEn: string;
}

export function calculateFarmProductPackage(rawFeddan: number): FarmPackageCalc {
  const area = Math.max(0.5, Number.isFinite(rawFeddan) ? rawFeddan : 0.5);
  if (area < 5) {
    return {
      tierCode: 'FARM_SMALL',
      tierAr: 'فئة الحيازة الصغيرة (أقل من 5 فدان)',
      tierEn: 'Smallholder Tier (< 5 feddans)',
      cultivatedAreaFeddan: area,
      cooperationUnits: 1,
      noteAr: 'باقة تعاون منتجات زراعية أساسية — الكميات النهائية تُحدد بعد المراجعة الفنية.',
      noteEn: 'Starter farm products cooperation tier — final quantities require technical review.',
    };
  }
  if (area <= 20) {
    return {
      tierCode: 'FARM_MEDIUM',
      tierAr: 'فئة الحيازة المتوسطة (5–20 فدان)',
      tierEn: 'Medium Farm Tier (5–20 feddans)',
      cultivatedAreaFeddan: area,
      cooperationUnits: 2,
      noteAr: 'باقة تعاون منتجات زراعية متوسطة — تشمل التقييم الفني وخطة الموسم.',
      noteEn: 'Medium farm products cooperation tier — includes technical & seasonal review.',
    };
  }
  if (area <= 50) {
    return {
      tierCode: 'FARM_COMMERCIAL',
      tierAr: 'فئة المشاريع الزراعية (21–50 فدان)',
      tierEn: 'Commercial Farm Tier (21–50 feddans)',
      cultivatedAreaFeddan: area,
      cooperationUnits: 4,
      noteAr: 'باقة تعاون إنتاجي موسّعة — تخضع لتدقيق المستندات والقدرة الإنتاجية.',
      noteEn: 'Expanded farm cooperation tier — subject to document & capacity verification.',
    };
  }
  return {
    tierCode: 'FARM_LARGE',
    tierAr: 'فئة المشاريع الكبرى (أكثر من 50 فدان)',
    tierEn: 'Large Enterprise Tier (> 50 feddans)',
    cultivatedAreaFeddan: area,
    cooperationUnits: Math.max(5, Math.min(20, Math.round(area / 12))),
    noteAr: 'شراكة توريد ومنتجات كبرى — يتم إعداد اتفاقية تعاون مخصصة مع الإدارة والشركاء.',
    noteEn: 'Large-scale supply cooperation — custom partnership agreement required.',
  };
}

export interface FinancingCalc {
  applicantType: 'individual' | 'company';
  requestedAmountSdg: number;
  partnerContributionSdg: number;
  totalProjectBudgetSdg: number;
  requestedSharePct: number;
  applicantSharePct: number;
  repaymentPeriodMonths: number;
  indicativeMonthlyPrincipalSdg: number;
  noteAr: string;
  noteEn: string;
}

export function calculateFinancingSummary(params: {
  applicantType: 'individual' | 'company';
  requestedAmountSdg: number;
  partnerContributionSdg: number;
  repaymentPeriodMonths: number;
}): FinancingCalc {
  const requested = Math.max(0, Number.isFinite(params.requestedAmountSdg) ? params.requestedAmountSdg : 0);
  const contribution = Math.max(0, Number.isFinite(params.partnerContributionSdg) ? params.partnerContributionSdg : 0);
  const months = Math.max(3, Math.min(120, Math.floor(Number.isFinite(params.repaymentPeriodMonths) ? params.repaymentPeriodMonths : 12)));
  const total = requested + contribution;
  const reqPct = total > 0 ? Math.round((requested / total) * 100) : 0;
  const appPct = total > 0 ? 100 - reqPct : 0;
  const monthlyPrincipal = months > 0 ? Math.round(requested / months) : 0;

  return {
    applicantType: params.applicantType,
    requestedAmountSdg: requested,
    partnerContributionSdg: contribution,
    totalProjectBudgetSdg: total,
    requestedSharePct: reqPct,
    applicantSharePct: appPct,
    repaymentPeriodMonths: months,
    indicativeMonthlyPrincipalSdg: monthlyPrincipal,
    noteAr: 'تقدير إرشادي لأصل المبلغ فقط دون أرباح/رسوم بنكية؛ الشروط النهائية تُعتمد بعد دراسة المشروع.',
    noteEn: 'Indicative principal-only estimate (no fixed bank margin assumed); final terms require review.',
  };
}
