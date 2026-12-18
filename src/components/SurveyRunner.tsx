import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  MapPin,
  Save,
  Send,
} from 'lucide-react';
import type {
  ComputedIndicators,
  Language,
  SudanState,
  SurveyQuestion,
  SurveyRecord,
} from '../shared/types.ts';
import { getText } from '../shared/i18n.ts';
import { evaluateCondition } from '../shared/scoring.ts';
import { authFetch } from '../lib/firebase.ts';

interface SurveyRunnerProps {
  lang: Language;
  surveys: SurveyRecord[];
  states: SudanState[];
  onSubmitted: () => void;
}

const DRAFT_PREFIX = 'sfso_draft_v1_';

export const SurveyRunner: React.FC<SurveyRunnerProps> = ({
  lang,
  surveys,
  states,
  onSubmitted,
}) => {
  const t = getText(lang);
  const isRtl = lang === 'ar';
  const BackIcon = isRtl ? ArrowRight : ArrowLeft;

  const [activeSurvey, setActiveSurvey] = useState<SurveyRecord | null>(null);
  const [stateCode, setStateCode] = useState('GZ');
  const [locality, setLocality] = useState('');
  const [adminArea, setAdminArea] = useState('');
  const [gpsLat, setGpsLat] = useState<number | null>(null);
  const [gpsLng, setGpsLng] = useState<number | null>(null);
  const [gpsConsent, setGpsConsent] = useState(false);
  const [dataConsent, setDataConsent] = useState(false);
  const [researchUseConsent, setResearchUseConsent] = useState(false);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [draftNotice, setDraftNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    participantCode: string;
    computedIndicators: ComputedIndicators;
  } | null>(null);

  const selectedState = useMemo(
    () => states.find((s) => s.stateCode === stateCode) ?? states[0],
    [states, stateCode],
  );

  // Load saved draft when opening a survey
  useEffect(() => {
    if (!activeSurvey) return;
    setReceipt(null);
    setSubmitError(null);
    setErrors({});
    try {
      const raw = localStorage.getItem(`${DRAFT_PREFIX}${activeSurvey.id}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.stateCode) setStateCode(parsed.stateCode);
        if (parsed.locality) setLocality(parsed.locality);
        if (parsed.adminArea) setAdminArea(parsed.adminArea);
        if (parsed.answers && typeof parsed.answers === 'object') setAnswers(parsed.answers);
      } else {
        setAnswers({});
        setLocality('');
        setAdminArea('');
      }
    } catch {
      setAnswers({});
    }
  }, [activeSurvey]);

  const handleSaveDraft = () => {
    if (!activeSurvey) return;
    try {
      localStorage.setItem(
        `${DRAFT_PREFIX}${activeSurvey.id}`,
        JSON.stringify({ stateCode, locality, adminArea, answers, savedAt: new Date().toISOString() }),
      );
      setDraftNotice(t.surveys.draftSaved);
      setTimeout(() => setDraftNotice(null), 3000);
    } catch {
      setSubmitError(isRtl ? 'تعذّر حفظ المسودة محلياً' : 'Could not save draft locally.');
    }
  };

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      setSubmitError(isRtl ? 'المتصفح لا يدعم تحديد الموقع' : 'Geolocation is not supported in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLat(Math.round(pos.coords.latitude * 100000) / 100000);
        setGpsLng(Math.round(pos.coords.longitude * 100000) / 100000);
        setGpsConsent(true);
      },
      () => {
        setSubmitError(
          isRtl
            ? 'تعذّر الحصول على الإحداثيات. تأكد من السماح بالوصول للموقع.'
            : 'Unable to retrieve GPS coordinates. Please check location permissions.',
        );
      },
    );
  };

  const setAnswer = (id: string, value: unknown) => {
    setAnswers((prev) => ({ ...prev, [id]: value }));
    setErrors((prev) => {
      if (!prev[id]) return prev;
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  };

  const toggleMulti = (id: string, optionValue: string) => {
    const current = Array.isArray(answers[id]) ? [...(answers[id] as string[])] : [];
    const idx = current.indexOf(optionValue);
    if (idx >= 0) current.splice(idx, 1);
    else current.push(optionValue);
    setAnswer(id, current);
  };

  const validateAndSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSurvey) return;

    const newErrors: Record<string, string> = {};
    for (const section of activeSurvey.schema.sections) {
      for (const q of section.questions) {
        if (!evaluateCondition(q.showIf, answers)) continue;
        const val = answers[q.id];
        if (q.required) {
          const empty =
            val === undefined ||
            val === null ||
            val === '' ||
            (Array.isArray(val) && val.length === 0);
          if (empty) {
            newErrors[q.id] = t.surveys.requiredField;
          }
        }
        if (q.type === 'number' && val !== undefined && val !== '') {
          const num = Number(val);
          if (!Number.isFinite(num)) {
            newErrors[q.id] = isRtl ? 'أدخل رقماً صحيحاً' : 'Enter a valid number';
          } else if (q.min !== undefined && num < q.min) {
            newErrors[q.id] = `${isRtl ? 'الحد الأدنى' : 'Minimum'}: ${q.min}`;
          } else if (q.max !== undefined && num > q.max) {
            newErrors[q.id] = `${isRtl ? 'الحد الأقصى' : 'Maximum'}: ${q.max}`;
          }
        }
      }
    }

    if (!dataConsent || !researchUseConsent) {
      setSubmitError(
        isRtl
          ? 'يرجى الموافقة على بنود الخصوصية والاستخدام البحثي قبل الإرسال.'
          : 'Please accept the required informed consent checkboxes before submitting.',
      );
      return;
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      setSubmitError(
        isRtl
          ? 'يرجى استكمال الحقول المطلوبة المحددة.'
          : 'Please complete the highlighted required fields.',
      );
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await authFetch(`/api/surveys/${activeSurvey.id}/responses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stateCode,
          locality,
          adminArea,
          gpsLat: gpsConsent ? gpsLat : null,
          gpsLng: gpsConsent ? gpsLng : null,
          gpsConsent,
          dataConsent,
          researchUseConsent,
          answers,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Submission failed');
      }
      localStorage.removeItem(`${DRAFT_PREFIX}${activeSurvey.id}`);
      setReceipt({
        participantCode: data.participantCode,
        computedIndicators: data.computedIndicators ?? {},
      });
      onSubmitted();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Submission error');
    } finally {
      setSubmitting(false);
    }
  };

  const renderQuestion = (q: SurveyQuestion) => {
    if (!evaluateCondition(q.showIf, answers)) return null;
    const label = isRtl ? q.labelAr : q.labelEn;
    const help = isRtl ? q.helpAr : q.helpEn;
    const unit = isRtl ? q.unitAr : q.unitEn;
    const val = answers[q.id];
    const err = errors[q.id];

    return (
      <div key={q.id} className="space-y-1.5">
        <label className="block text-sm font-medium text-slate-800">
          {label} {q.required && <span className="text-red-600">*</span>}
          {unit && <span className="text-xs text-slate-500 ms-1.5">({unit})</span>}
        </label>
        {help && <p className="text-xs text-slate-500">{help}</p>}

        {q.type === 'text' && (
          <input
            type="text"
            value={String(val ?? '')}
            onChange={(e) => setAnswer(q.id, e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:border-emerald-700"
          />
        )}

        {q.type === 'textarea' && (
          <textarea
            rows={3}
            value={String(val ?? '')}
            onChange={(e) => setAnswer(q.id, e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:border-emerald-700"
          />
        )}

        {q.type === 'number' && (
          <input
            type="number"
            step="any"
            min={q.min}
            max={q.max}
            value={val === undefined || val === null ? '' : String(val)}
            onChange={(e) => setAnswer(q.id, e.target.value === '' ? '' : Number(e.target.value))}
            className="w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono tabular-nums bg-white focus:outline-none focus:border-emerald-700"
          />
        )}

        {q.type === 'date' && (
          <input
            type="date"
            value={String(val ?? '')}
            onChange={(e) => setAnswer(q.id, e.target.value)}
            className="w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:border-emerald-700"
          />
        )}

        {q.type === 'dropdown' && (
          <select
            value={String(val ?? '')}
            onChange={(e) => setAnswer(q.id, e.target.value)}
            className="w-full max-w-md rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:border-emerald-700"
          >
            <option value="">{t.surveys.selectOption}</option>
            {(q.options ?? []).map((opt) => (
              <option key={opt.value} value={opt.value}>
                {isRtl ? opt.labelAr : opt.labelEn}
              </option>
            ))}
          </select>
        )}

        {q.type === 'single_choice' && (
          <div className="flex flex-wrap gap-2 pt-1">
            {(q.options ?? []).map((opt) => {
              const selected = val === opt.value;
              return (
                <button
                  type="button"
                  key={opt.value}
                  onClick={() => setAnswer(q.id, opt.value)}
                  className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-emerald-800 text-white border-emerald-800'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {isRtl ? opt.labelAr : opt.labelEn}
                </button>
              );
            })}
          </div>
        )}

        {q.type === 'multiple_choice' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            {(q.options ?? []).map((opt) => {
              const selected = Array.isArray(val) && val.includes(opt.value);
              return (
                <label
                  key={opt.value}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                    selected
                      ? 'bg-emerald-50 border-emerald-700 text-emerald-950 font-medium'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={() => toggleMulti(q.id, opt.value)}
                    className="accent-emerald-800"
                  />
                  <span>{isRtl ? opt.labelAr : opt.labelEn}</span>
                </label>
              );
            })}
          </div>
        )}

        {q.type === 'file_upload' && (
          <input
            type="file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              setAnswer(q.id, file ? file.name : '');
            }}
            className="text-xs text-slate-600 file:me-3 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:bg-slate-100 file:text-slate-800 hover:file:bg-slate-200"
          />
        )}

        {err && <p className="text-xs text-red-600">{err}</p>}
      </div>
    );
  };

  if (!activeSurvey) {
    return (
      <div className="space-y-6 pb-16">
        <div className="space-y-1.5">
          <h2 className="text-2xl font-bold text-slate-900">{t.surveys.title}</h2>
          <p className="text-sm text-slate-600 max-w-2xl">{t.surveys.subtitle}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {surveys.map((s) => {
            const hasDraft = Boolean(localStorage.getItem(`${DRAFT_PREFIX}${s.id}`));
            return (
              <div
                key={s.id}
                className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span>{t.categories[s.category]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">
                      {t.surveys.version} {s.currentVersion}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {s.responseCount ?? 0} {t.surveys.responses}
                    </span>
                  </div>
                  <h3 className="text-lg font-semibold text-slate-900">
                    {isRtl ? s.titleAr : s.titleEn}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {isRtl ? s.descriptionAr : s.descriptionEn}
                  </p>
                </div>

                <button
                  onClick={() => setActiveSurvey(s)}
                  className="w-full py-2.5 px-4 bg-emerald-800 hover:bg-emerald-700 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
                >
                  {hasDraft ? t.surveys.resumeDraft : t.surveys.start}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-16">
      <div className="flex items-center justify-between gap-4">
        <button
          onClick={() => setActiveSurvey(null)}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <BackIcon className="w-4 h-4" />
          <span>{t.surveys.title}</span>
        </button>

        <button
          type="button"
          onClick={handleSaveDraft}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{t.surveys.saveDraft}</span>
        </button>
      </div>

      {draftNotice && (
        <div className="px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs">
          {draftNotice}
        </div>
      )}

      {receipt ? (
        <div className="bg-white border border-emerald-200 rounded-xl p-8 space-y-5 text-center">
          <CheckCircle2 className="w-10 h-10 text-emerald-700 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-lg font-bold text-slate-900">{t.surveys.submittedSuccess}</h3>
            <p className="font-mono text-xl font-semibold text-emerald-800 tracking-wider">
              {receipt.participantCode}
            </p>
          </div>

          {Object.keys(receipt.computedIndicators).length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-slate-100 text-start">
              {receipt.computedIndicators.fiesRawScore !== undefined && (
                <div className="bg-slate-50 rounded-lg p-3">
                  <p className="text-xs text-slate-500">FIES (0–8)</p>
                  <p className="font-mono text-lg font-bold text-slate-900">
                    {receipt.computedIndicators.fiesRawScore}
                  </p>
                  <p className="text-xs text-slate-600">{receipt.computedIndicators.fiesSeverity}</p>
                </div>
              )}
              {receipt.computedIndicators.hddsScore !== undefined && (
                <div className="bg-slate-50 rounded-lg p-3">
                  <p className="text-xs text-slate-500">HDDS (0–12)</p>
                  <p className="font-mono text-lg font-bold text-slate-900">
                    {receipt.computedIndicators.hddsScore}
                  </p>
                  <p className="text-xs text-slate-600">{receipt.computedIndicators.hddsCategory}</p>
                </div>
              )}
              {receipt.computedIndicators.rcsiScore !== undefined && (
                <div className="bg-slate-50 rounded-lg p-3">
                  <p className="text-xs text-slate-500">rCSI (0–56)</p>
                  <p className="font-mono text-lg font-bold text-slate-900">
                    {receipt.computedIndicators.rcsiScore}
                  </p>
                  <p className="text-xs text-slate-600">{receipt.computedIndicators.rcsiPhase}</p>
                </div>
              )}
              {receipt.computedIndicators.yieldPerFeddan !== undefined && (
                <div className="bg-slate-50 rounded-lg p-3">
                  <p className="text-xs text-slate-500">
                    {isRtl ? 'الإنتاجية / فدان' : 'Yield / Feddan'}
                  </p>
                  <p className="font-mono text-lg font-bold text-slate-900">
                    {receipt.computedIndicators.yieldPerFeddan}
                  </p>
                </div>
              )}
            </div>
          )}

          <button
            onClick={() => setActiveSurvey(null)}
            className="px-5 py-2.5 bg-slate-900 text-white text-sm font-medium rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            {isRtl ? 'العودة لقائمة الاستبانات' : 'Back to Surveys'}
          </button>
        </div>
      ) : (
        <form onSubmit={validateAndSubmit} className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
            <p className="text-xs text-slate-500">
              {t.categories[activeSurvey.category]} · {t.surveys.version} {activeSurvey.currentVersion}
            </p>
            <h2 className="text-xl font-bold text-slate-900">
              {isRtl ? activeSurvey.titleAr : activeSurvey.titleEn}
            </h2>
            <p className="text-sm text-slate-600">
              {isRtl ? activeSurvey.descriptionAr : activeSurvey.descriptionEn}
            </p>
          </div>

          {/* Geographic Selection (18 States) */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">
              {isRtl ? 'الموقع الجغرافي (18 ولاية سودانية)' : 'Geographic Location (18 Sudanese States)'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  {t.surveys.state} *
                </label>
                <select
                  value={stateCode}
                  onChange={(e) => {
                    setStateCode(e.target.value);
                    setLocality('');
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:border-emerald-700"
                >
                  {states.map((st) => (
                    <option key={st.stateCode} value={st.stateCode}>
                      {isRtl ? st.nameAr : st.nameEn}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  {t.surveys.locality}
                </label>
                <select
                  value={locality}
                  onChange={(e) => setLocality(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:border-emerald-700"
                >
                  <option value="">{t.surveys.selectOption}</option>
                  {(selectedState?.localities ?? []).map((loc) => (
                    <option key={loc.code} value={loc.nameEn}>
                      {isRtl ? loc.nameAr : loc.nameEn}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  {t.surveys.adminArea}
                </label>
                <input
                  type="text"
                  value={adminArea}
                  onChange={(e) => setAdminArea(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:border-emerald-700"
                />
              </div>
            </div>
          </div>

          {/* Dynamic Schema Sections */}
          {activeSurvey.schema.sections.map((sec) => (
            <div
              key={sec.id}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
            >
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-base font-semibold text-slate-900">
                  {isRtl ? sec.titleAr : sec.titleEn}
                </h3>
                {(sec.descriptionAr || sec.descriptionEn) && (
                  <p className="text-xs text-slate-500 mt-1">
                    {isRtl ? sec.descriptionAr : sec.descriptionEn}
                  </p>
                )}
              </div>
              <div className="space-y-5">{sec.questions.map(renderQuestion)}</div>
            </div>
          ))}

          {/* Consent & Optional GPS */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h3 className="text-base font-semibold text-slate-900">{t.surveys.consentTitle}</h3>
            <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={dataConsent}
                onChange={(e) => setDataConsent(e.target.checked)}
                className="mt-0.5 accent-emerald-800"
              />
              <span>{t.surveys.consentData} *</span>
            </label>
            <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={researchUseConsent}
                onChange={(e) => setResearchUseConsent(e.target.checked)}
                className="mt-0.5 accent-emerald-800"
              />
              <span>{t.surveys.consentResearch} *</span>
            </label>
            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={gpsConsent}
                  onChange={(e) => setGpsConsent(e.target.checked)}
                  className="mt-0.5 accent-emerald-800"
                />
                <span>{t.surveys.consentGps}</span>
              </label>
              <button
                type="button"
                onClick={handleCaptureGps}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>{t.surveys.captureGps}</span>
              </button>
            </div>
            {gpsLat !== null && gpsLng !== null && (
              <p className="text-xs font-mono text-slate-500">
                GPS: {gpsLat}, {gpsLng}
              </p>
            )}
          </div>

          {submitError && (
            <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">
              {submitError}
            </div>
          )}

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={handleSaveDraft}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              {t.surveys.saveDraft}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-emerald-800 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{submitting ? t.surveys.submitting : t.surveys.submit}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
