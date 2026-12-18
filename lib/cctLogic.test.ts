import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildAllStateRoleAssignments,
  buildMultiStateStarterAgents,
  calculateBlankCellsTillDay,
  calculatePresentDays,
  canEditAgentField,
  computeCoordinatorSummaries,
  computeKpiMetrics,
  computeStateSummaries,
  emailToAssignmentId,
  exportAgentsToCsv,
  filterAgentsForSession,
  parseCctSheetCsv,
  sanitizeAgentPayload,
  scopeAgentsByRole,
  validateNewAgentInput,
} from './cctLogic';
import { INDIA_STATE_SHAPES, canAccessState, normalizeIndianState } from './indiaStates';
import type { FilterState } from './types';

const csvPath = path.join(process.cwd(), 'public', 'assets', 'aistudio', 'CCT_Uttarakhand_ae909368');
const csvContent = fs.readFileSync(csvPath, 'utf8');
const parsedAgents = parseCctSheetCsv(csvContent);
const multiStateAgents = buildMultiStateStarterAgents(parsedAgents);

const defaultFilters: FilterState = {
  search: '',
  status: 'ALL',
  teamCode: 'ALL',
  coordinator: 'ALL',
  level: 'ALL',
  pendingContractOnly: false,
  blankTodayOnly: false,
};

test('parses all 113 non-empty agent rows from CCT Uttarakhand sheet', () => {
  assert.equal(parsedAgents.length, 113);
  const kaf740 = parsedAgents.find((a) => a.employeeCode === 'KAF-740');
  assert.ok(kaf740);
  assert.equal(kaf740.state, 'Uttarakhand');
  assert.equal(kaf740.agentName, 'Abhishek Kumar Suman');
  assert.equal(kaf740.teamCode, 'UTF062');
  assert.equal(kaf740.coordinatorName, 'Sony Amar');
  assert.equal(calculatePresentDays(kaf740.attendance), 13);
  assert.equal(calculateBlankCellsTillDay(kaf740.attendance, 14), 0);

  const kaf3551 = parsedAgents.find((a) => a.employeeCode === 'KAF-3551');
  assert.ok(kaf3551);
  assert.equal(calculatePresentDays(kaf3551.attendance), 12);
  assert.equal(calculateBlankCellsTillDay(kaf3551.attendance, 14), 2);
});

test('includes all 36 Indian States & Union Territories and computes state summaries', () => {
  assert.equal(INDIA_STATE_SHAPES.length, 36);
  assert.equal(normalizeIndianState('Uttrakhand'), 'Uttarakhand');
  assert.equal(normalizeIndianState('J&K'), 'Jammu and Kashmir');
  assert.equal(normalizeIndianState('UP'), 'Uttar Pradesh');

  const summaries = computeStateSummaries(multiStateAgents, [], [], 14);
  assert.equal(summaries.length, 36);

  const uk = summaries.find((s) => s.stateName === 'Uttarakhand');
  const up = summaries.find((s) => s.stateName === 'Uttar Pradesh');
  const goa = summaries.find((s) => s.stateName === 'Goa');
  const kerala = summaries.find((s) => s.stateName === 'Kerala');
  assert.equal(uk?.totalAgents, 113);
  assert.equal(up?.totalAgents, 6);
  assert.ok((goa?.totalAgents ?? 0) >= 2);
  assert.ok((kerala?.totalAgents ?? 0) >= 2);
  assert.ok(summaries.every((s) => s.totalAgents >= 2 && s.coordinators.length >= 1));

  // Unique IDs across all generated multi-state agents
  const idSet = new Set(multiStateAgents.map((a) => a.id));
  assert.equal(idSet.size, multiStateAgents.length);

  // Role permissions cover bootstrapped Super Users, all 36 State Heads, and Coordinators across all 36 states
  const roles = buildAllStateRoleAssignments(multiStateAgents);
  const superUsers = roles.filter((r) => r.state === 'ALL' && r.role === 'super_admin' && r.active);
  assert.ok(superUsers.length >= 2);
  for (const shape of INDIA_STATE_SHAPES) {
    assert.ok(
      roles.some((r) => r.role === 'state_head' && r.state === shape.name && r.active),
      `Missing State Head permission for ${shape.name}`,
    );
    assert.ok(
      roles.some((r) => r.role === 'coordinator' && r.state === shape.name && r.active),
      `Missing Coordinator permission for ${shape.name}`,
    );
  }
});

