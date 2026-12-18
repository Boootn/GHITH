import { SUPPORT_STATUS_LABELS, type SupportServiceType, type SupportStatus } from '../shared/supportConfig.ts';

export interface BilingualEmailContent {
  subject: string;
  bodyText: string;
}

export function buildSupportEmailTemplate(params: {
  applicantName: string;
  referenceNumber: string;
  serviceType: SupportServiceType;
  status: SupportStatus;
  explanation?: string;
  language: 'ar' | 'en';
}): BilingualEmailContent {
  const isAr = params.language === 'ar';
  const statusText = SUPPORT_STATUS_LABELS[params.status]?.[params.language] ?? params.status;
  const typeText =
    params.serviceType === 'household_food'
      ? isAr
        ? 'طلب مساعدة غذائية للأسر'
        : 'Household Food Assistance Request'
      : isAr
        ? 'طلب دعم المدخلات الزراعية'
        : 'Agricultural Inputs Support Request';

  const contact = process.env['SFSO_CONTACT_EMAIL'] || 'support@sfso-sudan.org';

  if (isAr) {
    const nextStepMap: Record<SupportStatus, string> = {
      submitted: 'تم تسجيل طلبك للمراجعة. احتفظ بالرقم المرجعي لمتابعة الحالة. هذا الإشعار لا يُعد موافقة تلقائية.',
      under_review: 'يقوم فريق المراجعة المختص حالياً بتقييم بيانات الطلب وتقديرات الاحتياج.',
      additional_info_required: 'يرجى استكمال المعلومات المطلوبة وإعادة التواصل مع مكتب المتابعة مع ذكر الرقم المرجعي.',
      approved: 'تمت الموافقة المبدئية على الطلب من قِبل المراجع المختص، وسيتم التواصل لتأكيد التوفر والجدولة.',
      rejected: 'نأسف لعدم إمكانية تلبية الطلب في الوقت الحالي وفق المعايير والإمكانات المتاحة.',
      assistance_scheduled: 'تمت جدولة تسليم الدعم. سيتم إخطارك بتفاصيل الموقع والوقت المحدد.',
      completed: 'تم إغلاق الحالة بعد توثيق تسليم الدعم الفعلي.',
    };

    return {
      subject: `[SFSO] تحديث حالة طلب الدعم — ${params.referenceNumber}`,
      bodyText: [
        `الأخ/الأخت ${params.applicantName}،`,
        '',
        `نوع الطلب: ${typeText}`,
        `الرقم المرجعي: ${params.referenceNumber}`,
        `الحالة الحالية: ${statusText}`,
        params.explanation ? `التفاصيل: ${params.explanation}` : '',
        '',
        `الخطوة التالية: ${nextStepMap[params.status]}`,
        '',
        `للتواصل مع مرصد الأمن الغذائي في السودان (SFSO): ${contact}`,
      ]
        .filter(Boolean)
        .join('\n'),
    };
  }

  const nextStepEn: Record<SupportStatus, string> = {
    submitted: 'Your application has been recorded for review. Keep your reference number to track status. This receipt is not automatic approval.',
    under_review: 'An authorized reviewer is currently evaluating your submission and preliminary assessment.',
    additional_info_required: 'Please provide the requested details citing your reference number so review can continue.',
    approved: 'Your application has been approved by a human reviewer. Delivery availability and scheduling will follow separately.',
    rejected: 'We are unable to fulfill this request at this time based on current eligibility criteria and capacity.',
    assistance_scheduled: 'Assistance delivery has been scheduled. Further logistics details will be shared by the coordination team.',
    completed: 'This case has been marked completed following recorded assistance delivery.',
  };

  return {
    subject: `[SFSO] Support Application Update — ${params.referenceNumber}`,
    bodyText: [
      `Dear ${params.applicantName},`,
      '',
      `Application Type: ${typeText}`,
      `Reference Number: ${params.referenceNumber}`,
      `Current Status: ${statusText}`,
      params.explanation ? `Details: ${params.explanation}` : '',
      '',
      `Next Steps: ${nextStepEn[params.status]}`,
      '',
      `Contact Sudan Food Security Observatory (SFSO): ${contact}`,
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

export async function dispatchEmailIfConfigured(params: {
  to: string;
  subject: string;
  bodyText: string;
}): Promise<{ delivered: boolean; provider: string; error?: string }> {
  const resendApiKey = process.env['RESEND_API_KEY'];
  const fromEmail = process.env['EMAIL_FROM'];

  if (resendApiKey && fromEmail) {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [params.to],
          subject: params.subject,
          text: params.bodyText,
        }),
      });
      if (!response.ok) {
        const text = await response.text();
        return { delivered: false, provider: 'resend', error: `HTTP ${response.status}: ${text}` };
      }
      return { delivered: true, provider: 'resend' };
    } catch (err) {
      return {
        delivered: false,
        provider: 'resend',
        error: err instanceof Error ? err.message : 'Email send failed',
      };
    }
  }

  // Credentials not yet configured — record honestly as queued (NOT falsely claimed as sent)
  return {
    delivered: false,
    provider: 'unconfigured',
    error: 'External email credentials (RESEND_API_KEY and EMAIL_FROM) are not configured yet.',
  };
}
