import React, { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  ArrowLeft,
  ArrowRight,
  Database,
  FileSpreadsheet,
  Landmark,
  Newspaper,
  ShieldCheck,
} from 'lucide-react';
import type { Language, PublicOverviewPayload } from '../shared/types.ts';
import { getText } from '../shared/i18n.ts';
import { getCooperationStatusLabel, getCooperationTypeLabel } from '../shared/cooperationConfig.ts';

interface PublicNewsItem {
  id: number;
  referenceNumber: string;
  cooperationType: string;
  projectSector: string | null;
  projectTitle: string | null;
  stateCode: string;
  status: string;
  updatedAt: string;
}

interface PublicHomeProps {
  lang: Language;
  overview: PublicOverviewPayload | null;
  loading: boolean;
  includeDemo: boolean;
  onToggleDemo: () => void;
  onNavigate: (
    view:
      | 'surveys'
      | 'analytics'
      | 'reports'
      | 'cooperation'
      | 'customer_service'
      | 'community_service'
      | 'national_projects',
  ) => void;
}

const HERO_IMG = '/src/assets/images/hero_sudan_agriculture_1797363161663.jpg';
const FIELD_IMG = '/src/assets/images/field_survey_research_1797363161586.jpg';
const GRAIN_IMG = '/src/assets/images/grain_market_harvest_1797363162365.jpg';

