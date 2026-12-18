import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { auditLogs, cooperationDocuments, cooperationRequests } from '../db/schema.ts';
import { optionalAuth, requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import {
  calculateFarmProductPackage,
  calculateFinancingSummary,
  calculateHouseholdProductPackage,
  generateCooperationRef,
  getCooperationStatusLabel,
  getCooperationTypeLabel,
  type CooperationStatus,
  type CooperationType,
} from '../shared/cooperationConfig.ts';
import { dispatchEmailIfConfigured } from '../lib/emailTemplates.ts';

export const cooperationRouter = Router();

const VALID_TYPES: CooperationType[] = [
  'products_household',
  'products_farm',
  'finance_individual',
  'finance_company',
  'customer_service',
  'community_service',
  'program_submission',
];

const VALID_STATUSES: CooperationStatus[] = [
  'submitted',
  'under_review',
  'approved',
  'rejected',
  'active',
  'completed',
];

// Public anonymized stats
cooperationRouter.get('/public/summary', async (_req, res) => {
  try {
    const rows = await db
      .select({
        cooperationType: cooperationRequests.cooperationType,
        status: cooperationRequests.status,
      })
      .from(cooperationRequests);

    res.json({
      total: rows.length,
      productsHousehold: rows.filter((r) => r.cooperationType === 'products_household').length,
      productsFarm: rows.filter((r) => r.cooperationType === 'products_farm').length,
      financeIndividual: rows.filter((r) => r.cooperationType === 'finance_individual').length,
      financeCompany: rows.filter((r) => r.cooperationType === 'finance_company').length,
      customerService: rows.filter((r) => r.cooperationType === 'customer_service').length,
      communityService: rows.filter((r) => r.cooperationType === 'community_service').length,
      programSubmission: rows.filter((r) => r.cooperationType === 'program_submission').length,
      approvedOrActive: rows.filter((r) =>
        ['approved', 'active', 'completed'].includes(r.status),
      ).length,
    });
  } catch (error) {
    console.error('Failed to fetch cooperation summary:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

// Public anonymized news feed of approved/active/completed projects and programs (NO personal info)
cooperationRouter.get('/public/news', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: cooperationRequests.id,
        referenceNumber: cooperationRequests.referenceNumber,
        cooperationType: cooperationRequests.cooperationType,
        projectSector: cooperationRequests.projectSector,
        projectTitle: cooperationRequests.projectTitle,
        stateCode: cooperationRequests.stateCode,
        status: cooperationRequests.status,
        updatedAt: cooperationRequests.updatedAt,
      })
      .from(cooperationRequests)
      .orderBy(desc(cooperationRequests.updatedAt))
      .limit(30);

    const published = rows
      .filter((r) => ['approved', 'active', 'completed'].includes(r.status))
      .slice(0, 6);

    res.json({ news: published });
  } catch (error) {
    console.error('Failed to fetch cooperation news:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

// Submit a cooperation request (public or authenticated)
cooperationRouter.post('/requests', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const {
      cooperationType,
      applicantName,
      applicantEmail,
      applicantPhone,
      organizationName,
      stateCode,
      locality,
      projectSector,
      projectTitle,
      householdSize,
      cultivatedAreaFeddan,
      requestedAmountSdg,
      partnerContributionSdg,
      repaymentPeriodMonths,
      consentGiven,
      language,
      payload,
      documents,
    } = req.body ?? {};

    if (!VALID_TYPES.includes(cooperationType)) {
      res.status(400).json({ error: 'Invalid cooperation type.' });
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
    const ref = generateCooperationRef(cooperationType);

    let calculatedTier: Record<string, unknown> = {};
    if (cooperationType === 'products_household') {
      calculatedTier = calculateHouseholdProductPackage(Number(householdSize)) as unknown as Record<string, unknown>;
    } else if (cooperationType === 'products_farm') {
      calculatedTier = calculateFarmProductPackage(Number(cultivatedAreaFeddan)) as unknown as Record<string, unknown>;
    } else if (cooperationType === 'finance_individual' || cooperationType === 'finance_company') {
      calculatedTier = calculateFinancingSummary({
        applicantType: cooperationType === 'finance_company' ? 'company' : 'individual',
        requestedAmountSdg: Number(requestedAmountSdg),
        partnerContributionSdg: Number(partnerContributionSdg),
        repaymentPeriodMonths: Number(repaymentPeriodMonths),
      }) as unknown as Record<string, unknown>;
    } else {
      const safePayload = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
      calculatedTier = {
        track: cooperationType,
        category: String(safePayload.serviceCategory ?? 'general'),
        targetBeneficiaries: safePayload.targetBeneficiaries ? String(safePayload.targetBeneficiaries) : null,
        hasDocumentAttachment: Array.isArray(documents) && documents.length > 0,
      };
    }

    const [created] = await db
      .insert(cooperationRequests)
      .values({
        referenceNumber: ref,
        cooperationType,
        applicantUid: req.appUser?.uid ?? null,
        applicantName: String(applicantName).trim().slice(0, 160),
        applicantEmail: String(applicantEmail).trim().toLowerCase().slice(0, 160),
        applicantPhone: applicantPhone ? String(applicantPhone).trim().slice(0, 40) : null,
        organizationName: organizationName ? String(organizationName).trim().slice(0, 180) : null,
        stateCode: String(stateCode).trim(),
        locality: String(locality).trim(),
        projectSector: projectSector ? String(projectSector).trim().slice(0, 80) : null,
        projectTitle: projectTitle ? String(projectTitle).trim().slice(0, 180) : null,
        householdSize: cooperationType === 'products_household' ? Math.max(1, Math.floor(Number(householdSize) || 1)) : null,
        cultivatedAreaFeddan: cooperationType === 'products_farm' ? Math.max(0.5, Number(cultivatedAreaFeddan) || 0.5) : null,
        requestedAmountSdg:
          cooperationType.startsWith('finance_') ? Math.max(0, Number(requestedAmountSdg) || 0) : null,
        partnerContributionSdg:
          cooperationType.startsWith('finance_') ? Math.max(0, Number(partnerContributionSdg) || 0) : null,
        repaymentPeriodMonths:
          cooperationType.startsWith('finance_') ? Math.max(3, Math.floor(Number(repaymentPeriodMonths) || 12)) : null,
        calculatedTierJson: calculatedTier,
        status: 'submitted',
        consentGiven: true,
        language: safeLang,
        payloadJson: (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>,
      })
      .returning();

    // Persist optional ID / commercial registration images and PDF/Word project proposals
    if (Array.isArray(documents) && documents.length > 0) {
      const allowedPrefixes = [
        'data:image/jpeg;base64,',
        'data:image/png;base64,',
        'data:image/webp;base64,',
        'data:application/pdf;base64,',
        'data:application/msword;base64,',
        'data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,',
      ];
      const validDocs = documents.slice(0, 5).filter((doc) => {
        if (!doc || typeof doc !== 'object') return false;
        const dataUrl = typeof doc.dataUrl === 'string' ? doc.dataUrl : '';
        return (
          allowedPrefixes.some((prefix) => dataUrl.startsWith(prefix)) &&
          dataUrl.length <= 5_600_000
        );
      });
      for (const doc of validDocs) {
        await db.insert(cooperationDocuments).values({
          requestId: created.id,
          documentKind:
            doc.documentKind === 'commercial_reg' || doc.documentKind === 'project_plan'
              ? doc.documentKind
              : 'id_proof',
          fileName: String(doc.fileName ?? 'document').slice(0, 180),
          fileType: typeof doc.fileType === 'string' ? doc.fileType.slice(0, 120) : 'application/octet-stream',
          fileDataUrl: String(doc.dataUrl),
        });
      }
    }

    const typeLabel = getCooperationTypeLabel(cooperationType, safeLang);
    const dispatch = await dispatchEmailIfConfigured({
      to: created.applicantEmail,
      subject:
        safeLang === 'ar'
          ? `تم استلام طلب التعاون والتمويل — ${ref}`
          : `Cooperation Request Received — ${ref}`,
      bodyText:
        safeLang === 'ar'
          ? `مرحباً ${created.applicantName}،\nتم استلام طلبك (${typeLabel}) بالرقم المرجعي: ${ref}.\nهذا الإشعار لا يعني الموافقة التلقائية، وسيتم التواصل معك بعد المراجعة.\nمرصد الأمن الغذائي في السودان (SFSO)`
          : `Hello ${created.applicantName},\nWe received your request (${typeLabel}) with reference: ${ref}.\nThis is not automatic approval. We will notify you after review.\nSudan Food Security Observatory (SFSO)`,
    });

    const emailStatus = dispatch.delivered
      ? 'sent'
      : dispatch.provider === 'unconfigured'
        ? 'queued_unconfigured'
        : 'failed';

    await db
      .update(cooperationRequests)
      .set({ emailDeliveryStatus: emailStatus })
      .where(eq(cooperationRequests.id, created.id));

    await db.insert(auditLogs).values({
      actorUid: req.appUser?.uid ?? null,
      actorEmail: req.appUser?.email ?? created.applicantEmail,
      actorRole: req.appUser?.role ?? 'applicant',
      action: 'create_cooperation_request',
      entityType: 'cooperation_request',
      entityId: String(created.id),
      detailsJson: { ref, cooperationType, stateCode },
    });

    res.status(201).json({
      id: created.id,
      referenceNumber: ref,
      status: created.status,
      calculatedTier,
      emailStatus,
    });
  } catch (error) {
    console.error('Failed to submit cooperation request:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

// Privacy-safe tracking (requires reference number + matching email)
cooperationRouter.get('/track', async (req, res) => {
  try {
    const ref = String(req.query.ref ?? '').trim().toUpperCase();
    const email = String(req.query.email ?? '').trim().toLowerCase();
    if (!ref || !email) {
      res.status(400).json({ error: 'Reference number and email are required.' });
      return;
    }

    const rows = await db
      .select()
      .from(cooperationRequests)
      .where(eq(cooperationRequests.referenceNumber, ref))
      .limit(1);

    if (rows.length === 0 || rows[0].applicantEmail.toLowerCase() !== email) {
      res.status(404).json({ error: 'No matching cooperation request found.' });
      return;
    }

    const row = rows[0];
    res.json({
      request: {
        referenceNumber: row.referenceNumber,
        cooperationType: row.cooperationType,
        stateCode: row.stateCode,
        locality: row.locality,
        projectTitle: row.projectTitle,
        projectSector: row.projectSector,
        status: row.status,
        adminDecisionReason: row.adminDecisionReason,
        calculatedTier: row.calculatedTierJson,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      },
    });
  } catch (error) {
    console.error('Failed to track cooperation request:', error);
    res.status(500).json({ error: 'Database query failed. Please try again later.' });
  }
});

// Admin list of cooperation requests
cooperationRouter.get(
  '/admin/requests',
  requireAuth,
  requireRole(['super_admin', 'data_analyst', 'field_researcher']),
  async (_req, res) => {
    try {
      const rows = await db
        .select()
        .from(cooperationRequests)
        .orderBy(desc(cooperationRequests.createdAt));

      const docs = await db.select().from(cooperationDocuments);

      res.json({
        requests: rows.map((r) => ({
          ...r,
          documents: docs.filter((d) => d.requestId === r.id),
        })),
      });
    } catch (error) {
      console.error('Failed to list cooperation requests:', error);
      res.status(500).json({ error: 'Database query failed. Please try again later.' });
    }
  },
);

// Admin approve/reject/update status + email notification
cooperationRouter.patch(
  '/admin/requests/:id/status',
  requireAuth,
  requireRole(['super_admin', 'field_researcher']),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const { status, reason } = req.body ?? {};
      if (!VALID_STATUSES.includes(status)) {
        res.status(400).json({ error: 'Invalid status value.' });
        return;
      }

      const existing = await db
        .select()
        .from(cooperationRequests)
        .where(eq(cooperationRequests.id, id))
        .limit(1);

      if (existing.length === 0) {
        res.status(404).json({ error: 'Request not found.' });
        return;
      }
      const row = existing[0];
      const safeLang: 'ar' | 'en' = row.language === 'en' ? 'en' : 'ar';
      const safeReason = typeof reason === 'string' ? reason.trim() : '';

      const dispatch = await dispatchEmailIfConfigured({
        to: row.applicantEmail,
        subject:
          safeLang === 'ar'
            ? `تحديث حالة طلب التعاون والتمويل (${row.referenceNumber}): ${getCooperationStatusLabel(status, 'ar')}`
            : `Cooperation Request Update (${row.referenceNumber}): ${getCooperationStatusLabel(status, 'en')}`,
        bodyText:
          safeLang === 'ar'
            ? `مرحباً ${row.applicantName}،\nتم تحديث حالة طلبك (${row.referenceNumber}) إلى: ${getCooperationStatusLabel(status, 'ar')}.${safeReason ? `\nالملاحظة/السبب: ${safeReason}` : ''}\nمرصد الأمن الغذائي في السودان (SFSO)`
            : `Hello ${row.applicantName},\nYour cooperation request (${row.referenceNumber}) status is now: ${getCooperationStatusLabel(status, 'en')}.${safeReason ? `\nNote/Reason: ${safeReason}` : ''}\nSudan Food Security Observatory (SFSO)`,
      });

      const emailStatus = dispatch.delivered
        ? 'sent'
        : dispatch.provider === 'unconfigured'
          ? 'queued_unconfigured'
          : 'failed';

      const [updated] = await db
        .update(cooperationRequests)
        .set({
          status,
          adminDecisionReason: safeReason || row.adminDecisionReason,
          emailDeliveryStatus: emailStatus,
          updatedAt: new Date(),
        })
        .where(eq(cooperationRequests.id, id))
        .returning();

      await db.insert(auditLogs).values({
        actorUid: req.appUser!.uid,
        actorEmail: req.appUser!.email,
        actorRole: req.appUser!.role,
        action: 'update_cooperation_status',
        entityType: 'cooperation_request',
        entityId: String(id),
        detailsJson: { previousStatus: row.status, newStatus: status, reason: safeReason, emailStatus },
      });

      res.json({ request: updated, emailStatus });
    } catch (error) {
      console.error('Failed to update cooperation request:', error);
      res.status(500).json({ error: 'Database query failed. Please try again later.' });
    }
  },
);
