import React, { useEffect, useState } from 'react';
import { Check, Database, Flag, Plus, Trash2 } from 'lucide-react';
import type {
  Language,
  QuestionType,
  SurveyCategory,
  SurveyQuestion,
  SurveyRecord,
  SurveyResponseRecord,
  SurveyStatus,
  UserProfile,
  UserRole,
} from '../shared/types.ts';
import { getText } from '../shared/i18n.ts';
import { authFetch } from '../lib/firebase.ts';
import { SupportAdminDashboard } from './SupportAdminDashboard.tsx';
import { CooperationAdminTab } from './CooperationAdminTab.tsx';

interface AdminConsoleProps {
  lang: Language;
  user: UserProfile | null;
  surveys: SurveyRecord[];
  includeDemo: boolean;
  onRefreshAll: () => void;
}

interface AuditRow {
  id: number;
  actorEmail: string | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  createdAt: string;
}

export const AdminConsole: React.FC<AdminConsoleProps> = ({
  lang,
  user,
  surveys,
  includeDemo,
  onRefreshAll,
}) => {
  const t = getText(lang);
  const isRtl = lang === 'ar';

  const [tab, setTab] = useState<'builder' | 'submissions' | 'support' | 'cooperation' | 'users' | 'audit'>('builder');
  const [responses, setResponses] = useState<SurveyResponseRecord[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [auditList, setAuditList] = useState<AuditRow[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Dynamic Survey Builder state
  const [titleAr, setTitleAr] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [descAr, setDescAr] = useState('');
  const [descEn, setDescEn] = useState('');
  const [category, setCategory] = useState<SurveyCategory>('custom');
  const [questions, setQuestions] = useState<SurveyQuestion[]>([
    {
      id: 'q_1',
      type: 'text',
      labelAr: 'سؤال ميداني أول',
      labelEn: 'First Field Question',
      required: true,
    },
  ]);

  const isAdmin = user?.role === 'super_admin';
  const canReview =
    user && ['super_admin', 'data_analyst', 'field_researcher'].includes(user.role);

  const loadTabData = async (currentTab: typeof tab) => {
    if (!canReview) return;
    setError(null);
    try {
      if (currentTab === 'submissions') {
        const res = await authFetch(`/api/admin/responses?includeDemo=${includeDemo}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setResponses(data.responses ?? []);
      } else if (currentTab === 'users' && isAdmin) {
        const res = await authFetch('/api/admin/users');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setUsersList(data.users ?? []);
      } else if (currentTab === 'audit' && ['super_admin', 'data_analyst'].includes(user!.role)) {
        const res = await authFetch('/api/admin/audit');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setAuditList(data.logs ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load data');
    }
  };

  useEffect(() => {
    loadTabData(tab);
  }, [tab, includeDemo, user?.uid]);

  if (!canReview) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
        <h3 className="text-base font-semibold text-slate-900">{t.admin.title}</h3>
        <p className="text-sm text-slate-500">
          {isRtl
            ? 'هذه الصفحة مخصصة للمشرفين والباحثين الميدانيين ومحللي البيانات.'
            : 'This console is restricted to Super Admins, Data Analysts, and Field Researchers.'}
        </p>
      </div>
    );
  }

  const addQuestion = () => {
    const idx = questions.length + 1;
    setQuestions((prev) => [
      ...prev,
      {
        id: `q_${Date.now().toString(36)}_${idx}`,
        type: 'text',
        labelAr: `سؤال ${idx}`,
        labelEn: `Question ${idx}`,
        required: false,
      },
    ]);
  };

  const updateQuestion = (idx: number, patch: Partial<SurveyQuestion>) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const createSurvey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleAr.trim() || !titleEn.trim()) {
      setError(isRtl ? 'يرجى إدخال العنوان بالعربية والإنجليزية.' : 'Arabic and English titles are required.');
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const formattedQuestions = questions.map((q) => {
        if (['single_choice', 'multiple_choice', 'dropdown'].includes(q.type) && !q.options?.length) {
          return {
            ...q,
            options: [
              { value: 'yes', labelAr: 'نعم', labelEn: 'Yes' },
              { value: 'no', labelAr: 'لا', labelEn: 'No' },
            ],
          };
        }
        return q;
      });

      const res = await authFetch('/api/surveys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          titleAr,
          titleEn,
          descriptionAr: descAr,
          descriptionEn: descEn,
          category,
          schema: {
            sections: [
              {
                id: 'main_section',
                titleAr: 'الأسئلة الرئيسية',
                titleEn: 'Primary Questions',
                questions: formattedQuestions,
              },
            ],
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setTitleAr('');
      setTitleEn('');
      setDescAr('');
      setDescEn('');
      setNotice(isRtl ? 'تم إنشاء الاستبانة كمسودة جديدة بنجاح.' : 'Dynamic survey draft created successfully.');
      onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Create failed');
    }
  };

  const changeSurveyStatus = async (id: number, status: SurveyStatus) => {
    setError(null);
    try {
      const res = await authFetch(`/api/surveys/${id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status update failed');
    }
  };

  const reviewSubmission = async (id: number, status: 'verified' | 'flagged') => {
    setError(null);
    try {
      const res = await authFetch(`/api/admin/responses/${id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      loadTabData('submissions');
      onRefreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review failed');
    }
  };

  const handleSeedDemo = async () => {
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch('/api/admin/demo/seed', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setNotice(
        isRtl
          ? `تم تحميل ${data.insertedCount} سجل تجريبي (DEMO).`
          : `Loaded ${data.insertedCount} DEMO records.`,
      );
      onRefreshAll();
      loadTabData(tab);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Seed demo failed');
    }
  };

  const handleClearDemo = async () => {
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch('/api/admin/demo', { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setNotice(
        isRtl
          ? `تم حذف ${data.deletedCount} سجل تجريبي.`
          : `Removed ${data.deletedCount} DEMO records.`,
      );
      onRefreshAll();
      loadTabData(tab);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Clear demo failed');
    }
  };

  const updateUserRole = async (id: number, role: UserRole) => {
    setError(null);
    try {
      const res = await authFetch(`/api/admin/users/${id}/role`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      loadTabData('users');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Role update failed');
    }
  };

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <h2 className="text-2xl font-bold text-slate-900">{t.admin.title}</h2>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleSeedDemo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              <span>{t.admin.seedDemo}</span>
            </button>
            <button
              onClick={handleClearDemo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t.admin.clearDemo}</span>
            </button>
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit overflow-x-auto max-w-full">
        {(['builder', 'submissions', 'support', 'cooperation', 'users', 'audit'] as const).map((key) => {
          if (key === 'users' && !isAdmin) return null;
          if (key === 'audit' && !['super_admin', 'data_analyst'].includes(user!.role)) return null;
          const label =
            key === 'support'
              ? isRtl
                ? 'طلبات الدعم'
                : 'Support Requests'
              : key === 'cooperation'
                ? isRtl
                  ? 'التعاون والتمويل'
                  : 'Cooperation & Finance'
                : t.admin.tabs[key];
          return (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          );
        })}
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

      {tab === 'support' && user && <SupportAdminDashboard lang={lang} user={user} />}

      {tab === 'cooperation' && user && <CooperationAdminTab lang={lang} user={user} />}

      {tab === 'builder' && (
        <div className="space-y-6">
          {/* Existing Surveys Lifecycle */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-start">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="py-3 px-4 text-start font-medium">{isRtl ? 'الاستبانة' : 'Survey'}</th>
                    <th className="py-3 px-4 text-start font-medium">{isRtl ? 'الفئة' : 'Category'}</th>
                    <th className="py-3 px-4 text-start font-medium">{t.surveys.version}</th>
                    <th className="py-3 px-4 text-start font-medium">{isRtl ? 'الحالة' : 'Status'}</th>
                    <th className="py-3 px-4 text-end font-medium">{isRtl ? 'الاستجابات' : 'Responses'}</th>
                    {isAdmin && (
                      <th className="py-3 px-4 text-end font-medium">{isRtl ? 'إجراءات' : 'Actions'}</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {surveys.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-medium text-slate-900">
                        {isRtl ? s.titleAr : s.titleEn}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">{t.categories[s.category]}</td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums">v{s.currentVersion}</td>
                      <td className="py-3 px-4 text-xs text-slate-700">{s.status}</td>
                      <td className="py-3 px-4 text-end font-mono tabular-nums text-xs">
                        {s.responseCount ?? 0}
                      </td>
                      {isAdmin && (
                        <td className="py-3 px-4 text-end space-x-2 rtl:space-x-reverse whitespace-nowrap">
                          {s.status !== 'published' && (
                            <button
                              onClick={() => changeSurveyStatus(s.id, 'published')}
                              className="text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
                            >
                              {t.admin.publish}
                            </button>
                          )}
                          {s.status === 'published' && (
                            <button
                              onClick={() => changeSurveyStatus(s.id, 'closed')}
                              className="text-xs font-medium text-amber-800 hover:underline cursor-pointer"
                            >
                              {t.admin.close}
                            </button>
                          )}
                          {s.status !== 'archived' && (
                            <button
                              onClick={() => changeSurveyStatus(s.id, 'archived')}
                              className="text-xs font-medium text-slate-500 hover:underline cursor-pointer"
                            >
                              {t.admin.archive}
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Create Dynamic Survey Form */}
          {isAdmin && (
            <form
              onSubmit={createSurvey}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
            >
              <h3 className="text-base font-semibold text-slate-900">{t.admin.newSurvey}</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <input
                  type="text"
                  placeholder={isRtl ? 'العنوان بالعربية *' : 'Arabic Title *'}
                  value={titleAr}
                  onChange={(e) => setTitleAr(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder={isRtl ? 'العنوان بالإنجليزية *' : 'English Title *'}
                  value={titleEn}
                  onChange={(e) => setTitleEn(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder={isRtl ? 'الوصف بالعربية' : 'Arabic Description'}
                  value={descAr}
                  onChange={(e) => setDescAr(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder={isRtl ? 'الوصف بالإنجليزية' : 'English Description'}
                  value={descEn}
                  onChange={(e) => setDescEn(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {isRtl ? 'الفئة المستهدفة' : 'Target Category'}
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SurveyCategory)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="custom">{t.categories.custom}</option>
                  <option value="farmer">{t.categories.farmer}</option>
                  <option value="professional">{t.categories.professional}</option>
                  <option value="household">{t.categories.household}</option>
                </select>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">
                    {isRtl ? 'الأسئلة الديناميكية' : 'Dynamic Questions'}
                  </span>
                  <button
                    type="button"
                    onClick={addQuestion}
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'إضافة سؤال' : 'Add Question'}</span>
                  </button>
                </div>

                {questions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center border-b border-slate-100 pb-3"
                  >
                    <input
                      type="text"
                      value={q.labelAr}
                      onChange={(e) => updateQuestion(idx, { labelAr: e.target.value })}
                      placeholder="السؤال (عربي)"
                      className="md:col-span-4 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={q.labelEn}
                      onChange={(e) => updateQuestion(idx, { labelEn: e.target.value })}
                      placeholder="Question (EN)"
                      className="md:col-span-4 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                    <select
                      value={q.type}
                      onChange={(e) => updateQuestion(idx, { type: e.target.value as QuestionType })}
                      className="md:col-span-2 rounded-lg border border-slate-300 px-2 py-1.5 text-xs bg-white"
                    >
                      <option value="text">Text</option>
                      <option value="textarea">Textarea</option>
                      <option value="number">Number</option>
                      <option value="date">Date</option>
                      <option value="single_choice">Single Choice</option>
                      <option value="multiple_choice">Multiple Choice</option>
                      <option value="dropdown">Dropdown</option>
                      <option value="file_upload">File Upload</option>
                    </select>
                    <label className="md:col-span-1 flex items-center gap-1 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        checked={q.required}
                        onChange={(e) => updateQuestion(idx, { required: e.target.checked })}
                      />
                      <span>{isRtl ? 'إلزامي' : 'Req'}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== idx))}
                      className="md:col-span-1 text-slate-400 hover:text-red-600 justify-self-end cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 bg-emerald-800 hover:bg-emerald-700 text-white text-sm font-medium rounded-lg cursor-pointer"
              >
                {isRtl ? 'حفظ كمسودة استبانة' : 'Save Survey Draft'}
              </button>
            </form>
          )}
        </div>
      )}

      {tab === 'submissions' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="py-3 px-4 text-start font-medium">{isRtl ? 'الرمز المجهّل' : 'Anon Code'}</th>
                  <th className="py-3 px-4 text-start font-medium">{isRtl ? 'الفئة' : 'Category'}</th>
                  <th className="py-3 px-4 text-start font-medium">{isRtl ? 'الولاية' : 'State'}</th>
                  <th className="py-3 px-4 text-start font-medium">{isRtl ? 'المؤشرات' : 'Indicators'}</th>
                  <th className="py-3 px-4 text-start font-medium">{isRtl ? 'الحالة' : 'Status'}</th>
                  <th className="py-3 px-4 text-end font-medium">{isRtl ? 'مراجعة' : 'Review'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {responses.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                      {t.dataMode.emptyTitle}
                    </td>
                  </tr>
                ) : (
                  responses.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/60">
                      <td className="py-3 px-4 font-mono text-xs text-slate-900">
                        {r.participantCode}
                        {r.isDemo && <span className="ms-1.5 text-amber-700 font-semibold">(DEMO)</span>}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">{t.categories[r.category]}</td>
                      <td className="py-3 px-4 text-xs text-slate-700">{r.stateCode}</td>
                      <td className="py-3 px-4 text-xs font-mono text-slate-600">
                        {r.computedIndicatorsJson?.hddsScore !== undefined && `HDDS:${r.computedIndicatorsJson.hddsScore} `}
                        {r.computedIndicatorsJson?.rcsiScore !== undefined && `rCSI:${r.computedIndicatorsJson.rcsiScore} `}
                        {r.computedIndicatorsJson?.fiesRawScore !== undefined && `FIES:${r.computedIndicatorsJson.fiesRawScore} `}
                        {r.computedIndicatorsJson?.yieldPerFeddan !== undefined && `Yld:${r.computedIndicatorsJson.yieldPerFeddan}`}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">{r.status}</td>
                      <td className="py-3 px-4 text-end space-x-2 rtl:space-x-reverse whitespace-nowrap">
                        {['super_admin', 'field_researcher'].includes(user!.role) && (
                          <>
                            <button
                              onClick={() => reviewSubmission(r.id, 'verified')}
                              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>{t.admin.verify}</span>
                            </button>
                            <button
                              onClick={() => reviewSubmission(r.id, 'flagged')}
                              className="inline-flex items-center gap-1 text-xs font-medium text-amber-800 hover:underline cursor-pointer"
                            >
                              <Flag className="w-3.5 h-3.5" />
                              <span>{t.admin.flag}</span>
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'users' && isAdmin && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="py-3 px-4 text-start font-medium">{isRtl ? 'البريد الإلكتروني' : 'Email'}</th>
                  <th className="py-3 px-4 text-start font-medium">{isRtl ? 'الاسم' : 'Name'}</th>
                  <th className="py-3 px-4 text-start font-medium">{t.auth.role}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usersList.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4 text-xs font-mono text-slate-800">{u.email}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{u.displayName ?? '—'}</td>
                    <td className="py-3 px-4">
                      <select
                        value={u.role}
                        onChange={(e) => updateUserRole(u.id, e.target.value as UserRole)}
                        className="rounded-md border border-slate-300 px-2 py-1 text-xs bg-white"
                      >
                        <option value="super_admin">{t.auth.roles.super_admin}</option>
                        <option value="data_analyst">{t.auth.roles.data_analyst}</option>
                        <option value="field_researcher">{t.auth.roles.field_researcher}</option>
                        <option value="participant">{t.auth.roles.participant}</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-start">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="py-3 px-4 text-start font-medium">{isRtl ? 'الإجراء' : 'Action'}</th>
                  <th className="py-3 px-4 text-start font-medium">{isRtl ? 'المنفّذ' : 'Actor'}</th>
                  <th className="py-3 px-4 text-start font-medium">{isRtl ? 'الدور' : 'Role'}</th>
                  <th className="py-3 px-4 text-end font-medium">{isRtl ? 'الوقت' : 'Timestamp'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditList.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-xs text-slate-500">
                      {isRtl ? 'لا توجد سجلات تدقيق بعد' : 'No audit logs yet'}
                    </td>
                  </tr>
                ) : (
                  auditList.map((a) => (
                    <tr key={a.id}>
                      <td className="py-3 px-4 font-mono text-xs text-slate-900">{a.action}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{a.actorEmail ?? 'anonymous'}</td>
                      <td className="py-3 px-4 text-xs text-slate-600">{a.actorRole ?? '—'}</td>
                      <td className="py-3 px-4 text-end font-mono text-xs text-slate-500">
                        {new Date(a.createdAt).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
