import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  FileText,
  FolderUp,
  Handshake,
  Headphones,
  HeartHandshake,
  IdCard,
  Search,
  Send,
  Sprout,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type { Language, SudanState } from '../shared/types.ts';
import {
  PROJECT_SECTORS,
  calculateFarmProductPackage,
  calculateFinancingSummary,
  calculateHouseholdProductPackage,
  getCooperationStatusLabel,
  getCooperationTypeLabel,
  type CooperationType,
} from '../shared/cooperationConfig.ts';
import { authFetch } from '../lib/firebase.ts';

interface CooperationPageProps {
  lang: Language;
  states: SudanState[];
  sectionMode?: 'cooperation' | 'customer_service' | 'community_service';
}

interface PublicSummary {
  total: number;
  productsHousehold: number;
  productsFarm: number;
  financeIndividual: number;
  financeCompany: number;
  customerService?: number;
  communityService?: number;
  programSubmission?: number;
  approvedOrActive: number;
}

export const CooperationPage: React.FC<CooperationPageProps> = ({
  lang,
  states,
  sectionMode = 'cooperation',
}) => {
  const isRtl = lang === 'ar';
  const BackIcon = isRtl ? ArrowRight : ArrowLeft;
  const isStandalone = sectionMode !== 'cooperation';

  const [mode, setMode] = useState<'programs' | 'apply' | 'track'>(
    isStandalone ? 'apply' : 'programs',
  );
  const [coopType, setCoopType] = useState<CooperationType>(
    sectionMode === 'customer_service'
      ? 'customer_service'
      : sectionMode === 'community_service'
        ? 'community_service'
        : 'products_household',
  );
  const [summary, setSummary] = useState<PublicSummary | null>(null);

  // Common form state
  const [applicantName, setApplicantName] = useState('');
  const [applicantEmail, setApplicantEmail] = useState('');
  const [applicantPhone, setApplicantPhone] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [stateCode, setStateCode] = useState('KH');
  const [locality, setLocality] = useState('');
  const [projectSector, setProjectSector] = useState('trade_retail');
  const [projectTitle, setProjectTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [consentGiven, setConsentGiven] = useState(false);

  // Dynamic criteria state
  const [householdSize, setHouseholdSize] = useState(5);
  const [cultivatedAreaFeddan, setCultivatedAreaFeddan] = useState(10);
  const [requestedAmountSdg, setRequestedAmountSdg] = useState(5000000);
  const [partnerContributionSdg, setPartnerContributionSdg] = useState(1500000);
  const [repaymentPeriodMonths, setRepaymentPeriodMonths] = useState(24);
  const [serviceCategory, setServiceCategory] = useState('general_inquiry');
  const [targetBeneficiaries, setTargetBeneficiaries] = useState('');

  const [documents, setDocuments] = useState<
    Array<{ fileName: string; fileType: string; dataUrl: string; documentKind: 'id_proof' | 'commercial_reg' }>
  >([]);
  const [projectFiles, setProjectFiles] = useState<
    Array<{ fileName: string; fileType: string; dataUrl: string; sizeKb: number; documentKind: 'project_plan' }>
  >([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    referenceNumber: string;
    emailStatus: string;
    calculatedTier: Record<string, unknown>;
  } | null>(null);

  // Track state
  const [trackRef, setTrackRef] = useState('');
  const [trackEmail, setTrackEmail] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackResult, setTrackResult] = useState<{
    referenceNumber: string;
    cooperationType: string;
    stateCode: string;
    locality: string;
    projectTitle: string | null;
    status: string;
    adminDecisionReason: string | null;
    updatedAt: string;
  } | null>(null);

  const selectedState = useMemo(
    () => states.find((s) => s.stateCode === stateCode) ?? states[0],
    [states, stateCode],
  );

  const liveHhCalc = useMemo(() => calculateHouseholdProductPackage(householdSize), [householdSize]);
  const liveFarmCalc = useMemo(() => calculateFarmProductPackage(cultivatedAreaFeddan), [cultivatedAreaFeddan]);
  const liveFinanceCalc = useMemo(
    () =>
      calculateFinancingSummary({
        applicantType: coopType === 'finance_company' ? 'company' : 'individual',
        requestedAmountSdg,
        partnerContributionSdg,
        repaymentPeriodMonths,
      }),
    [coopType, requestedAmountSdg, partnerContributionSdg, repaymentPeriodMonths],
  );

  const loadSummary = () => {
    fetch('/api/cooperation/public/summary')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setSummary(d))
      .catch(() => undefined);
  };

  useEffect(() => {
    loadSummary();
  }, []);

  useEffect(() => {
    setReceipt(null);
    setError(null);
    if (sectionMode === 'customer_service') {
      setCoopType('customer_service');
      setServiceCategory('general_inquiry');
      setMode('apply');
    } else if (sectionMode === 'community_service') {
      setCoopType('community_service');
      setServiceCategory('community_initiative');
      setMode('apply');
    } else {
      setCoopType('products_household');
      setMode('programs');
    }
  }, [sectionMode]);

  const openProgram = (type: CooperationType) => {
    setCoopType(type);
    setMode('apply');
    setReceipt(null);
    setError(null);
  };

  const compressImage = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Read failed'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image'));
        img.onload = () => {
          const maxWidth = 1200;
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          if (!ctx) return reject(new Error('Canvas error'));
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        };
        img.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setError(null);
    const remaining = 3 - documents.length;
    if (remaining <= 0) {
      setError(isRtl ? 'الحد الأقصى هو 3 مرفقات.' : 'Maximum of 3 attachments allowed.');
      return;
    }
    try {
      const next: Array<{ fileName: string; fileType: string; dataUrl: string; documentKind: 'id_proof' | 'commercial_reg' }> = [];
      for (const file of files.slice(0, remaining)) {
        if (!file.type.startsWith('image/')) {
          throw new Error(isRtl ? 'يرجى رفع صور فقط (JPG / PNG / WebP).' : 'Please upload images only (JPG / PNG / WebP).');
        }
        const dataUrl = await compressImage(file);
        next.push({
          fileName: file.name,
          fileType: 'image/jpeg',
          dataUrl,
          documentKind: coopType === 'finance_company' ? 'commercial_reg' : 'id_proof',
        });
      }
      setDocuments((prev) => [...prev, ...next]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      e.target.value = '';
    }
  };

  const handleProjectFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setError(null);
    const remaining = 2 - projectFiles.length;
    if (remaining <= 0) {
      setError(isRtl ? 'الحد الأقصى هو ملفان لتصور المشروع.' : 'Maximum of 2 project proposal files allowed.');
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
        const extOk = allowedExt.some((ext) => lower.endsWith(ext));
        if (!extOk && !allowedMime.includes(file.type)) {
          throw new Error(
            isRtl
              ? 'يرجى رفع ملفات PDF أو Word (.pdf, .doc, .docx) فقط.'
              : 'Please upload PDF or Word (.pdf, .doc, .docx) files only.',
          );
        }
        if (file.size > 4 * 1024 * 1024) {
          throw new Error(
            isRtl
              ? 'حجم الملف الواحد يجب ألا يتجاوز 4 ميجابايت.'
              : 'Each file must be 4 MB or smaller.',
          );
        }
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = () => reject(new Error('Failed to read file'));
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
      setProjectFiles((prev) => [...prev, ...next]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File upload failed');
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!applicantName.trim() || !applicantEmail.trim() || !locality.trim()) {
      setError(isRtl ? 'الاسم والبريد الإلكتروني والمحلية مطلوبة.' : 'Name, email, and locality are required.');
      return;
    }
    if (coopType === 'finance_company' && !organizationName.trim()) {
      setError(isRtl ? 'يرجى إدخال اسم الشركة أو المؤسسة.' : 'Company/organization name is required.');
      return;
    }
    if (!consentGiven) {
      setError(isRtl ? 'يرجى الموافقة على الشروط والخصوصية قبل الإرسال.' : 'Please accept the consent checkbox.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await authFetch('/api/cooperation/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cooperationType: coopType,
          applicantName,
          applicantEmail,
          applicantPhone,
          organizationName: coopType === 'finance_company' ? organizationName : undefined,
          stateCode,
          locality,
          projectSector: coopType.startsWith('finance_') ? projectSector : coopType,
          projectTitle:
            coopType.startsWith('finance_') ||
            coopType === 'customer_service' ||
            coopType === 'community_service' ||
            coopType === 'program_submission'
              ? projectTitle
              : undefined,
          householdSize,
          cultivatedAreaFeddan,
          requestedAmountSdg,
          partnerContributionSdg,
          repaymentPeriodMonths,
          consentGiven: true,
          language: lang,
          payload: {
            notes,
            serviceCategory,
            targetBeneficiaries,
          },
          documents: [...documents, ...projectFiles],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Submission failed');
      setDocuments([]);
      setProjectFiles([]);
      setReceipt({
        referenceNumber: data.referenceNumber,
        emailStatus: data.emailStatus,
        calculatedTier: data.calculatedTier ?? {},
      });
      loadSummary();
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
    <div className="space-y-8 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            {sectionMode === 'customer_service' ? (
              <Headphones className="w-6 h-6 text-emerald-800" />
            ) : sectionMode === 'community_service' ? (
              <HeartHandshake className="w-6 h-6 text-emerald-800" />
            ) : (
              <Handshake className="w-6 h-6 text-emerald-800" />
            )}
            <span>
              {sectionMode === 'customer_service'
                ? isRtl
                  ? 'خدمات العملاء'
                  : 'Customer Services'
                : sectionMode === 'community_service'
                  ? isRtl
                    ? 'الخدمات المجتمعية'
                    : 'Community Services'
                  : isRtl
                    ? 'نظام التعاون للمنتجات وتمويل المشاريع'
                    : 'Cooperation: Products & Project Financing'}
            </span>
          </h2>
          <p className="text-xs text-slate-500">
            {sectionMode === 'customer_service'
              ? isRtl
                ? 'تقديم الاستفسارات والشكاوى وطلبات الدعم الفني ومتابعة المعاملات مع دعم إرفاق ملفات Word أو PDF'
                : 'Submit inquiries, complaints, technical support requests, and follow-ups with Word or PDF attachments'
              : sectionMode === 'community_service'
                ? isRtl
                  ? 'تقديم المبادرات المجتمعية والتطوع وحملات التوعية والتدريب المحلي مع دعم رفع ملفات Word أو PDF'
                  : 'Submit community initiatives, volunteering, awareness campaigns, and local training with Word or PDF files'
                : isRtl
                  ? 'المنتجات التعاونية حسب حجم الأسرة أو المساحة المزروعة · وتمويل عام للمشاريع (أفراد وشركات) · وتقديم البرامج'
                  : 'Products tiered by household size or cultivated area · General project financing (individuals & companies) · Program submissions'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start sm:self-auto">
          <button
            onClick={() => setMode(isStandalone ? 'apply' : 'programs')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              mode !== 'track' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {isStandalone
              ? isRtl
                ? 'تقديم طلب'
                : 'Submit Request'
              : isRtl
                ? 'البرامج والتقديم'
                : 'Programs & Apply'}
          </button>
          <button
            onClick={() => setMode('track')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              mode === 'track' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {isRtl ? 'تتبع الطلب' : 'Track Request'}
          </button>
        </div>
      </div>

      {/* KPI Strip (Cooperation overview only) */}
      {!isStandalone && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            { l: isRtl ? 'إجمالي الطلبات' : 'Total Requests', v: summary?.total ?? 0 },
            { l: isRtl ? 'منتجات الأسر' : 'Household Products', v: summary?.productsHousehold ?? 0 },
            { l: isRtl ? 'منتجات المزارع' : 'Farm Products', v: summary?.productsFarm ?? 0 },
          { l: isRtl ? 'تمويل أفراد' : 'Individual Finance', v: summary?.financeIndividual ?? 0 },
          { l: isRtl ? 'تمويل شركات' : 'Company Finance', v: summary?.financeCompany ?? 0 },
        ].map((k) => (
          <div key={k.l} className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-[11px] text-slate-500">{k.l}</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">{k.v}</p>
          </div>
        ))}
        </div>
      )}

      {!isStandalone && mode === 'programs' && (
        <div className="space-y-8">
          {/* Section 1: Products Cooperation */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-800">
              {isRtl ? 'أولاً: التعاون للمنتجات (حسب حجم الأسرة والمساحة المزروعة)' : '1. Products Cooperation (by Household Size & Cultivated Area)'}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5">
                <div className="space-y-2">
                  <Users className="w-7 h-7 text-emerald-800" />
                  <h4 className="text-lg font-bold text-slate-900">
                    {isRtl ? 'منتجات حسب حجم الأسرة' : 'Household Products Package'}
                  </h4>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {isRtl
                      ? 'تحديد فئة التعاون والحصة الشهرية الإرشادية للمنتجات تلقائياً بناءً على عدد أفراد الأسرة (صغيرة / متوسطة / كبيرة / ممتدة).'
                      : 'Automatic indicative cooperation tier based on household size (small / medium / large / extended).'}
                  </p>
                </div>
                <button
                  onClick={() => openProgram('products_household')}
                  className="w-full py-2.5 px-4 bg-emerald-800 hover:bg-emerald-700 text-white text-sm font-medium rounded-lg cursor-pointer"
                >
                  {isRtl ? 'التقديم لحزمة الأسرة' : 'Apply — Household Tier'}
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5">
                <div className="space-y-2">
                  <Sprout className="w-7 h-7 text-emerald-800" />
                  <h4 className="text-lg font-bold text-slate-900">
                    {isRtl ? 'منتجات حسب المساحة المزروعة' : 'Farm-Area Products Package'}
                  </h4>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {isRtl
                      ? 'تحديد فئة التعاون الإنتاجي والباقة المرجعية للمنتجات بناءً على المساحة المزروعة بالفدان (أقل من 5، 5–20، 21–50، أكثر من 50 فدان).'
                      : 'Automatic cooperation tier calculated by cultivated area in feddans (<5, 5–20, 21–50, >50 feddans).'}
                  </p>
                </div>
                <button
                  onClick={() => openProgram('products_farm')}
                  className="w-full py-2.5 px-4 bg-emerald-800 hover:bg-emerald-700 text-white text-sm font-medium rounded-lg cursor-pointer"
                >
                  {isRtl ? 'التقديم لحزمة المساحة المزروعة' : 'Apply — Farm Area Tier'}
                </button>
              </div>
            </div>
          </div>

          {/* Section 2: General Project Financing (NOT limited to food) */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-800">
              {isRtl ? 'ثانياً: تمويل المشاريع عموماً (أفراد وشركات — جميع القطاعات)' : '2. General Project Financing (Individuals & Companies — All Sectors)'}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5">
                <div className="space-y-2">
                  <Briefcase className="w-7 h-7 text-slate-900" />
                  <h4 className="text-lg font-bold text-slate-900">
                    {isRtl ? 'تمويل مشاريع — أفراد' : 'Project Financing — Individuals'}
                  </h4>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {isRtl
                      ? 'مخصص لرواد الأعمال وأصحاب المشاريع الفردية في أي قطاع (تجارة، خدمات، صناعة خفيفة، ورش، طاقة شمسية، تقنية، تعليم، صحة، أو غيرها).'
                      : 'For individual entrepreneurs across any sector (trade, services, light manufacturing, workshops, solar, tech, education, healthcare, etc.).'}
                  </p>
                </div>
                <button
                  onClick={() => openProgram('finance_individual')}
                  className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg cursor-pointer"
                >
                  {isRtl ? 'طلب تمويل فردي' : 'Apply — Individual Financing'}
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5">
                <div className="space-y-2">
                  <Building2 className="w-7 h-7 text-slate-900" />
                  <h4 className="text-lg font-bold text-slate-900">
                    {isRtl ? 'تمويل مشاريع — شركات ومؤسسات' : 'Project Financing — Companies'}
                  </h4>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {isRtl
                      ? 'للشركات والمؤسسات والجمعيات التعاونية لتمويل التوسع أو رأس المال العامل أو المشاريع الإنتاجية والخدمية في كافة القطاعات غير المقصورة على الغذاء.'
                      : 'For registered companies, institutions, and cooperatives seeking expansion, working capital, or project financing across any sector.'}
                  </p>
                </div>
                <button
                  onClick={() => openProgram('finance_company')}
                  className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg cursor-pointer"
                >
                  {isRtl ? 'طلب تمويل شركات' : 'Apply — Company Financing'}
                </button>
              </div>
            </div>
          </div>

          {/* Section 3: Program Submissions (Word / PDF) */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-800">
              {isRtl
                ? 'ثالثاً: تقديم البرامج والمقترحات (Word / PDF)'
                : '3. Program Submissions (Word / PDF)'}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-5">
                <div className="space-y-2">
                  <FolderUp className="w-7 h-7 text-slate-900" />
                  <h4 className="text-base font-bold text-slate-900">
                    {isRtl ? 'تقديم البرامج (Word / PDF)' : 'Program Submissions (Word / PDF)'}
                  </h4>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {isRtl
                      ? 'رفع مقترحات وخطط البرامج الكاملة بصيغة Word (.doc/.docx) أو PDF لمراجعتها واعتمادها من الإدارة.'
                      : 'Upload full program proposals in Word (.doc/.docx) or PDF format for administrative review and approval.'}
                  </p>
                </div>
                <button
                  onClick={() => {
                    setServiceCategory('program_proposal');
                    openProgram('program_submission');
                  }}
                  className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg cursor-pointer"
                >
                  {isRtl ? 'رفع برنامج جديد' : 'Submit a Program'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {mode === 'track' && (
        <div className="max-w-xl mx-auto space-y-5">
          <form onSubmit={handleTrack} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              {isRtl ? 'تتبع حالة طلب التعاون أو التمويل' : 'Track Cooperation / Financing Request'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="SFSO-CFI-2026-XXXXXX"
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
              <p className="text-xs text-slate-600">
                {getCooperationTypeLabel(trackResult.cooperationType, lang)} · {trackResult.stateCode} / {trackResult.locality}
              </p>
              {trackResult.projectTitle && (
                <p className="text-xs font-medium text-slate-800">{trackResult.projectTitle}</p>
              )}
              {trackResult.adminDecisionReason && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                  {isRtl ? 'ملاحظة الإدارة: ' : 'Admin Note: '}
                  {trackResult.adminDecisionReason}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {mode === 'apply' && (
        <div className="max-w-3xl mx-auto space-y-5">
          {!isStandalone && (
            <button
              onClick={() => setMode('programs')}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <BackIcon className="w-4 h-4" />
              <span>{isRtl ? 'العودة للبرامج' : 'Back to Programs'}</span>
            </button>
          )}

          {receipt ? (
            <div className="bg-white border border-emerald-200 rounded-xl p-8 text-center space-y-4">
              <CheckCircle2 className="w-10 h-10 text-emerald-700 mx-auto" />
              <h3 className="text-lg font-bold text-slate-900">
                {isRtl ? 'تم استلام طلب التعاون/التمويل بنجاح' : 'Request Submitted Successfully'}
              </h3>
              <p className="font-mono text-2xl font-bold text-emerald-800">{receipt.referenceNumber}</p>
              <p className="text-xs text-slate-500">
                {receipt.emailStatus === 'sent'
                  ? isRtl
                    ? 'تم إرسال رسالة تأكيد لبريدك الإلكتروني.'
                    : 'A confirmation email was sent.'
                  : isRtl
                    ? 'تم حفظ إشعار البريد في السجل (مطلوب إعداد RESEND_API_KEY و EMAIL_FROM للإرسال الفعلي).'
                    : 'Email notification logged (configure RESEND_API_KEY & EMAIL_FROM to send live).'}
              </p>
              <button
                onClick={() => {
                  setTrackRef(receipt.referenceNumber);
                  setTrackEmail(applicantEmail);
                  setMode('track');
                }}
                className="px-5 py-2.5 bg-slate-900 text-white text-xs font-medium rounded-lg cursor-pointer"
              >
                {isRtl ? 'تتبع حالة الطلب' : 'Track Request'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h3 className="text-lg font-bold text-slate-900">{getCooperationTypeLabel(coopType, lang)}</h3>

                {/* Basic Contact */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700">{isRtl ? 'الاسم الكامل / اسم المفوض *' : 'Full Name / Representative *'}</label>
                    <input type="text" required value={applicantName} onChange={(e) => setApplicantName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  {coopType === 'finance_company' && (
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">{isRtl ? 'اسم الشركة / المؤسسة *' : 'Company / Organization Name *'}</label>
                      <input type="text" required value={organizationName} onChange={(e) => setOrganizationName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    </div>
                  )}
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700">{isRtl ? 'البريد الإلكتروني *' : 'Email Address *'}</label>
                    <input type="email" required value={applicantEmail} onChange={(e) => setApplicantEmail(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700">{isRtl ? 'رقم الهاتف' : 'Phone Number'}</label>
                    <input type="text" value={applicantPhone} onChange={(e) => setApplicantPhone(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700">{isRtl ? 'الولاية *' : 'State *'}</label>
                    <select value={stateCode} onChange={(e) => { setStateCode(e.target.value); setLocality(''); }} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                      {states.map((s) => (
                        <option key={s.stateCode} value={s.stateCode}>{isRtl ? s.nameAr : s.nameEn}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700">{isRtl ? 'المحلية *' : 'Locality *'}</label>
                    <select required value={locality} onChange={(e) => setLocality(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                      <option value="">{isRtl ? 'اختر...' : 'Select...'}</option>
                      {(selectedState?.localities ?? []).map((loc) => (
                        <option key={loc.code} value={loc.nameEn}>{isRtl ? loc.nameAr : loc.nameEn}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Dynamic Calculator Section */}
              {coopType === 'products_household' && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-800">{isRtl ? 'حجم الأسرة (عدد الأفراد) *' : 'Household Size (members) *'}</label>
                    <input type="number" min={1} max={40} value={householdSize} onChange={(e) => setHouseholdSize(Number(e.target.value))} className="w-full sm:w-48 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono" />
                  </div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 space-y-1">
                    <p className="text-xs font-bold text-emerald-950">{isRtl ? liveHhCalc.tierAr : liveHhCalc.tierEn}</p>
                    <p className="text-sm font-mono font-bold text-emerald-800">
                      {isRtl ? `الحصة الإرشادية: ${liveHhCalc.monthlyUnits} وحدة / شهر` : `Indicative Tier: ${liveHhCalc.monthlyUnits} unit(s) / month`}
                    </p>
                    <p className="text-[11px] text-emerald-900/80">{isRtl ? liveHhCalc.indicativeBasketNoteAr : liveHhCalc.indicativeBasketNoteEn}</p>
                  </div>
                </div>
              )}

              {coopType === 'products_farm' && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-800">{isRtl ? 'المساحة المزروعة (فدان) *' : 'Cultivated Area (Feddans) *'}</label>
                    <input type="number" min={0.5} step="any" value={cultivatedAreaFeddan} onChange={(e) => setCultivatedAreaFeddan(Number(e.target.value))} className="w-full sm:w-48 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono" />
                  </div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 space-y-1">
                    <p className="text-xs font-bold text-emerald-950">{isRtl ? liveFarmCalc.tierAr : liveFarmCalc.tierEn}</p>
                    <p className="text-sm font-mono font-bold text-emerald-800">
                      {isRtl ? `حزمة التعاون الإرشادية: ${liveFarmCalc.cooperationUnits} وحدة` : `Indicative Package: ${liveFarmCalc.cooperationUnits} unit(s)`}
                    </p>
                    <p className="text-[11px] text-emerald-900/80">{isRtl ? liveFarmCalc.noteAr : liveFarmCalc.noteEn}</p>
                  </div>
                </div>
              )}

              {coopType.startsWith('finance_') && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">{isRtl ? 'قطاع المشروع (غير مقتصر على الغذاء) *' : 'Project Sector (All Sectors) *'}</label>
                      <select value={projectSector} onChange={(e) => setProjectSector(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                        {PROJECT_SECTORS.map((sec) => (
                          <option key={sec.value} value={sec.value}>{isRtl ? sec.ar : sec.en}</option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">{isRtl ? 'اسم / فكرة المشروع *' : 'Project Title / Idea *'}</label>
                      <input type="text" required value={projectTitle} onChange={(e) => setProjectTitle(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">{isRtl ? 'التمويل المطلوب (ج.س) *' : 'Requested Financing (SDG) *'}</label>
                      <input type="number" min={0} step="any" required value={requestedAmountSdg} onChange={(e) => setRequestedAmountSdg(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono" />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">{isRtl ? 'المساهمة الذاتية (ج.س)' : 'Applicant Contribution (SDG)'}</label>
                      <input type="number" min={0} step="any" value={partnerContributionSdg} onChange={(e) => setPartnerContributionSdg(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono" />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">{isRtl ? 'فترة السداد المقترحة (شهور)' : 'Proposed Repayment (Months)'}</label>
                      <input type="number" min={3} max={120} value={repaymentPeriodMonths} onChange={(e) => setRepaymentPeriodMonths(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono" />
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <p className="text-[10px] text-slate-500">{isRtl ? 'إجمالي الميزانية' : 'Total Budget'}</p>
                      <p className="font-mono font-bold text-slate-900">{liveFinanceCalc.totalProjectBudgetSdg.toLocaleString()}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">{isRtl ? 'نسبة التمويل' : 'Financing %'}</p>
                      <p className="font-mono font-bold text-emerald-800">{liveFinanceCalc.requestedSharePct}%</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">{isRtl ? 'مساهمة العميل' : 'Self Share %'}</p>
                      <p className="font-mono font-bold text-slate-800">{liveFinanceCalc.applicantSharePct}%</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">{isRtl ? 'قسط أصل شهري تقديري' : 'Indicative Monthly Principal'}</p>
                      <p className="font-mono font-bold text-slate-900">{liveFinanceCalc.indicativeMonthlyPrincipalSdg.toLocaleString()}</p>
                    </div>
                    <p className="col-span-full text-[11px] text-slate-500">{isRtl ? liveFinanceCalc.noteAr : liveFinanceCalc.noteEn}</p>
                  </div>

                  {/* Project Concept / Proposal Upload (PDF / Word) */}
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-emerald-800" />
                      <span>
                        {isRtl
                          ? 'رفع تصور / دراسة المشروع (PDF أو Word — حتى ملفين، 4MB كحد أقصى لكل ملف)'
                          : 'Upload Project Proposal / Concept Note (PDF or Word — up to 2 files, max 4MB each)'}
                      </span>
                    </p>
                    <label className="flex items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-lg p-4 text-xs text-slate-600 hover:border-emerald-700 hover:bg-emerald-50/30 transition-colors cursor-pointer">
                      <Upload className="w-4 h-4" />
                      <span>
                        {isRtl
                          ? `اختر ملف PDF أو Word (.pdf, .doc, .docx) — (${projectFiles.length}/2)`
                          : `Select PDF or Word file (.pdf, .doc, .docx) — (${projectFiles.length}/2)`}
                      </span>
                      <input
                        type="file"
                        accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        multiple
                        onChange={handleProjectFileChange}
                        className="hidden"
                      />
                    </label>
                    {projectFiles.length > 0 && (
                      <div className="space-y-2">
                        {projectFiles.map((f, idx) => (
                          <div key={idx} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText className="w-4 h-4 text-emerald-800 shrink-0" />
                              <span className="truncate font-medium text-slate-800">{f.fileName}</span>
                              <span className="text-[10px] font-mono text-slate-500 shrink-0">({f.sizeKb} KB)</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setProjectFiles((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1 text-slate-500 hover:text-red-700 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {(coopType === 'customer_service' ||
                coopType === 'community_service' ||
                coopType === 'program_submission') && (
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">
                        {isRtl ? 'عنوان الطلب / البرنامج *' : 'Request / Program Title *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={projectTitle}
                        onChange={(e) => setProjectTitle(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">
                        {isRtl ? 'التصنيف *' : 'Category *'}
                      </label>
                      <select
                        value={serviceCategory}
                        onChange={(e) => setServiceCategory(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                      >
                        {coopType === 'customer_service' && (
                          <>
                            <option value="general_inquiry">{isRtl ? 'استفسار عام' : 'General Inquiry'}</option>
                            <option value="complaint">{isRtl ? 'شكوى أو ملاحظة' : 'Complaint / Feedback'}</option>
                            <option value="technical_support">{isRtl ? 'دعم فني للمنصة' : 'Technical Support'}</option>
                            <option value="partnership_followup">{isRtl ? 'متابعة معاملة / شراكة' : 'Application / Partnership Follow-up'}</option>
                          </>
                        )}
                        {coopType === 'community_service' && (
                          <>
                            <option value="community_initiative">{isRtl ? 'مبادرة مجتمعية' : 'Community Initiative'}</option>
                            <option value="volunteering">{isRtl ? 'تطوع ومشاركة' : 'Volunteering'}</option>
                            <option value="awareness_campaign">{isRtl ? 'حملة توعية وإرشاد' : 'Awareness Campaign'}</option>
                            <option value="training_workshop">{isRtl ? 'تدريب وورش عمل' : 'Training & Workshops'}</option>
                          </>
                        )}
                        {coopType === 'program_submission' && (
                          <>
                            <option value="program_proposal">{isRtl ? 'مقترح برنامج متكامل' : 'Full Program Proposal'}</option>
                            <option value="social_program">{isRtl ? 'برنامج اجتماعي / مجتمعي' : 'Social / Community Program'}</option>
                            <option value="capacity_building">{isRtl ? 'برنامج بناء قدرات' : 'Capacity Building Program'}</option>
                            <option value="funding_program">{isRtl ? 'برنامج تمويل / تعاون' : 'Funding / Cooperation Program'}</option>
                          </>
                        )}
                      </select>
                    </div>
                  </div>

                  {coopType !== 'customer_service' && (
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">
                        {isRtl ? 'الفئة المستهدفة / عدد المستفيدين المتوقع' : 'Target Group / Expected Beneficiaries'}
                      </label>
                      <input
                        type="text"
                        value={targetBeneficiaries}
                        onChange={(e) => setTargetBeneficiaries(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  )}

                  {/* Word / PDF Upload */}
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-emerald-800" />
                      <span>
                        {isRtl
                          ? 'رفع ملف البرنامج أو المستندات بصيغة Word أو PDF (حتى ملفين، 4MB كحد أقصى لكل ملف)'
                          : 'Upload Program or Supporting File in Word or PDF (up to 2 files, max 4MB each)'}
                      </span>
                    </p>
                    <label className="flex items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-lg p-4 text-xs text-slate-600 hover:border-emerald-700 hover:bg-emerald-50/30 transition-colors cursor-pointer">
                      <Upload className="w-4 h-4" />
                      <span>
                        {isRtl
                          ? `اختر ملف Word أو PDF (.pdf, .doc, .docx) — (${projectFiles.length}/2)`
                          : `Select Word or PDF (.pdf, .doc, .docx) — (${projectFiles.length}/2)`}
                      </span>
                      <input
                        type="file"
                        accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        multiple
                        onChange={handleProjectFileChange}
                        className="hidden"
                      />
                    </label>
                    {projectFiles.length > 0 && (
                      <div className="space-y-2">
                        {projectFiles.map((f, idx) => (
                          <div key={idx} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText className="w-4 h-4 text-emerald-800 shrink-0" />
                              <span className="truncate font-medium text-slate-800">{f.fileName}</span>
                              <span className="text-[10px] font-mono text-slate-500 shrink-0">({f.sizeKb} KB)</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setProjectFiles((prev) => prev.filter((_, i) => i !== idx))}
                              className="p-1 text-slate-500 hover:text-red-700 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Notes + ID/Registration Upload */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <textarea
                  rows={2}
                  placeholder={isRtl ? 'تفاصيل إضافية عن المشروع أو المنتجات المطلوبة...' : 'Additional project or product details...'}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />

                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <IdCard className="w-4 h-4 text-emerald-800" />
                    <span>
                      {coopType === 'finance_company'
                        ? isRtl
                          ? 'إرفاق صور السجل التجاري / إثبات الهوية للمفوض (اختياري، حتى 3 صور)'
                          : 'Attach Commercial Registration / Representative ID Photos (up to 3)'
                        : isRtl
                          ? 'إرفاق صور إثبات الهوية (اختياري، حتى 3 صور)'
                          : 'Attach ID Proof Photos (up to 3)'}
                    </span>
                  </p>
                  <label className="flex items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-lg p-4 text-xs text-slate-600 hover:border-emerald-700 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    <span>{isRtl ? `اختر الصور (${documents.length}/3)` : `Select images (${documents.length}/3)`}</span>
                    <input type="file" accept="image/*" multiple onChange={handleFileChange} className="hidden" />
                  </label>
                  {documents.length > 0 && (
                    <div className="grid grid-cols-3 gap-2">
                      {documents.map((doc, idx) => (
                        <div key={idx} className="relative rounded border border-slate-200 overflow-hidden">
                          <img src={doc.dataUrl} alt={doc.fileName} className="w-full h-20 object-cover" />
                          <button
                            type="button"
                            onClick={() => setDocuments((prev) => prev.filter((_, i) => i !== idx))}
                            className="absolute top-1 end-1 p-0.5 rounded-full bg-slate-900/80 text-white cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer pt-2">
                  <input type="checkbox" checked={consentGiven} onChange={(e) => setConsentGiven(e.target.checked)} className="mt-0.5 accent-emerald-800" />
                  <span>
                    {isRtl
                      ? 'أوافق على معالجة بيانات هذا الطلب لأغراض دراسة التعاون أو التمويل فقط. أفهم أن التقديم لا يُعد موافقة تلقائية.'
                      : 'I consent to processing this application solely for cooperation or financing evaluation. Submission does not guarantee approval.'}
                  </span>
                </label>
              </div>

              {error && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs">{error}</div>}

              <div className="flex justify-end">
                <button type="submit" disabled={submitting} className="inline-flex items-center gap-2 px-6 py-2.5 bg-emerald-800 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg cursor-pointer">
                  <Send className="w-4 h-4" />
                  <span>{submitting ? '...' : isRtl ? 'إرسال الطلب' : 'Submit Request'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
