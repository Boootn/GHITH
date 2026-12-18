import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Landmark,
  Search,
  Send,
  Upload,
  X,
} from 'lucide-react';
import type { Language, SudanState } from '../shared/types.ts';
import { getCooperationStatusLabel } from '../shared/cooperationConfig.ts';
import { authFetch } from '../lib/firebase.ts';

interface NationalProjectsPageProps {
  lang: Language;
  states: SudanState[];
}

const NATIONAL_DOMAINS: Array<{ value: string; ar: string; en: string }> = [
  { value: 'food_agriculture', ar: 'الأمن الغذائي والزراعة القومية', en: 'Food Security & Agriculture' },
  { value: 'water_irrigation', ar: 'المياه والري والسدود', en: 'Water, Irrigation & Dams' },
  { value: 'energy_solar', ar: 'الطاقة المتجددة والكهرباء', en: 'Renewable Energy & Power' },
  { value: 'infrastructure', ar: 'البنية التحتية والطرق والنقل', en: 'Infrastructure & Transport' },
  { value: 'industry_production', ar: 'التصنيع والإنتاج المحلي', en: 'Industry & Local Production' },
  { value: 'health', ar: 'الصحة والخدمات الطبية', en: 'Health & Medical Services' },
  { value: 'education', ar: 'التعليم والبحث العلمي', en: 'Education & Research' },
  { value: 'digital_transformation', ar: 'التحول الرقمي والتقنية', en: 'Digital Transformation & Tech' },
  { value: 'environment', ar: 'البيئة والمناخ', en: 'Environment & Climate' },
  { value: 'other_national', ar: 'مجال وطني آخر', en: 'Other National Domain' },
];

