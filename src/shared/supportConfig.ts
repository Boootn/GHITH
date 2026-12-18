import type { Language } from './types.ts';

export type SupportServiceType = 'household_food' | 'agricultural_inputs';

export type SupportStatus =
  | 'submitted'
  | 'under_review'
  | 'additional_info_required'
  | 'approved'
  | 'rejected'
  | 'assistance_scheduled'
  | 'completed';

export const SUPPORT_STATUS_LABELS: Record<SupportStatus, { ar: string; en: string }> = {
  submitted: { ar: 'تم الاستلام', en: 'Submitted' },
  under_review: { ar: 'قيد المراجعة', en: 'Under Review' },
  additional_info_required: { ar: 'مطلوب معلومات إضافية', en: 'Additional Information Required' },
  approved: { ar: 'معتمد (بانتظار التجهيز)', en: 'Approved' },
  rejected: { ar: 'مرفوض', en: 'Rejected' },
  assistance_scheduled: { ar: 'تمت جدولة التسليم', en: 'Assistance Scheduled' },
  completed: { ar: 'مكتمل (تم التسليم)', en: 'Completed' },
};

// Transparent, configurable indicative monthly food estimation criteria (adult-equivalent basis).
// ADVISORY ONLY — never constitutes automatic approval or guarantee of assistance.
export const HOUSEHOLD_FOOD_CRITERIA = {
  adultEquivalentWeights: {
    under5: 0.5,
    age5to17: 0.8,
    adults: 1.0,
    elderly: 0.85,
  },
  monthlyKgPerAdultEquivalent: {
    cerealsKg: 12,
    legumesKg: 2.5,
    oilLiters: 1.0,
    sugarKg: 0.6,
  },
  noteAr:
    'تقدير إرشادي أولي محسوب آلياً وفق معادلة مكافئ البالغين (أقل من 5 سنوات: 0.5، 5–17 سنة: 0.8، بالغ: 1.0، كبار السن: 0.85). لا يُعد التقدير موافقة تلقائية أو التزاماً بالتسليم.',
  noteEn:
    'Indicative preliminary estimate using adult-equivalent weights (under 5: 0.5, 5–17: 0.8, adult: 1.0, elderly: 0.85). Advisory only; does not constitute automatic approval or a guarantee.',
};

export interface HouseholdFoodEstimate {
  adultEquivalent: number;
  totalMembers: number;
  indicativeMonthlyCerealsKg: number;
  indicativeMonthlyLegumesKg: number;
  indicativeMonthlyOilLiters: number;
  indicativeMonthlySugarKg: number;
  priorityFlags: string[];
  consistencyWarnings: string[];
}

export function estimateHouseholdFoodNeeds(input: {
  householdSize: number;
  under5: number;
  age5to17: number;
  adults: number;
  elderly: number;
  specialFoodCount?: number;
  foodAvailability?: string;
  incomeRange?: string;
  currentlyReceivingAid?: boolean;
}): HouseholdFoodEstimate {
  const w = HOUSEHOLD_FOOD_CRITERIA.adultEquivalentWeights;
  const r = HOUSEHOLD_FOOD_CRITERIA.monthlyKgPerAdultEquivalent;

  const u5 = Math.max(0, Number(input.under5) || 0);
  const c5 = Math.max(0, Number(input.age5to17) || 0);
  const ad = Math.max(0, Number(input.adults) || 0);
  const el = Math.max(0, Number(input.elderly) || 0);
  const declaredSize = Math.max(0, Number(input.householdSize) || 0);
  const sumGroups = u5 + c5 + ad + el;

  const consistencyWarnings: string[] = [];
  if (declaredSize > 0 && sumGroups !== declaredSize) {
    consistencyWarnings.push(
      `Declared household size (${declaredSize}) does not match age-group sum (${sumGroups}).`,
    );
  }
  if ((Number(input.specialFoodCount) || 0) > declaredSize && declaredSize > 0) {
    consistencyWarnings.push('Special food requirements count exceeds total household size.');
  }

  const effectiveAE =
    sumGroups > 0
      ? Math.round((u5 * w.under5 + c5 * w.age5to17 + ad * w.adults + el * w.elderly) * 100) / 100
      : Math.round(declaredSize * 0.85 * 100) / 100;

  const priorityFlags: string[] = [];
  if (u5 > 0) priorityFlags.push('children_under_5');
  if (el > 0) priorityFlags.push('elderly_members');
  if ((Number(input.specialFoodCount) || 0) > 0) priorityFlags.push('special_dietary_needs');
  if (input.foodAvailability === 'scarce' || input.foodAvailability === 'none') {
    priorityFlags.push('critical_food_availability');
  }
  if (input.incomeRange === 'no_income' || input.incomeRange === 'under_100k') {
    priorityFlags.push('severe_income_constraint');
  }
  if (input.currentlyReceivingAid) {
    priorityFlags.push('existing_aid_recipient_check_duplication');
  }

  return {
    adultEquivalent: effectiveAE,
    totalMembers: declaredSize || sumGroups,
    indicativeMonthlyCerealsKg: Math.round(effectiveAE * r.cerealsKg * 10) / 10,
    indicativeMonthlyLegumesKg: Math.round(effectiveAE * r.legumesKg * 10) / 10,
    indicativeMonthlyOilLiters: Math.round(effectiveAE * r.oilLiters * 10) / 10,
    indicativeMonthlySugarKg: Math.round(effectiveAE * r.sugarKg * 10) / 10,
    priorityFlags,
    consistencyWarnings,
  };
}

