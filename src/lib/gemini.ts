import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export type AiAnalysisMode = 'anomalies' | 'classify' | 'report';

export async function runGeminiObservatoryAnalysis(params: {
  mode: AiAnalysisMode;
  language: 'ar' | 'en';
  includeDemo: boolean;
  datasetSummary: Record<string, unknown>;
  sampleRecords: Array<Record<string, unknown>>;
}): Promise<string> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  const langInstruction =
    params.language === 'ar'
      ? 'اكتب الإجابة كاملة باللغة العربية المهنية والأكاديمية الواضحة.'
      : 'Write the entire response in clear, formal, academic English.';

  const demoGuard = params.includeDemo
    ? params.language === 'ar'
      ? 'ملاحظة إلزامية: تشمل البيانات المقدمة سجلات تجريبية (DEMO). يجب الإشارة إلى ذلك بوضوح في بداية التحليل وعدم معاملتها كإحصاءات وطنية رسمية.'
      : 'Mandatory notice: The provided dataset includes demonstration records (DEMO). Explicitly state this at the top of your output and never treat them as official national statistics.'
    : params.language === 'ar'
      ? 'تعامل مع البيانات باعتبارها بيانات إنتاجية فعلية مسجلة في النظام.'
      : 'Treat the provided records as registered production submissions.';

  const taskPrompts: Record<AiAnalysisMode, string> = {
    anomalies:
      params.language === 'ar'
        ? 'حلل السجلات التالية واكتشف: (1) الحقول الناقصة أو غير المكتملة، (2) القيم الشاذة أو غير المتسقة منطقياً (مثل إنتاجية مرتفعة جداً مقارنة بالمساحة أو تناقض في مؤشرات FIES/HDDS/rCSI)، (3) توصيات التحقق الميداني لكل حالة.'
        : 'Analyze the records to identify: (1) missing or incomplete fields, (2) outliers or logical inconsistencies (e.g., unusual yield per feddan or contradictory FIES/HDDS/rCSI values), and (3) concrete field verification recommendations.',
    classify:
      params.language === 'ar'
        ? 'صنّف الإجابات المفتوحة والملاحظات والتوصيات النصية إلى محاور رئيسية متكررة (مثل: الوقود والطاقة، المدخلات والبذور، التمويل، المياه والري، الأمن والوصول، الإرشاد، التسويق والأسعار)، مع ذكر تكرار كل محور واستشهادات مختصرة من النص الفعلي فقط.'
        : 'Classify all open-ended notes and policy recommendations into recurring thematic categories (e.g., Fuel & Energy, Seeds & Inputs, Finance, Water & Irrigation, Security & Access, Extension, Marketing & Prices), citing exact counts and brief excerpts from the provided records only.',
    report:
      params.language === 'ar'
        ? 'أعد مسودة تقرير بحثي مبني على الأدلة يتضمن الأقسام التالية: 1) الملخص التنفيذي، 2) خصائص العينة والتغطية الجغرافية، 3) أبرز نتائج الإنتاج الزراعي والأمن الغذائي (FIES / HDDS / rCSI)، 4) المحددات المنهجية وفجوات البيانات، 5) توصيات عملية قابلة للتنفيذ.'
        : 'Draft an evidence-based research report with these sections: 1) Executive Summary, 2) Sample Characteristics & Geographic Coverage, 3) Key Agricultural & Food Security Findings (FIES / HDDS / rCSI), 4) Methodological Limitations & Data Gaps, and 5) Actionable Recommendations.',
  };

  const systemInstruction = [
    'You are a senior food security data analyst assisting the Sudan Food Security Observatory (SFSO).',
    'STRICT ACCURACY RULE: Never invent, extrapolate, or fabricate statistics, percentages, states, or quotes not directly present in the provided JSON data.',
    'If the sample size is small or a metric is absent, state that clearly as a data limitation.',
    'Never present estimates or demo records as verified national findings.',
    langInstruction,
    demoGuard,
  ].join(' ');

  const inputPrompt = `${taskPrompts[params.mode]}\n\nDATASET_SUMMARY:\n${JSON.stringify(
    params.datasetSummary,
    null,
    2,
  )}\n\nANONYMIZED_RECORDS:\n${JSON.stringify(params.sampleRecords, null, 2)}`;

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    system_instruction: systemInstruction,
    input: inputPrompt,
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('The AI service returned an empty response.');
  }
  return text;
}
