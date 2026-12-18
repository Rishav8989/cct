import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildMultiStateStarterAgents, parseCctSheetCsv } from './cctLogic';
import {
  buildActiveTeamMorningUpdates,
  buildMorningUpdateId,
  canEditMorningUpdateRemark,
  exportMorningUpdateToCsv,
  formatMorningUpdateBrief,
  MORNING_UPDATE_HEADERS,
} from './morningUpdateLogic';

const csvPath = path.join(process.cwd(), 'public', 'assets', 'aistudio', 'CCT_Uttarakhand_ae909368');
const csvContent = fs.readFileSync(csvPath, 'utf8');
const ukAgents = parseCctSheetCsv(csvContent);
const allIndiaAgents = buildMultiStateStarterAgents(ukAgents);

test('generates morning update strictly from active teams only and excludes inactive-only teams', () => {
  const result = buildActiveTeamMorningUpdates(allIndiaAgents, {
    role: 'state_head',
    coordinatorName: '',
    assignedState: 'Uttarakhand',
    activeState: 'Uttarakhand',
    cutoffDay: 14,
  });

  // Uttarakhand has 13 teams with >=1 Active agent; UTF060, UTF088, UTF092 have 0 Active agents
  assert.equal(result.rows.length, 13);
  const codes = new Set(result.rows.map((r) => r.teamCode));
  assert.equal(codes.has('UTF062'), true);
  assert.equal(codes.has('UTF060'), false);
  assert.equal(codes.has('UTF088'), false);
  assert.equal(codes.has('UTF092'), false);

  // Team Strength reflects ONLY Active agents (UTF062 has 8 Active out of 9 total)
  const utf062 = result.rows.find((r) => r.teamCode === 'UTF062');
  assert.ok(utf062);
  assert.equal(utf062.teamStrength, 8);
  assert.equal(utf062.teamCoordinator, 'Sony Amar');
  assert.equal(utf062.zone, 'Garhwal');
  assert.equal(utf062.acName, 'Mussoorie');
  assert.equal(utf062.surveyStatus, 'Ongoing');
});

test('scopes morning update to coordinator teams and filters by particular field cleanly', () => {
  const sonyResult = buildActiveTeamMorningUpdates(allIndiaAgents, {
    role: 'coordinator',
    coordinatorName: 'Sony Amar',
    assignedState: 'Uttarakhand',
    activeState: 'Uttarakhand',
    cutoffDay: 14,
  });

  // Sony Amar has UTF062, UTF043, UTF048
  assert.equal(sonyResult.rows.length, 3);
  assert.ok(sonyResult.rows.every((r) => r.teamCoordinator === 'Sony Amar'));
  assert.equal(sonyResult.availableFields.length, 3);

  // Filter to one particular field (e.g. Dehradun — Mussoorie)
  const targetFieldKey = sonyResult.rows.find((r) => r.teamCode === 'UTF062')!.fieldKey;
  const fieldFiltered = buildActiveTeamMorningUpdates(allIndiaAgents, {
    role: 'coordinator',
    coordinatorName: 'Sony Amar',
    assignedState: 'Uttarakhand',
    activeState: 'Uttarakhand',
    cutoffDay: 14,
    selectedFieldKey: targetFieldKey,
  });
  assert.equal(fieldFiltered.rows.length, 1);
  assert.equal(fieldFiltered.rows[0].srNo, 1);
  assert.equal(fieldFiltered.rows[0].teamCode, 'UTF062');
});

test('persists and overrides only Operational Remarks per date and enforces RBAC edit scope', () => {
  const savedRemarks = [
    {
      id: buildMorningUpdateId('Uttarakhand', '14 Dec 2026', 'UTF062'),
      state: 'Uttarakhand',
      updateDate: '14 Dec 2026',
      teamCode: 'UTF062',
      coordinatorName: 'Sony Amar',
      operationalRemarks: 'Custom field remark for 14 Dec deployment',
    },
  ];

  const dec14 = buildActiveTeamMorningUpdates(allIndiaAgents, {
    role: 'state_head',
    coordinatorName: '',
    assignedState: 'Uttarakhand',
    activeState: 'Uttarakhand',
    cutoffDay: 14,
    savedRemarks,
  });
  const dec15 = buildActiveTeamMorningUpdates(allIndiaAgents, {
    role: 'state_head',
    coordinatorName: '',
    assignedState: 'Uttarakhand',
    activeState: 'Uttarakhand',
    cutoffDay: 15,
    savedRemarks,
  });

  const row14 = dec14.rows.find((r) => r.teamCode === 'UTF062')!;
  const row15 = dec15.rows.find((r) => r.teamCode === 'UTF062')!;
  assert.equal(row14.operationalRemarks, 'Custom field remark for 14 Dec deployment');
  assert.notEqual(row15.operationalRemarks, 'Custom field remark for 14 Dec deployment');

  // Role permission checks
  assert.equal(
    canEditMorningUpdateRemark('coordinator', row14, 'Sony Amar', 'Uttarakhand'),
    true,
  );
  assert.equal(
    canEditMorningUpdateRemark('coordinator', row14, 'Manish Awasthi', 'Uttarakhand'),
    false,
  );
  assert.equal(
    canEditMorningUpdateRemark('coordinator', row14, 'Sony Amar', 'Punjab'),
    false,
  );
  assert.equal(
    canEditMorningUpdateRemark('state_head', row14, '', 'Uttarakhand'),
    true,
  );
  assert.equal(
    canEditMorningUpdateRemark('state_head', row14, '', 'Maharashtra'),
    false,
  );
});

test('exports exact 12-column Morning Update CSV matching Kamakhya Morning Updates format and brief text', () => {
  const result = buildActiveTeamMorningUpdates(allIndiaAgents, {
    role: 'state_head',
    coordinatorName: '',
    assignedState: 'Punjab',
    activeState: 'Punjab',
    cutoffDay: 14,
  });

  assert.ok(result.rows.length >= 1);
  const csv = exportMorningUpdateToCsv(result.rows);
  const lines = csv.split('\n');
  assert.equal(lines[0], MORNING_UPDATE_HEADERS.join(','));
  assert.equal(lines.length, result.rows.length + 1);

  const brief = formatMorningUpdateBrief(
    result.rows,
    'Punjab',
    result.updateDate,
    'All Active Fields',
  );
  assert.match(brief, /\*MORNING UPDATE — PUNJAB\*/);
  assert.match(brief, /14 Dec 2026/);
  assert.match(brief, /Remarks:/);
});
