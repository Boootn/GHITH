import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  Language,
  PublicOverviewPayload,
  SurveyResponseRecord,
} from '../shared/types.ts';
import { getStateByCode } from '../shared/sudanLocations.ts';

export function exportObservatoryExcel(
  overview: PublicOverviewPayload,
  responses: SurveyResponseRecord[],
  lang: Language,
) {
  const wb = XLSX.utils.book_new();
  const isAr = lang === 'ar';

  // 1. Summary Sheet
  const summaryRows = [
    {
      Metric: 'Platform',
      Value: 'Sudan Food Security Observatory (SFSO)',
    },
    {
      Metric: 'Data Scope',
      Value: overview.includeDemo ? 'INCLUDES DEMO DATA (NOT OFFICIAL)' : 'Production Data Only',
    },
    { Metric: 'Generated At', Value: new Date().toISOString() },
    { Metric: 'Total Responses', Value: overview.totals.responses },
    { Metric: 'Verified Responses', Value: overview.totals.verifiedResponses },
    { Metric: 'States Covered (out of 18)', Value: overview.totals.statesCovered },
    { Metric: 'Farmers', Value: overview.totals.farmers },
    { Metric: 'Agricultural Professionals', Value: overview.totals.professionals },
    { Metric: 'Households', Value: overview.totals.households },
    { Metric: 'Avg HDDS (0-12)', Value: overview.indicators.avgHdds ?? 'N/A' },
    { Metric: 'Avg rCSI (0-56)', Value: overview.indicators.avgRcsi ?? 'N/A' },
    { Metric: 'Avg FIES Raw (0-8)', Value: overview.indicators.avgFies ?? 'N/A' },
    { Metric: 'Avg Yield (Sacks/Feddan)', Value: overview.indicators.avgYieldPerFeddan ?? 'N/A' },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Statistical_Summary');

  // 2. Anonymized Participants Sheet (strictly no email/UID)
  const participantRows = responses.map((r) => {
    const st = getStateByCode(r.stateCode);
    return {
      Participant_Code: r.participantCode,
      Category: r.category,
      State_Code: r.stateCode,
      State_Name: isAr ? st?.nameAr ?? r.stateCode : st?.nameEn ?? r.stateCode,
      Locality: r.locality ?? '',
      Admin_Area: r.adminArea ?? '',
      Survey_Version: r.surveyVersionNumber,
      Status: r.status,
      GPS_Consented: r.gpsConsent ? 'Yes' : 'No',
      Is_DEMO: r.isDemo ? 'DEMO' : 'PROD',
      Submitted_At: r.submittedAt ?? r.createdAt,
    };
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(participantRows), 'Participants_Anon');

  // 3. Farmers Sheet
  const farmerRows = responses
    .filter((r) => r.category === 'farmer')
    .map((r) => ({
      Participant_Code: r.participantCode,
      State: r.stateCode,
      Locality: r.locality ?? '',
      Is_DEMO: r.isDemo ? 'DEMO' : 'PROD',
      Farm_Size_Feddan: r.answersJson.farm_size_feddan ?? '',
      Primary_Crop: r.answersJson.primary_crop ?? '',
      Variety: r.answersJson.crop_variety ?? '',
      Yield_Sacks: r.answersJson.yield_sacks ?? '',
      Yield_Per_Feddan: r.computedIndicatorsJson?.yieldPerFeddan ?? '',
      Irrigation: r.answersJson.irrigation_type ?? '',
      Water_Source: r.answersJson.water_source ?? '',
      Energy_Source: r.answersJson.energy_source ?? '',
      Seed_Source: r.answersJson.seed_source ?? '',
      Production_Cost_SDG: r.answersJson.production_cost_sdg ?? '',
      Farmgate_Price_SDG: r.answersJson.farmgate_price_sdg ?? '',
      Status: r.status,
    }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(farmerRows), 'Farmers');

  // 4. Agricultural Professionals Sheet
  const profRows = responses
    .filter((r) => r.category === 'professional')
    .map((r) => ({
      Participant_Code: r.participantCode,
      State: r.stateCode,
      Locality: r.locality ?? '',
      Is_DEMO: r.isDemo ? 'DEMO' : 'PROD',
      Qualification: r.answersJson.qualification_level ?? '',
      Specialization: r.answersJson.specialization ?? '',
      Years_Experience: r.answersJson.years_experience ?? '',
      Seed_System: r.answersJson.seed_system_rating ?? '',
      Irrigation_Condition: r.answersJson.irrigation_condition ?? '',
      Extension_Coverage: r.answersJson.extension_coverage ?? '',
      Finance_Access: r.answersJson.finance_access_rating ?? '',
      Policy_Recommendations: r.answersJson.policy_recommendations ?? '',
      Status: r.status,
    }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(profRows), 'Agri_Engineers');

  // 5. Households Sheet
  const hhRows = responses
    .filter((r) => r.category === 'household')
    .map((r) => ({
      Participant_Code: r.participantCode,
      State: r.stateCode,
      Locality: r.locality ?? '',
      Is_DEMO: r.isDemo ? 'DEMO' : 'PROD',
      Household_Size: r.answersJson.household_size ?? '',
      Monthly_Food_Exp_SDG: r.answersJson.monthly_food_expenditure_sdg ?? '',
      Food_Availability: r.answersJson.food_availability_status ?? '',
      Price_Change: r.answersJson.price_change_perception ?? '',
      FIES_Raw_Score: r.computedIndicatorsJson?.fiesRawScore ?? '',
      FIES_Severity: r.computedIndicatorsJson?.fiesSeverity ?? '',
      HDDS_Score_0_12: r.computedIndicatorsJson?.hddsScore ?? '',
      HDDS_Category: r.computedIndicatorsJson?.hddsCategory ?? '',
      rCSI_Score: r.computedIndicatorsJson?.rcsiScore ?? '',
      rCSI_Phase: r.computedIndicatorsJson?.rcsiPhase ?? '',
      Status: r.status,
    }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(hhRows), 'Households');

  // 6. State Indicators Sheet
  const indicatorRows = overview.stateDistribution.map((s) => ({
    State_Code: s.stateCode,
    State_Name_EN: s.nameEn,
    State_Name_AR: s.nameAr,
    Total_Responses: s.count,
    Farmers: s.farmers,
    Professionals: s.professionals,
    Households: s.households,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(indicatorRows), 'Indicators_By_State');

  const tag = overview.includeDemo ? 'WITH_DEMO' : 'PRODUCTION';
  XLSX.writeFile(wb, `SFSO_Dataset_${tag}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportObservatoryPdf(overview: PublicOverviewPayload, aiReportText?: string) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 32, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(17);
  doc.text('Sudan Food Security Observatory (SFSO)', 14, 15);
  doc.setFontSize(10);
  doc.text(
    `Aggregated Research Report  |  Generated: ${new Date().toISOString().slice(0, 10)}  |  ${
      overview.includeDemo ? 'INCLUDES DEMO DATA' : 'PRODUCTION ONLY'
    }`,
    14,
    24,
  );

  doc.setTextColor(15, 23, 42);
  let y = 42;

  if (overview.includeDemo) {
    doc.setFillColor(254, 243, 199);
    doc.rect(14, y - 5, 182, 10, 'F');
    doc.setTextColor(146, 64, 14);
    doc.setFontSize(9);
    doc.text(
      'Notice: This report includes demonstration records tagged DEMO. Do not cite as official statistics.',
      17,
      y + 1,
    );
    doc.setTextColor(15, 23, 42);
    y += 12;
  }

  doc.setFontSize(12);
  doc.text('1. Executive Summary & Sample Characteristics', 14, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    head: [['Metric', 'Value', 'Methodology / Notes']],
    body: [
      ['Total Responses', String(overview.totals.responses), 'Anonymized records separated from PII'],
      ['Verified Records', String(overview.totals.verifiedResponses), 'Reviewed by authorized researchers'],
      ['States Covered', `${overview.totals.statesCovered} / 18`, 'Structured state and locality selection'],
      ['Farmers', String(overview.totals.farmers), 'Agricultural production survey'],
      ['Professionals', String(overview.totals.professionals), 'Agronomists and extension engineers'],
      ['Households', String(overview.totals.households), 'FIES / HDDS / rCSI modules'],
      ['Avg HDDS (0-12)', overview.indicators.avgHdds !== null ? String(overview.indicators.avgHdds) : 'N/A', '24-hour dietary diversity recall'],
      ['Avg rCSI (0-56)', overview.indicators.avgRcsi !== null ? String(overview.indicators.avgRcsi) : 'N/A', '7-day weighted coping index'],
      ['Avg FIES (0-8)', overview.indicators.avgFies !== null ? String(overview.indicators.avgFies) : 'N/A', '12-month experience scale'],
      ['Avg Yield', overview.indicators.avgYieldPerFeddan !== null ? `${overview.indicators.avgYieldPerFeddan} sacks/feddan` : 'N/A', 'Self-reported farm production'],
    ],
    headStyles: { fillColor: [20, 83, 45] },
    styles: { fontSize: 8.5 },
  });

  const lastY1 = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120;
  y = lastY1 + 10;

  doc.setFontSize(12);
  doc.text('2. Geographic Distribution by State', 14, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    head: [['State', 'Code', 'Total', 'Farmers', 'Professionals', 'Households']],
    body:
      overview.stateDistribution.length > 0
        ? overview.stateDistribution.map((s) => [
            s.nameEn,
            s.stateCode,
            String(s.count),
            String(s.farmers),
            String(s.professionals),
            String(s.households),
          ])
        : [['No state data available yet', '-', '0', '0', '0', '0']],
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 8.5 },
  });

  const lastY2 = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 180;
  y = lastY2 + 10;

  doc.setFontSize(12);
  doc.text('3. Methodology, Limitations & Recommendations', 14, y);
  y += 6;
  doc.setFontSize(9);
  const notes = [
    'Methodology: SFSO aggregates anonymized records submitted via versioned bilingual surveys covering Sudan’s 18 states. Food security metrics follow FAO FIES (12-month recall), FAO HDDS (24-hour, 12 food groups), and WFP rCSI (7-day weighted sum).',
    'Privacy & Ethics: Personal identifiers (email, user IDs) are strictly isolated from research datasets. GPS coordinates are collected solely with explicit respondent consent.',
    'Limitations: Findings reflect submitted observatory records only and should be interpreted alongside sample size and state coverage. No missing values are imputed or fabricated.',
    'Recommendations: Expand verified field enumerator coverage across underrepresented states, support solar irrigation financing to offset fuel costs, and monitor market food price spikes monthly.',
  ];
  for (const n of notes) {
    const lines = doc.splitTextToSize(n, 182);
    if (y + lines.length * 4.5 > 280) {
      doc.addPage();
      y = 20;
    }
    doc.text(lines, 14, y);
    y += lines.length * 4.5 + 3;
  }

  if (aiReportText) {
    doc.addPage();
    doc.setFontSize(12);
    doc.text('4. Appendix: AI-Drafted Synthesis (Verify Before Publication)', 14, 20);
    doc.setFontSize(8.5);
    const cleaned = aiReportText.replace(/[^\x00-\x7F]/g, ' ').replace(/\s+/g, ' ').trim();
    const lines = doc.splitTextToSize(
      cleaned.length > 0
        ? cleaned
        : 'AI draft contains non-Latin script (Arabic). Please view or print the Arabic draft directly from the Analytics dashboard.',
      182,
    );
    doc.text(lines.slice(0, 50), 14, 28);
  }

  const tag = overview.includeDemo ? 'WITH_DEMO' : 'PRODUCTION';
  doc.save(`SFSO_Report_${tag}_${new Date().toISOString().slice(0, 10)}.pdf`);
}
