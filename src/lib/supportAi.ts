import { GoogleGenAI } from '@google/genai';
import type { SupportServiceType } from '../shared/supportConfig.ts';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export async function generatePreliminarySupportAssessment(params: {
  serviceType: SupportServiceType;
  language: 'ar' | 'en';
  applicationPayload: Record<string, unknown>;
  structuredCalculation: Record<string, unknown>;
}): Promise<string> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const isAr = params.language === 'ar';
  const langRule = isAr
    ? 'اكتب التقييم الأولي باللغة العربية المهنية والواضحة.'
    : 'Write the preliminary assessment in clear, professional English.';

  const roleRule =
    params.serviceType === 'household_food'
      ? isAr
        ? 'قم بتحليل حجم الأسرة وتركيبتها العمرية وتحديات الوصول للغذاء والتقدير الإرشادي المحسوب آلياً، واذكر أي تناقضات أو حقول ناقصة.'
        : 'Analyze household size, age composition, food access challenges, and the computed indicative estimate. Flag any missing or inconsistent fields.'
      : isAr
        ? 'قم بتحليل بيانات المزرعة والمحصول والمساحة والموسم والمدخلات المطلوبة، وتحقق من منطقية كميات البذور مقارنة بالمرجع الفني المرفق فقط. لا تخترع معدلات أسمدة أو بذور أبداً.'
        : 'Analyze farm size, crop, season, and requested inputs. Check seed quantity plausibility strictly against the supplied reference range. NEVER invent fertilizer or seed application rates.';

  const systemInstruction = [
    'You are an advisory food security and agronomy analyst for the Sudan Food Security Observatory (SFSO).',
    'MANDATORY DISCLAIMER: Start your response clearly stating that this is a PRELIMINARY ADVISORY ASSESSMENT only and NOT an automatic approval, eligibility decision, or guarantee of assistance.',
    'STRICT ACCURACY: Never fabricate stock availability, delivery dates, prices, diagnoses, or agronomic dose rates not provided in the input JSON.',
    langRule,
    roleRule,
  ].join(' ');

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    system_instruction: systemInstruction,
    input: JSON.stringify(
      {
        application: params.applicationPayload,
        referenceCalculation: params.structuredCalculation,
      },
      null,
      2,
    ),
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('AI returned an empty assessment.');
  }
  return text;
}
