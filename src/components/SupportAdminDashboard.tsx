import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CheckCircle2,
  FileSpreadsheet,
  IdCard,
  Loader2,
  Mail,
  RefreshCw,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import type { Language, UserProfile } from '../shared/types.ts';
import {
  getStatusLabel,
  type SupportStatus,
} from '../shared/supportConfig.ts';
import { authFetch } from '../lib/firebase.ts';

interface SupportDocumentRow {
  id: number;
  documentKind: string;
  fileName: string;
  fileType: string | null;
  fileDataUrl: string | null;
  createdAt: string;
}

interface SupportAppRow {
  id: number;
  referenceNumber: string;
  serviceType: 'household_food' | 'agricultural_inputs';
  applicantName: string;
  applicantEmail: string;
  applicantPhone: string | null;
  stateCode: string;
  locality: string;
  areaOrFarmLocation: string | null;
  status: SupportStatus;
  payloadJson: Record<string, unknown>;
  adminNotes: string | null;
  createdAt: string;
  householdAssessment: {
    adultEquivalent: number;
    estimatedFoodJson: Record<string, number>;
    priorityFlagsJson: string[];
    consistencyWarningsJson: string[];
    aiSummaryText: string | null;
  } | null;
  agriculturalAssessment: {
    farmSizeFeddan: number;
    cropType: string;
    seedReferenceRange: string | null;
    seedPlausibilityStatus: string;
    warningsJson: string[];
    aiSummaryText: string | null;
  } | null;
  documents: SupportDocumentRow[];
  deliveries: Array<{
    id: number;
    assistanceType: string;
    deliveryDate: string;
    deliveryLocation: string | null;
    notes: string | null;
  }>;
  emailNotifications: Array<{
    id: number;
    recipientEmail?: string;
    subject?: string;
    triggerEvent: string;
    deliveryStatus: string;
    provider: string | null;
    errorMessage: string | null;
    createdAt: string;
  }>;
}

interface SupportAdminDashboardProps {
  lang: Language;
  user: UserProfile;
}

