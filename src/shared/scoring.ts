import type { ComputedIndicators, ConditionRule, SurveyCategory } from './types.ts';

const FIES_KEYS = [
  'fies_q1_worried',
  'fies_q2_healthy',
  'fies_q3_few_foods',
  'fies_q4_skipped',
  'fies_q5_ate_less',
  'fies_q6_ran_out',
  'fies_q7_hungry',
  'fies_q8_whole_day',
] as const;

export function computeSurveyIndicators(
  category: SurveyCategory,
  answers: Record<string, unknown>,
): ComputedIndicators {
  const result: ComputedIndicators = {};

  if (category === 'household') {
    // FIES raw score (0-8) based on FAO methodology (last 12 months)
    const hasFies = FIES_KEYS.some((k) => answers[k] !== undefined && answers[k] !== '');
    if (hasFies) {
      const fiesScore = FIES_KEYS.reduce((sum, key) => sum + (answers[key] === 'yes' ? 1 : 0), 0);
      result.fiesRawScore = fiesScore;
      result.fiesSeverity =
        fiesScore <= 3 ? 'food_secure' : fiesScore <= 6 ? 'moderate' : 'severe';
    }

    // HDDS (0-12) based on FAO 24-hour dietary diversity recall
    if (Array.isArray(answers.hdds_groups)) {
      const uniqueGroups = new Set(answers.hdds_groups.filter((v) => typeof v === 'string'));
      const score = Math.min(12, uniqueGroups.size);
      result.hddsScore = score;
      result.hddsCategory = score <= 3 ? 'low' : score <= 6 ? 'medium' : 'high';
    } else {
      const fgKeys = [
        'fg_cereals_days',
        'fg_legumes_days',
        'fg_vegetables_days',
        'fg_fruits_days',
        'fg_meat_fish_days',
        'fg_eggs_days',
        'fg_dairy_days',
        'fg_oils_fats_days',
      ];
      const hasAnyFg = fgKeys.some((k) => answers[k] !== undefined && answers[k] !== '');
      if (hasAnyFg) {
        const consumedCount = fgKeys.filter((k) => Number(answers[k]) > 0).length;
        result.hddsScore = consumedCount;
        result.hddsCategory = consumedCount <= 3 ? 'low' : consumedCount <= 5 ? 'medium' : 'high';
      }
    }

    // rCSI weighted sum (max 56) based on WFP standard weights (last 7 days)
    const clampDays = (val: unknown) => {
      const num = Number(val);
      if (!Number.isFinite(num)) return 0;
      return Math.max(0, Math.min(7, num));
    };

    const hasRcsi =
      answers.rcsi_less_preferred !== undefined ||
      answers.rcsi_borrow_food !== undefined ||
      answers.rcsi_limit_portion !== undefined ||
      answers.rcsi_restrict_adults !== undefined ||
      answers.rcsi_reduce_meals !== undefined;

    if (hasRcsi) {
      const rcsi =
        clampDays(answers.rcsi_less_preferred) * 1 +
        clampDays(answers.rcsi_borrow_food) * 2 +
        clampDays(answers.rcsi_limit_portion) * 1 +
        clampDays(answers.rcsi_restrict_adults) * 3 +
        clampDays(answers.rcsi_reduce_meals) * 1;
      result.rcsiScore = Math.round(rcsi * 10) / 10;
      result.rcsiPhase = rcsi < 4 ? 'minimal' : rcsi <= 18 ? 'moderate' : 'high';
    }
  }

  if (category === 'farmer') {
    const farmSize = Number(answers.farm_size_feddan);
    const yieldSacks = Number(answers.yield_sacks);
    const actualYieldTon = Number(answers.actual_yield_ton);
    const expectedYieldTon = Number(answers.expected_yield_ton);
    if (Number.isFinite(actualYieldTon) && actualYieldTon >= 0 && answers.actual_yield_ton !== undefined && answers.actual_yield_ton !== '') {
      result.yieldPerFeddan = Math.round(actualYieldTon * 100) / 100;
    } else if (Number.isFinite(expectedYieldTon) && expectedYieldTon >= 0 && answers.expected_yield_ton !== undefined && answers.expected_yield_ton !== '') {
      result.yieldPerFeddan = Math.round(expectedYieldTon * 100) / 100;
    } else if (Number.isFinite(farmSize) && farmSize > 0 && Number.isFinite(yieldSacks) && yieldSacks >= 0) {
      result.yieldPerFeddan = Math.round((yieldSacks / farmSize) * 100) / 100;
    }
    const cost = Number(answers.production_cost_sdg);
    if (Number.isFinite(cost) && cost >= 0) {
      result.totalCostSdg = Math.round(cost);
    }
  }

  return result;
}

export function evaluateCondition(
  rule: ConditionRule | undefined,
  answers: Record<string, unknown>,
): boolean {
  if (!rule) return true;
  const actual = answers[rule.fieldId];
  switch (rule.operator) {
    case 'equals':
      return String(actual ?? '') === String(rule.value);
    case 'not_equals':
      return actual !== undefined && actual !== '' && String(actual) !== String(rule.value);
    case 'includes':
      return Array.isArray(actual) && actual.includes(String(rule.value));
    case 'gt':
      return Number(actual) > Number(rule.value);
    default:
      return true;
  }
}

export function generateParticipantCode(prefix = 'SFSO'): string {
  const year = new Date().getFullYear();
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  for (let i = 0; i < 6; i += 1) {
    rand += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${prefix}-${year}-${rand}`;
}