test('scopes agents strictly by state, role, and coordinator name', () => {
  // National head ('ALL') can inspect every state or filter to a selected state
  const nationalAll = scopeAgentsByRole(multiStateAgents, 'state_head', '', 'ALL');
  assert.equal(nationalAll.length, multiStateAgents.length);

  const nationalUp = scopeAgentsByRole(multiStateAgents, 'state_head', '', 'ALL', 'Uttar Pradesh');
  assert.equal(nationalUp.length, 6);
  assert.ok(nationalUp.every((a) => a.state === 'Uttar Pradesh'));

  // State Head assigned to Uttar Pradesh ONLY sees Uttar Pradesh even if activeState is passed
  const upStateHead = scopeAgentsByRole(
    multiStateAgents,
    'state_head',
    '',
    'Uttar Pradesh',
    'Uttarakhand',
  );
  assert.equal(upStateHead.length, 6);
  assert.ok(upStateHead.every((a) => a.state === 'Uttar Pradesh'));

  // Coordinator in Uttarakhand ONLY sees her team in Uttarakhand
  const sonyView = scopeAgentsByRole(multiStateAgents, 'coordinator', 'Sony Amar', 'Uttarakhand');
  assert.ok(sonyView.length > 0 && sonyView.length < 113);
  assert.ok(sonyView.every((a) => a.state === 'Uttarakhand' && a.coordinatorName === 'Sony Amar'));

  // Coordinator with matching name in wrong state sees zero agents
  const wrongStateCoord = scopeAgentsByRole(
    multiStateAgents,
    'coordinator',
    'Sony Amar',
    'Maharashtra',
  );
  assert.equal(wrongStateCoord.length, 0);

  const unassignedCoordinator = scopeAgentsByRole(multiStateAgents, 'coordinator', '', 'Uttarakhand');
  assert.equal(unassignedCoordinator.length, 0);
});

test('enforces state-level and field-level RBAC edit permissions', () => {
  const kaf740 = multiStateAgents.find((a) => a.employeeCode === 'KAF-740')!; // Uttarakhand, Sony Amar
  const kaf4681 = multiStateAgents.find((a) => a.employeeCode === 'KAF-4681')!; // Uttarakhand, Manish Awasthi
  const upf101 = multiStateAgents.find((a) => a.employeeCode === 'UPF-101')!; // Uttar Pradesh, Priya Tiwari

  // State access control checks
  assert.equal(canAccessState('state_head', 'ALL', 'Maharashtra'), true);
  assert.equal(canAccessState('state_head', 'Uttar Pradesh', 'Uttar Pradesh'), true);
  assert.equal(canAccessState('state_head', 'Uttar Pradesh', 'Uttarakhand'), false);
  assert.equal(canAccessState('coordinator', 'Uttarakhand', 'Uttar Pradesh'), false);

  // Sony Amar can edit attendance & remark on her own agent in Uttarakhand
  assert.equal(
    canEditAgentField('coordinator', kaf740, 'Sony Amar', 'attendance', 'Uttarakhand'),
    true,
  );
  assert.equal(
    canEditAgentField('coordinator', kaf740, 'Sony Amar', 'additionalRemark', 'Uttarakhand'),
    true,
  );
  // Sony Amar cannot reassign coordinator or edit employee code
  assert.equal(
    canEditAgentField('coordinator', kaf740, 'Sony Amar', 'coordinatorName', 'Uttarakhand'),
    false,
  );
  assert.equal(
    canEditAgentField('coordinator', kaf740, 'Sony Amar', 'employeeCode', 'Uttarakhand'),
    false,
  );
  // Sony Amar cannot edit Manish Awasthi's agent
  assert.equal(
    canEditAgentField('coordinator', kaf4681, 'Sony Amar', 'attendance', 'Uttarakhand'),
    false,
  );

  // UP State Head can edit UP agents, but CANNOT edit Uttarakhand agents
  assert.equal(
    canEditAgentField('state_head', upf101, '', 'coordinatorName', 'Uttar Pradesh'),
    true,
  );
  assert.equal(
    canEditAgentField('state_head', kaf4681, '', 'coordinatorName', 'Uttar Pradesh'),
    false,
  );

  // National Head ('ALL') can edit agents in any state
  assert.equal(canEditAgentField('state_head', kaf4681, '', 'coordinatorName', 'ALL'), true);
  assert.equal(canEditAgentField('state_head', upf101, '', 'coordinatorName', 'ALL'), true);
});

