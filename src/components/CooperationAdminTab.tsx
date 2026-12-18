import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  IdCard,
  Loader2,
  RefreshCw,
  X,
  XCircle,
} from 'lucide-react';
import type { Language, UserProfile } from '../shared/types.ts';
import {
  getCooperationStatusLabel,
  getCooperationTypeLabel,
  type CooperationStatus,
} from '../shared/cooperationConfig.ts';
import { authFetch } from '../lib/firebase.ts';

interface CoopDoc {
  id: number;
  documentKind: string;
  fileName: string;
  fileDataUrl: string | null;
}

interface CoopRow {
  id: number;
  referenceNumber: string;
  cooperationType: string;
  applicantName: string;
  applicantEmail: string;
  applicantPhone: string | null;
  organizationName: string | null;
  stateCode: string;
  locality: string;
  projectSector: string | null;
  projectTitle: string | null;
  householdSize: number | null;
  cultivatedAreaFeddan: number | null;
  requestedAmountSdg: number | null;
  partnerContributionSdg: number | null;
  repaymentPeriodMonths: number | null;
  calculatedTierJson: Record<string, unknown>;
  status: CooperationStatus;
  adminDecisionReason: string | null;
  emailDeliveryStatus: string | null;
  createdAt: string;
  documents: CoopDoc[];
}