export const NationalProjectsPage: React.FC<NationalProjectsPageProps> = ({ lang, states }) => {
  const isRtl = lang === 'ar';
  const [mode, setMode] = useState<'submit' | 'track'>('submit');

  const [applicantName, setApplicantName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [applicantEmail, setApplicantEmail] = useState('');
  const [applicantPhone, setApplicantPhone] = useState('');
  const [stateCode, setStateCode] = useState('KH');
  const [locality, setLocality] = useState('');
  const [projectTitle, setProjectTitle] = useState('');
  const [domain, setDomain] = useState('food_agriculture');
  const [ideaSummary, setIdeaSummary] = useState('');
  const [targetImpact, setTargetImpact] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);

  const [proposalFiles, setProposalFiles] = useState<
    Array<{ fileName: string; fileType: string; dataUrl: string; sizeKb: number; documentKind: 'project_plan' }>
  >([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ referenceNumber: string; emailStatus: string } | null>(null);

  // Tracking state
  const [trackRef, setTrackRef] = useState('');
  const [trackEmail, setTrackEmail] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackResult, setTrackResult] = useState<{
    referenceNumber: string;
    projectTitle: string | null;
    stateCode: string;
    locality: string;
    status: string;
    adminDecisionReason: string | null;
  } | null>(null);

  const selectedState = useMemo(
    () => states.find((s) => s.stateCode === stateCode) ?? states[0],
    [states, stateCode],
  );

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setError(null);
    const remaining = 2 - proposalFiles.length;
    if (remaining <= 0) {
      setError(isRtl ? 'الحد الأقصى هو ملفان (Word أو PDF).' : 'Maximum of 2 files (Word or PDF).');
      return;
    }
    const allowedExt = ['.pdf', '.doc', '.docx'];
    const allowedMime = [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ];
    try {
      const next: Array<{ fileName: string; fileType: string; dataUrl: string; sizeKb: number; documentKind: 'project_plan' }> = [];
      for (const file of files.slice(0, remaining)) {
        const lower = file.name.toLowerCase();
        if (!allowedExt.some((ext) => lower.endsWith(ext)) && !allowedMime.includes(file.type)) {
          throw new Error(
            isRtl
              ? 'يرجى رفع ملفات PDF أو Word (.pdf, .doc, .docx) فقط.'
              : 'Please upload PDF or Word (.pdf, .doc, .docx) files only.',
          );
        }
        if (file.size > 4 * 1024 * 1024) {
          throw new Error(isRtl ? 'حجم الملف يجب ألا يتجاوز 4MB.' : 'Max file size is 4MB.');
        }
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error('Read failed'));
          reader.onload = () => resolve(String(reader.result));
          reader.readAsDataURL(file);
        });
        next.push({
          fileName: file.name,
          fileType:
            file.type ||
            (lower.endsWith('.pdf')
              ? 'application/pdf'
              : lower.endsWith('.docx')
                ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
                : 'application/msword'),
          dataUrl,
          sizeKb: Math.max(1, Math.round(file.size / 1024)),
          documentKind: 'project_plan',
        });
      }
      setProposalFiles((prev) => [...prev, ...next]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!applicantName.trim() || !applicantEmail.trim() || !projectTitle.trim() || !ideaSummary.trim() || !locality.trim()) {
      setError(
        isRtl
          ? 'يرجى تعبئة جميع الحقول المطلوبة (الاسم، البريد، المحلية، عنوان الفكرة، وملخص الفكرة).'
          : 'Please complete all required fields.',
      );
      return;
    }
    if (!consentGiven) {
      setError(isRtl ? 'يرجى الموافقة على إقرار المراجعة قبل الإرسال.' : 'Please accept the consent checkbox.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await authFetch('/api/cooperation/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cooperationType: 'program_submission',
          applicantName,
          applicantEmail,
          applicantPhone,
          organizationName: organizationName || undefined,
          stateCode,
          locality,
          projectSector: domain,
          projectTitle,
          consentGiven: true,
          language: lang,
          payload: {
            serviceCategory: 'national_project_idea',
            notes: ideaSummary,
            targetBeneficiaries: targetImpact,
          },
          documents: proposalFiles,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Submission failed');
      setProposalFiles([]);
      setReceipt({ referenceNumber: data.referenceNumber, emailStatus: data.emailStatus });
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
      const res = await fetch(`/api/cooperation/track?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Not found');
      setTrackResult(data.request);
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Lookup failed');
    } finally {
      setTrackLoading(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Landmark className="w-6 h-6 text-emerald-800" />
            <span>
              {isRtl ? 'تقديم مشروع أو فكرة وطنية' : 'Submit a National Project / Idea'}
            </span>
          </h2>
          <p className="text-xs text-slate-500">
            {isRtl
              ? 'مساحة منفصلة تماماً لطرح الأفكار والمقترحات القومية مع تعبئة البيانات وإرفاق ملف Word أو PDF'
              : 'Dedicated standalone portal for national project proposals with Word or PDF attachments'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start sm:self-auto">
          <button
            onClick={() => setMode('submit')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              mode === 'submit' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {isRtl ? 'تقديم فكرة وطنية' : 'Submit Idea'}
          </button>
          <button
            onClick={() => setMode('track')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              mode === 'track' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {isRtl ? 'تتبع المقترح' : 'Track Proposal'}
          </button>
        </div>
      </div>

      {mode === 'track' ? (
        <div className="space-y-5">
          <form onSubmit={handleTrack} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              {isRtl ? 'متابعة حالة المشروع أو الفكرة الوطنية' : 'Track National Proposal Status'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="SFSO-CPR-2026-XXXXXX"
                value={trackRef}
                onChange={(e) => setTrackRef(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
              />
              <input
                type="email"
                required
                placeholder={isRtl ? 'البريد الإلكتروني' : 'Email address'}
                value={trackEmail}
                onChange={(e) => setTrackEmail(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={trackLoading}
              className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-medium rounded-lg cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              <span>{trackLoading ? '...' : isRtl ? 'بحث' : 'Search'}</span>
            </button>
          </form>

          {trackError && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">{trackError}</div>}

          {trackResult && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-sm font-bold text-slate-900">{trackResult.referenceNumber}</p>
                <span className="text-xs font-semibold px-2.5 py-1 rounded bg-emerald-50 border border-emerald-200 text-emerald-900">
                  {getCooperationStatusLabel(trackResult.status, lang)}
                </span>
              </div>
              {trackResult.projectTitle && (
                <p className="text-sm font-bold text-slate-900">{trackResult.projectTitle}</p>
              )}
              <p className="text-xs text-slate-500">
                {trackResult.stateCode} / {trackResult.locality}
              </p>
              {trackResult.adminDecisionReason && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                  {isRtl ? 'ملاحظة الإدارة: ' : 'Admin Note: '}
                  {trackResult.adminDecisionReason}
                </div>
              )}
            </div>
          )}
        </div>
      ) : receipt ? (
        <div className="bg-white border border-emerald-200 rounded-xl p-8 text-center space-y-4">
          <CheckCircle2 className="w-10 h-10 text-emerald-700 mx-auto" />
          <h3 className="text-lg font-bold text-slate-900">
            {isRtl ? 'تم استلام مقترح الفكرة الوطنية بنجاح' : 'National Proposal Submitted'}
          </h3>
          <p className="font-mono text-2xl font-bold text-emerald-800">{receipt.referenceNumber}</p>
          <p className="text-xs text-slate-500">
            {receipt.emailStatus === 'sent'
              ? isRtl
                ? 'تم إرسال رسالة تأكيد لبريدك الإلكتروني.'
                : 'A confirmation email has been sent.'
              : isRtl
                ? 'تم حفظ إشعار البريد في السجل (مطلوب تهيئة RESEND_API_KEY و EMAIL_FROM للإرسال الفعلي).'
                : 'Email logged (configure RESEND_API_KEY & EMAIL_FROM to send live).'}
          </p>
          <button
            onClick={() => {
              setTrackRef(receipt.referenceNumber);
              setTrackEmail(applicantEmail);
              setMode('track');
            }}
            className="px-5 py-2.5 bg-slate-900 text-white text-xs font-medium rounded-lg cursor-pointer"
          >
            {isRtl ? 'تتبع حالة المقترح' : 'Track Proposal'}
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              {isRtl ? 'أولاً: بيانات مقدم المقترح' : '1. Submitter Information'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">{isRtl ? 'الاسم الكامل *' : 'Full Name *'}</label>
                <input type="text" required value={applicantName} onChange={(e) => setApplicantName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">{isRtl ? 'الجهة / المؤسسة المبادِرة (اختياري)' : 'Organization / Initiative (optional)'}</label>
                <input type="text" value={organizationName} onChange={(e) => setOrganizationName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">{isRtl ? 'البريد الإلكتروني *' : 'Email Address *'}</label>
                <input type="email" required value={applicantEmail} onChange={(e) => setApplicantEmail(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">{isRtl ? 'رقم الهاتف' : 'Phone Number'}</label>
                <input type="text" value={applicantPhone} onChange={(e) => setApplicantPhone(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">{isRtl ? 'الولاية المستهدفة *' : 'Target State *'}</label>
                <select value={stateCode} onChange={(e) => { setStateCode(e.target.value); setLocality(''); }} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                  {states.map((s) => (
                    <option key={s.stateCode} value={s.stateCode}>{isRtl ? s.nameAr : s.nameEn}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">{isRtl ? 'المحلية / النطاق الجغرافي *' : 'Locality / Scope *'}</label>
                <select required value={locality} onChange={(e) => setLocality(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                  <option value="">{isRtl ? 'اختر...' : 'Select...'}</option>
                  <option value="National / Multi-State">{isRtl ? 'على مستوى عدة ولايات / قومي' : 'National / Multi-State'}</option>
                  {(selectedState?.localities ?? []).map((loc) => (
                    <option key={loc.code} value={loc.nameEn}>{isRtl ? loc.nameAr : loc.nameEn}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              {isRtl ? 'ثانياً: تفاصيل الفكرة أو المشروع الوطني' : '2. National Project / Idea Details'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">{isRtl ? 'عنوان المشروع / الفكرة الوطنية *' : 'Project / National Idea Title *'}</label>
                <input type="text" required value={projectTitle} onChange={(e) => setProjectTitle(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">{isRtl ? 'المجال الوطني *' : 'National Domain *'}</label>
                <select value={domain} onChange={(e) => setDomain(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                  {NATIONAL_DOMAINS.map((d) => (
                    <option key={d.value} value={d.value}>{isRtl ? d.ar : d.en}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">
                {isRtl ? 'ملخص الفكرة الوطنية والأهداف *' : 'Summary of the National Idea & Objectives *'}
              </label>
              <textarea
                rows={4}
                required
                placeholder={isRtl ? 'اكتب الفكرة الوطنية، المشكلة التي تعالجها، وأهم المخرجات المقترحة...' : 'Describe the national idea, problem addressed, and key expected outcomes...'}
                value={ideaSummary}
                onChange={(e) => setIdeaSummary(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">
                {isRtl ? 'الأثر الوطني المتوقع والفئة المستهدفة' : 'Expected National Impact & Target Group'}
              </label>
              <input
                type="text"
                value={targetImpact}
                onChange={(e) => setTargetImpact(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            {/* Word / PDF Upload */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-emerald-800" />
                <span>
                  {isRtl
                    ? 'إرفاق ملف الفكرة الوطنية أو الدراسة (Word أو PDF — حتى ملفين، 4MB لكل ملف)'
                    : 'Attach National Idea / Study File (Word or PDF — up to 2 files, max 4MB each)'}
                </span>
              </p>
              <label className="flex items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-lg p-5 text-xs text-slate-600 hover:border-emerald-700 hover:bg-emerald-50/30 transition-colors cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>
                  {isRtl
                    ? `اختر ملف Word أو PDF (.pdf, .doc, .docx) — (${proposalFiles.length}/2)`
                    : `Select Word or PDF (.pdf, .doc, .docx) — (${proposalFiles.length}/2)`}
                </span>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  multiple
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              {proposalFiles.length > 0 && (
                <div className="space-y-2">
                  {proposalFiles.map((f, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-emerald-800 shrink-0" />
                        <span className="truncate font-medium text-slate-800">{f.fileName}</span>
                        <span className="text-[10px] font-mono text-slate-500 shrink-0">({f.sizeKb} KB)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setProposalFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-slate-500 hover:text-red-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer pt-2">
              <input
                type="checkbox"
                checked={consentGiven}
                onChange={(e) => setConsentGiven(e.target.checked)}
                className="mt-0.5 accent-emerald-800"
              />
              <span>
                {isRtl
                  ? 'أوافق على مراجعة بيانات هذا المقترح الوطني من قِبل الإدارة المختصة. أفهم أن إرسال المقترح لا يعني الاعتماد التلقائي.'
                  : 'I consent to administrative review of this national proposal. Submission does not guarantee automatic approval.'}
              </span>
            </label>
          </div>

          {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">{error}</div>}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-emerald-800 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{submitting ? '...' : isRtl ? 'إرسال الفكرة الوطنية' : 'Submit National Proposal'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
