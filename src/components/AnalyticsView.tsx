import React, { useState } from 'react';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { AlertTriangle, FileText, Layers, Loader2 } from 'lucide-react';
import type { Language, PublicOverviewPayload, UserProfile } from '../shared/types.ts';
import { getText } from '../shared/i18n.ts';
import { authFetch } from '../lib/firebase.ts';

interface AnalyticsViewProps {
  lang: Language;
  overview: PublicOverviewPayload | null;
  includeDemo: boolean;
  onToggleDemo: () => void;
  user: UserProfile | null;
  onAiReportReady: (text: string) => void;
}

const COLORS = ['#14532d', '#0f172a', '#059669', '#475569'];

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  lang,
  overview,
  includeDemo,
  onToggleDemo,
  user,
  onAiReportReady,
}) => {
  const t = getText(lang);
  const isRtl = lang === 'ar';

  const [aiMode, setAiMode] = useState<'anomalies' | 'classify' | 'report' | null>(null);
  const [aiOutput, setAiOutput] = useState<string>('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const canRunAi =
    user && ['super_admin', 'data_analyst', 'field_researcher'].includes(user.role);
  const hasData = (overview?.totals.responses ?? 0) > 0;

  const runAi = async (mode: 'anomalies' | 'classify' | 'report') => {
    setAiMode(mode);
    setAiLoading(true);
    setAiError(null);
    setAiOutput('');
    try {
      const res = await authFetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, language: lang, includeDemo }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'AI analysis failed');
      setAiOutput(data.analysis);
      if (mode === 'report') {
        onAiReportReady(data.analysis);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setAiLoading(false);
    }
  };

  const categoryData = (overview?.categoryDistribution ?? []).map((c) => ({
    name:
      t.categories[c.category as keyof typeof t.categories] ?? c.category,
    value: c.count,
  }));

  return (
    <div className="space-y-8 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{t.analytics.title}</h2>
          <p className="text-xs text-slate-500 mt-1">
            {includeDemo ? t.dataMode.demoNotice : isRtl ? 'البيانات الإنتاجية فقط' : 'Production dataset only'}
          </p>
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

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">{t.kpi.avgFies}</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {overview?.indicators.avgFies !== null && overview?.indicators.avgFies !== undefined
              ? `${overview.indicators.avgFies} / 8`
              : '—'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">{t.kpi.avgHdds}</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {overview?.indicators.avgHdds !== null && overview?.indicators.avgHdds !== undefined
              ? `${overview.indicators.avgHdds} / 12`
              : '—'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">{t.kpi.avgRcsi}</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {overview?.indicators.avgRcsi !== null && overview?.indicators.avgRcsi !== undefined
              ? overview.indicators.avgRcsi
              : '—'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">{t.kpi.avgYield}</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {overview?.indicators.avgYieldPerFeddan !== null &&
            overview?.indicators.avgYieldPerFeddan !== undefined
              ? overview.indicators.avgYieldPerFeddan
              : '—'}
          </p>
        </div>
      </div>

      {!hasData ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-xl p-12 text-center space-y-3">
          <h3 className="text-base font-semibold text-slate-800">{t.dataMode.emptyTitle}</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">{t.dataMode.emptySubtitle}</p>
          <button
            onClick={onToggleDemo}
            className="px-4 py-2 text-xs font-medium bg-emerald-800 text-white rounded-lg hover:bg-emerald-700 cursor-pointer"
          >
            {t.dataMode.includeDemo}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-sm font-semibold text-slate-900 mb-4">{t.analytics.categoryDist}</h3>
            <div className="h-[260px]" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categoryData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={85}
                    label
                  >
                    {categoryData.map((_, idx) => (
                      <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-sm font-semibold text-slate-900 mb-4">{t.analytics.cropYield}</h3>
            <div className="h-[260px]" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={overview!.cropProduction}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="crop" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="avgYieldPerFeddan" fill="#14532d" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 lg:col-span-2">
            <h3 className="text-sm font-semibold text-slate-900 mb-4">{t.analytics.monthlyTrend}</h3>
            <div className="h-[260px]" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={overview!.monthlyTrends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="count"
                    name={t.kpi.totalResponses}
                    stroke="#0f172a"
                    strokeWidth={2}
                  />
                  <Line
                    type="monotone"
                    dataKey="avgRcsi"
                    name="rCSI"
                    stroke="#14532d"
                    strokeWidth={2}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Server-side Gemini AI Analytics */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 md:p-8 space-y-5">
        <div className="space-y-1">
          <h3 className="text-base font-bold text-slate-900">{t.analytics.aiTitle}</h3>
          <p className="text-xs text-slate-600 max-w-3xl leading-relaxed">
            {t.analytics.aiSubtitle}
          </p>
        </div>

        {!canRunAi ? (
          <div className="px-4 py-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
            {isRtl
              ? 'يتطلب تشغيل التحليل الذكي تسجيل الدخول بصلاحية محلل بيانات أو باحث ميداني أو مدير نظام.'
              : 'Sign in with a Data Analyst, Field Researcher, or Super Admin role to run server-side AI analysis.'}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap gap-3">
              <button
                disabled={aiLoading}
                onClick={() => runAi('anomalies')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg disabled:opacity-60 cursor-pointer"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>{t.analytics.aiButtons.anomalies}</span>
              </button>
              <button
                disabled={aiLoading}
                onClick={() => runAi('classify')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-emerald-800 hover:bg-emerald-700 text-white rounded-lg disabled:opacity-60 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{t.analytics.aiButtons.classify}</span>
              </button>
              <button
                disabled={aiLoading}
                onClick={() => runAi('report')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg disabled:opacity-60 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{t.analytics.aiButtons.report}</span>
              </button>
            </div>

            {aiLoading && (
              <div className="flex items-center gap-2 text-xs text-slate-600 py-4">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                <span>{t.analytics.aiRunning}</span>
              </div>
            )}

            {aiError && (
              <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">
                {aiError}
              </div>
            )}

            {!aiLoading && !aiError && aiOutput && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 space-y-2">
                <p className="text-xs font-semibold text-slate-500">
                  {aiMode === 'anomalies'
                    ? t.analytics.aiButtons.anomalies
                    : aiMode === 'classify'
                      ? t.analytics.aiButtons.classify
                      : t.analytics.aiButtons.report}
                </p>
                <div className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {aiOutput}
                </div>
              </div>
            )}

            {!aiLoading && !aiError && !aiOutput && (
              <p className="text-xs text-slate-500">{t.analytics.aiEmpty}</p>
            )}
          </>
        )}
      </section>
    </div>
  );
};