function statusBadgeClass(status: SupportStatus): string {
  switch (status) {
    case 'approved':
    case 'completed':
      return 'bg-emerald-50 text-emerald-900 border-emerald-200';
    case 'rejected':
      return 'bg-red-50 text-red-900 border-red-200';
    case 'additional_info_required':
      return 'bg-amber-50 text-amber-900 border-amber-200';
    case 'under_review':
    case 'assistance_scheduled':
      return 'bg-blue-50 text-blue-900 border-blue-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export const SupportAdminDashboard: React.FC<SupportAdminDashboardProps> = ({ lang, user }) => {
  const isRtl = lang === 'ar';
  const [apps, setApps] = useState<SupportAppRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<SupportAppRow | null>(null);
  const [previewDoc, setPreviewDoc] = useState<SupportDocumentRow | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [decisionReason, setDecisionReason] = useState('');
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [deliveryDate, setDeliveryDate] = useState('');
  const [deliveryType, setDeliveryType] = useState('');
  const [deliveryLocation, setDeliveryLocation] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canDecide = ['super_admin', 'field_researcher'].includes(user.role);

  const loadApps = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/support/admin/applications');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load support applications');
      const list = (data.applications ?? []) as SupportAppRow[];
      setApps(list);
      if (selected) {
        const refreshed = list.find((item) => item.id === selected.id);
        setSelected(refreshed ?? null);
      } else if (list.length > 0) {
        setSelected(list[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load support applications');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadApps();
  }, []);

  const filtered = apps.filter((a) => (statusFilter === 'all' ? true : a.status === statusFilter));

  const runAiAssessment = async (id: number) => {
    setAiLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/support/admin/applications/${id}/ai-assess`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language: lang }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setNotice(isRtl ? 'تم توليد التقييم الاستشاري الأولي.' : 'Preliminary AI assessment generated.');
      await loadApps();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI assessment failed');
    } finally {
      setAiLoading(false);
    }
  };

  const updateStatus = async (id: number, status: SupportStatus) => {
    setStatusUpdating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/support/admin/applications/${id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, reason: decisionReason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setDecisionReason('');
      setNotice(
        `${getStatusLabel(status, lang)} — ${
          data.emailStatus === 'sent'
            ? isRtl
              ? 'تم إرسال رسالة القرار إلى بريد المتقدم بنجاح.'
              : 'Decision email sent to applicant successfully.'
            : isRtl
              ? 'تم تسجيل رسالة القبول/الرفض في سجل البريد (يتطلب تفعيل RESEND_API_KEY و EMAIL_FROM لإرسالها فعلياً).'
              : 'Decision email recorded in queue log (configure RESEND_API_KEY & EMAIL_FROM to send live).'
        }`,
      );
      await loadApps();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed');
    } finally {
      setStatusUpdating(false);
    }
  };

  const recordDelivery = async (id: number) => {
    if (!deliveryType.trim() || !deliveryDate) {
      setError(isRtl ? 'أدخل نوع الدعم وتاريخ التسليم.' : 'Enter assistance type and delivery date.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/support/admin/applications/${id}/deliver`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assistanceType: deliveryType,
          deliveryDate,
          deliveryLocation,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setDeliveryType('');
      setDeliveryDate('');
      setDeliveryLocation('');
      setNotice(isRtl ? 'تم توثيق تسليم الدعم الفعلي بنجاح.' : 'Actual delivery recorded.');
      await loadApps();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delivery record failed');
    }
  };

  const exportExcel = () => {
    const wb = XLSX.utils.book_new();
    const rows = apps.map((a) => ({
      Reference: a.referenceNumber,
      Type: a.serviceType,
      State: a.stateCode,
      Locality: a.locality,
      Status: a.status,
      ID_Docs_Count: a.documents?.length ?? 0,
      Deliveries_Count: a.deliveries.length,
      Created_At: a.createdAt,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Support_Applications');
    XLSX.writeFile(wb, `SFSO_Support_Applications_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const kpis = {
    total: apps.length,
    hh: apps.filter((a) => a.serviceType === 'household_food').length,
    ag: apps.filter((a) => a.serviceType === 'agricultural_inputs').length,
    pending: apps.filter((a) => a.status === 'submitted').length,
    review: apps.filter((a) => a.status === 'under_review' || a.status === 'additional_info_required').length,
    approved: apps.filter((a) => a.status === 'approved' || a.status === 'assistance_scheduled').length,
    completed: apps.filter((a) => a.status === 'completed').length,
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {[
          { l: isRtl ? 'الكل' : 'Total', v: kpis.total },
          { l: isRtl ? 'غذائي' : 'Household', v: kpis.hh },
          { l: isRtl ? 'زراعي' : 'Agri Inputs', v: kpis.ag },
          { l: isRtl ? 'جديد/معلّق' : 'Submitted', v: kpis.pending },
          { l: isRtl ? 'مراجعة' : 'Review', v: kpis.review },
          { l: isRtl ? 'مقبول' : 'Approved', v: kpis.approved },
          { l: isRtl ? 'مكتمل' : 'Completed', v: kpis.completed },
        ].map((k) => (
          <div key={k.l} className="bg-white border border-slate-200 rounded-lg p-3">
            <p className="text-[11px] text-slate-500">{k.l}</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900">{k.v}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs bg-white"
          >
            <option value="all">{isRtl ? 'كل الحالات' : 'All Statuses'}</option>
            {(
              [
                'submitted',
                'under_review',
                'additional_info_required',
                'approved',
                'rejected',
                'assistance_scheduled',
                'completed',
              ] as SupportStatus[]
            ).map((s) => (
              <option key={s} value={s}>
                {getStatusLabel(s, lang)}
              </option>
            ))}
          </select>

          <button
            onClick={loadApps}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isRtl ? 'تحديث' : 'Refresh'}</span>
          </button>
        </div>

        <button
          onClick={exportExcel}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-800 text-white rounded-lg hover:bg-emerald-700 cursor-pointer"
        >
          <FileSpreadsheet className="w-3.5 h-3.5" />
          <span>{isRtl ? 'تصدير Excel (مجهّل)' : 'Export Excel (Anon)'}</span>
        </button>
      </div>

      {notice && (
        <div className="px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs">
          {notice}
        </div>
      )}
      {error && (
        <div className="px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">
            {loading && apps.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{isRtl ? 'جارٍ تحميل الطلبات...' : 'Loading applications...'}</span>
              </div>
            ) : filtered.length === 0 ? (
              <div className="p-8 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-800">
                  {isRtl ? 'لا توجد طلبات دعم مستلمة حالياً' : 'No support applications received yet'}
                </p>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {isRtl
                    ? 'عند تقديم أي طلب من صفحة (طلب الدعم) مع صور إثبات الهوية، سيظهر هنا فوراً للمراجعة والقبول أو الرفض وإرسال إشعار البريد الإلكتروني.'
                    : 'When citizens or farmers submit requests on the Request Support page (including ID proof photos), they will appear here immediately for review, approval/rejection, and email notifications.'}
                </p>
              </div>
            ) : (
              filtered.map((a) => (
                <button
                  key={a.id}
                  onClick={() => setSelected(a)}
                  className={`w-full text-start p-4 hover:bg-slate-50 transition-colors cursor-pointer space-y-1.5 ${
                    selected?.id === a.id ? 'bg-emerald-50/70' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900">
                      {a.referenceNumber}
                    </span>
                    <span className={`text-[10px] font-medium px-2 py-0.5 rounded border ${statusBadgeClass(a.status)}`}>
                      {getStatusLabel(a.status, lang)}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-slate-800">
                    {a.applicantName} · {a.stateCode} / {a.locality}
                  </p>
                  <div className="flex items-center gap-3 text-[11px] text-slate-500">
                    <span>
                      {a.serviceType === 'household_food'
                        ? isRtl
                          ? 'مساعدة غذائية'
                          : 'Household Food'
                        : isRtl
                          ? 'مدخلات زراعية'
                          : 'Agricultural Inputs'}
                    </span>
                    {(a.documents?.length ?? 0) > 0 && (
                      <span className="inline-flex items-center gap-1 text-emerald-800">
                        <IdCard className="w-3 h-3" />
                        {a.documents.length} {isRtl ? 'صورة هوية' : 'ID'}
                      </span>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          {!selected ? (
            <p className="text-xs text-slate-500 text-center py-12">
              {isRtl
                ? 'اختر طلباً من القائمة لعرض صور إثبات الهوية، تفاصيل الطلب، وقبول أو رفض الطلب مع إرسال بريد.'
                : 'Select an application to view ID proof photos, full details, and approve/reject with email notification.'}
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="space-y-1">
                  <p className="font-mono text-sm font-bold text-slate-900">{selected.referenceNumber}</p>
                  <p className="text-xs text-slate-700 font-medium">
                    {selected.applicantName} · {selected.applicantEmail}
                    {selected.applicantPhone ? ` · ${selected.applicantPhone}` : ''}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {selected.stateCode} / {selected.locality}
                    {selected.areaOrFarmLocation ? ` — ${selected.areaOrFarmLocation}` : ''}
                  </p>
                </div>
                <span className={`text-xs font-semibold px-2.5 py-1 rounded-md border ${statusBadgeClass(selected.status)}`}>
                  {getStatusLabel(selected.status, lang)}
                </span>
              </div>

              {/* ID Proof Photos */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <IdCard className="w-4 h-4 text-emerald-800" />
                  <span>
                    {isRtl
                      ? `صور إثبات الهوية المرفقة (${selected.documents?.length ?? 0})`
                      : `Attached ID Proof Photos (${selected.documents?.length ?? 0})`}
                  </span>
                </h4>
                {!selected.documents || selected.documents.length === 0 ? (
                  <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                    {isRtl ? 'لم يرفق المتقدم صوراً لإثبات الهوية مع هذا الطلب.' : 'No ID proof images were attached to this application.'}
                  </p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {selected.documents.map((doc) => (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => setPreviewDoc(doc)}
                        className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50 hover:border-emerald-700 transition-colors cursor-pointer text-start"
                      >
                        {doc.fileDataUrl ? (
                          <img src={doc.fileDataUrl} alt={doc.fileName} className="w-full h-24 object-cover" />
                        ) : (
                          <div className="w-full h-24 flex items-center justify-center text-[11px] text-slate-400">
                            {isRtl ? 'لا توجد معاينة' : 'No preview'}
                          </div>
                        )}
                        <p className="text-[10px] text-slate-600 truncate px-2 py-1">{doc.fileName}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Application Details */}
              <div className="bg-slate-50 rounded-lg p-3 space-y-1.5">
                <p className="text-xs font-semibold text-slate-800">
                  {isRtl ? 'ملخص بيانات الطلب' : 'Submitted Application Details'}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                  {Object.entries(selected.payloadJson ?? {})
                    .filter(([, v]) => v !== '' && v !== null && v !== undefined)
                    .map(([k, v]) => (
                      <div key={k} className="bg-white rounded border border-slate-200/80 px-2 py-1">
                        <p className="text-[10px] text-slate-400 truncate">{k.replace(/_/g, ' ')}</p>
                        <p className="text-slate-800 font-medium break-words">{String(v)}</p>
                      </div>
                    ))}
                </div>
              </div>

              {/* Structured Assessment */}
              {selected.householdAssessment && (
                <div className="bg-emerald-50/50 border border-emerald-100 rounded-lg p-3 text-xs space-y-1">
                  <p className="font-semibold text-emerald-950">
                    {isRtl ? 'تقدير الاحتياج الغذائي الإرشادي (استشاري فقط)' : 'Indicative Food Estimate (Advisory Only)'}
                  </p>
                  <p className="font-mono text-slate-700">
                    AE: {selected.householdAssessment.adultEquivalent} · Cereals: {selected.householdAssessment.estimatedFoodJson.cerealsKg}kg · Legumes: {selected.householdAssessment.estimatedFoodJson.legumesKg}kg · Oil: {selected.householdAssessment.estimatedFoodJson.oilLiters}L
                  </p>
                </div>
              )}

              {selected.agriculturalAssessment && (
                <div className="bg-emerald-50/50 border border-emerald-100 rounded-lg p-3 text-xs space-y-1">
                  <p className="font-semibold text-emerald-950">
                    {isRtl ? 'فحص مرجعي للمدخلات الزراعية' : 'Agronomic Reference Check'}
                  </p>
                  <p className="font-mono text-slate-700">
                    {selected.agriculturalAssessment.farmSizeFeddan} feddan · {selected.agriculturalAssessment.cropType} · {selected.agriculturalAssessment.seedReferenceRange ?? 'No ref'} ({selected.agriculturalAssessment.seedPlausibilityStatus})
                  </p>
                </div>
              )}

              {/* AI Advisory Assessment */}
              <div className="space-y-2">
                <button
                  disabled={aiLoading}
                  onClick={() => runAiAssessment(selected.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  <span>{isRtl ? 'تشغيل التقييم الأولي (Gemini)' : 'Run Preliminary AI Assessment'}</span>
                </button>
                {(selected.householdAssessment?.aiSummaryText || selected.agriculturalAssessment?.aiSummaryText) && (
                  <div className="bg-amber-50/60 border border-amber-200 rounded-lg p-3 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
                    {selected.householdAssessment?.aiSummaryText ?? selected.agriculturalAssessment?.aiSummaryText}
                  </div>
                )}
              </div>

              {/* Human Decision Controls (Accept/Reject + Email) */}
              {canDecide && (
                <div className="space-y-3 border-t border-slate-100 pt-4">
                  <p className="text-xs font-bold text-slate-900">
                    {isRtl ? 'اتخاذ القرار وإرسال رسالة إلى بريد المتقدم' : 'Decision & Email Notification'}
                  </p>
                  <textarea
                    rows={2}
                    placeholder={
                      isRtl
                        ? 'اكتب سبب القبول أو الرفض أو الملاحظة التي ستصل في رسالة البريد الإلكتروني...'
                        : 'Write the acceptance/rejection reason or note to include in the email...'
                    }
                    value={decisionReason}
                    onChange={(e) => setDecisionReason(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      disabled={statusUpdating}
                      onClick={() => updateStatus(selected.id, 'approved')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-800 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{isRtl ? 'قبول الطلب وإرسال بريد' : 'Approve & Send Email'}</span>
                    </button>
                    <button
                      disabled={statusUpdating}
                      onClick={() => updateStatus(selected.id, 'rejected')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-red-700 text-white rounded-lg hover:bg-red-600 disabled:opacity-60 cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>{isRtl ? 'رفض الطلب وإرسال بريد' : 'Reject & Send Email'}</span>
                    </button>
                    <button
                      disabled={statusUpdating}
                      onClick={() => updateStatus(selected.id, 'under_review')}
                      className="px-3 py-2 text-xs bg-slate-100 text-slate-800 rounded-lg hover:bg-slate-200 cursor-pointer"
                    >
                      {getStatusLabel('under_review', lang)}
                    </button>
                    <button
                      disabled={statusUpdating}
                      onClick={() => updateStatus(selected.id, 'additional_info_required')}
                      className="px-3 py-2 text-xs bg-amber-100 text-amber-900 rounded-lg hover:bg-amber-200 cursor-pointer"
                    >
                      {getStatusLabel('additional_info_required', lang)}
                    </button>
                  </div>

                  {/* Record Actual Delivery */}
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <p className="text-xs font-semibold text-slate-800">
                      {isRtl ? 'توثيق تسليم المساعدة الفعلية' : 'Record Actual Assistance Delivered'}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input type="text" placeholder={isRtl ? 'نوع الدعم المسلم' : 'Type delivered'} value={deliveryType} onChange={(e) => setDeliveryType(e.target.value)} className="rounded-md border border-slate-300 px-2 py-1.5 text-xs" />
                      <input type="date" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} className="rounded-md border border-slate-300 px-2 py-1.5 text-xs" />
                      <input type="text" placeholder={isRtl ? 'موقع التسليم' : 'Location'} value={deliveryLocation} onChange={(e) => setDeliveryLocation(e.target.value)} className="rounded-md border border-slate-300 px-2 py-1.5 text-xs" />
                    </div>
                    <button onClick={() => recordDelivery(selected.id)} className="px-3 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded-md hover:bg-emerald-600 cursor-pointer">
                      {isRtl ? 'تسجيل التسليم وإكمال الحالة' : 'Save Delivery & Mark Completed'}
                    </button>
                  </div>
                </div>
              )}

              {/* Email log */}
              <div className="border-t border-slate-100 pt-3 space-y-2">
                <p className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-slate-600" />
                  <span>{isRtl ? 'سجل رسائل البريد الإلكتروني' : 'Email Notification Log'}</span>
                </p>
                {selected.emailNotifications.length === 0 ? (
                  <p className="text-[11px] text-slate-400">
                    {isRtl ? 'لا توجد رسائل مسجلة بعد.' : 'No email notifications logged yet.'}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {selected.emailNotifications.map((e) => (
                      <div key={e.id} className="text-[11px] bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-medium text-slate-800">{e.subject ?? e.triggerEvent}</p>
                          <p className="text-[10px] font-mono text-slate-500">
                            {e.recipientEmail ?? selected.applicantEmail} · {e.triggerEvent}
                          </p>
                        </div>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                            e.deliveryStatus === 'sent'
                              ? 'bg-emerald-100 text-emerald-900'
                              : e.deliveryStatus === 'queued_unconfigured'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-red-100 text-red-900'
                          }`}
                        >
                          {e.deliveryStatus === 'sent'
                            ? isRtl
                              ? 'تم الإرسال'
                              : 'Sent'
                            : e.deliveryStatus === 'queued_unconfigured'
                              ? isRtl
                                ? 'بانتظار إعداد البريد'
                                : 'Queued (Unconfigured)'
                              : isRtl
                                ? 'فشل الإرسال'
                                : 'Failed'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Lightbox Modal for ID Proof Photo Preview */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center p-4"
          onClick={() => setPreviewDoc(null)}
        >
          <div
            className="bg-white rounded-xl max-w-2xl w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <p className="text-xs font-semibold text-slate-800 truncate">{previewDoc.fileName}</p>
              <button
                onClick={() => setPreviewDoc(null)}
                className="p-1 rounded hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4 text-slate-600" />
              </button>
            </div>
            <div className="p-4 bg-slate-950 flex items-center justify-center">
              {previewDoc.fileDataUrl && (
                <img
                  src={previewDoc.fileDataUrl}
                  alt={previewDoc.fileName}
                  className="max-h-[75vh] w-auto object-contain rounded"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
