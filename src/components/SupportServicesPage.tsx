import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  HandHeart,
  IdCard,
  Save,
  Search,
  Send,
  Sprout,
  Upload,
  X,
} from 'lucide-react';
import type { Language, SudanState } from '../shared/types.ts';
import {
  HOUSEHOLD_FOOD_CRITERIA,
  getStatusLabel,
  type SupportServiceType,
} from '../shared/supportConfig.ts';
import { authFetch } from '../lib/firebase.ts';

interface SupportServicesPageProps {
  lang: Language;
  states: SudanState[];
}

interface PublicSupportStats {
  totalApplications: number;
  householdApplications: number;
  agriculturalApplications: number;
  completedDeliveries: number;
  pendingOrReview: number;
  approved: number;
}

interface TrackResult {
  application: {
    referenceNumber: string;
    serviceType: string;
    stateCode: string;
    locality: string;
    status: string;
    createdAt: string;
    updatedAt: string;
  };
  history: Array<{ newStatus: string; note: string | null; createdAt: string }>;
  deliveries: Array<{ assistanceType: string; deliveryDate: string; deliveryLocation: string | null }>;
}

const DRAFT_KEY_PREFIX = 'sfso_support_draft_';

export const SupportServicesPage: React.FC<SupportServicesPageProps> = ({ lang, states }) => {
  const isRtl = lang === 'ar';
  const BackIcon = isRtl ? ArrowRight : ArrowLeft;

  const [mode, setMode] = useState<'services' | 'apply' | 'track'>('services');
  const [serviceType, setServiceType] = useState<SupportServiceType>('household_food');
  const [stats, setStats] = useState<PublicSupportStats | null>(null);

  // Common fields
  const [applicantName, setApplicantName] = useState('');
  const [applicantEmail, setApplicantEmail] = useState('');
  const [applicantPhone, setApplicantPhone] = useState('');
  const [stateCode, setStateCode] = useState('GZ');
  const [locality, setLocality] = useState('');
  const [areaOrFarmLocation, setAreaOrFarmLocation] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);

  // Household fields
  const [hh, setHh] = useState({
    household_size: 6,
    children_under_5: 1,
    children_5_17: 2,
    adults_count: 2,
    elderly_count: 1,
    special_food_count: 0,
    income_source: 'daily_labor',
    income_range: 'under_100k',
    food_availability: 'limited',
    food_access_challenges: '',
    currently_receiving_aid: 'no',
    requested_support: '',
    comments: '',
  });

  // Agricultural inputs fields
  const [ag, setAg] = useState({
    farm_size_feddan: 10,
    crop_type: 'sorghum',
    crop_variety: '',
    season: 'summer_2026',
    planting_date: '',
    irrigation_source: 'canal',
    irrigation_method: 'flood',
    available_inputs: '',
    requested_seed_type: '',
    requested_seed_kg: 0,
    requested_fertilizer_type: '',
    requested_fertilizer_kg: 0,
    main_challenges: '',
    previous_support: '',
    comments: '',
  });

  const [idDocuments, setIdDocuments] = useState<
    Array<{ fileName: string; fileType: string; dataUrl: string; documentKind: 'id_proof' }>
  >([]);
  const [draftMsg, setDraftMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    referenceNumber: string;
    emailStatus: string;
    structuredAssessment: Record<string, unknown>;
  } | null>(null);

  // Tracking state
  const [trackRef, setTrackRef] = useState('');
  const [trackEmail, setTrackEmail] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackResult, setTrackResult] = useState<TrackResult | null>(null);

  const selectedState = useMemo(
    () => states.find((s) => s.stateCode === stateCode) ?? states[0],
    [states, stateCode],
  );

  const loadStats = () => {
    fetch('/api/support/public/stats')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => data && setStats(data))
      .catch(() => undefined);
  };

  useEffect(() => {
    loadStats();
  }, []);

  const openForm = (type: SupportServiceType) => {
    setServiceType(type);
    setMode('apply');
    setReceipt(null);
    setError(null);
    try {
      const raw = localStorage.getItem(`${DRAFT_KEY_PREFIX}${type}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.applicantName) setApplicantName(parsed.applicantName);
        if (parsed.applicantEmail) setApplicantEmail(parsed.applicantEmail);
        if (parsed.applicantPhone) setApplicantPhone(parsed.applicantPhone);
        if (parsed.stateCode) setStateCode(parsed.stateCode);
        if (parsed.locality) setLocality(parsed.locality);
        if (parsed.areaOrFarmLocation) setAreaOrFarmLocation(parsed.areaOrFarmLocation);
        if (type === 'household_food' && parsed.hh) setHh(parsed.hh);
        if (type === 'agricultural_inputs' && parsed.ag) setAg(parsed.ag);
      }
    } catch {
      // Ignore draft parse errors
    }
  };

  const saveDraft = () => {
    try {
      localStorage.setItem(
        `${DRAFT_KEY_PREFIX}${serviceType}`,
        JSON.stringify({
          applicantName,
          applicantEmail,
          applicantPhone,
          stateCode,
          locality,
          areaOrFarmLocation,
          hh,
          ag,
        }),
      );
      setDraftMsg(isRtl ? 'تم حفظ المسودة محلياً بنجاح.' : 'Draft saved locally.');
      setTimeout(() => setDraftMsg(null), 3000);
    } catch {
      setError(isRtl ? 'تعذّر حفظ المسودة.' : 'Could not save draft.');
    }
  };

  const compressImageToDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image file.'));
        img.onload = () => {
          const maxWidth = 1200;
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          if (!ctx) return reject(new Error('Canvas unavailable.'));
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });

  const handleIdFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setError(null);
    const remaining = 3 - idDocuments.length;
    if (remaining <= 0) {
      setError(isRtl ? 'الحد الأقصى هو 3 صور لإثبات الهوية.' : 'Maximum of 3 ID proof images allowed.');
      return;
    }
    try {
      const next: Array<{ fileName: string; fileType: string; dataUrl: string; documentKind: 'id_proof' }> = [];
      for (const file of files.slice(0, remaining)) {
        if (!file.type.startsWith('image/')) {
          throw new Error(
            isRtl ? 'يرجى اختيار ملفات صور فقط (JPG / PNG / WebP).' : 'Please select image files only (JPG / PNG / WebP).',
          );
        }
        const dataUrl = await compressImageToDataUrl(file);
        next.push({
          fileName: file.name,
          fileType: 'image/jpeg',
          dataUrl,
          documentKind: 'id_proof',
        });
      }
      setIdDocuments((prev) => [...prev, ...next]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!applicantName.trim() || !applicantEmail.trim() || !locality.trim()) {
      setError(
        isRtl
          ? 'يرجى إدخال الاسم الكامل والبريد الإلكتروني والمحلية.'
          : 'Full name, email address, and locality are required.',
      );
      return;
    }
    if (!consentGiven) {
      setError(
        isRtl
          ? 'يرجى الموافقة على بنود الخصوصية ومعالجة البيانات قبل الإرسال.'
          : 'Please accept the informed consent checkbox before submitting.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload = serviceType === 'household_food' ? hh : ag;
      const res = await authFetch('/api/support/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serviceType,
          applicantName,
          applicantEmail,
          applicantPhone,
          stateCode,
          locality,
          areaOrFarmLocation,
          language: lang,
          consentGiven: true,
          payload,
          idDocuments,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Submission failed');
      localStorage.removeItem(`${DRAFT_KEY_PREFIX}${serviceType}`);
      setIdDocuments([]);
      setReceipt({
        referenceNumber: data.referenceNumber,
        emailStatus: data.emailStatus,
        structuredAssessment: data.structuredAssessment ?? {},
      });
      loadStats();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError(null);
    setTrackResult(null);
    setTrackLoading(true);
    try {
      const qs = new URLSearchParams({ ref: trackRef.trim(), email: trackEmail.trim() });
      const res = await fetch(`/api/support/track?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Application not found');
      setTrackResult(data);
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Lookup failed');
    } finally {
      setTrackLoading(false);
    }
  };

  return (
    <div className="space-y-8 pb-16">
      {/* Header & Mode Switch */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold text-slate-900">
            {isRtl ? 'طلب الدعم والخدمات الزراعية والغذائية' : 'Food & Agricultural Support Services'}
          </h2>
          <p className="text-xs text-slate-500">
            {isRtl
              ? 'التقديم لا يعني الموافقة التلقائية أو ضمان التوفر · تتم مراجعة جميع الطلبات بواسطة مختصين'
              : 'Submitting a request does not guarantee approval or availability · All applications undergo human review'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start sm:self-auto">
          <button
            onClick={() => setMode('services')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              mode !== 'track' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {isRtl ? 'الخدمات والتقديم' : 'Services & Apply'}
          </button>
          <button
            onClick={() => setMode('track')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              mode === 'track' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {isRtl ? 'تتبع حالة الطلب' : 'Track Application'}
          </button>
        </div>
      </div>

      {/* Anonymized Public Stats (Received vs Delivered clearly separated!) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: isRtl ? 'الطلبات المستلمة' : 'Applications Received',
            value: stats?.totalApplications ?? 0,
          },
          {
            label: isRtl ? 'طلبات المساعدة الغذائية' : 'Household Food Requests',
            value: stats?.householdApplications ?? 0,
          },
          {
            label: isRtl ? 'طلبات المدخلات الزراعية' : 'Agricultural Input Requests',
            value: stats?.agriculturalApplications ?? 0,
          },
          {
            label: isRtl ? 'حالات التسليم الفعلي' : 'Assistance Actually Delivered',
            value: stats?.completedDeliveries ?? 0,
          },
        ].map((item) => (
          <div key={item.label} className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
            <p className="text-xs text-slate-500">{item.label}</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">{item.value}</p>
          </div>
        ))}
      </div>

      {mode === 'services' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Service A */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <HandHeart className="w-8 h-8 text-emerald-800" />
              <p className="text-xs text-slate-500">{isRtl ? 'الخدمة (أ)' : 'Service A'}</p>
              <h3 className="text-xl font-bold text-slate-900">
                {isRtl ? 'المساعدة الغذائية للأسر' : 'Household Food Assistance'}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {isRtl
                  ? 'يتيح للأسر تقديم طلب دعم غذائي مع حساب تقدير إرشادي أولي للاحتياج الشهري بناءً على حجم الأسرة وتركيبتها العمرية للمراجعة البشرية.'
                  : 'Allows households to apply for food assistance with a transparent indicative monthly estimate based on size and age composition for human review.'}
              </p>
            </div>
            <button
              onClick={() => openForm('household_food')}
              className="w-full py-2.5 px-4 bg-emerald-800 hover:bg-emerald-700 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
            >
              {isRtl ? 'التقديم لطلب مساعدة غذائية' : 'Apply for Food Assistance'}
            </button>
          </div>

          {/* Service B */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <Sprout className="w-8 h-8 text-slate-900" />
              <p className="text-xs text-slate-500">{isRtl ? 'الخدمة (ب)' : 'Service B'}</p>
              <h3 className="text-xl font-bold text-slate-900">
                {isRtl ? 'دعم المدخلات الزراعية' : 'Agricultural Inputs Support'}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {isRtl
                  ? 'يتيح للمزارعين طلب البذور والأسمدة والمدخلات الزراعية مع فحص مبدئي لمنطقية الكميات استناداً إلى مراجع زراعية معتمدة دون اختلاق معدلات.'
                  : 'Allows farmers to request seeds and fertilizers with preliminary plausibility checks against verified crop references without inventing application rates.'}
              </p>
            </div>
            <button
              onClick={() => openForm('agricultural_inputs')}
              className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
            >
              {isRtl ? 'التقديم لطلب مدخلات زراعية' : 'Apply for Agricultural Inputs'}
            </button>
          </div>
        </div>
      )}

      {mode === 'track' && (
        <div className="max-w-2xl mx-auto space-y-6">
          <form onSubmit={handleTrack} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-lg font-semibold text-slate-900">
              {isRtl ? 'تتبع حالة الطلب بالرقم المرجعي' : 'Track Application Status'}
            </h3>
            <p className="text-xs text-slate-500">
              {isRtl
                ? 'لحماية الخصوصية، يجب إدخال الرقم المرجعي والبريد الإلكتروني المستخدم أثناء التقديم.'
                : 'For privacy protection, enter both your reference number and the email address used during submission.'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="SFS-HH-2026-XXXXXX"
                value={trackRef}
                onChange={(e) => setTrackRef(e.target.value)}
                required
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
              <input
                type="email"
                placeholder={isRtl ? 'البريد الإلكتروني' : 'Email address'}
                value={trackEmail}
                onChange={(e) => setTrackEmail(e.target.value)}
                required
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={trackLoading}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg cursor-pointer"
            >
              <Search className="w-4 h-4" />
              <span>{trackLoading ? '...' : isRtl ? 'بحث عن الطلب' : 'Lookup Status'}</span>
            </button>
          </form>

          {trackError && (
            <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">
              {trackError}
            </div>
          )}

          {trackResult && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                <div>
                  <p className="font-mono text-sm font-bold text-slate-900">
                    {trackResult.application.referenceNumber}
                  </p>
                  <p className="text-xs text-slate-500">
                    {trackResult.application.stateCode} · {trackResult.application.locality}
                  </p>
                </div>
                <span className="text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-md">
                  {getStatusLabel(trackResult.application.status, lang)}
                </span>
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-semibold text-slate-700">
                  {isRtl ? 'سجل الحالات' : 'Status History'}
                </h4>
                {trackResult.history.map((h, i) => (
                  <div key={i} className="text-xs border-b border-slate-100 pb-2 flex justify-between gap-4">
                    <div>
                      <p className="font-medium text-slate-900">{getStatusLabel(h.newStatus, lang)}</p>
                      {h.note && <p className="text-slate-600 mt-0.5">{h.note}</p>}
                    </div>
                    <span className="font-mono text-slate-400 shrink-0">
                      {new Date(h.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>

              {trackResult.deliveries.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <h4 className="text-xs font-semibold text-emerald-900">
                    {isRtl ? 'المساعدات التي تم تسليمها فعلياً' : 'Recorded Assistance Deliveries'}
                  </h4>
                  {trackResult.deliveries.map((d, i) => (
                    <p key={i} className="text-xs text-slate-700">
                      {d.assistanceType} · {d.deliveryDate} {d.deliveryLocation ? `· ${d.deliveryLocation}` : ''}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {mode === 'apply' && (
        <div className="max-w-3xl mx-auto space-y-5">
          <div className="flex items-center justify-between">
            <button
              onClick={() => setMode('services')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <BackIcon className="w-4 h-4" />
              <span>{isRtl ? 'العودة للخدمات' : 'Back to Services'}</span>
            </button>

            <button
              type="button"
              onClick={saveDraft}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isRtl ? 'حفظ المسودة' : 'Save Draft'}</span>
            </button>
          </div>

          {draftMsg && (
            <div className="px-4 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs">
              {draftMsg}
            </div>
          )}

          {receipt ? (
            <div className="bg-white border border-emerald-200 rounded-xl p-8 text-center space-y-4">
              <CheckCircle2 className="w-10 h-10 text-emerald-700 mx-auto" />
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-slate-900">
                  {isRtl ? 'تم استلام طلبك للمراجعة' : 'Your application has been submitted for review'}
                </h3>
                <p className="font-mono text-2xl font-bold text-emerald-800">{receipt.referenceNumber}</p>
                <p className="text-xs text-slate-500">
                  {receipt.emailStatus === 'sent'
                    ? isRtl
                      ? 'تم إرسال إشعار التأكيد إلى بريدك الإلكتروني.'
                      : 'A confirmation email has been sent.'
                    : isRtl
                      ? 'تم حفظ إشعار البريد في قائمة الانتظار (خدمة البريد الخارجية قيد الإعداد).'
                      : 'Email confirmation queued (external email credentials are not configured yet).'}
                </p>
              </div>
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                {isRtl
                  ? 'ملاحظة: استلام الطلب لا يُعد موافقة تلقائية أو ضماناً لتوفر الدعم. يرجى الاحتفاظ بالرقم المرجعي لمتابعة الحالة.'
                  : 'Notice: Receiving this reference number is not automatic approval or a guarantee of assistance.'}
              </p>
              <button
                onClick={() => {
                  setTrackRef(receipt.referenceNumber);
                  setTrackEmail(applicantEmail);
                  setMode('track');
                }}
                className="px-5 py-2.5 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                {isRtl ? 'تتبع حالة الطلب الآن' : 'Track This Application'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h3 className="text-lg font-bold text-slate-900">
                  {serviceType === 'household_food'
                    ? isRtl
                      ? 'نموذج طلب المساعدة الغذائية للأسر'
                      : 'Household Food Assistance Application'
                    : isRtl
                      ? 'نموذج طلب دعم المدخلات الزراعية'
                      : 'Agricultural Inputs Support Application'}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700">
                      {isRtl ? 'الاسم الكامل *' : 'Full Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={applicantName}
                      onChange={(e) => setApplicantName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700">
                      {isRtl ? 'البريد الإلكتروني *' : 'Email Address *'}
                    </label>
                    <input
                      type="email"
                      required
                      value={applicantEmail}
                      onChange={(e) => setApplicantEmail(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700">
                      {serviceType === 'agricultural_inputs'
                        ? isRtl
                          ? 'رقم الهاتف *'
                          : 'Phone Number *'
                        : isRtl
                          ? 'رقم الهاتف (اختياري)'
                          : 'Phone Number (optional)'}
                    </label>
                    <input
                      type="text"
                      required={serviceType === 'agricultural_inputs'}
                      value={applicantPhone}
                      onChange={(e) => setApplicantPhone(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700">
                      {isRtl ? 'الولاية *' : 'State *'}
                    </label>
                    <select
                      value={stateCode}
                      onChange={(e) => {
                        setStateCode(e.target.value);
                        setLocality('');
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      {states.map((s) => (
                        <option key={s.stateCode} value={s.stateCode}>
                          {isRtl ? s.nameAr : s.nameEn}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700">
                      {isRtl ? 'المحلية *' : 'Locality *'}
                    </label>
                    <select
                      required
                      value={locality}
                      onChange={(e) => setLocality(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      <option value="">{isRtl ? 'اختر...' : 'Select...'}</option>
                      {(selectedState?.localities ?? []).map((loc) => (
                        <option key={loc.code} value={loc.nameEn}>
                          {isRtl ? loc.nameAr : loc.nameEn}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700">
                      {serviceType === 'household_food'
                        ? isRtl
                          ? 'المنطقة السكنية الحالية'
                          : 'Current Residential Area'
                        : isRtl
                          ? 'موقع المزرعة'
                          : 'Farm Location'}
                    </label>
                    <input
                      type="text"
                      value={areaOrFarmLocation}
                      onChange={(e) => setAreaOrFarmLocation(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              </div>

              {serviceType === 'household_food' ? (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <p className="text-xs text-slate-500">
                    {isRtl ? HOUSEHOLD_FOOD_CRITERIA.noteAr : HOUSEHOLD_FOOD_CRITERIA.noteEn}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {[
                      { key: 'household_size', ar: 'عدد أفراد الأسرة', en: 'Household Size' },
                      { key: 'children_under_5', ar: 'أطفال أقل من 5 سنوات', en: 'Children < 5' },
                      { key: 'children_5_17', ar: 'أطفال 5–17 سنة', en: 'Children 5–17' },
                      { key: 'adults_count', ar: 'البالغون', en: 'Adults' },
                      { key: 'elderly_count', ar: 'كبار السن', en: 'Elderly' },
                      { key: 'special_food_count', ar: 'احتياجات غذائية خاصة (دون تشخيص)', en: 'Special Food Needs (no diagnosis)' },
                    ].map((f) => (
                      <div key={f.key} className="space-y-1">
                        <label className="text-xs font-medium text-slate-700">
                          {isRtl ? f.ar : f.en}
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={hh[f.key as keyof typeof hh] as number}
                          onChange={(e) =>
                            setHh((prev) => ({ ...prev, [f.key]: Number(e.target.value) }))
                          }
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">
                        {isRtl ? 'مصدر الدخل الرئيسي' : 'Main Income Source'}
                      </label>
                      <select
                        value={hh.income_source}
                        onChange={(e) => setHh((p) => ({ ...p, income_source: e.target.value }))}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                      >
                        <option value="daily_labor">{isRtl ? 'عمل يومي' : 'Daily Labor'}</option>
                        <option value="agriculture">{isRtl ? 'زراعة' : 'Agriculture'}</option>
                        <option value="salary">{isRtl ? 'راتب' : 'Salary'}</option>
                        <option value="no_income">{isRtl ? 'لا يوجد دخل ثابت' : 'No Fixed Income'}</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">
                        {isRtl ? 'تقدير الدخل الشهري' : 'Estimated Monthly Income'}
                      </label>
                      <select
                        value={hh.income_range}
                        onChange={(e) => setHh((p) => ({ ...p, income_range: e.target.value }))}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                      >
                        <option value="no_income">{isRtl ? 'لا يوجد دخل' : 'No Income'}</option>
                        <option value="under_100k">{isRtl ? 'أقل من 100 ألف ج.س' : 'Under 100k SDG'}</option>
                        <option value="100k_300k">{isRtl ? '100–300 ألف ج.س' : '100k–300k SDG'}</option>
                        <option value="over_300k">{isRtl ? 'أكثر من 300 ألف ج.س' : 'Over 300k SDG'}</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">
                        {isRtl ? 'توفر الغذاء حالياً' : 'Current Food Availability'}
                      </label>
                      <select
                        value={hh.food_availability}
                        onChange={(e) => setHh((p) => ({ ...p, food_availability: e.target.value }))}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                      >
                        <option value="available">{isRtl ? 'متوفر' : 'Available'}</option>
                        <option value="limited">{isRtl ? 'محدود' : 'Limited'}</option>
                        <option value="scarce">{isRtl ? 'شحيح جداً' : 'Scarce'}</option>
                        <option value="none">{isRtl ? 'غير متوفر' : 'None'}</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">
                        {isRtl ? 'هل تتلقى الأسرة مساعدات حالياً؟' : 'Currently Receiving Food Aid?'}
                      </label>
                      <select
                        value={hh.currently_receiving_aid}
                        onChange={(e) =>
                          setHh((p) => ({ ...p, currently_receiving_aid: e.target.value }))
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                      >
                        <option value="no">{isRtl ? 'لا' : 'No'}</option>
                        <option value="yes">{isRtl ? 'نعم' : 'Yes'}</option>
                      </select>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    placeholder={isRtl ? 'أبرز تحديات الوصول للغذاء' : 'Main food access challenges'}
                    value={hh.food_access_challenges}
                    onChange={(e) => setHh((p) => ({ ...p, food_access_challenges: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <textarea
                    rows={2}
                    placeholder={isRtl ? 'نوع الدعم المطلوب وملاحظات إضافية' : 'Requested support & additional comments'}
                    value={hh.requested_support}
                    onChange={(e) => setHh((p) => ({ ...p, requested_support: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">
                        {isRtl ? 'المساحة (فدان) *' : 'Farm Size (Feddans) *'}
                      </label>
                      <input
                        type="number"
                        min={0.1}
                        step="any"
                        required
                        value={ag.farm_size_feddan}
                        onChange={(e) =>
                          setAg((p) => ({ ...p, farm_size_feddan: Number(e.target.value) }))
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">
                        {isRtl ? 'المحصول *' : 'Crop Type *'}
                      </label>
                      <select
                        value={ag.crop_type}
                        onChange={(e) => setAg((p) => ({ ...p, crop_type: e.target.value }))}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                      >
                        <option value="sorghum">{isRtl ? 'الذرة الرفيعة' : 'Sorghum'}</option>
                        <option value="millet">{isRtl ? 'الدخن' : 'Millet'}</option>
                        <option value="wheat">{isRtl ? 'القمح' : 'Wheat'}</option>
                        <option value="sesame">{isRtl ? 'السمسم' : 'Sesame'}</option>
                        <option value="groundnut">{isRtl ? 'الفول السوداني' : 'Groundnut'}</option>
                        <option value="other">{isRtl ? 'أخرى' : 'Other'}</option>
                      </select>
                    </div>
                    <input
                      type="text"
                      placeholder={isRtl ? 'الصنف المزروع' : 'Crop Variety'}
                      value={ag.crop_variety}
                      onChange={(e) => setAg((p) => ({ ...p, crop_variety: e.target.value }))}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="date"
                      value={ag.planting_date}
                      onChange={(e) => setAg((p) => ({ ...p, planting_date: e.target.value }))}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      placeholder={isRtl ? 'نوع البذور المطلوبة' : 'Required Seed Type'}
                      value={ag.requested_seed_type}
                      onChange={(e) => setAg((p) => ({ ...p, requested_seed_type: e.target.value }))}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="number"
                      min={0}
                      placeholder={isRtl ? 'كمية البذور (كجم)' : 'Required Seeds (kg)'}
                      value={ag.requested_seed_kg || ''}
                      onChange={(e) =>
                        setAg((p) => ({ ...p, requested_seed_kg: Number(e.target.value) }))
                      }
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
                    />
                    <input
                      type="text"
                      placeholder={isRtl ? 'نوع السماد المطلوب' : 'Required Fertilizer Type'}
                      value={ag.requested_fertilizer_type}
                      onChange={(e) =>
                        setAg((p) => ({ ...p, requested_fertilizer_type: e.target.value }))
                      }
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    <input
                      type="number"
                      min={0}
                      placeholder={isRtl ? 'كمية السماد (كجم)' : 'Required Fertilizer (kg)'}
                      value={ag.requested_fertilizer_kg || ''}
                      onChange={(e) =>
                        setAg((p) => ({ ...p, requested_fertilizer_kg: Number(e.target.value) }))
                      }
                      className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <textarea
                    rows={2}
                    placeholder={isRtl ? 'التحديات الرئيسية والدعم السابق' : 'Main production challenges & previous support'}
                    value={ag.main_challenges}
                    onChange={(e) => setAg((p) => ({ ...p, main_challenges: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}

              {/* ID Proof Photos Upload */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex items-start gap-2.5">
                  <IdCard className="w-5 h-5 text-emerald-800 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <h4 className="text-sm font-bold text-slate-900">
                      {isRtl ? 'إرفاق صور إثبات الهوية' : 'ID Proof Photo Upload'}
                    </h4>
                    <p className="text-xs text-slate-500">
                      {isRtl
                        ? 'ارفق صورة واضحة للبطاقة القومية / الرقم الوطني / جواز السفر (الوجه الأمامي والخلفي، حتى 3 صور). تُحفظ للتحقق من قِبل الإدارة فقط ولا تُنشر علناً.'
                        : 'Attach clear photo(s) of your National ID / Passport (front & back, up to 3 images). Kept private for administrator verification only.'}
                    </p>
                  </div>
                </div>

                <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-lg p-5 text-center hover:border-emerald-700 hover:bg-emerald-50/40 transition-colors cursor-pointer">
                  <Upload className="w-5 h-5 text-slate-500" />
                  <span className="text-xs font-medium text-slate-700">
                    {isRtl ? 'اضغط لاختيار صور إثبات الهوية (JPG / PNG / WebP)' : 'Click to select ID proof images (JPG / PNG / WebP)'}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {isRtl ? `${idDocuments.length} / 3 صور مرفقة` : `${idDocuments.length} / 3 images attached`}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleIdFileChange}
                    className="hidden"
                  />
                </label>

                {idDocuments.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {idDocuments.map((doc, idx) => (
                      <div key={idx} className="relative rounded-lg border border-slate-200 overflow-hidden bg-slate-50">
                        <img
                          src={doc.dataUrl}
                          alt={doc.fileName}
                          className="w-full h-28 object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setIdDocuments((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute top-1.5 end-1.5 p-1 rounded-full bg-slate-900/80 text-white hover:bg-red-700 cursor-pointer"
                          title={isRtl ? 'حذف الصورة' : 'Remove image'}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                        <p className="text-[10px] text-slate-600 truncate px-2 py-1">{doc.fileName}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentGiven}
                    onChange={(e) => setConsentGiven(e.target.checked)}
                    className="mt-0.5 accent-emerald-800"
                  />
                  <span>
                    {isRtl
                      ? 'أوافق على جمع ومعالجة بيانات هذا الطلب لأغراض التقييم الإنساني أو الزراعي فقط مع حماية خصوصيتي. أفهم أن تقديم الطلب لا يُعد موافقة تلقائية.'
                      : 'I consent to processing this application solely for food or agricultural support review with privacy protections. I understand submission is not automatic approval.'}
                  </span>
                </label>
              </div>

              {error && (
                <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-3">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-6 py-2.5 bg-emerald-800 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>{submitting ? '...' : isRtl ? 'إرسال طلب الدعم' : 'Submit Application'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