test('filters agents by search, team, status, and pending contract', () => {
  const filtered = filterAgentsForSession(parsedAgents, 'state_head', '', {
    ...defaultFilters,
    search: 'Abhishek',
    teamCode: 'UTF062',
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].employeeCode, 'KAF-740');
});

test('computes KPI metrics and coordinator summaries accurately', () => {
  const kpis = computeKpiMetrics(parsedAgents, 14);
  assert.equal(kpis.totalAgents, 113);
  assert.ok(kpis.activeAgents > 50);
  assert.ok(kpis.pendingContracts > 0);

  const summaries = computeCoordinatorSummaries(parsedAgents, 14);
  const names = summaries.map((s) => s.coordinatorName);
  assert.ok(names.includes('Rishav'));
  assert.ok(names.includes('Sony Amar'));
  assert.ok(names.includes('Manish Awasthi'));
  assert.ok(names.includes('Aakriti Aggarwal'));
  assert.ok(names.includes('Unassigned'));
});

test('validates required inputs and rejects invalid codes', () => {
  const bad = validateNewAgentInput({
    state: 'Atlantis',
    employeeCode: 'bad code!',
    agentName: '',
    teamCode: 'UTF062',
    projectArea: 'Uttarakhand',
    coordinatorName: 'Sony Amar',
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.state);
  assert.ok(bad.errors.employeeCode);
  assert.ok(bad.errors.agentName);

  const good = validateNewAgentInput({
    state: 'Uttar Pradesh',
    employeeCode: 'UPF-10099',
    agentName: 'Priya Rawat',
    teamCode: 'UPF011',
    projectArea: 'Lucknow',
    coordinatorName: 'Priya Tiwari',
  });
  assert.equal(good.valid, true);
});

test('exports and re-parses CSV cleanly without losing state or attendance', () => {
  const upOnly = multiStateAgents.filter((a) => a.state === 'Uttar Pradesh');
  const exported = exportAgentsToCsv(upOnly, 14);
  const reparsed = parseCctSheetCsv(exported);
  assert.equal(reparsed.length, upOnly.length);
  assert.ok(reparsed.every((a) => a.state === 'Uttar Pradesh'));

  const orig = upOnly.find((a) => a.employeeCode === 'UPF-101')!;
  const roundtrip = reparsed.find((a) => a.employeeCode === 'UPF-101')!;
  assert.equal(calculatePresentDays(roundtrip.attendance), calculatePresentDays(orig.attendance));
});

test('normalizes email to deterministic Firestore document ID', () => {
  assert.equal(emailToAssignmentId('Rishav@KamakhyaAnalytics.com'), 'rishav_kamakhyaanalytics_com');
});

test('sanitizes payloads to blueprint max lengths and canonical states', () => {
  const sample = {
    ...parsedAgents[0],
    state: 'Uttrakhand',
    additionalRemark: 'x'.repeat(800),
    pendingContract: 99,
  };
  const sanitized = sanitizeAgentPayload(sample);
  assert.equal(sanitized.state, 'Uttarakhand');
  assert.equal(sanitized.additionalRemark.length, 500);
  assert.equal(sanitized.pendingContract, 0);
});
