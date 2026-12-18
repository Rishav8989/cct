import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeCapiAcSummaries,
  computeCapiKpis,
  computeVotersFromPercentage,
  exportCapiEntriesToCsv,
  filterCapiEntries,
  hasCapiSheetAccess,
  normalizeCapiCategory,
  parseCapiInputSheetCsv,
  scopeCapiEntriesByAccess,
  validateCapiEntryInput,
} from './capiLogic';
import type { RoleAssignment } from './types';

const SAMPLE_CSV = `AC No,Manglore,Caste,Category,Caste Percentage,Total Voter by Caste,Total Voters per AC,,Caste,
1,Purola (SC),Rajput,GEN,46.0%,"33,694","73,247",,Rajput,GEN
1,Purola (SC),Brahmin,GEN,17.0%,"12,452","73,247",,Brahmin,GEN
26,B.H.E.L. Ranipur,"Rajput (Chauhan, Pahari & Purvanchali)",GEN,20.0%,"25,752","128,760",,,
26,B.H.E.L. Ranipur,Christian,Min,1.0%,"1,288","128,760",,,
31,Roorkee,Others,,4.0%,"3,588","89,700",,,
44,Pithoragarh,Sikh,GEN,1.0%,921,"92,149",,,
44,Pithoragarh,Sikh,GEN,1.0%,921,"92,149",,,`;

test('parseCapiInputSheetCsv parses quoted commas, normalizes Min->MIN, and deduplicates duplicate row IDs', () => {
  const entries = parseCapiInputSheetCsv(SAMPLE_CSV, 'Uttarakhand');
  assert.equal(entries.length, 7);

  const quoted = entries.find((e) => e.acNo === 26 && e.caste.includes('Chauhan'));
  assert.ok(quoted);
  assert.equal(quoted.caste, 'Rajput (Chauhan, Pahari & Purvanchali)');
  assert.equal(quoted.totalVoterByCaste, 25752);
  assert.equal(quoted.totalVotersPerAc, 128760);

  const christian = entries.find((e) => e.caste === 'Christian');
  assert.equal(christian?.category, 'MIN');

  const unassigned = entries.find((e) => e.acNo === 31 && e.caste === 'Others');
  assert.equal(unassigned?.category, '');

  const sikhRows = entries.filter((e) => e.acNo === 44 && e.caste === 'Sikh');
  assert.equal(sikhRows.length, 2);
  assert.notEqual(sikhRows[0].id, sikhRows[1].id);
});

test('parseCapiInputSheetCsv parses the real attached Uttarakhand 70-AC CAPI Input Sheet completely', () => {
  const csvPath = path.join(
    process.cwd(),
    'public',
    'assets',
    'aistudio',
    'Copy_of_KAF_UT_AE_2027_R1_R2_R3_CAPI_Inputsheet_V1_dec6b791',
  );
  const raw = fs.readFileSync(csvPath, 'utf8');
  const entries = parseCapiInputSheetCsv(raw, 'Uttarakhand');

  assert.equal(entries.length, 844);
  const uniqueIds = new Set(entries.map((e) => e.id));
  assert.equal(uniqueIds.size, 844);

  const acSummaries = computeCapiAcSummaries(entries);
  assert.equal(acSummaries.length, 70);
  assert.equal(acSummaries[0].acNo, 1);
  assert.equal(acSummaries[0].acName, 'Purola (SC)');
  assert.equal(acSummaries[69].acNo, 70);
  assert.equal(acSummaries[69].acName, 'Khatima');

  const kpis = computeCapiKpis(entries);
  assert.equal(kpis.acCount, 70);
  assert.equal(kpis.entryCount, 844);
  assert.ok(kpis.totalElectorate > 7_000_000);
});

