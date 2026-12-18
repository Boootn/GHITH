import express from 'express';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import { desc, eq, and } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  auditLogs,
  consentRecords,
  locations,
  publishedIndicators,
  surveyResponses,
  surveys,
  surveyVersions,
  users,
} from './src/db/schema.ts';
import { optionalAuth, requireAuth, requireRole, type AuthRequest } from './src/middleware/auth.ts';
import { SUDAN_STATES, getStateByCode } from './src/shared/sudanLocations.ts';
import { INITIAL_SURVEYS } from './src/shared/initialSurveys.ts';
import { DEMO_RESPONSES } from './src/shared/demoSeed.ts';
import { computeSurveyIndicators, generateParticipantCode } from './src/shared/scoring.ts';
import { runGeminiObservatoryAnalysis, type AiAnalysisMode } from './src/lib/gemini.ts';
import { supportRouter } from './src/routes/supportRoutes.ts';
import { cooperationRouter } from './src/routes/cooperationRoutes.ts';
import type {
  ComputedIndicators,
  SurveyCategory,
  SurveySchemaDefinition,
  SurveyStatus,
  UserRole,
} from './src/shared/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use('/api/support', supportRouter);
app.use('/api/cooperation', cooperationRouter);

let bootstrapPromise: Promise<void> | null = null;

async function ensureReferenceDataSeeded(): Promise<void> {
  if (bootstrapPromise) return bootstrapPromise;
  bootstrapPromise = (async () => {
    try {
      // Seed all 18 Sudan states & localities if absent
      const existingLocs = await db.select({ id: locations.id }).from(locations).limit(1);
      if (existingLocs.length === 0) {
        for (const st of SUDAN_STATES) {
          await db
            .insert(locations)
            .values({
              stateCode: st.stateCode,
              nameAr: st.nameAr,
              nameEn: st.nameEn,
              regionAr: st.regionAr,
              regionEn: st.regionEn,
              localitiesJson: st.localities,
            })
            .onConflictDoNothing();
        }
      }

      // Seed the 3 initial versioned surveys if absent
      for (const sDef of INITIAL_SURVEYS) {
        const existingSurvey = await db
          .select()
          .from(surveys)
          .where(eq(surveys.slug, sDef.slug))
          .limit(1);

        if (existingSurvey.length === 0) {
          const [inserted] = await db
            .insert(surveys)
            .values({
              slug: sDef.slug,
              category: sDef.category,
              titleAr: sDef.titleAr,
              titleEn: sDef.titleEn,
              descriptionAr: sDef.descriptionAr,
              descriptionEn: sDef.descriptionEn,
              status: 'published',
              currentVersion: 1,
            })
            .returning();

          await db.insert(surveyVersions).values({
            surveyId: inserted.id,
            versionNumber: 1,
            schemaJson: sDef.schema,
            changelog: 'Initial approved version',
            publishedAt: new Date(),
          });
        } else if (
          sDef.slug === 'farmer_production' ||
          sDef.slug === 'agricultural_professionals' ||
          sDef.slug === 'household_food_security'
        ) {
          const existingRow = existingSurvey[0];
          const latestVerRows = await db
            .select()
            .from(surveyVersions)
            .where(
              and(
                eq(surveyVersions.surveyId, existingRow.id),
                eq(surveyVersions.versionNumber, existingRow.currentVersion),
              ),
            )
            .limit(1);
          const latestSchema = (latestVerRows[0]?.schemaJson ?? { sections: [] }) as SurveySchemaDefinition;
          const markerId =
            sDef.slug === 'farmer_production'
              ? 'follow_up'
              : sDef.slug === 'agricultural_professionals'
                ? 'action_plan_recommendations'
                : 'hh_stability_future';
          const alreadyUpdated = latestSchema.sections.some((sec) => sec.id === markerId);
          if (!alreadyUpdated) {
            const nextVer = existingRow.currentVersion + 1;
            await db
              .update(surveys)
              .set({
                titleAr: sDef.titleAr,
                titleEn: sDef.titleEn,
                descriptionAr: sDef.descriptionAr,
                descriptionEn: sDef.descriptionEn,
                currentVersion: nextVer,
                updatedAt: new Date(),
              })
              .where(eq(surveys.id, existingRow.id));

            await db.insert(surveyVersions).values({
              surveyId: existingRow.id,
              versionNumber: nextVer,
              schemaJson: sDef.schema,
              changelog:
                sDef.slug === 'farmer_production'
                  ? 'Added 6-section farmer field survey form (استمارة ميدانية للمزارعين)'
                  : sDef.slug === 'agricultural_professionals'
                    ? 'Added 14-section comprehensive engineer field survey form (استمارة ميدانية شاملة لمهندس/مشرف المشروع الزراعي)'
                    : 'Added 6-section, 30-question household food security survey (استمارة قياس الأمن الغذائي لدى الأسر السودانية)',
              publishedAt: new Date(),
            });
          }
        }
      }
    } catch (error) {
      // Allow retry on a future request if DB wasn't ready
      bootstrapPromise = null;
      console.error('Reference data bootstrap error:', error);
      throw error;
    }
  })();
  return bootstrapPromise;
}

