import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  agriculturalAssessments,
  aiAssessmentLogs,
  assistanceRecords,
  auditLogs,
  emailNotifications,
  householdAssessments,
  supportApplicationDocuments,
  supportApplications,
  supportDecisions,
  supportStatusHistory,
} from '../db/schema.ts';
import { optionalAuth, requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import {
  checkAgronomicPlausibility,
  estimateHouseholdFoodNeeds,
  generateSupportReferenceNumber,
  type SupportServiceType,
  type SupportStatus,
} from '../shared/supportConfig.ts';
import { buildSupportEmailTemplate, dispatchEmailIfConfigured } from '../lib/emailTemplates.ts';
import { generatePreliminarySupportAssessment } from '../lib/supportAi.ts';

export const supportRouter = Router();

async function recordSupportEmail(params: {
  applicationId: number;
  applicantName: string;
  recipientEmail: string;
  referenceNumber: string;
  serviceType: SupportServiceType;
  status: SupportStatus;
  language: 'ar' | 'en';
  explanation?: string;
  triggerEvent: string;
}) {
  const email = buildSupportEmailTemplate({
    applicantName: params.applicantName,
    referenceNumber: params.referenceNumber,
    serviceType: params.serviceType,
    status: params.status,
    language: params.language,
    explanation: params.explanation,
  });

  const dispatch = await dispatchEmailIfConfigured({
    to: params.recipientEmail,
    subject: email.subject,
    bodyText: email.bodyText,
  });

  const status = dispatch.delivered
    ? 'sent'
    : dispatch.provider === 'unconfigured'
      ? 'queued_unconfigured'
      : 'failed';

  await db.insert(emailNotifications).values({
    applicationId: params.applicationId,
    recipientEmail: params.recipientEmail,
    subject: email.subject,
    bodyText: email.bodyText,
    triggerEvent: params.triggerEvent,
    deliveryStatus: status,
    provider: dispatch.provider,
    errorMessage: dispatch.error ?? null,
  });

  return { deliveryStatus: status, provider: dispatch.provider, error: dispatch.error };
}

// Public anonymized aggregated stats (NO personal data or individual applications)
supportRouter.get('/public/stats', async (_req, res) => {
  try {
    const rows = await db
      .select({
        serviceType: supportApplications.serviceType,
        stateCode: supportApplications.stateCode,
        status: supportApplications.status,
      })
      .from(supportApplications);

    const deliveredRows = await db
      .select({ id: assistanceRecords.id })
      .from(assistanceRecords);

    res.json({
      totalApplications: rows.length,
      householdApplications: rows.filter((r) => r.serviceType === 'household_food').length,
      agriculturalApplications: rows.filter((r) => r.serviceType === 'agricultural_inputs').length,
      completedDeliveries: deliveredRows.length,
      pendingOrReview: rows.filter((r) =>
        ['submitted', 'under_review', 'additional_info_required'].includes(r.status),
      ).length,
      approved: rows.filter((r) => r.status === 'approved' || r.status === 'assistance_scheduled').length,
    });
  } catch (error) {
    console.error('Failed to fetch public support stats:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

// Public / authenticated submission of a support application
supportRouter.post('/applications', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const {
      serviceType,
      applicantName,
      applicantEmail,
      applicantPhone,
      stateCode,
      locality,
      areaOrFarmLocation,
      language,
      consentGiven,
      payload,
      idDocuments,
    } = req.body ?? {};

    if (serviceType !== 'household_food' && serviceType !== 'agricultural_inputs') {
      res.status(400).json({ error: 'Invalid service type.' });
      return;
    }
    if (!consentGiven) {
      res.status(400).json({ error: 'Informed consent is required before submitting.' });
      return;
    }
    if (!applicantName || !applicantEmail || !stateCode || !locality) {
      res.status(400).json({ error: 'Name, email, state, and locality are required.' });
      return;
    }

    const safeLang: 'ar' | 'en' = language === 'en' ? 'en' : 'ar';
    const safePayload = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
    const referenceNumber = generateSupportReferenceNumber(serviceType);

    const [created] = await db
      .insert(supportApplications)
      .values({
        referenceNumber,
        serviceType,
        applicantUid: req.appUser?.uid ?? null,
        applicantName: String(applicantName).trim().slice(0, 160),
        applicantEmail: String(applicantEmail).trim().toLowerCase().slice(0, 160),
        applicantPhone: applicantPhone ? String(applicantPhone).trim().slice(0, 40) : null,
        stateCode: String(stateCode).trim(),
        locality: String(locality).trim(),
        areaOrFarmLocation: areaOrFarmLocation ? String(areaOrFarmLocation).trim() : null,
        language: safeLang,
        status: 'submitted',
        consentGiven: true,
        payloadJson: safePayload,
      })
      .returning();

    // Persist ID proof photos (strictly validate image/* data URLs, max 3 files)
    if (Array.isArray(idDocuments) && idDocuments.length > 0) {
      const validDocs = idDocuments.slice(0, 3).filter((doc) => {
        if (!doc || typeof doc !== 'object') return false;
        const dataUrl = typeof doc.dataUrl === 'string' ? doc.dataUrl : '';
        return (
          dataUrl.startsWith('data:image/jpeg;base64,') ||
          dataUrl.startsWith('data:image/png;base64,') ||
          dataUrl.startsWith('data:image/webp;base64,')
        ) && dataUrl.length <= 2_800_000;
      });
      for (const doc of validDocs) {
        await db.insert(supportApplicationDocuments).values({
          applicationId: created.id,
          documentKind: doc.documentKind === 'supporting_doc' ? 'supporting_doc' : 'id_proof',
          fileName: String(doc.fileName ?? 'id_proof.jpg').slice(0, 180),
          fileType: typeof doc.fileType === 'string' ? doc.fileType.slice(0, 60) : 'image/jpeg',
          fileDataUrl: String(doc.dataUrl),
          uploadedByUid: req.appUser?.uid ?? null,
        });
      }
    }

    // Record initial status history
    await db.insert(supportStatusHistory).values({
      applicationId: created.id,
      previousStatus: null,
      newStatus: 'submitted',
      note: safeLang === 'ar' ? 'تم استلام الطلب بنجاح.' : 'Application received.',
      changedByUid: req.appUser?.uid ?? null,
      changedByEmail: req.appUser?.email ?? created.applicantEmail,
    });

    // Save structured preliminary assessment (purely transparent calculation, NO fabricated rates)
    let structuredAssessment: Record<string, unknown> = {};
    if (serviceType === 'household_food') {
      const est = estimateHouseholdFoodNeeds({
        householdSize: Number(safePayload.household_size),
        under5: Number(safePayload.children_under_5),
        age5to17: Number(safePayload.children_5_17),
        adults: Number(safePayload.adults_count),
        elderly: Number(safePayload.elderly_count),
        specialFoodCount: Number(safePayload.special_food_count),
        foodAvailability: String(safePayload.food_availability ?? ''),
        incomeRange: String(safePayload.income_range ?? ''),
        currentlyReceivingAid: safePayload.currently_receiving_aid === 'yes',
      });
      await db.insert(householdAssessments).values({
        applicationId: created.id,
        adultEquivalent: est.adultEquivalent,
        estimatedFoodJson: {
          cerealsKg: est.indicativeMonthlyCerealsKg,
          legumesKg: est.indicativeMonthlyLegumesKg,
          oilLiters: est.indicativeMonthlyOilLiters,
          sugarKg: est.indicativeMonthlySugarKg,
        },
        priorityFlagsJson: est.priorityFlags,
        consistencyWarningsJson: est.consistencyWarnings,
      });
      structuredAssessment = est as unknown as Record<string, unknown>;
    } else {
      const ag = checkAgronomicPlausibility({
        farmSizeFeddan: Number(safePayload.farm_size_feddan),
        cropType: String(safePayload.crop_type ?? ''),
        requestedSeedKg: Number(safePayload.requested_seed_kg),
        requestedFertilizerKg: Number(safePayload.requested_fertilizer_kg),
      });
      await db.insert(agriculturalAssessments).values({
        applicationId: created.id,
        farmSizeFeddan: Number(safePayload.farm_size_feddan) || 0,
        cropType: String(safePayload.crop_type ?? ''),
        seedReferenceRange: ag.referenceRange,
        seedPlausibilityStatus: ag.seedStatus,
        warningsJson: ag.warnings,
      });
      structuredAssessment = ag as unknown as Record<string, unknown>;
    }

    // Queue/dispatch confirmation email
    const emailResult = await recordSupportEmail({
      applicationId: created.id,
      applicantName: created.applicantName,
      recipientEmail: created.applicantEmail,
      referenceNumber: created.referenceNumber,
      serviceType,
      status: 'submitted',
      language: safeLang,
      triggerEvent: 'application_submitted',
    });

    await db.insert(auditLogs).values({
      actorUid: req.appUser?.uid ?? null,
      actorEmail: req.appUser?.email ?? created.applicantEmail,
      actorRole: req.appUser?.role ?? 'applicant',
      action: 'create_support_application',
      entityType: 'support_application',
      entityId: String(created.id),
      detailsJson: { referenceNumber, serviceType, stateCode },
    });

    res.status(201).json({
      id: created.id,
      referenceNumber: created.referenceNumber,
      status: created.status,
      structuredAssessment,
      emailStatus: emailResult.deliveryStatus,
    });
  } catch (error) {
    console.error('Failed to submit support application:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

// Public status tracking (requires BOTH referenceNumber AND matching email to protect privacy)
supportRouter.get('/track', async (req, res) => {
  try {
    const ref = String(req.query.ref ?? '').trim().toUpperCase();
    const email = String(req.query.email ?? '').trim().toLowerCase();
    if (!ref || !email) {
      res.status(400).json({ error: 'Reference number and email address are required.' });
      return;
    }

    const rows = await db
      .select({
        id: supportApplications.id,
        referenceNumber: supportApplications.referenceNumber,
        serviceType: supportApplications.serviceType,
        applicantEmail: supportApplications.applicantEmail,
        stateCode: supportApplications.stateCode,
        locality: supportApplications.locality,
        status: supportApplications.status,
        createdAt: supportApplications.createdAt,
        updatedAt: supportApplications.updatedAt,
      })
      .from(supportApplications)
      .where(eq(supportApplications.referenceNumber, ref))
      .limit(1);

    if (rows.length === 0 || rows[0].applicantEmail.toLowerCase() !== email) {
      res.status(404).json({ error: 'No matching application found for that reference number and email.' });
      return;
    }

    const appRow = rows[0];
    const history = await db
      .select({
        newStatus: supportStatusHistory.newStatus,
        note: supportStatusHistory.note,
        createdAt: supportStatusHistory.createdAt,
      })
      .from(supportStatusHistory)
      .where(eq(supportStatusHistory.applicationId, appRow.id))
      .orderBy(desc(supportStatusHistory.createdAt));

    const deliveries = await db
      .select({
        assistanceType: assistanceRecords.assistanceType,
        deliveryDate: assistanceRecords.deliveryDate,
        deliveryLocation: assistanceRecords.deliveryLocation,
      })
      .from(assistanceRecords)
      .where(eq(assistanceRecords.applicationId, appRow.id));

    res.json({
      application: {
        referenceNumber: appRow.referenceNumber,
        serviceType: appRow.serviceType,
        stateCode: appRow.stateCode,
        locality: appRow.locality,
        status: appRow.status,
        createdAt: appRow.createdAt,
        updatedAt: appRow.updatedAt,
      },
      history,
      deliveries,
    });
  } catch (error) {
    console.error('Failed to track application:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

// Admin / Analyst / Researcher list of applications
supportRouter.get(
  '/admin/applications',
  requireAuth,
  requireRole(['super_admin', 'data_analyst', 'field_researcher']),
  async (_req, res) => {
    try {
      const apps = await db
        .select()
        .from(supportApplications)
        .orderBy(desc(supportApplications.createdAt));

      const hh = await db.select().from(householdAssessments);
      const ag = await db.select().from(agriculturalAssessments);
      const docs = await db.select().from(supportApplicationDocuments);
      const deliveries = await db.select().from(assistanceRecords);
      const emails = await db.select().from(emailNotifications).orderBy(desc(emailNotifications.createdAt));

      const enriched = apps.map((a) => ({
        ...a,
        householdAssessment: hh.find((h) => h.applicationId === a.id) ?? null,
        agriculturalAssessment: ag.find((g) => g.applicationId === a.id) ?? null,
        documents: docs.filter((doc) => doc.applicationId === a.id),
        deliveries: deliveries.filter((d) => d.applicationId === a.id),
        emailNotifications: emails.filter((e) => e.applicationId === a.id),
      }));

      res.json({ applications: enriched });
    } catch (error) {
      console.error('Failed to fetch admin support applications:', error);
      res.status(500).json({ error: 'Database query failed. Please try again later.' });
    }
  },
);

// Run AI Preliminary Advisory Assessment (Gemini Interactions API)
supportRouter.post(
  '/admin/applications/:id/ai-assess',
  requireAuth,
  requireRole(['super_admin', 'data_analyst', 'field_researcher']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const appRows = await db
        .select()
        .from(supportApplications)
        .where(eq(supportApplications.id, id))
        .limit(1);

      if (appRows.length === 0) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }

      const appRow = appRows[0];
      const serviceType = appRow.serviceType as SupportServiceType;
      const language: 'ar' | 'en' = req.body?.language === 'en' ? 'en' : 'ar';

      let structuredCalc: Record<string, unknown> = {};
      if (serviceType === 'household_food') {
        const hh = await db
          .select()
          .from(householdAssessments)
          .where(eq(householdAssessments.applicationId, id))
          .limit(1);
        structuredCalc = (hh[0] ?? {}) as Record<string, unknown>;
      } else {
        const ag = await db
          .select()
          .from(agriculturalAssessments)
          .where(eq(agriculturalAssessments.applicationId, id))
          .limit(1);
        structuredCalc = (ag[0] ?? {}) as Record<string, unknown>;
      }

      const output = await generatePreliminarySupportAssessment({
        serviceType,
        language,
        applicationPayload: appRow.payloadJson as Record<string, unknown>,
        structuredCalculation: structuredCalc,
      });

      if (serviceType === 'household_food') {
        await db
          .update(householdAssessments)
          .set({ aiSummaryText: output })
          .where(eq(householdAssessments.applicationId, id));
      } else {
        await db
          .update(agriculturalAssessments)
          .set({ aiSummaryText: output })
          .where(eq(agriculturalAssessments.applicationId, id));
      }

      await db.insert(aiAssessmentLogs).values({
        applicationId: id,
        serviceType,
        modelName: 'gemini-4-hydrogen',
        promptLanguage: language,
        outputText: output,
        triggeredByUid: req.appUser!.uid,
      });

      res.json({ assessmentText: output });
    } catch (error) {
      console.error('Support AI assessment error:', error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'AI assessment failed.' });
    }
  },
);

// Update status / record human decision + trigger email notification
supportRouter.patch(
  '/admin/applications/:id/status',
  requireAuth,
  requireRole(['super_admin', 'field_researcher']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const { status, reason, adminNotes } = req.body ?? {};
      const allowed: SupportStatus[] = [
        'submitted',
        'under_review',
        'additional_info_required',
        'approved',
        'rejected',
        'assistance_scheduled',
        'completed',
      ];
      if (!allowed.includes(status)) {
        res.status(400).json({ error: 'Invalid status value.' });
        return;
      }

      const existing = await db
        .select()
        .from(supportApplications)
        .where(eq(supportApplications.id, id))
        .limit(1);

      if (existing.length === 0) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }
      const prev = existing[0];

      const [updated] = await db
        .update(supportApplications)
        .set({
          status,
          adminNotes: typeof adminNotes === 'string' ? adminNotes.trim() : prev.adminNotes,
          updatedAt: new Date(),
        })
        .where(eq(supportApplications.id, id))
        .returning();

      await db.insert(supportStatusHistory).values({
        applicationId: id,
        previousStatus: prev.status,
        newStatus: status,
        note: typeof reason === 'string' ? reason.trim() : null,
        changedByUid: req.appUser!.uid,
        changedByEmail: req.appUser!.email,
      });

      if (['approved', 'rejected', 'additional_info_required'].includes(status)) {
        await db.insert(supportDecisions).values({
          applicationId: id,
          decision: status,
          reason: typeof reason === 'string' && reason.trim() ? reason.trim() : 'Reviewed by authorized administrator',
          decidedByUid: req.appUser!.uid,
          decidedByEmail: req.appUser!.email,
        });
      }

      const emailResult = await recordSupportEmail({
        applicationId: id,
        applicantName: updated.applicantName,
        recipientEmail: updated.applicantEmail,
        referenceNumber: updated.referenceNumber,
        serviceType: updated.serviceType as SupportServiceType,
        status,
        language: updated.language === 'en' ? 'en' : 'ar',
        explanation: typeof reason === 'string' ? reason.trim() : undefined,
        triggerEvent: `status_changed_to_${status}`,
      });

      await db.insert(auditLogs).values({
        actorUid: req.appUser!.uid,
        actorEmail: req.appUser!.email,
        actorRole: req.appUser!.role,
        action: 'update_support_status',
        entityType: 'support_application',
        entityId: String(id),
        detailsJson: { previousStatus: prev.status, newStatus: status, reason },
      });

      res.json({ application: updated, emailStatus: emailResult.deliveryStatus });
    } catch (error) {
      console.error('Failed to update support application status:', error);
      res.status(500).json({ error: 'Database query failed. Please try again later.' });
    }
  },
);

// Record actual delivered assistance (distinct from applications received!)
supportRouter.post(
  '/admin/applications/:id/deliver',
  requireAuth,
  requireRole(['super_admin', 'field_researcher']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const { assistanceType, deliveredItems, deliveryDate, deliveryLocation, notes } = req.body ?? {};
      if (!assistanceType || !deliveryDate) {
        res.status(400).json({ error: 'Assistance type and delivery date are required.' });
        return;
      }

      const existing = await db
        .select()
        .from(supportApplications)
        .where(eq(supportApplications.id, id))
        .limit(1);

      if (existing.length === 0) {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }

      const [record] = await db
        .insert(assistanceRecords)
        .values({
          applicationId: id,
          assistanceType: String(assistanceType).trim(),
          deliveredItemsJson: deliveredItems ?? {},
          deliveryDate: String(deliveryDate),
          deliveryLocation: deliveryLocation ? String(deliveryLocation).trim() : null,
          recordedByUid: req.appUser!.uid,
          notes: notes ? String(notes).trim() : null,
        })
        .returning();

      await db
        .update(supportApplications)
        .set({ status: 'completed', updatedAt: new Date() })
        .where(eq(supportApplications.id, id));

      await db.insert(supportStatusHistory).values({
        applicationId: id,
        previousStatus: existing[0].status,
        newStatus: 'completed',
        note: notes ? String(notes).trim() : 'Assistance delivery recorded.',
        changedByUid: req.appUser!.uid,
        changedByEmail: req.appUser!.email,
      });

      await recordSupportEmail({
        applicationId: id,
        applicantName: existing[0].applicantName,
        recipientEmail: existing[0].applicantEmail,
        referenceNumber: existing[0].referenceNumber,
        serviceType: existing[0].serviceType as SupportServiceType,
        status: 'completed',
        language: existing[0].language === 'en' ? 'en' : 'ar',
        explanation: notes ? String(notes).trim() : undefined,
        triggerEvent: 'assistance_delivered',
      });

      res.status(201).json({ delivery: record });
    } catch (error) {
      console.error('Failed to record assistance delivery:', error);
      res.status(500).json({ error: 'Database query failed. Please try again later.' });
    }
  },
);