export const CooperationAdminTab: React.FC<{ lang: Language; user: UserProfile }> = ({ lang, user }) => {
  const isRtl = lang === 'ar';
  const [rows, setRows] = useState<CoopRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<CoopRow | null>(null);
  const [previewDoc, setPreviewDoc] = useState<CoopDoc | null>(null);
  const [typeFilter, setTypeFilter] = useState('all');
  const [reason, setReason] = useState('');
  const [updating, setUpdating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canDecide = ['super_admin', 'field_researcher'].includes(user.role);

  const loadRows = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/cooperation/admin/requests');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load');
      const list = (data.requests ?? []) as CoopRow[];
      setRows(list);
      if (selected) {
        setSelected(list.find((r) => r.id === selected.id) ?? null);
      } else if (list.length > 0) {
        setSelected(list[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Load error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRows();
  }, []);

  const filtered = rows.filter((r) => (typeFilter === 'all' ? true : r.cooperationType === typeFilter));

  const updateStatus = async (id: number, status: CooperationStatus) => {
    setUpdating(true);
    setNotice(null);
    setError(null);
    try {
      const res = await authFetch(`/api/cooperation/admin/requests/${id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setReason('');
      setNotice(
        `${getCooperationStatusLabel(status, lang)} — ${
          data.emailStatus === 'sent'
            ? isRtl
              ? 'تم إرسال رسالة القرار عبر البريد.'
              : 'Decision email sent.'
            : isRtl
              ? 'تم حفظ حالة البريد (مطلوب تهيئة RESEND_API_KEY و EMAIL_FROM للإرسال الفعلي).'
              : 'Email logged (configure RESEND_API_KEY & EMAIL_FROM to send live).'
        }`,
      );
      await loadRows();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setUpdating(false);
    }
  };

  const exportExcel = () => {
    const wb = XLSX.utils.book_new();
    const sheetRows = rows.map((r) => ({
      Reference: r.referenceNumber,
      Type: r.cooperationType,
      Organization: r.organizationName ?? '',
      Sector: r.projectSector ?? '',
      State: r.stateCode,
      Locality: r.locality,
      Household_Size: r.householdSize ?? '',
      Feddans: r.cultivatedAreaFeddan ?? '',
      Requested_SDG: r.requestedAmountSdg ?? '',
      Status: r.status,
      Email_Status: r.emailDeliveryStatus ?? '',
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheetRows), 'Cooperation_Requests');
    XLSX.writeFile(wb, `SFSO_Cooperation_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs bg-white">
            <option value="all">{isRtl ? 'كل البرامج والخدمات' : 'All Programs & Services'}</option>
            <option value="products_household">{isRtl ? 'منتجات — حجم الأسرة' : 'Household Products'}</option>
            <option value="products_farm">{isRtl ? 'منتجات — المساحة المزروعة' : 'Farm Products'}</option>
            <option value="finance_individual">{isRtl ? 'تمويل — أفراد' : 'Individual Finance'}</option>
            <option value="finance_company">{isRtl ? 'تمويل — شركات' : 'Company Finance'}</option>
            <option value="customer_service">{isRtl ? 'خدمات العملاء' : 'Customer Services'}</option>
            <option value="community_service">{isRtl ? 'الخدمات المجتمعية' : 'Community Services'}</option>
            <option value="program_submission">{isRtl ? 'تقديم البرامج (Word / PDF)' : 'Program Submissions'}</option>
          </select>
          <button onClick={loadRows} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg cursor-pointer">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isRtl ? 'تحديث' : 'Refresh'}</span>
          </button>
        </div>

        <button onClick={exportExcel} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-800 text-white rounded-lg cursor-pointer">
          <FileSpreadsheet className="w-3.5 h-3.5" />
          <span>{isRtl ? 'تصدير Excel' : 'Export Excel'}</span>
        </button>
      </div>

      {notice && <div className="px-4 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs">{notice}</div>}
      {error && <div className="px-4 py-2 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100 max-h-[560px] overflow-y-auto">
          {loading && rows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{isRtl ? 'جارٍ التحميل...' : 'Loading...'}</span>
            </div>
          ) : filtered.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">
              {isRtl ? 'لا توجد طلبات تعاون أو تمويل بعد.' : 'No cooperation or financing requests yet.'}
            </p>
          ) : (
            filtered.map((r) => (
              <button
                key={r.id}
                onClick={() => setSelected(r)}
                className={`w-full text-start p-4 hover:bg-slate-50 cursor-pointer space-y-1 ${selected?.id === r.id ? 'bg-emerald-50/70' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-slate-900">{r.referenceNumber}</span>
                  <span className="text-[10px] text-slate-600">{getCooperationStatusLabel(r.status, lang)}</span>
                </div>
                <p className="text-xs text-slate-800 font-medium">{r.organizationName ? `${r.organizationName} (${r.applicantName})` : r.applicantName}</p>
                <p className="text-[11px] text-slate-500">{getCooperationTypeLabel(r.cooperationType, lang)}</p>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          {!selected ? (
            <p className="text-xs text-slate-500 text-center py-10">{isRtl ? 'اختر طلباً لعرض التفاصيل واتخاذ القرار.' : 'Select a request to review details and decide.'}</p>
          ) : (
            <>
              <div className="border-b border-slate-100 pb-3 space-y-1">
                <p className="font-mono text-sm font-bold text-slate-900">{selected.referenceNumber}</p>
                <p className="text-xs font-medium text-slate-800">
                  {selected.applicantName} {selected.organizationName ? `· ${selected.organizationName}` : ''} · {selected.applicantEmail}
                </p>
                <p className="text-[11px] text-slate-500">
                  {getCooperationTypeLabel(selected.cooperationType, lang)} · {selected.stateCode} / {selected.locality}
                  {selected.projectSector ? ` · ${selected.projectSector}` : ''}
                </p>
              </div>

              <div className="bg-slate-50 rounded-lg p-3 text-xs space-y-1">
                <p className="font-semibold text-slate-800">{isRtl ? 'ملخص الفئة / الحساب الإرشادي' : 'Calculated Tier / Financing Summary'}</p>
                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                  {Object.entries(selected.calculatedTierJson ?? {}).map(([k, v]) => (
                    <div key={k} className="bg-white border border-slate-200 rounded px-2 py-1">
                      <span className="text-slate-400 block text-[10px]">{k}</span>
                      <span className="text-slate-900 break-words">{String(v)}</span>
                    </div>
                  ))}
                </div>
              </div>

              {selected.documents?.length > 0 && (
                <div className="space-y-3">
                  <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <IdCard className="w-4 h-4 text-emerald-800" />
                    <span>{isRtl ? 'المستندات المرفقة' : 'Attached Documents'} ({selected.documents.length})</span>
                  </p>

                  {/* Image attachments (ID proof / commercial registration) */}
                  {selected.documents.filter((d) => d.documentKind !== 'project_plan').length > 0 && (
                    <div className="grid grid-cols-3 gap-2">
                      {selected.documents
                        .filter((d) => d.documentKind !== 'project_plan')
                        .map((doc) => (
                          <button key={doc.id} onClick={() => setPreviewDoc(doc)} className="rounded border border-slate-200 overflow-hidden cursor-pointer">
                            {doc.fileDataUrl && <img src={doc.fileDataUrl} alt={doc.fileName} className="w-full h-20 object-cover" />}
                          </button>
                        ))}
                    </div>
                  )}

                  {/* PDF / Word project proposal files */}
                  {selected.documents.filter((d) => d.documentKind === 'project_plan').length > 0 && (
                    <div className="space-y-1.5">
                      {selected.documents
                        .filter((d) => d.documentKind === 'project_plan')
                        .map((doc) => (
                          <div key={doc.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText className="w-4 h-4 text-emerald-800 shrink-0" />
                              <span className="truncate font-medium text-slate-800">{doc.fileName}</span>
                            </div>
                            {doc.fileDataUrl && (
                              <a
                                href={doc.fileDataUrl}
                                download={doc.fileName}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-emerald-800 text-white rounded hover:bg-emerald-700 shrink-0"
                              >
                                <Download className="w-3 h-3" />
                                <span>{isRtl ? 'تحميل' : 'Download'}</span>
                              </a>
                            )}
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}

              {canDecide && (
                <div className="border-t border-slate-100 pt-3 space-y-3">
                  <textarea
                    rows={2}
                    placeholder={isRtl ? 'سبب القبول أو الرفض (يُرسل في البريد الإلكتروني)...' : 'Decision reason (included in email)...'}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button disabled={updating} onClick={() => updateStatus(selected.id, 'approved')} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-800 text-white rounded-lg cursor-pointer">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{isRtl ? 'قبول وإرسال بريد' : 'Approve & Email'}</span>
                    </button>
                    <button disabled={updating} onClick={() => updateStatus(selected.id, 'rejected')} className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-red-700 text-white rounded-lg cursor-pointer">
                      <XCircle className="w-4 h-4" />
                      <span>{isRtl ? 'رفض وإرسال بريد' : 'Reject & Email'}</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center p-4" onClick={() => setPreviewDoc(null)}>
          <div className="bg-white rounded-xl max-w-2xl w-full overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
              <p className="text-xs font-semibold truncate">{previewDoc.fileName}</p>
              <button onClick={() => setPreviewDoc(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-4 bg-slate-950 flex justify-center">
              {previewDoc.fileDataUrl && <img src={previewDoc.fileDataUrl} alt={previewDoc.fileName} className="max-h-[75vh] object-contain" />}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
