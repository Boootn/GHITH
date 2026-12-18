import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Globe, LogOut, Menu, User, X } from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import type {
  Language,
  PublicOverviewPayload,
  SudanState,
  SurveyRecord,
  UserProfile,
} from './shared/types.ts';
import { SUDAN_STATES } from './shared/sudanLocations.ts';
import { getText } from './shared/i18n.ts';
import { PublicHome } from './components/PublicHome.tsx';
import { SurveyRunner } from './components/SurveyRunner.tsx';
import { AnalyticsView } from './components/AnalyticsView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { AdminConsole } from './components/AdminConsole.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { SupportServicesPage } from './components/SupportServicesPage.tsx';
import { CooperationPage } from './components/CooperationPage.tsx';
import { NationalProjectsPage } from './components/NationalProjectsPage.tsx';

type View =
  | 'home'
  | 'surveys'
  | 'support'
  | 'cooperation'
  | 'customer_service'
  | 'community_service'
  | 'national_projects'
  | 'analytics'
  | 'reports'
  | 'admin'
  | 'profile';

export default function App() {
  const [lang, setLang] = useState<Language>('ar');
  const [view, setView] = useState<View>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [includeDemo, setIncludeDemo] = useState(false);
  const [overview, setOverview] = useState<PublicOverviewPayload | null>(null);
  const [surveys, setSurveys] = useState<SurveyRecord[]>([]);
  const [states, setStates] = useState<SudanState[]>(SUDAN_STATES);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [aiReportText, setAiReportText] = useState('');
  const [globalError, setGlobalError] = useState<string | null>(null);

  const t = getText(lang);

  // Sync HTML lang and dir for seamless RTL/LTR switching
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  // Listen to Firebase Auth and sync profile from PostgreSQL
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setAuthReady(true);
        return;
      }
      try {
        const res = await authFetch('/api/me');
        if (res.ok) {
          const data = await res.json();
          setUser(data.user);
        }
      } catch (err) {
        console.error('Failed to sync profile:', err);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  const fetchOverview = useCallback(async (demoFlag: boolean) => {
    setLoadingOverview(true);
    try {
      const res = await fetch(`/api/public/overview?includeDemo=${demoFlag}`);
      if (res.ok) {
        const data = await res.json();
        setOverview(data);
        setGlobalError(null);
      }
    } catch {
      setGlobalError(
        lang === 'ar'
          ? 'تعذّر الاتصال بخادم البيانات.'
          : 'Could not reach the observatory data server.',
      );
    } finally {
      setLoadingOverview(false);
    }
  }, [lang]);

  const fetchSurveys = useCallback(async () => {
    try {
      const includeAll = Boolean(
        user && ['super_admin', 'data_analyst', 'field_researcher'].includes(user.role),
      );
      const res = await authFetch(`/api/surveys?includeAll=${includeAll}`);
      if (res.ok) {
        const data = await res.json();
        setSurveys(data.surveys ?? []);
      }
    } catch (err) {
      console.error('Failed to load surveys:', err);
    }
  }, [user]);

  useEffect(() => {
    fetch('/api/locations')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.states?.length) setStates(data.states);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    fetchOverview(includeDemo);
  }, [includeDemo, fetchOverview]);

  useEffect(() => {
    if (authReady) {
      fetchSurveys();
    }
  }, [authReady, fetchSurveys]);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('Sign in failed:', err);
    }
  };

  const handleSignOut = async () => {
    await logOut();
    setUser(null);
    if (view === 'admin' || view === 'profile') setView('home');
  };

  const handleNavigate = (next: View) => {
    setView(next);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const refreshAll = () => {
    fetchOverview(includeDemo);
    fetchSurveys();
  };

  const navItems: Array<{ key: View; label: string }> = [
    { key: 'home', label: t.nav.home },
    { key: 'surveys', label: t.nav.surveys },
    { key: 'support', label: t.nav.support },
    { key: 'cooperation', label: t.nav.cooperation },
    { key: 'customer_service', label: t.nav.customerService },
    { key: 'community_service', label: t.nav.communityService },
    { key: 'analytics', label: t.nav.analytics },
    { key: 'reports', label: t.nav.reports },
    { key: 'admin', label: t.nav.admin },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Zone 1: Single-line Brand wordmark */}
          <button
            onClick={() => handleNavigate('home')}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.brandShort}
          </button>

          {/* Zone 2: concise single-line nav links */}
          <nav className="hidden lg:flex items-center gap-4 text-xs font-medium text-slate-600">
            {navItems.map((item) => (
              <button
                key={item.key}
                onClick={() => handleNavigate(item.key)}
                className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 ${
                  view === item.key
                    ? 'text-emerald-900 border-b-2 border-emerald-800'
                    : 'hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Language + Primary Auth Action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => setLang((prev) => (prev === 'ar' ? 'en' : 'ar'))}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Switch language"
            >
              <Globe className="w-4 h-4" />
              <span>{lang === 'ar' ? 'EN' : 'عربي'}</span>
            </button>

            {user ? (
              <div className="hidden sm:flex items-center gap-2">
                <button
                  onClick={() => handleNavigate('profile')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <User className="w-3.5 h-3.5" />
                  <span className="max-w-[110px] truncate">{user.displayName ?? user.email}</span>
                </button>
                <button
                  onClick={handleSignOut}
                  className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                  aria-label={t.auth.signOut}
                  title={t.auth.signOut}
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                onClick={handleSignIn}
                className="hidden sm:inline-flex px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.auth.signIn}
              </button>
            )}

            <button
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden p-1.5 text-slate-700 hover:text-slate-900 cursor-pointer"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-2">
            {navItems.map((item) => (
              <button
                key={item.key}
                onClick={() => handleNavigate(item.key)}
                className={`block w-full text-start py-2 text-sm font-medium ${
                  view === item.key ? 'text-emerald-800' : 'text-slate-700'
                }`}
              >
                {item.label}
              </button>
            ))}
            <div className="pt-2 border-t border-slate-100 flex items-center gap-3">
              {user ? (
                <>
                  <button
                    onClick={() => handleNavigate('profile')}
                    className="text-xs font-medium text-slate-800"
                  >
                    {t.auth.profile}
                  </button>
                  <button
                    onClick={handleSignOut}
                    className="text-xs font-medium text-red-700"
                  >
                    {t.auth.signOut}
                  </button>
                </>
              ) : (
                <button
                  onClick={handleSignIn}
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg"
                >
                  {t.auth.signIn}
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        {globalError && (
          <div className="mb-4 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">
            {globalError}
          </div>
        )}

        {view === 'home' && (
          <PublicHome
            lang={lang}
            overview={overview}
            loading={loadingOverview}
            includeDemo={includeDemo}
            onToggleDemo={() => setIncludeDemo((v) => !v)}
            onNavigate={(next) => handleNavigate(next)}
          />
        )}

        {view === 'surveys' && (
          <SurveyRunner
            lang={lang}
            surveys={surveys.filter((s) => s.status === 'published')}
            states={states}
            onSubmitted={refreshAll}
          />
        )}

        {view === 'support' && <SupportServicesPage lang={lang} states={states} />}

        {view === 'cooperation' && (
          <CooperationPage lang={lang} states={states} sectionMode="cooperation" />
        )}

        {view === 'customer_service' && (
          <CooperationPage lang={lang} states={states} sectionMode="customer_service" />
        )}

        {view === 'community_service' && (
          <CooperationPage lang={lang} states={states} sectionMode="community_service" />
        )}

        {view === 'national_projects' && (
          <NationalProjectsPage lang={lang} states={states} />
        )}

        {view === 'analytics' && (
          <AnalyticsView
            lang={lang}
            overview={overview}
            includeDemo={includeDemo}
            onToggleDemo={() => setIncludeDemo((v) => !v)}
            user={user}
            onAiReportReady={setAiReportText}
          />
        )}

        {view === 'reports' && (
          <ReportsView
            lang={lang}
            overview={overview}
            includeDemo={includeDemo}
            onToggleDemo={() => setIncludeDemo((v) => !v)}
            user={user}
            aiReportText={aiReportText}
          />
        )}

        {view === 'admin' && (
          <AdminConsole
            lang={lang}
            user={user}
            surveys={surveys}
            includeDemo={includeDemo}
            onRefreshAll={refreshAll}
          />
        )}

        {view === 'profile' && user && <ProfileView lang={lang} user={user} />}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>{t.footer.text}</span>
          <span>© 2026 SFSO</span>
        </div>
      </footer>
    </div>
  );
}
