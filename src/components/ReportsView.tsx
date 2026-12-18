import React, { useState } from 'react';
import { FileSpreadsheet, FileText, ShieldCheck } from 'lucide-react';
import type {
  Language,
  PublicOverviewPayload,
  UserProfile,
} from '../shared/types.ts';
import { getText } from '../shared/i18n.ts';
import { exportObservatoryExcel, exportObservatoryPdf } from '../utils/exports.ts';
import { authFetch } from '../lib/firebase.ts';

interface ReportsViewProps {
  lang: Language;
  overview: PublicOverviewPayload | null;
  includeDemo: boolean;
  onToggleDemo: () => void;
  user: UserProfile | null;
  aiReportText: string;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  lang,
  overview,
  includeDemo,
  onToggleDemo,
  user,
  aiReportText,
}) => {
  const t = getText(lang);
  const isRtl = lang === 'ar';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canExportFullSheets =
    user && ['super_admin', 'data_analyst', 'field_researcher'].includes(user.role);

  const handleExcelExport = async () => {
    if (!overview) return;
    setError(null);
    setBusy(true);
    try {
      if (canExportFullSheets) {
        const res = await authFetch(`/api/admin/responses?includeDemo=${includeDemo}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Export failed');
        exportObservatoryExcel(overview, data.responses ?? [], lang);
      } else {
        exportObservatoryExcel(overview, [], lang);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Excel export failed');
    } finally {
      setBusy(false);
    }
  };

  const handlePdfExport = () => {
    if (!overview) return;
    setError(null);
    try {
      exportObservatoryPdf(overview, aiReportText || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF export failed');
    }
  };

  return (
    <div className="space-y-8 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold text-slate-900">{t.reports.title}</h2>
          <p className="text-xs text-slate-500">{t.reports.subtitle}</p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start sm:self-auto">
          <button
            onClick={() => includeDemo && onToggleDemo()}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              !includeDemo ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {t.dataMode.productionOnly}
          </button>
          <button
            onClick={() => !includeDemo && onToggleDemo()}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              includeDemo ? 'bg-white text-amber-800 shadow-xs' : 'text-slate-600'
            }`}
          >
            {t.dataMode.includeDemo}
          </button>
        </div>
      </div>

      {includeDemo && (
        <div className="px-4 py-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          {t.dataMode.demoNotice}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <FileSpreadsheet className="w-7 h-7 text-emerald-800" />
            <h3 className="text-lg font-semibold text-slate-900">{t.reports.excelTitle}</h3>
            <p className="text-sm text-slate-600 leading-relaxed">{t.reports.excelDesc}</p>
            {!canExportFullSheets && (
              <p className="text-xs text-slate-500">
                {isRtl
                  ? 'ملاحظة: للمستخدم العام يتم تصدير الملخص الإحصائي والمؤشرات المجمّعة فقط لحماية الخصوصية.'
                  : 'Note: Public visitors receive aggregated statistical summary sheets only. Individual anonymized sheets require analyst/researcher access.'}
              </p>
            )}
          </div>
          <button
            onClick={handleExcelExport}
            disabled={busy || !overview}
            className="w-full py-2.5 px-4 bg-emerald-800 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
          >
            {t.reports.excelBtn}
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <FileText className="w-7 h-7 text-slate-900" />
            <h3 className="text-lg font-semibold text-slate-900">{t.reports.pdfTitle}</h3>
            <p className="text-sm text-slate-600 leading-relaxed">{t.reports.pdfDesc}</p>
            {aiReportText && (
              <p className="text-xs text-emerald-800 font-medium">
                {isRtl
                  ? 'سيتم إرفاق مسودة تقرير Gemini الأخيرة كملحق.'
                  : 'Latest Gemini evidence draft will be attached as an appendix.'}
              </p>
            )}
          </div>
          <button
            onClick={handlePdfExport}
            disabled={!overview}
            className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer"
          >
            {t.reports.pdfBtn}
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-6 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
        <div className="space-y-1 text-xs text-slate-600 leading-relaxed">
          <p className="font-semibold text-slate-900">
            {isRtl ? 'ضوابط الخصوصية والأمان في التقارير' : 'Privacy & Reporting Safeguards'}
          </p>
          <p>
            {isRtl
              ? 'يتم حذف البريد الإلكتروني ومعرّفات الحسابات الشخصية تلقائياً من جميع الملفات المصدرة، مع فصل كامل بين جدول المستخدمين وجدول الاستجابات البحثية.'
              : 'User emails and account IDs are automatically stripped from all exported workbooks and PDF reports. Identity tables are strictly isolated from research responses.'}
          </p>
        </div>
      </div>
    </div>
  );
};
