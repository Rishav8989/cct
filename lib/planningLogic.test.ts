import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  canEditPlanningSheet,
  canViewPlanningSheet,
  computePlanningCoordinatorWorkloads,
  computePlanningDistrictSummaries,
  computePlanningKpis,
  computeSurveyDays,
  exportPlanningEntriesToCsv,
  filterPlanningEntries,
  isDefaultPlanningEditor,
  parsePlanningSheetCsv,
  validatePlanningEntryInput,
} from './planningLogic';

test('parsePlanningSheetCsv loads all 70 Uttarakhand Planning Sheet ACs cleanly', () => {
  const csvPath = path.join(
    process.cwd(),
    'public',
    'assets',
    'aistudio',
    'Copy_of_KAF_UT_AE_2027_R3_Planning_Sheet_Baseline_CAPI_Survey_f352ccdc',
  );
  const raw = fs.readFileSync(csvPath, 'utf8');
  const entries = parsePlanningSheetCsv(raw, 'Uttarakhand');

  assert.equal(entries.length, 70);
  assert.equal(entries[0].acNo, 1);
  assert.equal(entries[0].acName, 'Purola');
  assert.equal(entries[0].zone, 'Garhwal');
  assert.equal(entries[0].district, 'Uttarkashi');
  assert.equal(entries[0].teamCode, 'UTF036, UTF061');
  assert.equal(entries[0].noOfDays, 7); // 28 Nov 2026 to 4 Dec 2026 inclusive
  assert.match(entries[0].dailyRemarks, /T36 will start today/);
  assert.match(entries[0].dailyRemarks, /T61will on 2 Dev 2026/);
  assert.equal(entries[0].teamType, 'Local');

  // Verify AC 19 had Sr No normalized cleanly despite raw CSV col 0 typo ("2")
  const ac19 = entries.find((e) => e.acNo === 19);
  assert.ok(ac19);
  assert.equal(ac19.acName, 'Raipur');
  assert.equal(ac19.srNo, 19);

  // Verify last AC
  assert.equal(entries[69].acNo, 70);
  assert.equal(entries[69].acName, 'Khatima');
  assert.equal(entries[69].surveyStatus, 'Ongoing');

  // Verify no #REF! leaked into remarks or teamType
  assert.ok(entries.every((e) => !e.dailyRemarks.includes('#REF!') && !e.teamType.includes('#REF!')));

  // Verify unique deterministic IDs
  const uniqueIds = new Set(entries.map((e) => e.id));
  assert.equal(uniqueIds.size, 70);

  // Verify KPI totals
  const kpis = computePlanningKpis(entries);
  assert.equal(kpis.totalAcs, 70);
  assert.equal(kpis.completedAcs, 60);
  assert.equal(kpis.ongoingAcs, 10);
  assert.equal(kpis.zoneBreakdown.length, 2);
});

test('Planning Sheet RBAC enforces 3-tier Super User, revocable State Head, and selected Coordinator edit rules', () => {
  // Viewing within state
  assert.equal(canViewPlanningSheet('super_admin', 'ALL', 'Uttarakhand'), true);
  assert.equal(canViewPlanningSheet('state_head', 'ALL', 'Uttarakhand'), true);
  assert.equal(canViewPlanningSheet('state_head', 'Uttarakhand', 'Uttarakhand'), true);
  assert.equal(canViewPlanningSheet('state_head', 'Uttar Pradesh', 'Uttarakhand'), false);
  assert.equal(canViewPlanningSheet('coordinator', 'Uttarakhand', 'Uttarakhand'), true);
  assert.equal(canViewPlanningSheet('coordinator', 'Uttar Pradesh', 'Uttarakhand'), false);

  // Super User always has edit access
  assert.equal(canEditPlanningSheet('super_admin', 'ALL', 'Uttarakhand', false), true);
  assert.equal(canEditPlanningSheet('super_admin', 'ALL', 'Kerala', false), true);

  // State Head edit access respects Super User grant/revocation
  assert.equal(canEditPlanningSheet('state_head', 'ALL', 'Uttarakhand', true), true);
  assert.equal(canEditPlanningSheet('state_head', 'Uttarakhand', 'Uttarakhand', true), true);
  assert.equal(canEditPlanningSheet('state_head', 'Uttarakhand', 'Uttarakhand', false), false);
  assert.equal(canEditPlanningSheet('state_head', 'Uttar Pradesh', 'Uttarakhand', true), false);

  // Selected coordinators
  assert.equal(canEditPlanningSheet('coordinator', 'Uttarakhand', 'Uttarakhand', true), true);
  assert.equal(canEditPlanningSheet('coordinator', 'Uttarakhand', 'Uttarakhand', false), false);
  assert.equal(canEditPlanningSheet('coordinator', 'Uttar Pradesh', 'Uttarakhand', true), false);

  // Default Uttarakhand editors
  assert.equal(isDefaultPlanningEditor('Uttarakhand', 'Rishav'), true);
  assert.equal(isDefaultPlanningEditor('Uttarakhand', 'Sony Amar'), true);
  assert.equal(isDefaultPlanningEditor('Uttarakhand', 'Manish Awasthi'), false);
  assert.equal(isDefaultPlanningEditor('Uttarakhand', 'Aakriti Aggarwal'), false);
});