export const PublicHome: React.FC<PublicHomeProps> = ({
  lang,
  overview,
  loading,
  includeDemo,
  onToggleDemo,
  onNavigate,
}) => {
  const t = getText(lang);
  const isRtl = lang === 'ar';
  const ArrowIcon = isRtl ? ArrowLeft : ArrowRight;

  const hasData = (overview?.totals.responses ?? 0) > 0;
  const [nationalNews, setNationalNews] = useState<PublicNewsItem[]>([]);

  useEffect(() => {
    fetch('/api/cooperation/public/news')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.news) {
          setNationalNews(
            (d.news as PublicNewsItem[]).filter((item) => item.cooperationType === 'program_submission'),
          );
        }
      })
      .catch(() => undefined);
  }, []);

  return (
    <div className="space-y-14 pb-16">
      {/* Editorial Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 items-stretch gap-8 pt-6">
        <div className="lg:col-span-6 flex flex-col justify-between bg-slate-900 text-white rounded-xl p-8 md:p-10">
          <div className="space-y-5">
            <p className="text-xs tracking-wide text-emerald-300 font-medium">
              {t.hero.kicker}
            </p>
            <h1 className="text-3xl md:text-4xl font-bold leading-tight tracking-tight">
              {t.hero.title}
            </h1>
            <p className="text-slate-300 text-base leading-relaxed max-w-xl">
              {t.hero.subtitle}
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-700/80 flex flex-wrap items-center gap-4">
            <button
              onClick={() => onNavigate('surveys')}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-700 hover:bg-emerald-600 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{t.hero.ctaPrimary}</span>
              <ArrowIcon className="w-4 h-4" />
            </button>
            <button
              onClick={() => onNavigate('analytics')}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-transparent border border-slate-600 hover:border-slate-400 text-slate-100 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{t.hero.ctaSecondary}</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 relative rounded-xl overflow-hidden bg-slate-800 min-h-[300px] lg:min-h-[380px]">
          <img
            src={HERO_IMG}
            alt={
              isRtl
                ? 'أراضٍ زراعية مروية على ضفاف النيل في السودان'
                : 'Irrigated agricultural farmland along the Nile in Sudan'
            }
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/15 to-transparent flex items-end p-6">
            <div className="text-white text-xs flex flex-wrap items-center gap-2">
              <span>{isRtl ? 'الموسم الزراعي 2026' : '2026 Agricultural Season'}</span>
              <span aria-hidden="true">·</span>
              <span>{isRtl ? '18 ولاية' : '18 States'}</span>
              <span aria-hidden="true">·</span>
              <span>FIES / HDDS / rCSI</span>
            </div>
          </div>
        </div>
      </section>

      {/* National Projects & Programs News */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <Landmark className="w-5 h-5 text-emerald-800" />
              <span>{isRtl ? 'المشاريع القومية وأخبار البرامج' : 'National Projects & Programs News'}</span>
            </h2>
            <p className="text-xs text-slate-500">
              {isRtl
                ? 'استعراض وتقديم مقترحات المشاريع القومية الاستراتيجية ومتابعة أخبار البرامج المعتمدة على مستوى السودان'
                : 'Submit national strategic project proposals and follow approved national programs news across Sudan'}
            </p>
          </div>
          <button
            onClick={() => onNavigate('national_projects')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-emerald-800 hover:bg-emerald-700 text-white rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{isRtl ? 'تقديم فكرة وطنية (Word / PDF)' : 'Submit National Idea (Word / PDF)'}</span>
            <ArrowIcon className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <Newspaper className="w-4 h-4 text-emerald-800" />
            <span>{isRtl ? 'آخر أخبار المشاريع والبرامج القومية' : 'Latest National Projects & Programs News'}</span>
          </div>

          {nationalNews.length === 0 ? (
            <div className="py-8 text-center space-y-2 border border-dashed border-slate-200 rounded-lg bg-slate-50/70">
              <p className="text-xs font-medium text-slate-700">
                {isRtl
                  ? 'لا توجد أخبار منشورة لمشاريع أو برامج قومية معتمدة حالياً.'
                  : 'No published news for approved national projects or programs yet.'}
              </p>
              <p className="text-[11px] text-slate-500">
                {isRtl
                  ? 'بمجرد اعتماد أي برنامج قومي من الإدارة سيظهر تلقائياً في هذا القسم.'
                  : 'Once a national program is approved by administrators, it will appear here automatically.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {nationalNews.map((n) => (
                <article
                  key={n.id}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-slate-500">{n.referenceNumber}</span>
                    <span className="text-[10px] font-semibold text-emerald-800">
                      {getCooperationStatusLabel(n.status, lang)}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {n.projectTitle || getCooperationTypeLabel(n.cooperationType, lang)}
                  </h3>
                  <p className="text-[11px] text-slate-500">{n.stateCode}</p>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Data Scope Switcher Strip */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-slate-900">
            {isRtl ? 'المؤشرات الوطنية المجمّعة' : 'Public Aggregated Indicators'}
          </h2>
          <p className="text-xs text-slate-500">
            {isRtl
              ? 'بيانات مجمّعة ومجهّلة الهوية فقط · لا يتم عرض أي سجلات أسرية أو شخصية'
              : 'Aggregated and anonymized indicators only · No private household or personal records exposed'}
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start sm:self-auto">
          <button
            onClick={() => includeDemo && onToggleDemo()}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              !includeDemo
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.dataMode.productionOnly}
          </button>
          <button
            onClick={() => !includeDemo && onToggleDemo()}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              includeDemo
                ? 'bg-white text-amber-800 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.dataMode.includeDemo}
          </button>
        </div>
      </section>

      {includeDemo && (
        <div className="px-4 py-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          {t.dataMode.demoNotice}
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: t.kpi.totalResponses,
            value: overview ? overview.totals.responses : '—',
            sub: `${overview?.totals.verifiedResponses ?? 0} ${t.kpi.verifiedResponses}`,
          },
          {
            label: t.kpi.statesCovered,
            value: overview ? `${overview.totals.statesCovered} / 18` : '—',
            sub: isRtl ? 'تغطية جغرافية' : 'Geographic coverage',
          },
          {
            label: t.kpi.avgHdds,
            value:
              overview && overview.indicators.avgHdds !== null
                ? `${overview.indicators.avgHdds} / 12`
                : '—',
            sub: isRtl ? 'استرجاع 24 ساعة' : '24-hour recall',
          },
          {
            label: t.kpi.avgRcsi,
            value:
              overview && overview.indicators.avgRcsi !== null
                ? overview.indicators.avgRcsi
                : '—',
            sub: isRtl ? 'مرجّح لآخر 7 أيام' : '7-day weighted index',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-2"
          >
            <span className="text-xs text-slate-500 font-medium">{kpi.label}</span>
            <span className="text-2xl md:text-3xl font-bold text-slate-900 font-mono tabular-nums">
              {loading ? '...' : kpi.value}
            </span>
            <span className="text-xs text-slate-500">{kpi.sub}</span>
          </div>
        ))}
      </section>

      {/* Public Chart or Honest Empty State */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 md:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              {t.analytics.stateDist}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {includeDemo
                ? isRtl
                  ? 'تشمل بيانات تجريبية (DEMO) لأغراض العرض'
                  : 'Includes demonstration records (DEMO) for preview'
                : isRtl
                  ? 'سجلات فعلية مسجلة في قاعدة البيانات المركزية'
                  : 'Production records registered in the central PostgreSQL database'}
            </p>
          </div>
          <button
            onClick={() => onNavigate('reports')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-800 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{t.reports.excelTitle}</span>
          </button>
        </div>

        {!hasData ? (
          <div className="py-12 text-center space-y-4 border border-dashed border-slate-200 rounded-lg bg-slate-50/70">
            <Database className="w-8 h-8 text-slate-400 mx-auto" />
            <div className="max-w-md mx-auto space-y-1.5">
              <h4 className="text-sm font-semibold text-slate-800">
                {t.dataMode.emptyTitle}
              </h4>
              <p className="text-xs text-slate-500 leading-relaxed">
                {t.dataMode.emptySubtitle}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                onClick={() => onNavigate('surveys')}
                className="px-4 py-2 text-xs font-medium text-white bg-emerald-800 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer"
              >
                {t.hero.ctaPrimary}
              </button>
              <button
                onClick={onToggleDemo}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                {t.dataMode.includeDemo}
              </button>
            </div>
          </div>
        ) : (
          <div className="h-[280px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={overview!.stateDistribution.map((s) => ({
                  name: isRtl ? s.nameAr : s.nameEn,
                  farmers: s.farmers,
                  professionals: s.professionals,
                  households: s.households,
                }))}
                margin={{ top: 10, right: 16, left: 0, bottom: 20 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#334155' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#334155' }} />
                <Tooltip />
                <Bar dataKey="farmers" name={t.categories.farmer} stackId="a" fill="#14532d" />
                <Bar
                  dataKey="professionals"
                  name={t.categories.professional}
                  stackId="a"
                  fill="#0f172a"
                />
                <Bar
                  dataKey="households"
                  name={t.categories.household}
                  stackId="a"
                  fill="#059669"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Objectives & Visual Context */}
      <section className="space-y-6">
        <h2 className="text-xl font-bold text-slate-900">{t.objectives.title}</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {t.objectives.items.map((item) => (
            <div
              key={item.num}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-3"
            >
              <span className="font-mono text-xs font-semibold text-emerald-800">
                {item.num}.
              </span>
              <h3 className="text-base font-semibold text-slate-900">{item.title}</h3>
              <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Documentary Research Split */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="h-52 bg-slate-100">
            <img
              src={FIELD_IMG}
              alt={isRtl ? 'باحثون زراعيون يفحصون محصول الذرة' : 'Field researchers inspecting sorghum crops'}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="p-6 space-y-2 flex-1 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                <span>{isRtl ? 'حوكمة وجودة البيانات' : 'Data Governance & Quality'}</span>
              </div>
              <h3 className="text-base font-semibold text-slate-900">
                {isRtl
                  ? 'مراجعة ميدانية وفحص آلي للاتساق'
                  : 'Field Verification & Consistency Checks'}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {isRtl
                  ? 'تُراجع الاستجابات من قِبل الباحثين الميدانيين المعتمدين مع الاحتفاظ بسجل تدقيق كامل وإصدارات الاستبانات السابقة.'
                  : 'Submissions are reviewed by authorized field researchers with full audit logging and immutable historical survey versions.'}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="h-52 bg-slate-100">
            <img
              src={GRAIN_IMG}
              alt={isRtl ? 'أكياس حبوب الذرة والسمسم والدخن' : 'Harvested sorghum, sesame, and millet grain sacks'}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="p-6 space-y-2 flex-1 flex flex-col justify-between">
            <div className="space-y-2">
              <p className="text-xs text-slate-500">
                {isRtl ? 'التقارير المفتوحة' : 'Open Reporting'}
              </p>
              <h3 className="text-base font-semibold text-slate-900">
                {isRtl
                  ? 'مؤشرات الإنتاج والأسواق وسلاسل الإمداد'
                  : 'Production, Market & Supply Indicators'}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {isRtl
                  ? 'إمكانية استخراج تقارير Excel متعددة الأوراق وملفات PDF بحثية مهيأة للنشر الأكاديمي وصنّاع القرار.'
                  : 'Generate multi-sheet Excel workbooks and structured PDF research briefs ready for academic review and policy decisions.'}
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