// Configurable agronomic reference seed-rate ranges (kg/feddan) for Sudan staple crops.
// Explicitly marked as general reference ranges only — final recommendations require local soil testing & extension engineer review.
export const VERIFIED_CROP_REFERENCE_KG_PER_FEDDAN: Record<
  string,
  {
    nameAr: string;
    nameEn: string;
    seedKgPerFeddanMin: number;
    seedKgPerFeddanMax: number;
    noteEn: string;
  }
> = {
  sorghum: {
    nameAr: 'الذرة الرفيعة',
    nameEn: 'Sorghum',
    seedKgPerFeddanMin: 3,
    seedKgPerFeddanMax: 6,
    noteEn: 'General rainfed/irrigated seeding rate reference range; verify locally by variety.',
  },
  millet: {
    nameAr: 'الدخن',
    nameEn: 'Millet',
    seedKgPerFeddanMin: 2,
    seedKgPerFeddanMax: 4,
    noteEn: 'General reference range for pearl millet in Sudan.',
  },
  wheat: {
    nameAr: 'القمح',
    nameEn: 'Wheat',
    seedKgPerFeddanMin: 50,
    seedKgPerFeddanMax: 65,
    noteEn: 'Standard irrigated wheat seeding range in Northern/Gezira states.',
  },
  sesame: {
    nameAr: 'السمسم',
    nameEn: 'Sesame',
    seedKgPerFeddanMin: 1.5,
    seedKgPerFeddanMax: 3,
    noteEn: 'General mechanized/traditional seeding rate reference.',
  },
  groundnut: {
    nameAr: 'الفول السوداني',
    nameEn: 'Groundnut',
    seedKgPerFeddanMin: 20,
    seedKgPerFeddanMax: 35,
    noteEn: 'Shelled seed equivalent reference range per feddan.',
  },
};

export function checkAgronomicPlausibility(input: {
  farmSizeFeddan: number;
  cropType: string;
  requestedSeedKg?: number;
  requestedFertilizerKg?: number;
}): {
  referenceRange: string | null;
  seedStatus: 'within_reference' | 'above_reference' | 'below_reference' | 'no_reference_rate';
  fertilizerNote: string;
  warnings: string[];
} {
  const area = Number(input.farmSizeFeddan) || 0;
  const cropKey = String(input.cropType || '').toLowerCase();
  const ref = VERIFIED_CROP_REFERENCE_KG_PER_FEDDAN[cropKey];
  const warnings: string[] = [];

  let seedStatus: 'within_reference' | 'above_reference' | 'below_reference' | 'no_reference_rate' =
    'no_reference_rate';
  let referenceRange: string | null = null;

  if (area <= 0) {
    warnings.push('Farm size must be greater than zero feddans.');
  }

  if (ref && area > 0) {
    const minTotal = Math.round(ref.seedKgPerFeddanMin * area * 10) / 10;
    const maxTotal = Math.round(ref.seedKgPerFeddanMax * area * 10) / 10;
    referenceRange = `${minTotal}–${maxTotal} kg (${ref.seedKgPerFeddanMin}–${ref.seedKgPerFeddanMax} kg/feddan)`;

    const reqSeed = Number(input.requestedSeedKg);
    if (Number.isFinite(reqSeed) && reqSeed > 0) {
      if (reqSeed < minTotal * 0.8) {
        seedStatus = 'below_reference';
        warnings.push(`Requested seed quantity (${reqSeed} kg) is below typical reference (${referenceRange}).`);
      } else if (reqSeed > maxTotal * 1.25) {
        seedStatus = 'above_reference';
        warnings.push(`Requested seed quantity (${reqSeed} kg) exceeds typical reference (${referenceRange}). Verify with agronomist.`);
      } else {
        seedStatus = 'within_reference';
      }
    }
  } else {
    warnings.push('No pre-configured seed rate reference for this crop. Manual agronomist review required.');
  }

  const fertilizerNote =
    'Fertilizer rates are intentionally NOT auto-invented. Final fertilizer type and dose must be verified from local soil testing and authorized extension recommendations.';

  return { referenceRange, seedStatus, fertilizerNote, warnings };
}

export function generateSupportReferenceNumber(type: SupportServiceType): string {
  const prefix = type === 'household_food' ? 'SFS-HH' : 'SFS-AG';
  const year = new Date().getFullYear();
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let token = '';
  for (let i = 0; i < 6; i += 1) {
    token += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${prefix}-${year}-${token}`;
}

export function getStatusLabel(status: string, lang: Language): string {
  const entry = SUPPORT_STATUS_LABELS[status as SupportStatus];
  return entry ? entry[lang] : status;
}