test('hasCapiSheetAccess allows State Heads and only explicitly selected Coordinators in matching state', () => {
  const assignments: RoleAssignment[] = [
    {
      id: 'sony_amar_uk_cct_org',
      email: 'sony.amar.uk@cct.org',
      role: 'coordinator',
      state: 'Uttarakhand',
      coordinatorName: 'Sony Amar',
      active: true,
      canAccessCapiSheet: true,
    },
    {
      id: 'manish_awasthi_uk_cct_org',
      email: 'manish.awasthi.uk@cct.org',
      role: 'coordinator',
      state: 'Uttarakhand',
      coordinatorName: 'Manish Awasthi',
      active: true,
      canAccessCapiSheet: false,
    },
  ];

  // National Head has access to any state
  assert.equal(
    hasCapiSheetAccess({
      role: 'state_head',
      assignedState: 'ALL',
      activeState: 'Uttarakhand',
      coordinatorName: 'National Head',
      roleAssignments: assignments,
      mode: 'sandbox',
    }),
    true,
  );

  // State Head locked to Uttar Pradesh cannot access Uttarakhand
  assert.equal(
    hasCapiSheetAccess({
      role: 'state_head',
      assignedState: 'Uttar Pradesh',
      activeState: 'Uttarakhand',
      coordinatorName: 'Uttar Pradesh Head',
      roleAssignments: assignments,
      mode: 'sandbox',
    }),
    false,
  );

  // Selected coordinator Sony Amar HAS access in Uttarakhand
  assert.equal(
    hasCapiSheetAccess({
      role: 'coordinator',
      assignedState: 'Uttarakhand',
      activeState: 'Uttarakhand',
      coordinatorName: 'Sony Amar',
      roleAssignments: assignments,
      mode: 'sandbox',
    }),
    true,
  );

  // Non-selected coordinator Manish Awasthi does NOT have access
  assert.equal(
    hasCapiSheetAccess({
      role: 'coordinator',
      assignedState: 'Uttarakhand',
      activeState: 'Uttarakhand',
      coordinatorName: 'Manish Awasthi',
      roleAssignments: assignments,
      mode: 'sandbox',
    }),
    false,
  );

  // Cloud mode checks cloudUserCanAccessCapi strictly
  assert.equal(
    hasCapiSheetAccess({
      role: 'coordinator',
      assignedState: 'Uttarakhand',
      activeState: 'Uttarakhand',
      coordinatorName: 'Sony Amar',
      cloudUserCanAccessCapi: false,
      roleAssignments: assignments,
      mode: 'cloud',
    }),
    false,
  );

  // Super User always has access regardless of state or flags
  assert.equal(
    hasCapiSheetAccess({
      role: 'super_admin',
      assignedState: 'ALL',
      activeState: 'Uttarakhand',
      coordinatorName: 'Super User',
      cloudUserCanAccessCapi: false,
      roleAssignments: assignments,
      mode: 'cloud',
    }),
    true,
  );

  // State Head CAPI access can be revoked by Super User in both Cloud and Sandbox
  const revokedHeadAssignments: RoleAssignment[] = [
    ...assignments,
    {
      id: 'statehead_uk_cct_org',
      email: 'statehead.uk@cct.org',
      role: 'state_head',
      state: 'Uttarakhand',
      coordinatorName: 'Uttarakhand State Head',
      active: true,
      canAccessCapiSheet: false,
      canEditPlanningSheet: false,
    },
  ];

  assert.equal(
    hasCapiSheetAccess({
      role: 'state_head',
      assignedState: 'Uttarakhand',
      activeState: 'Uttarakhand',
      coordinatorName: 'Uttarakhand State Head',
      roleAssignments: revokedHeadAssignments,
      mode: 'sandbox',
    }),
    false,
  );

  assert.equal(
    hasCapiSheetAccess({
      role: 'state_head',
      assignedState: 'Uttarakhand',
      activeState: 'Uttarakhand',
      coordinatorName: 'Uttarakhand State Head',
      cloudUserCanAccessCapi: false,
      roleAssignments: revokedHeadAssignments,
      mode: 'cloud',
    }),
    false,
  );
});

test('filter, voter calculation, validation, and CSV export round-trip work accurately', () => {
  const entries = parseCapiInputSheetCsv(SAMPLE_CSV, 'Uttarakhand');
  const scoped = scopeCapiEntriesByAccess(entries, 'Uttarakhand', true);
  assert.equal(scoped.length, 7);
  assert.equal(scopeCapiEntriesByAccess(entries, 'Uttarakhand', false).length, 0);

  const onlyMin = filterCapiEntries(scoped, { search: '', acNo: 'ALL', category: 'MIN' });
  assert.equal(onlyMin.length, 1);
  assert.equal(onlyMin[0].caste, 'Christian');

  assert.equal(computeVotersFromPercentage(73247, 46.0), 33694);
  assert.equal(normalizeCapiCategory('Min'), 'MIN');

  assert.ok(
    validateCapiEntryInput({
      acNo: 0,
      acName: 'Test',
      caste: 'Rajput',
      category: 'GEN',
      castePercentage: 10,
      totalVoterByCaste: 100,
      totalVotersPerAc: 1000,
    }),
  );
  assert.equal(
    validateCapiEntryInput({
      acNo: 1,
      acName: 'Purola (SC)',
      caste: 'Rajput',
      category: 'GEN',
      castePercentage: 46,
      totalVoterByCaste: 33694,
      totalVotersPerAc: 73247,
    }),
    null,
  );

  const exported = exportCapiEntriesToCsv(scoped);
  const reparsed = parseCapiInputSheetCsv(exported, 'Uttarakhand');
  assert.equal(reparsed.length, scoped.length);
});