test('computePlanningDistrictSummaries and computePlanningCoordinatorWorkloads aggregate Uttarakhand baseline data', () => {
  const csvPath = path.join(
    process.cwd(),
    'public',
    'assets',
    'aistudio',
    'Copy_of_KAF_UT_AE_2027_R3_Planning_Sheet_Baseline_CAPI_Survey_f352ccdc',
  );
  const entries = parsePlanningSheetCsv(fs.readFileSync(csvPath, 'utf8'), 'Uttarakhand');
  const districts = computePlanningDistrictSummaries(entries);
  assert.ok(districts.length >= 13, `Expected 13 districts, got ${districts.length}`);
  assert.equal(
    districts.reduce((sum, d) => sum + d.totalAcs, 0),
    70,
  );

  const workloads = computePlanningCoordinatorWorkloads(entries);
  assert.ok(workloads.length >= 4, `Expected >= 4 coordinator rows, got ${workloads.length}`);
  assert.ok(workloads.some((w) => w.totalAcs > 0));
});

test('computeSurveyDays, validation, filters, and CSV round-trip work accurately', () => {
  assert.equal(computeSurveyDays('28 Nov 2026', '4 Dec 2026'), 7);
  assert.equal(computeSurveyDays('4 Nov 2026', '14th Nov 2026'), 11);
  assert.equal(computeSurveyDays('13 Dec 2026', ''), 0);

  assert.ok(
    validatePlanningEntryInput({
      acNo: 0,
      acName: 'Test',
      zone: 'Garhwal',
      district: 'Dehradun',
    }),
  );
  assert.ok(
    validatePlanningEntryInput({
      acNo: 71,
      acName: 'Test AC',
      zone: 'Garhwal',
      district: 'Dehradun',
      questionnaireLink: 'javascript:alert(1)',
    }),
  );
  assert.equal(
    validatePlanningEntryInput({
      acNo: 71,
      acName: 'Test AC',
      zone: 'Garhwal',
      district: 'Dehradun',
      questionnaireLink: 'https://forms.example.com/uk-71',
    }),
    null,
  );

  const csvPath = path.join(
    process.cwd(),
    'public',
    'assets',
    'aistudio',
    'Copy_of_KAF_UT_AE_2027_R3_Planning_Sheet_Baseline_CAPI_Survey_f352ccdc',
  );
  const entries = parsePlanningSheetCsv(fs.readFileSync(csvPath, 'utf8'), 'Uttarakhand');
  const ongoing = filterPlanningEntries(entries, {
    search: '',
    zone: 'ALL',
    district: 'ALL',
    priority: 'ALL',
    surveyStatus: 'Ongoing',
    coordinator: 'ALL',
  });
  assert.equal(ongoing.length, 10);

  const exported = exportPlanningEntriesToCsv(ongoing);
  const reimported = parsePlanningSheetCsv(exported, 'Uttarakhand');
  assert.equal(reimported.length, 10);
  assert.equal(reimported[0].acNo, ongoing[0].acNo);
  assert.equal(reimported[0].dailyRemarks, ongoing[0].dailyRemarks);
});