async function logAudit(
  req: AuthRequest,
  action: string,
  entityType: string,
  entityId: string | number | null,
  details: Record<string, unknown> = {},
) {
  try {
    await db.insert(auditLogs).values({
      actorUid: req.appUser?.uid ?? null,
      actorEmail: req.appUser?.email ?? null,
      actorRole: req.appUser?.role ?? 'anonymous',
      action,
      entityType,
      entityId: entityId !== null ? String(entityId) : null,
      detailsJson: details,
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/locations', async (_req, res) => {
  try {
    await ensureReferenceDataSeeded();
    const rows = await db.select().from(locations);
    if (rows.length === 0) {
      res.json({ states: SUDAN_STATES });
      return;
    }
    res.json({
      states: rows.map((r) => ({
        stateCode: r.stateCode,
        nameAr: r.nameAr,
        nameEn: r.nameEn,
        regionAr: r.regionAr,
        regionEn: r.regionEn,
        localities: r.localitiesJson,
      })),
    });
  } catch (error) {
    console.error('Failed to load locations:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  res.json({ user: req.appUser });
});

app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.appUser!.uid;
    const { displayName, preferredLang, stateCode, organization } = req.body ?? {};
    const updated = await db
      .update(users)
      .set({
        displayName: typeof displayName === 'string' ? displayName.trim().slice(0, 120) : req.appUser!.displayName,
        preferredLang: preferredLang === 'en' ? 'en' : 'ar',
        stateCode: typeof stateCode === 'string' && stateCode ? stateCode : req.appUser!.stateCode,
        organization: typeof organization === 'string' ? organization.trim().slice(0, 160) : req.appUser!.organization,
        updatedAt: new Date(),
      })
      .where(eq(users.uid, uid))
      .returning();

    res.json({ user: updated[0] });
  } catch (error) {
    console.error('Failed to update profile:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

// Public aggregated & anonymized overview (NO personal emails, UIDs, or individual household records)
app.get('/api/public/overview', async (req, res) => {
  try {
    await ensureReferenceDataSeeded();
    const includeDemo = req.query.includeDemo === 'true';

    const allSurveys = await db.select().from(surveys);
    const publishedSurveysCount = allSurveys.filter((s) => s.status === 'published').length;

    const allResponses = await db
      .select({
        id: surveyResponses.id,
        category: surveyResponses.category,
        stateCode: surveyResponses.stateCode,
        status: surveyResponses.status,
        isDemo: surveyResponses.isDemo,
        answersJson: surveyResponses.answersJson,
        computedIndicatorsJson: surveyResponses.computedIndicatorsJson,
        submittedAt: surveyResponses.submittedAt,
        createdAt: surveyResponses.createdAt,
      })
      .from(surveyResponses);

    const hasProductionData = allResponses.some((r) => !r.isDemo);
    const hasDemoData = allResponses.some((r) => r.isDemo);
    const filtered = includeDemo ? allResponses : allResponses.filter((r) => !r.isDemo);

    const stateMap = new Map<
      string,
      { stateCode: string; nameAr: string; nameEn: string; count: number; farmers: number; professionals: number; households: number }
    >();
    const categoryMap = new Map<string, number>();
    const cropMap = new Map<string, { totalYield: number; count: number }>();
    const monthMap = new Map<string, { count: number; hddsSum: number; hddsCount: number; rcsiSum: number; rcsiCount: number }>();

    let hddsSum = 0;
    let hddsCount = 0;
    let rcsiSum = 0;
    let rcsiCount = 0;
    let fiesSum = 0;
    let fiesCount = 0;
    let fiesSevereCount = 0;
    let yieldSum = 0;
    let yieldCount = 0;

    let farmers = 0;
    let professionals = 0;
    let households = 0;
    let verifiedResponses = 0;

    for (const r of filtered) {
      if (r.status === 'verified') verifiedResponses += 1;
      if (r.category === 'farmer') farmers += 1;
      else if (r.category === 'professional') professionals += 1;
      else if (r.category === 'household') households += 1;

      categoryMap.set(r.category, (categoryMap.get(r.category) ?? 0) + 1);

      const st = getStateByCode(r.stateCode);
      const stEntry = stateMap.get(r.stateCode) ?? {
        stateCode: r.stateCode,
        nameAr: st?.nameAr ?? r.stateCode,
        nameEn: st?.nameEn ?? r.stateCode,
        count: 0,
        farmers: 0,
        professionals: 0,
        households: 0,
      };
      stEntry.count += 1;
      if (r.category === 'farmer') stEntry.farmers += 1;
      if (r.category === 'professional') stEntry.professionals += 1;
      if (r.category === 'household') stEntry.households += 1;
      stateMap.set(r.stateCode, stEntry);

      const comp = (r.computedIndicatorsJson ?? {}) as ComputedIndicators;
      if (typeof comp.hddsScore === 'number') {
        hddsSum += comp.hddsScore;
        hddsCount += 1;
      }
      if (typeof comp.rcsiScore === 'number') {
        rcsiSum += comp.rcsiScore;
        rcsiCount += 1;
      }
      if (typeof comp.fiesRawScore === 'number') {
        fiesSum += comp.fiesRawScore;
        fiesCount += 1;
        if (comp.fiesSeverity === 'severe') fiesSevereCount += 1;
      }
      if (typeof comp.yieldPerFeddan === 'number') {
        yieldSum += comp.yieldPerFeddan;
        yieldCount += 1;
        const ans = (r.answersJson ?? {}) as Record<string, unknown>;
        const crop = typeof ans.primary_crop === 'string' ? ans.primary_crop : 'other';
        const cEntry = cropMap.get(crop) ?? { totalYield: 0, count: 0 };
        cEntry.totalYield += comp.yieldPerFeddan;
        cEntry.count += 1;
        cropMap.set(crop, cEntry);
      }

      const dt = r.submittedAt ?? r.createdAt;
      const monthKey = new Date(dt).toISOString().slice(0, 7);
      const mEntry = monthMap.get(monthKey) ?? {
        count: 0,
        hddsSum: 0,
        hddsCount: 0,
        rcsiSum: 0,
        rcsiCount: 0,
      };
      mEntry.count += 1;
      if (typeof comp.hddsScore === 'number') {
        mEntry.hddsSum += comp.hddsScore;
        mEntry.hddsCount += 1;
      }
      if (typeof comp.rcsiScore === 'number') {
        mEntry.rcsiSum += comp.rcsiScore;
        mEntry.rcsiCount += 1;
      }
      monthMap.set(monthKey, mEntry);
    }

    const indicatorRows = await db
      .select()
      .from(publishedIndicators)
      .where(eq(publishedIndicators.isApproved, true));

    const round1 = (val: number) => Math.round(val * 10) / 10;

    res.json({
      includeDemo,
      hasProductionData,
      hasDemoData,
      totals: {
        responses: filtered.length,
        verifiedResponses,
        statesCovered: stateMap.size,
        publishedSurveys: publishedSurveysCount,
        farmers,
        professionals,
        households,
      },
      indicators: {
        avgHdds: hddsCount > 0 ? round1(hddsSum / hddsCount) : null,
        avgRcsi: rcsiCount > 0 ? round1(rcsiSum / rcsiCount) : null,
        avgFies: fiesCount > 0 ? round1(fiesSum / fiesCount) : null,
        avgYieldPerFeddan: yieldCount > 0 ? round1(yieldSum / yieldCount) : null,
        fiesSeverePct: fiesCount > 0 ? Math.round((fiesSevereCount / fiesCount) * 100) : null,
      },
      stateDistribution: Array.from(stateMap.values()).sort((a, b) => b.count - a.count),
      categoryDistribution: Array.from(categoryMap.entries()).map(([category, count]) => ({
        category,
        count,
      })),
      cropProduction: Array.from(cropMap.entries()).map(([crop, info]) => ({
        crop,
        responses: info.count,
        avgYieldPerFeddan: round1(info.totalYield / info.count),
      })),
      monthlyTrends: Array.from(monthMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, m]) => ({
          month,
          count: m.count,
          avgHdds: m.hddsCount > 0 ? round1(m.hddsSum / m.hddsCount) : null,
          avgRcsi: m.rcsiCount > 0 ? round1(m.rcsiSum / m.rcsiCount) : null,
        })),
      publishedIndicators: indicatorRows.filter((i) =>
        includeDemo ? true : i.sourceType === 'production',
      ),
    });
  } catch (error) {
    console.error('Failed to load public overview:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

// Surveys listing
app.get('/api/surveys', optionalAuth, async (req: AuthRequest, res) => {
  try {
    await ensureReferenceDataSeeded();
    const canSeeAll =
      req.appUser && ['super_admin', 'data_analyst', 'field_researcher'].includes(req.appUser.role);
    const includeAll = req.query.includeAll === 'true' && canSeeAll;

    const surveyRows = await db.select().from(surveys).orderBy(surveys.id);
    const versionRows = await db.select().from(surveyVersions).orderBy(desc(surveyVersions.versionNumber));
    const responseRows = await db
      .select({ surveyId: surveyResponses.surveyId })
      .from(surveyResponses);

    const counts = new Map<number, number>();
    for (const r of responseRows) {
      counts.set(r.surveyId, (counts.get(r.surveyId) ?? 0) + 1);
    }

    const items = surveyRows
      .filter((s) => (includeAll ? true : s.status === 'published'))
      .map((s) => {
        const latestVersion = versionRows.find(
          (v) => v.surveyId === s.id && v.versionNumber === s.currentVersion,
        ) ?? versionRows.find((v) => v.surveyId === s.id);
        return {
          id: s.id,
          slug: s.slug,
          category: s.category as SurveyCategory,
          titleAr: s.titleAr,
          titleEn: s.titleEn,
          descriptionAr: s.descriptionAr,
          descriptionEn: s.descriptionEn,
          status: s.status as SurveyStatus,
          currentVersion: s.currentVersion,
          activeVersionId: latestVersion?.id ?? null,
          schema: (latestVersion?.schemaJson ?? { sections: [] }) as SurveySchemaDefinition,
          responseCount: counts.get(s.id) ?? 0,
          updatedAt: s.updatedAt.toISOString(),
        };
      });

    res.json({ surveys: items });
  } catch (error) {
    console.error('Failed to fetch surveys:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

// Create dynamic survey (Super Admin)
app.post('/api/surveys', requireAuth, requireRole(['super_admin']), async (req: AuthRequest, res) => {
  try {
    const { titleAr, titleEn, descriptionAr, descriptionEn, category, schema } = req.body ?? {};
    if (!titleAr || !titleEn || !schema?.sections) {
      res.status(400).json({ error: 'Arabic title, English title, and survey schema are required.' });
      return;
    }

    const baseSlug = String(titleEn)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 40);
    const slug = `${baseSlug || 'custom'}_${Date.now().toString(36)}`;

    const [created] = await db
      .insert(surveys)
      .values({
        slug,
        category: ['farmer', 'professional', 'household', 'custom'].includes(category) ? category : 'custom',
        titleAr: String(titleAr).trim(),
        titleEn: String(titleEn).trim(),
        descriptionAr: String(descriptionAr ?? '').trim(),
        descriptionEn: String(descriptionEn ?? '').trim(),
        status: 'draft',
        currentVersion: 1,
        createdByUid: req.appUser!.uid,
      })
      .returning();

    const [ver] = await db
      .insert(surveyVersions)
      .values({
        surveyId: created.id,
        versionNumber: 1,
        schemaJson: schema,
        changelog: 'Initial draft created via Survey Builder',
      })
      .returning();

    await logAudit(req, 'create_survey', 'survey', created.id, { slug, titleEn });
    res.status(201).json({ survey: { ...created, activeVersionId: ver.id, schema } });
  } catch (error) {
    console.error('Failed to create survey:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

// Update survey & create a new immutable version (Super Admin)
app.put('/api/surveys/:id', requireAuth, requireRole(['super_admin']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { titleAr, titleEn, descriptionAr, descriptionEn, schema, changelog } = req.body ?? {};
    const existing = await db.select().from(surveys).where(eq(surveys.id, id)).limit(1);
    if (existing.length === 0) {
      res.status(404).json({ error: 'Survey not found' });
      return;
    }

    const nextVersion = existing[0].currentVersion + 1;

    const [updated] = await db
      .update(surveys)
      .set({
        titleAr: typeof titleAr === 'string' && titleAr.trim() ? titleAr.trim() : existing[0].titleAr,
        titleEn: typeof titleEn === 'string' && titleEn.trim() ? titleEn.trim() : existing[0].titleEn,
        descriptionAr: typeof descriptionAr === 'string' ? descriptionAr.trim() : existing[0].descriptionAr,
        descriptionEn: typeof descriptionEn === 'string' ? descriptionEn.trim() : existing[0].descriptionEn,
        currentVersion: nextVersion,
        updatedAt: new Date(),
      })
      .where(eq(surveys.id, id))
      .returning();

    const [newVer] = await db
      .insert(surveyVersions)
      .values({
        surveyId: id,
        versionNumber: nextVersion,
        schemaJson: schema,
        changelog: typeof changelog === 'string' ? changelog : `Updated to version ${nextVersion}`,
        publishedAt: updated.status === 'published' ? new Date() : null,
      })
      .returning();

    await logAudit(req, 'version_survey', 'survey', id, { versionNumber: nextVersion });
    res.json({ survey: { ...updated, activeVersionId: newVer.id, schema } });
  } catch (error) {
    console.error('Failed to update survey:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

// Change survey lifecycle status
app.patch('/api/surveys/:id/status', requireAuth, requireRole(['super_admin']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { status } = req.body ?? {};
    if (!['draft', 'published', 'closed', 'archived'].includes(status)) {
      res.status(400).json({ error: 'Invalid status value.' });
      return;
    }

    const [updated] = await db
      .update(surveys)
      .set({ status, updatedAt: new Date() })
      .where(eq(surveys.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Survey not found' });
      return;
    }

    await logAudit(req, 'update_survey_status', 'survey', id, { status });
    res.json({ survey: updated });
  } catch (error) {
    console.error('Failed to update survey status:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

// Submit a survey response (separates PII from research response via participantCode)
app.post('/api/surveys/:id/responses', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const surveyId = Number(req.params.id);
    const {
      stateCode,
      locality,
      adminArea,
      gpsLat,
      gpsLng,
      gpsConsent,
      dataConsent,
      researchUseConsent,
      answers,
    } = req.body ?? {};

    if (!dataConsent || !researchUseConsent) {
      res.status(400).json({ error: 'Explicit informed consent is required before submitting.' });
      return;
    }
    if (!stateCode || typeof stateCode !== 'string') {
      res.status(400).json({ error: 'State selection is required.' });
      return;
    }

    const surveyRows = await db.select().from(surveys).where(eq(surveys.id, surveyId)).limit(1);
    if (surveyRows.length === 0 || surveyRows[0].status !== 'published') {
      res.status(404).json({ error: 'Survey is not currently accepting responses.' });
      return;
    }
    const survey = surveyRows[0];

    const versionRows = await db
      .select()
      .from(surveyVersions)
      .where(
        and(
          eq(surveyVersions.surveyId, surveyId),
          eq(surveyVersions.versionNumber, survey.currentVersion),
        ),
      )
      .limit(1);

    if (versionRows.length === 0) {
      res.status(400).json({ error: 'Active survey version not found.' });
      return;
    }

    const participantCode = generateParticipantCode('SFSO');
    const safeAnswers = (answers && typeof answers === 'object' ? answers : {}) as Record<string, unknown>;
    const computedIndicators = computeSurveyIndicators(survey.category as SurveyCategory, safeAnswers);

    const allowGps = Boolean(gpsConsent) && Number.isFinite(Number(gpsLat)) && Number.isFinite(Number(gpsLng));

    await db.insert(consentRecords).values({
      participantCode,
      respondentUid: req.appUser?.uid ?? null,
      surveyId,
      dataConsent: true,
      gpsConsent: allowGps,
      researchUseConsent: true,
      consentVersion: '1.0',
    });

    const [created] = await db
      .insert(surveyResponses)
      .values({
        participantCode,
        respondentUid: req.appUser?.uid ?? null,
        surveyId,
        surveyVersionId: versionRows[0].id,
        surveyVersionNumber: versionRows[0].versionNumber,
        category: survey.category,
        stateCode,
        locality: typeof locality === 'string' ? locality.trim() : null,
        adminArea: typeof adminArea === 'string' ? adminArea.trim() : null,
        gpsLat: allowGps ? Number(gpsLat) : null,
        gpsLng: allowGps ? Number(gpsLng) : null,
        gpsConsent: allowGps,
        status: 'submitted',
        answersJson: safeAnswers,
        computedIndicatorsJson: computedIndicators,
        isDemo: false,
        submittedAt: new Date(),
      })
      .returning();

    await logAudit(req, 'submit_response', 'survey_response', created.id, {
      surveyId,
      participantCode,
      category: survey.category,
      stateCode,
    });

    res.status(201).json({
      participantCode,
      computedIndicators,
      status: created.status,
      submittedAt: created.submittedAt,
    });
  } catch (error) {
    console.error('Failed to submit survey response:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

// Signed-in participant's own submissions
app.get('/api/my/responses', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: surveyResponses.id,
        participantCode: surveyResponses.participantCode,
        surveyId: surveyResponses.surveyId,
        surveyVersionNumber: surveyResponses.surveyVersionNumber,
        category: surveyResponses.category,
        stateCode: surveyResponses.stateCode,
        locality: surveyResponses.locality,
        status: surveyResponses.status,
        computedIndicatorsJson: surveyResponses.computedIndicatorsJson,
        submittedAt: surveyResponses.submittedAt,
      })
      .from(surveyResponses)
      .where(eq(surveyResponses.respondentUid, req.appUser!.uid))
      .orderBy(desc(surveyResponses.createdAt));

    res.json({ responses: rows });
  } catch (error) {
    console.error('Failed to load user responses:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

// Authorized researchers/analysts/admins: anonymized responses table (NO respondentUid or email)
app.get(
  '/api/admin/responses',
  requireAuth,
  requireRole(['super_admin', 'data_analyst', 'field_researcher']),
  async (req, res) => {
    try {
      const includeDemo = req.query.includeDemo === 'true';
      const rows = await db
        .select({
          id: surveyResponses.id,
          participantCode: surveyResponses.participantCode,
          surveyId: surveyResponses.surveyId,
          surveyVersionId: surveyResponses.surveyVersionId,
          surveyVersionNumber: surveyResponses.surveyVersionNumber,
          category: surveyResponses.category,
          stateCode: surveyResponses.stateCode,
          locality: surveyResponses.locality,
          adminArea: surveyResponses.adminArea,
          gpsLat: surveyResponses.gpsLat,
          gpsLng: surveyResponses.gpsLng,
          gpsConsent: surveyResponses.gpsConsent,
          status: surveyResponses.status,
          answersJson: surveyResponses.answersJson,
          computedIndicatorsJson: surveyResponses.computedIndicatorsJson,
          qualityNotes: surveyResponses.qualityNotes,
          isDemo: surveyResponses.isDemo,
          submittedAt: surveyResponses.submittedAt,
          createdAt: surveyResponses.createdAt,
          updatedAt: surveyResponses.updatedAt,
        })
        .from(surveyResponses)
        .orderBy(desc(surveyResponses.createdAt));

      const filtered = includeDemo ? rows : rows.filter((r) => !r.isDemo);
      res.json({ responses: filtered });
    } catch (error) {
      console.error('Failed to load admin responses:', error);
      res.status(500).json({ error: 'Database query failed. Please try again later.' });
    }
  },
);

// Verify or flag submission
app.patch(
  '/api/admin/responses/:id/status',
  requireAuth,
  requireRole(['super_admin', 'field_researcher']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const { status, qualityNotes } = req.body ?? {};
      if (!['submitted', 'verified', 'flagged'].includes(status)) {
        res.status(400).json({ error: 'Invalid review status.' });
        return;
      }

      const [updated] = await db
        .update(surveyResponses)
        .set({
          status,
          qualityNotes: typeof qualityNotes === 'string' ? qualityNotes.trim() : null,
          verifiedByUid: status === 'verified' ? req.appUser!.uid : null,
          verifiedAt: status === 'verified' ? new Date() : null,
          updatedAt: new Date(),
        })
        .where(eq(surveyResponses.id, id))
        .returning({
          id: surveyResponses.id,
          participantCode: surveyResponses.participantCode,
          status: surveyResponses.status,
          qualityNotes: surveyResponses.qualityNotes,
        });

      if (!updated) {
        res.status(404).json({ error: 'Response not found.' });
        return;
      }

      await logAudit(req, 'review_response', 'survey_response', id, { status, qualityNotes });
      res.json({ response: updated });
    } catch (error) {
      console.error('Failed to review response:', error);
      res.status(500).json({ error: 'Database query failed. Please try again later.' });
    }
  },
);

// Load DEMO dataset (explicitly tagged isDemo: true)
app.post('/api/admin/demo/seed', requireAuth, requireRole(['super_admin']), async (req: AuthRequest, res) => {
  try {
    await ensureReferenceDataSeeded();
    const allSurveys = await db.select().from(surveys);
    const allVersions = await db.select().from(surveyVersions);
    const existingDemo = await db
      .select({ participantCode: surveyResponses.participantCode })
      .from(surveyResponses)
      .where(eq(surveyResponses.isDemo, true));

    const existingCodes = new Set(existingDemo.map((d) => d.participantCode));
    let insertedCount = 0;

    for (const item of DEMO_RESPONSES) {
      if (existingCodes.has(item.participantCode)) continue;
      const survey = allSurveys.find((s) => s.slug === item.surveySlug);
      if (!survey) continue;
      const version = allVersions.find((v) => v.surveyId === survey.id && v.versionNumber === 1) ??
        allVersions.find((v) => v.surveyId === survey.id);
      if (!version) continue;

      const computed = computeSurveyIndicators(item.category, item.answers);

      await db.insert(surveyResponses).values({
        participantCode: item.participantCode,
        respondentUid: null,
        surveyId: survey.id,
        surveyVersionId: version.id,
        surveyVersionNumber: version.versionNumber,
        category: item.category,
        stateCode: item.stateCode,
        locality: item.locality,
        adminArea: item.adminArea,
        gpsConsent: false,
        status: item.status,
        answersJson: item.answers,
        computedIndicatorsJson: computed,
        qualityNotes: item.qualityNotes ?? null,
        isDemo: true,
        submittedAt: new Date(item.submittedAt),
      });
      insertedCount += 1;
    }

    await logAudit(req, 'seed_demo_data', 'system', null, { insertedCount });
    res.json({ insertedCount });
  } catch (error) {
    console.error('Failed to seed demo dataset:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

// Clear DEMO dataset
app.delete('/api/admin/demo', requireAuth, requireRole(['super_admin']), async (req: AuthRequest, res) => {
  try {
    const deleted = await db
      .delete(surveyResponses)
      .where(eq(surveyResponses.isDemo, true))
      .returning({ id: surveyResponses.id });

    await logAudit(req, 'clear_demo_data', 'system', null, { deletedCount: deleted.length });
    res.json({ deletedCount: deleted.length });
  } catch (error) {
    console.error('Failed to clear demo dataset:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

// Users & RBAC management
app.get('/api/admin/users', requireAuth, requireRole(['super_admin']), async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        role: users.role,
        stateCode: users.stateCode,
        organization: users.organization,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt));
    res.json({ users: rows });
  } catch (error) {
    console.error('Failed to load users:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

app.patch('/api/admin/users/:id/role', requireAuth, requireRole(['super_admin']), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { role } = req.body ?? {};
    const validRoles: UserRole[] = ['super_admin', 'data_analyst', 'field_researcher', 'participant'];
    if (!validRoles.includes(role)) {
      res.status(400).json({ error: 'Invalid role.' });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({ role, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning({ id: users.id, email: users.email, role: users.role });

    if (!updated) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    await logAudit(req, 'update_user_role', 'user', id, { role });
    res.json({ user: updated });
  } catch (error) {
    console.error('Failed to update role:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

// Audit logs
app.get('/api/admin/audit', requireAuth, requireRole(['super_admin', 'data_analyst']), async (_req, res) => {
  try {
    const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(100);
    res.json({ logs: rows });
  } catch (error) {
    console.error('Failed to load audit logs:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

// Server-side AI Analytics powered by Gemini Interactions API
app.post(
  '/api/ai/analyze',
  requireAuth,
  requireRole(['super_admin', 'data_analyst', 'field_researcher']),
  async (req: AuthRequest, res) => {
    try {
      const { mode, language, includeDemo } = req.body ?? {};
      const safeMode: AiAnalysisMode =
        mode === 'anomalies' || mode === 'classify' || mode === 'report' ? mode : 'anomalies';
      const safeLang = language === 'en' ? 'en' : 'ar';
      const allowDemo = Boolean(includeDemo);

      const rows = await db
        .select({
          participantCode: surveyResponses.participantCode,
          category: surveyResponses.category,
          stateCode: surveyResponses.stateCode,
          locality: surveyResponses.locality,
          status: surveyResponses.status,
          isDemo: surveyResponses.isDemo,
          answersJson: surveyResponses.answersJson,
          computedIndicatorsJson: surveyResponses.computedIndicatorsJson,
          submittedAt: surveyResponses.submittedAt,
        })
        .from(surveyResponses)
        .orderBy(desc(surveyResponses.createdAt));

      const filtered = allowDemo ? rows : rows.filter((r) => !r.isDemo);
      if (filtered.length === 0) {
        res.status(400).json({
          error:
            safeLang === 'ar'
              ? 'لا توجد سجلات متاحة للتحليل حالياً. قم بإرسال استبانات أو تفعيل البيانات التجريبية (DEMO).'
              : 'No records available to analyze. Submit surveys or enable DEMO data first.',
        });
        return;
      }

      const stateCounts: Record<string, number> = {};
      const categoryCounts: Record<string, number> = {};
      for (const r of filtered) {
        stateCounts[r.stateCode] = (stateCounts[r.stateCode] ?? 0) + 1;
        categoryCounts[r.category] = (categoryCounts[r.category] ?? 0) + 1;
      }

      const datasetSummary = {
        totalRecords: filtered.length,
        containsDemoRecords: filtered.some((r) => r.isDemo),
        stateCounts,
        categoryCounts,
      };

      const analysis = await runGeminiObservatoryAnalysis({
        mode: safeMode,
        language: safeLang,
        includeDemo: allowDemo,
        datasetSummary,
        sampleRecords: filtered.slice(0, 60).map((r) => ({
          code: r.participantCode,
          category: r.category,
          state: r.stateCode,
          locality: r.locality,
          status: r.status,
          isDemo: r.isDemo,
          indicators: r.computedIndicatorsJson,
          answers: r.answersJson,
        })),
      });

      await logAudit(req, 'ai_analyze', 'analytics', null, {
        mode: safeMode,
        recordCount: filtered.length,
        includeDemo: allowDemo,
      });

      res.json({ analysis, recordCount: filtered.length, containsDemo: datasetSummary.containsDemoRecords });
    } catch (error) {
      console.error('Gemini analytics error:', error);
      const msg = error instanceof Error ? error.message : 'AI analysis failed.';
      res.status(500).json({ error: msg });
    }
  },
);

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`SFSO server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
