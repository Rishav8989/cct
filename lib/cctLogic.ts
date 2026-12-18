import { isDefaultCapiCoordinator } from './capiLogic';
import { isDefaultPlanningEditor } from './planningLogic';
import {
  ALL_STATES_SCOPE,
  DEFAULT_STATE,
  hasNationalAccess,
  INDIA_STATE_SHAPES,
  isStateLeadership,
  matchKnownIndianState,
  normalizeIndianState,
} from './indiaStates';
import type {
  AgentLevel,
  AgentRecord,
  AgentStatus,
  AttendanceStatus,
  CoordinatorSummary,
  DecemberDay,
  ExpenseStatus,
  FilterState,
  KpiMetrics,
  RoleAssignment,
  StateSummary,
  UserRole,
} from './types';

export const DEFAULT_CUTOFF_DAY = 14; // 14-Dec-26 from sheet

export const ATTENDANCE_OPTIONS: AttendanceStatus[] = [
  'Present',
  'Present but not Working',
  'Absent',
  'Left Job',
  'NA',
  '',
];

export const DECEMBER_DAYS: DecemberDay[] = Array.from({ length: 31 }, (_, i) => {
  const day = i + 1;
  // Dec 1, 2026 is a Tuesday
  const weekdays = ['Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'Monday'];
  const shortWeekdays = ['Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon'];
  const idx = i % 7;
  return {
    day,
    dateLabel: `${day}-Dec-26`,
    weekdayLabel: weekdays[idx],
    shortWeekday: shortWeekdays[idx],
  };
});

export const BLUEPRINT_LIMITS = {
  employeeCodeMax: 40,
  employeeCodePattern: /^[A-Za-z0-9_\-]+$/,
  teamCodeMax: 32,
  agentNameMax: 120,
  projectAreaMax: 80,
  stateMax: 80,
  dateMax: 32,
  coordinatorNameMax: 120,
  remarkMax: 500,
  emailMax: 200,
  displayNameMax: 120,
} as const;

export function emailToAssignmentId(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

export function normalizeAttendanceValue(raw: string | undefined): AttendanceStatus {
  const trimmed = (raw ?? '').trim();
  if (
    trimmed === 'Present' ||
    trimmed === 'Present but not Working' ||
    trimmed === 'Absent' ||
    trimmed === 'Left Job' ||
    trimmed === 'NA'
  ) {
    return trimmed;
  }
  return '';
}

export function normalizeAgentStatus(raw: string | undefined): AgentStatus {
  const trimmed = (raw ?? '').trim();
  if (trimmed === 'Active' || trimmed === 'Inactive') return trimmed;
  return '';
}

export function normalizeAgentLevel(raw: string | undefined): AgentLevel {
  const trimmed = (raw ?? '').trim();
  if (trimmed === 'Team Leader' || trimmed === 'Field Associate') return trimmed;
  return '';
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells;
}

export function parseCctSheetCsv(
  csvText: string,
  defaultState: string = DEFAULT_STATE,
): AgentRecord[] {
  const lines = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  if (lines.length < 3) return [];

  const canonicalDefaultState = normalizeIndianState(defaultState, DEFAULT_STATE);
  // Row 0 = date headers, Row 1 = column headers, Row 2+ = agent data
  const records: AgentRecord[] = [];
  const seenIds = new Map<string, number>();

  for (let r = 2; r < lines.length; r++) {
    const rawLine = lines[r];
    if (!rawLine || !rawLine.trim()) continue;

    const cols = parseCsvLine(rawLine);
    const srNo = Number.parseInt((cols[0] ?? '').trim(), 10);
    const employeeCode = (cols[1] ?? '').trim();
    if (!employeeCode || Number.isNaN(srNo)) {
      continue;
    }

    const attendance: Record<string, AttendanceStatus> = {};
    for (let d = 1; d <= 31; d++) {
      const val = normalizeAttendanceValue(cols[9 + d]);
      if (val !== '') {
        attendance[String(d)] = val;
      }
    }

    const projectArea = (cols[5] ?? '').trim().slice(0, BLUEPRINT_LIMITS.projectAreaMax);
    const optionalStateCol = (cols[46] ?? '').trim();
    const resolvedState =
      matchKnownIndianState(optionalStateCol) ??
      matchKnownIndianState(projectArea) ??
      canonicalDefaultState;

    const baseId = employeeCode.replace(/[^A-Za-z0-9_\-]/g, '_');
    const count = (seenIds.get(baseId) ?? 0) + 1;
    seenIds.set(baseId, count);
    const id = count === 1 ? baseId : `${baseId}_${count}`;

    const pendingRaw = Number.parseInt((cols[44] ?? '').trim(), 10);

    records.push({
      id,
      state: resolvedState,
      srNo,
      employeeCode: employeeCode.slice(0, BLUEPRINT_LIMITS.employeeCodeMax),
      teamCode: (cols[2] ?? '').trim().slice(0, BLUEPRINT_LIMITS.teamCodeMax),
      agentName: (cols[3] ?? '').trim().slice(0, BLUEPRINT_LIMITS.agentNameMax),
      status: normalizeAgentStatus(cols[4]),
      projectArea,
      levels: normalizeAgentLevel(cols[6]),
      reJoiningDate: (cols[7] ?? '').trim().slice(0, BLUEPRINT_LIMITS.dateMax),
      exitDate: (cols[8] ?? '').trim().slice(0, BLUEPRINT_LIMITS.dateMax),
      coordinatorName: (cols[9] ?? '').trim().slice(0, BLUEPRINT_LIMITS.coordinatorNameMax),
      attendance,
      additionalRemark: (cols[41] ?? '').trim().slice(0, BLUEPRINT_LIMITS.remarkMax),
      pendingContract: pendingRaw === 1 ? 1 : 0,
    });
  }

  return records;
}

export function calculatePresentDays(attendance: Record<string, AttendanceStatus>): number {
  let count = 0;
  for (let d = 1; d <= 31; d++) {
    const val = attendance[String(d)];
    if (val === 'Present' || val === 'Present but not Working') {
      count++;
    }
  }
  return count;
}

export function calculateBlankCellsTillDay(
  attendance: Record<string, AttendanceStatus>,
  cutoffDay: number = DEFAULT_CUTOFF_DAY,
): number {
  let count = 0;
  const maxDay = Math.max(1, Math.min(31, cutoffDay));
  for (let d = 1; d <= maxDay; d++) {
    const val = attendance[String(d)] ?? '';
    if (val === '') {
      count++;
    }
  }
  return count;
}

export function computeDuplicateCounts(agents: AgentRecord[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const agent of agents) {
    const key = agent.employeeCode.trim().toUpperCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

export function scopeAgentsByRole(
  agents: AgentRecord[],
  role: UserRole,
  coordinatorName: string,
  assignedState: string = ALL_STATES_SCOPE,
  activeState?: string,
): AgentRecord[] {
  const national = hasNationalAccess(role, assignedState);
  const targetStateFilter = national
    ? activeState && activeState.trim().toUpperCase() !== ALL_STATES_SCOPE
      ? normalizeIndianState(activeState)
      : null
    : normalizeIndianState(assignedState, '');

  const stateMatched = targetStateFilter
    ? agents.filter((a) => normalizeIndianState(a.state) === targetStateFilter)
    : national
      ? agents
      : [];

  if (isStateLeadership(role)) {
    return stateMatched;
  }

  const target = coordinatorName.trim().toLowerCase();
  if (!target) return [];
  return stateMatched.filter((a) => a.coordinatorName.trim().toLowerCase() === target);
}

export function filterAgentsForSession(
  agents: AgentRecord[],
  role: UserRole,
  coordinatorName: string,
  filters: FilterState,
  cutoffDay: number = DEFAULT_CUTOFF_DAY,
  assignedState: string = ALL_STATES_SCOPE,
  activeState?: string,
): AgentRecord[] {
  const scoped = scopeAgentsByRole(agents, role, coordinatorName, assignedState, activeState);
  const query = filters.search.trim().toLowerCase();

  return scoped.filter((agent) => {
    if (query) {
      const hay = `${agent.employeeCode} ${agent.agentName} ${agent.teamCode} ${agent.coordinatorName} ${agent.state} ${agent.projectArea}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    if (filters.status === 'Active' && agent.status !== 'Active') return false;
    if (filters.status === 'Inactive' && agent.status !== 'Inactive') return false;
    if (filters.status === 'UnassignedStatus' && agent.status !== '') return false;

    if (filters.teamCode !== 'ALL' && agent.teamCode !== filters.teamCode) return false;

    if (isStateLeadership(role) && filters.coordinator !== 'ALL') {
      if (filters.coordinator === '__UNASSIGNED__') {
        if (agent.coordinatorName.trim() !== '') return false;
      } else if (agent.coordinatorName !== filters.coordinator) {
        return false;
      }
    }

    if (filters.level !== 'ALL' && agent.levels !== filters.level) return false;
    if (filters.pendingContractOnly && agent.pendingContract !== 1) return false;
    if (filters.blankTodayOnly && (agent.attendance[String(cutoffDay)] ?? '') !== '') return false;

    return true;
  });
}

export type EditableField =
  | 'attendance'
  | 'additionalRemark'
  | 'state'
  | 'employeeCode'
  | 'teamCode'
  | 'agentName'
  | 'status'
  | 'projectArea'
  | 'levels'
  | 'reJoiningDate'
  | 'exitDate'
  | 'coordinatorName'
  | 'pendingContract';

export function canEditAgentField(
  role: UserRole,
  agent: AgentRecord,
  sessionCoordinatorName: string,
  field: EditableField,
  assignedState: string = ALL_STATES_SCOPE,
): boolean {
  const agentState = normalizeIndianState(agent.state);
  const stateAllowed = hasNationalAccess(role, assignedState)
    ? true
    : normalizeIndianState(assignedState, '') === agentState;

  if (!stateAllowed) return false;
  if (isStateLeadership(role)) return true;

  const assignedToUser =
    sessionCoordinatorName.trim() !== '' &&
    agent.coordinatorName.trim().toLowerCase() === sessionCoordinatorName.trim().toLowerCase();
  if (!assignedToUser) return false;
  return field === 'attendance' || field === 'additionalRemark';
}

export function computeKpiMetrics(
  agents: AgentRecord[],
  cutoffDay: number = DEFAULT_CUTOFF_DAY,
): KpiMetrics {
  const dupMap = computeDuplicateCounts(agents);
  let activeAgents = 0;
  let inactiveAgents = 0;
  let presentToday = 0;
  let presentButNotWorkingToday = 0;
  let absentToday = 0;
  let blankToday = 0;
  let pendingContracts = 0;
  let duplicateCodes = 0;

  for (const agent of agents) {
    if (agent.status === 'Active') activeAgents++;
    else if (agent.status === 'Inactive') inactiveAgents++;

    const todayVal = agent.attendance[String(cutoffDay)] ?? '';
    if (todayVal === 'Present') presentToday++;
    else if (todayVal === 'Present but not Working') presentButNotWorkingToday++;
    else if (todayVal === 'Absent') absentToday++;
    else if (todayVal === '') blankToday++;

    if (agent.pendingContract === 1) pendingContracts++;
    if ((dupMap.get(agent.employeeCode.trim().toUpperCase()) ?? 0) > 1) {
      duplicateCodes++;
    }
  }

  return {
    totalAgents: agents.length,
    activeAgents,
    inactiveAgents,
    presentToday,
    presentButNotWorkingToday,
    absentToday,
    blankToday,
    pendingContracts,
    duplicateCodes,
  };
}

export function computeCoordinatorSummaries(
  agents: AgentRecord[],
  cutoffDay: number = DEFAULT_CUTOFF_DAY,
): CoordinatorSummary[] {
  const groups = new Map<string, AgentRecord[]>();

  for (const agent of agents) {
    const coord = agent.coordinatorName.trim() || 'Unassigned';
    const state = normalizeIndianState(agent.state);
    const key = `${state}::${coord}`;
    const arr = groups.get(key) ?? [];
    arr.push(agent);
    groups.set(key, arr);
  }

  const summaries: CoordinatorSummary[] = [];
  for (const [key, list] of groups.entries()) {
    const sepIdx = key.indexOf('::');
    const state = key.slice(0, sepIdx);
    const coordinatorName = key.slice(sepIdx + 2);
    const teams = new Set<string>();
    let activeAgents = 0;
    let inactiveAgents = 0;
    let totalPresentDays = 0;
    let presentToday = 0;
    let blankToday = 0;
    let pendingContracts = 0;

    for (const a of list) {
      if (a.teamCode) teams.add(a.teamCode);
      if (a.status === 'Active') activeAgents++;
      if (a.status === 'Inactive') inactiveAgents++;
      totalPresentDays += calculatePresentDays(a.attendance);
      const todayStatus = a.attendance[String(cutoffDay)] ?? '';
      if (todayStatus === 'Present' || todayStatus === 'Present but not Working') {
        presentToday++;
      } else if (todayStatus === '') {
        blankToday++;
      }
      if (a.pendingContract === 1) pendingContracts++;
    }

    summaries.push({
      coordinatorName,
      state,
      totalAgents: list.length,
      activeAgents,
      inactiveAgents,
      teamCodes: Array.from(teams).sort(),
      totalPresentDays,
      presentToday,
      blankToday,
      pendingContracts,
    });
  }

  return summaries.sort((a, b) => {
    if (a.coordinatorName === 'Unassigned') return 1;
    if (b.coordinatorName === 'Unassigned') return -1;
    return b.totalAgents - a.totalAgents;
  });
}

export function computeStateSummaries(
  agents: AgentRecord[],
  reimbursements: { state: string; status: ExpenseStatus; amount: number }[],
  allowances: { state: string; status: ExpenseStatus; amount: number }[],
  cutoffDay: number = DEFAULT_CUTOFF_DAY,
): StateSummary[] {
  const agentsByState = new Map<string, AgentRecord[]>();
  for (const agent of agents) {
    const st = normalizeIndianState(agent.state);
    const list = agentsByState.get(st) ?? [];
    list.push(agent);
    agentsByState.set(st, list);
  }

  const claimsByState = new Map<string, { count: number; amount: number }>();
  for (const claim of [...reimbursements, ...allowances]) {
    if (claim.status !== 'Pending') continue;
    const st = normalizeIndianState(claim.state);
    const prev = claimsByState.get(st) ?? { count: 0, amount: 0 };
    claimsByState.set(st, {
      count: prev.count + 1,
      amount: prev.amount + (Number.isFinite(claim.amount) ? claim.amount : 0),
    });
  }

  return INDIA_STATE_SHAPES.map((shape) => {
    const list = agentsByState.get(shape.name) ?? [];
    const coordSet = new Set<string>();
    let activeAgents = 0;
    let presentToday = 0;
    let blankToday = 0;

    for (const a of list) {
      if (a.coordinatorName.trim()) coordSet.add(a.coordinatorName.trim());
      if (a.status === 'Active') activeAgents++;
      const todayStatus = a.attendance[String(cutoffDay)] ?? '';
      if (todayStatus === 'Present' || todayStatus === 'Present but not Working') {
        presentToday++;
      } else if (todayStatus === '') {
        blankToday++;
      }
    }

    const pending = claimsByState.get(shape.name) ?? { count: 0, amount: 0 };
    return {
      stateName: shape.name,
      code: shape.code,
      regionType: shape.regionType,
      totalAgents: list.length,
      activeAgents,
      presentToday,
      blankToday,
      coordinatorCount: coordSet.size,
      coordinators: Array.from(coordSet).sort(),
      pendingClaims: pending.count,
      pendingClaimAmount: pending.amount,
    };
  });
}

export interface AgentInputValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export function validateNewAgentInput(input: {
  state?: string;
  employeeCode: string;
  agentName: string;
  teamCode: string;
  projectArea: string;
  coordinatorName: string;
  additionalRemark?: string;
}): AgentInputValidationResult {
  const errors: Record<string, string> = {};
  const code = input.employeeCode.trim();
  const name = input.agentName.trim();

  if (input.state !== undefined && !matchKnownIndianState(input.state)) {
    errors.state = 'Select a valid Indian State or Union Territory.';
  }

  if (!code) {
    errors.employeeCode = 'Employee code is required.';
  } else if (code.length < 2 || code.length > BLUEPRINT_LIMITS.employeeCodeMax) {
    errors.employeeCode = `Employee code must be 2–${BLUEPRINT_LIMITS.employeeCodeMax} characters.`;
  } else if (!BLUEPRINT_LIMITS.employeeCodePattern.test(code)) {
    errors.employeeCode = 'Use only letters, numbers, hyphens, or underscores.';
  }

  if (!name) {
    errors.agentName = 'Agent name is required.';
  } else if (name.length > BLUEPRINT_LIMITS.agentNameMax) {
    errors.agentName = `Agent name cannot exceed ${BLUEPRINT_LIMITS.agentNameMax} characters.`;
  }

  if (input.teamCode.trim().length > BLUEPRINT_LIMITS.teamCodeMax) {
    errors.teamCode = `Team code cannot exceed ${BLUEPRINT_LIMITS.teamCodeMax} characters.`;
  }

  if (input.projectArea.trim().length > BLUEPRINT_LIMITS.projectAreaMax) {
    errors.projectArea = `Project area cannot exceed ${BLUEPRINT_LIMITS.projectAreaMax} characters.`;
  }

  if (input.coordinatorName.trim().length > BLUEPRINT_LIMITS.coordinatorNameMax) {
    errors.coordinatorName = `Coordinator name cannot exceed ${BLUEPRINT_LIMITS.coordinatorNameMax} characters.`;
  }

  if ((input.additionalRemark ?? '').trim().length > BLUEPRINT_LIMITS.remarkMax) {
    errors.additionalRemark = `Remark cannot exceed ${BLUEPRINT_LIMITS.remarkMax} characters.`;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function sanitizeAttendanceMap(
  attendance: Record<string, AttendanceStatus>,
): Record<string, AttendanceStatus> {
  const out: Record<string, AttendanceStatus> = {};
  for (let d = 1; d <= 31; d++) {
    const key = String(d);
    const val = normalizeAttendanceValue(attendance[key]);
    if (val !== '') {
      out[key] = val;
    }
  }
  return out;
}

export function sanitizeAgentPayload(
  agent: AgentRecord,
): Omit<AgentRecord, 'id' | 'createdAt' | 'updatedAt'> {
  const cleanState = normalizeIndianState(agent.state, DEFAULT_STATE).slice(
    0,
    BLUEPRINT_LIMITS.stateMax,
  );
  return {
    state: cleanState,
    srNo: Math.max(1, Math.min(100000, Math.round(agent.srNo || 1))),
    employeeCode: agent.employeeCode.trim().slice(0, BLUEPRINT_LIMITS.employeeCodeMax),
    teamCode: agent.teamCode.trim().slice(0, BLUEPRINT_LIMITS.teamCodeMax),
    agentName: agent.agentName.trim().slice(0, BLUEPRINT_LIMITS.agentNameMax),
    status: normalizeAgentStatus(agent.status),
    projectArea: (agent.projectArea.trim() || cleanState).slice(
      0,
      BLUEPRINT_LIMITS.projectAreaMax,
    ),
    levels: normalizeAgentLevel(agent.levels),
    reJoiningDate: agent.reJoiningDate.trim().slice(0, BLUEPRINT_LIMITS.dateMax),
    exitDate: agent.exitDate.trim().slice(0, BLUEPRINT_LIMITS.dateMax),
    coordinatorName: agent.coordinatorName.trim().slice(0, BLUEPRINT_LIMITS.coordinatorNameMax),
    attendance: sanitizeAttendanceMap(agent.attendance),
    additionalRemark: agent.additionalRemark.trim().slice(0, BLUEPRINT_LIMITS.remarkMax),
    pendingContract: agent.pendingContract === 1 ? 1 : 0,
    updatedByUid: agent.updatedByUid ?? 'local_user',
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportAgentsToCsv(
  agents: AgentRecord[],
  cutoffDay: number = DEFAULT_CUTOFF_DAY,
): string {
  const dupCounts = computeDuplicateCounts(agents);

  const row1 = [
    'F', '', '', '', '', '', '', '', '', '',
    ...DECEMBER_DAYS.map((d) => d.dateLabel),
    '',
    'Total Active Days',
    '', '', '', '',
  ];

  const row2 = [
    'Sr No.',
    'Employee Code',
    'Team Code',
    'Agent Name as per MIS',
    'Status',
    'Project Area',
    'Levels',
    'Re-Joining Date',
    'Exit Date',
    'Current Reporting Coordinator',
    ...DECEMBER_DAYS.map((d) => d.weekdayLabel),
    'Additional Remark',
    'Present Days',
    'Agent id Duplicate Check',
    'Pending Contract',
    'Blank Cell till Today',
    'State',
  ];

  const rows = [row1.map(escapeCsvCell).join(','), row2.map(escapeCsvCell).join(',')];

  const sorted = [...agents].sort((a, b) => a.srNo - b.srNo);
  for (const agent of sorted) {
    const presentDays = calculatePresentDays(agent.attendance);
    const dupCount = dupCounts.get(agent.employeeCode.trim().toUpperCase()) ?? 1;
    const blankCount = calculateBlankCellsTillDay(agent.attendance, cutoffDay);

    const line = [
      agent.srNo,
      agent.employeeCode,
      agent.teamCode,
      agent.agentName,
      agent.status,
      agent.projectArea,
      agent.levels,
      agent.reJoiningDate,
      agent.exitDate,
      agent.coordinatorName,
      ...DECEMBER_DAYS.map((d) => agent.attendance[String(d.day)] ?? ''),
      agent.additionalRemark,
      presentDays,
      dupCount,
      agent.pendingContract,
      blankCount,
      normalizeIndianState(agent.state),
    ];
    rows.push(line.map(escapeCsvCell).join(','));
  }

  return rows.join('\n');
}

function makeAttendance(pattern: ('P' | 'PNW' | 'A' | '')[]): Record<string, AttendanceStatus> {
  const out: Record<string, AttendanceStatus> = {};
  pattern.forEach((p, idx) => {
    const day = String(idx + 1);
    if (p === 'P') out[day] = 'Present';
    else if (p === 'PNW') out[day] = 'Present but not Working';
    else if (p === 'A') out[day] = 'Absent';
  });
  return out;
}

const MULTI_STATE_SAMPLE_DEFS: Array<{
  state: string;
  projectArea: string;
  employeeCode: string;
  teamCode: string;
  agentName: string;
  status: AgentStatus;
  levels: AgentLevel;
  coordinatorName: string;
  pendingContract: number;
  remark: string;
  pattern: ('P' | 'PNW' | 'A' | '')[];
}> = [
  {
    state: 'Uttar Pradesh',
    projectArea: 'Lucknow',
    employeeCode: 'UPF-101',
    teamCode: 'UPF011',
    agentName: 'Ankit Sharma',
    status: 'Active',
    levels: 'Team Leader',
    coordinatorName: 'Priya Tiwari',
    pendingContract: 0,
    remark: 'Gomti Nagar cluster lead',
    pattern: ['P', 'P', 'P', 'P', 'P', 'P', 'A', 'P', 'P', 'P', 'P', 'P', 'P', 'P'],
  },
  {
    state: 'Uttar Pradesh',
    projectArea: 'Lucknow',
    employeeCode: 'UPF-102',
    teamCode: 'UPF011',
    agentName: 'Neha Yadav',
    status: 'Active',
    levels: 'Field Associate',
    coordinatorName: 'Priya Tiwari',
    pendingContract: 0,
    remark: '',
    pattern: ['P', 'P', 'PNW', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', ''],
  },
  {
    state: 'Uttar Pradesh',
    projectArea: 'Kanpur',
    employeeCode: 'UPF-103',
    teamCode: 'UPF018',
    agentName: 'Saurabh Gupta',
    status: 'Active',
    levels: 'Field Associate',
    coordinatorName: 'Priya Tiwari',
    pendingContract: 1,
    remark: 'Awaiting signed addendum',
    pattern: ['P', 'P', 'P', 'A', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P'],
  },
  {
    state: 'Uttar Pradesh',
    projectArea: 'Varanasi',
    employeeCode: 'UPF-104',
    teamCode: 'UPF024',
    agentName: 'Deepak Mishra',
    status: 'Active',
    levels: 'Team Leader',
    coordinatorName: 'Arjun Verma',
    pendingContract: 0,
    remark: '',
    pattern: ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'A', 'P', 'P', 'P', 'P', 'P'],
  },
  {
    state: 'Uttar Pradesh',
    projectArea: 'Varanasi',
    employeeCode: 'UPF-105',
    teamCode: 'UPF024',
    agentName: 'Ritu Singh',
    status: 'Active',
    levels: 'Field Associate',
    coordinatorName: 'Arjun Verma',
    pendingContract: 0,
    remark: 'Field training complete',
    pattern: ['P', 'P', 'P', 'P', 'PNW', 'P', 'P', 'P', 'P', 'P', 'P', 'P', '', ''],
  },
  {
    state: 'Uttar Pradesh',
    projectArea: 'Agra',
    employeeCode: 'UPF-106',
    teamCode: 'UPF024',
    agentName: 'Harshvardhan Chauhan',
    status: 'Inactive',
    levels: 'Field Associate',
    coordinatorName: 'Arjun Verma',
    pendingContract: 0,
    remark: 'Transferred out mid-month',
    pattern: ['P', 'P', 'A', 'A', '', '', '', '', '', '', '', '', '', ''],
  },
  {
    state: 'Maharashtra',
    projectArea: 'Pune',
    employeeCode: 'MHF-201',
    teamCode: 'MHF004',
    agentName: 'Omkar Patil',
    status: 'Active',
    levels: 'Team Leader',
    coordinatorName: 'Sneha Kulkarni',
    pendingContract: 0,
    remark: 'Pune metro hub',
    pattern: ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P'],
  },
  {
    state: 'Maharashtra',
    projectArea: 'Pune',
    employeeCode: 'MHF-202',
    teamCode: 'MHF004',
    agentName: 'Pooja Jadhav',
    status: 'Active',
    levels: 'Field Associate',
    coordinatorName: 'Sneha Kulkarni',
    pendingContract: 1,
    remark: 'Contract verification due',
    pattern: ['P', 'P', 'P', 'P', 'PNW', 'P', 'P', 'P', 'P', 'A', 'P', 'P', 'P', 'P'],
  },
  {
    state: 'Maharashtra',
    projectArea: 'Nagpur',
    employeeCode: 'MHF-203',
    teamCode: 'MHF012',
    agentName: 'Siddharth Joshi',
    status: 'Active',
    levels: 'Team Leader',
    coordinatorName: 'Rohan Deshmukh',
    pendingContract: 0,
    remark: '',
    pattern: ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', ''],
  },
  {
    state: 'Maharashtra',
    projectArea: 'Nashik',
    employeeCode: 'MHF-204',
    teamCode: 'MHF012',
    agentName: 'Aishwarya More',
    status: 'Active',
    levels: 'Field Associate',
    coordinatorName: 'Rohan Deshmukh',
    pendingContract: 0,
    remark: '',
    pattern: ['P', 'P', 'A', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P'],
  },
  {
    state: 'Himachal Pradesh',
    projectArea: 'Shimla',
    employeeCode: 'HPF-301',
    teamCode: 'HPF002',
    agentName: 'Karan Negi',
    status: 'Active',
    levels: 'Team Leader',
    coordinatorName: 'Vikram Thakur',
    pendingContract: 0,
    remark: 'Shimla ridge zone',
    pattern: ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P'],
  },
  {
    state: 'Himachal Pradesh',
    projectArea: 'Mandi',
    employeeCode: 'HPF-302',
    teamCode: 'HPF009',
    agentName: 'Shreya Rana',
    status: 'Active',
    levels: 'Field Associate',
    coordinatorName: 'Vikram Thakur',
    pendingContract: 1,
    remark: 'Pending ID upload',
    pattern: ['P', 'P', 'P', 'PNW', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'A', 'P', 'P'],
  },
  {
    state: 'Rajasthan',
    projectArea: 'Jaipur',
    employeeCode: 'RJF-401',
    teamCode: 'RJF005',
    agentName: 'Devendra Shekhawat',
    status: 'Active',
    levels: 'Team Leader',
    coordinatorName: 'Meera Rathore',
    pendingContract: 0,
    remark: 'Jaipur North route',
    pattern: ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'A', 'P', 'P', 'P', 'P', 'P', 'P'],
  },
  {
    state: 'Rajasthan',
    projectArea: 'Udaipur',
    employeeCode: 'RJF-402',
    teamCode: 'RJF014',
    agentName: 'Nandini Solanki',
    status: 'Active',
    levels: 'Field Associate',
    coordinatorName: 'Meera Rathore',
    pendingContract: 0,
    remark: '',
    pattern: ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'PNW', 'P', 'P', ''],
  },
  {
    state: 'Karnataka',
    projectArea: 'Bengaluru',
    employeeCode: 'KAR-501',
    teamCode: 'KAR001',
    agentName: 'Pranav Gowda',
    status: 'Active',
    levels: 'Team Leader',
    coordinatorName: 'Karthik Rao',
    pendingContract: 0,
    remark: 'South cluster operations',
    pattern: ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P'],
  },
  {
    state: 'Karnataka',
    projectArea: 'Mysuru',
    employeeCode: 'KAR-502',
    teamCode: 'KAR001',
    agentName: 'Divya Hegde',
    status: 'Active',
    levels: 'Field Associate',
    coordinatorName: 'Karthik Rao',
    pendingContract: 0,
    remark: '',
    pattern: ['P', 'P', 'P', 'P', 'A', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P'],
  },
];

const STATE_DIRECTORY_BLUEPRINTS: Record<
  string,
  { hubs: [string, string]; coordinator: string; secondCoordinator?: string; tl: string; fa1: string; fa2?: string }
> = {
  'Andaman and Nicobar Islands': {
    hubs: ['Port Blair', 'Havelock'],
    coordinator: 'Nikhil Rao',
    tl: 'Subhash Biswas',
    fa1: 'Ananya Mondal',
  },
  'Andhra Pradesh': {
    hubs: ['Vijayawada', 'Visakhapatnam'],
    coordinator: 'Srinivas Reddy',
    secondCoordinator: 'Lakshmi Narayana',
    tl: 'Kiran Babu',
    fa1: 'Divya Naidu',
    fa2: 'Praveen Varma',
  },
  'Arunachal Pradesh': {
    hubs: ['Itanagar', 'Naharlagun'],
    coordinator: 'Tashi Dorjee',
    tl: 'Pema Khandu',
    fa1: 'Ritu Tayeng',
  },
  Assam: {
    hubs: ['Guwahati', 'Jorhat'],
    coordinator: 'Bikram Kalita',
    secondCoordinator: 'Madhuri Gogoi',
    tl: 'Anupam Bora',
    fa1: 'Juri Das',
    fa2: 'Pranjal Saikia',
  },
  Bihar: {
    hubs: ['Patna', 'Muzaffarpur'],
    coordinator: 'Rajeev Ranjan',
    secondCoordinator: 'Shalini Sinha',
    tl: 'Amitesh Jha',
    fa1: 'Komal Kumari',
    fa2: 'Vikas Thakur',
  },
  Chandigarh: {
    hubs: ['Sector 17', 'Manimajra'],
    coordinator: 'Gurpreet Gill',
    tl: 'Harman Sandhu',
    fa1: 'Simranjeet Kaur',
  },
  Chhattisgarh: {
    hubs: ['Raipur', 'Bilaspur'],
    coordinator: 'Mahesh Sahu',
    tl: 'Yogesh Verma',
    fa1: 'Nisha Netam',
    fa2: 'Pankaj Baghel',
  },
  'Dadra and Nagar Haveli and Daman and Diu': {
    hubs: ['Silvassa', 'Daman'],
    coordinator: 'Kunal Patel',
    tl: 'Rakesh Solanki',
    fa1: 'Hetal Parmar',
  },
  Delhi: {
    hubs: ['Saket', 'Rohini'],
    coordinator: 'Ankur Malhotra',
    secondCoordinator: 'Nidhi Kapoor',
    tl: 'Gaurav Sharma',
    fa1: 'Pooja Chauhan',
    fa2: 'Tarun Khanna',
  },
  Goa: {
    hubs: ['Panaji', 'Margao'],
    coordinator: 'Sandeep Naik',
    tl: 'Rohan Kamat',
    fa1: 'Neha Dessai',
  },
  Gujarat: {
    hubs: ['Ahmedabad', 'Surat'],
    coordinator: 'Harshil Mehta',
    secondCoordinator: 'Jinal Desai',
    tl: 'Chirag Prajapati',
    fa1: 'Bhavna Gohil',
    fa2: 'Parth Modi',
  },
  Haryana: {
    hubs: ['Gurugram', 'Karnal'],
    coordinator: 'Vikas Hooda',
    secondCoordinator: 'Poonam Ahlawat',
    tl: 'Naveen Malik',
    fa1: 'Rekha Dalal',
    fa2: 'Sachin Yadav',
  },
  'Jammu and Kashmir': {
    hubs: ['Jammu', 'Srinagar'],
    coordinator: 'Tariq Lone',
    secondCoordinator: 'Anjali Dogra',
    tl: 'Bilal Ahmad',
    fa1: 'Roshni Sharma',
  },
  Jharkhand: {
    hubs: ['Ranchi', 'Jamshedpur'],
    coordinator: 'Suman Mahto',
    tl: 'Deepak Oraon',
    fa1: 'Priyanka Munda',
    fa2: 'Vivek Kumar',
  },
  Kerala: {
    hubs: ['Kochi', 'Kozhikode'],
    coordinator: 'Aravind Nair',
    secondCoordinator: 'Meenakshi Menon',
    tl: 'Suresh Pillai',
    fa1: 'Athira Krishnan',
    fa2: 'Nithin Joseph',
  },
  Ladakh: {
    hubs: ['Leh', 'Kargil'],
    coordinator: 'Sonam Wangchuk',
    tl: 'Tsering Dorjey',
    fa1: 'Rigzin Angmo',
  },
  Lakshadweep: {
    hubs: ['Kavaratti', 'Agatti'],
    coordinator: 'Faisal Koya',
    tl: 'Imran Thangal',
    fa1: 'Shameena Beevi',
  },
  'Madhya Pradesh': {
    hubs: ['Bhopal', 'Indore'],
    coordinator: 'Alok Dubey',
    secondCoordinator: 'Swati Chouhan',
    tl: 'Mayank Tiwari',
    fa1: 'Rashmi Patel',
    fa2: 'Nitin Malviya',
  },
  Manipur: {
    hubs: ['Imphal', 'Thoubal'],
    coordinator: 'Biren Singh',
    tl: 'Sanjoy Meitei',
    fa1: 'Linthoi Devi',
  },
  Meghalaya: {
    hubs: ['Shillong', 'Tura'],
    coordinator: 'Banshan Lyngdoh',
    tl: 'Kitbok Khongsit',
    fa1: 'Wansuk Sangma',
  },
  Mizoram: {
    hubs: ['Aizawl', 'Lunglei'],
    coordinator: 'Lalrinawma Sailo',
    tl: 'Zoramthanga Pachuau',
    fa1: 'Malsawmi Chhangte',
  },
  Nagaland: {
    hubs: ['Kohima', 'Dimapur'],
    coordinator: 'Kevisekho Angami',
    tl: 'Temjen Ao',
    fa1: 'Alemnaro Jamir',
  },
  Odisha: {
    hubs: ['Bhubaneswar', 'Cuttack'],
    coordinator: 'Subrat Mohanty',
    secondCoordinator: 'Ipsita Panda',
    tl: 'Debasis Patnaik',
    fa1: 'Smita Nayak',
    fa2: 'Satyajit Behera',
  },
  Puducherry: {
    hubs: ['Puducherry', 'Karaikal'],
    coordinator: 'Karthikeyan R',
    tl: 'Vigneshwaran S',
    fa1: 'Pavithra M',
  },
  Punjab: {
    hubs: ['Ludhiana', 'Amritsar'],
    coordinator: 'Harpreet Grewal',
    secondCoordinator: 'Simran Brar',
    tl: 'Maninder Singh',
    fa1: 'Jasleen Kaur',
    fa2: 'Amritpal Sidhu',
  },
  Sikkim: {
    hubs: ['Gangtok', 'Namchi'],
    coordinator: 'Pemba Sherpa',
    tl: 'Karma Bhutia',
    fa1: 'Diki Tamang',
  },
  'Tamil Nadu': {
    hubs: ['Chennai', 'Coimbatore'],
    coordinator: 'Senthil Kumar',
    secondCoordinator: 'Revathi Balasubramanian',
    tl: 'Arunachalam V',
    fa1: 'Keerthana S',
    fa2: 'Prakash Raj',
  },
  Telangana: {
    hubs: ['Hyderabad', 'Warangal'],
    coordinator: 'Vamshi Krishna',
    secondCoordinator: 'Swetha Goud',
    tl: 'Nikhil Chary',
    fa1: 'Harika Rao',
    fa2: 'Sandeep Reddy',
  },
  Tripura: {
    hubs: ['Agartala', 'Udaipur'],
    coordinator: 'Subrata Debnath',
    tl: 'Biplab Saha',
    fa1: 'Mousumi Roy',
  },
  'West Bengal': {
    hubs: ['Kolkata', 'Siliguri'],
    coordinator: 'Soumen Chatterjee',
    secondCoordinator: 'Riya Banerjee',
    tl: 'Arnab Mukherjee',
    fa1: 'Debjani Sen',
    fa2: 'Sayan Ghosh',
  },
};

export function buildMultiStateStarterAgents(
  uttarakhandAgents: AgentRecord[],
): AgentRecord[] {
  const maxSr = uttarakhandAgents.reduce((m, a) => (a.srNo > m ? a.srNo : m), 0);
  const existingStates = new Set<string>();
  for (const a of uttarakhandAgents) existingStates.add(normalizeIndianState(a.state));

  const handCraftedAgents: AgentRecord[] = MULTI_STATE_SAMPLE_DEFS.map((item, idx) => {
    existingStates.add(normalizeIndianState(item.state));
    return {
      id: item.employeeCode,
      state: item.state,
      srNo: maxSr + idx + 1,
      employeeCode: item.employeeCode,
      teamCode: item.teamCode,
      agentName: item.agentName,
      status: item.status,
      projectArea: item.projectArea,
      levels: item.levels,
      reJoiningDate: '1-Dec-2026',
      exitDate: item.status === 'Inactive' ? '05-Dec-2026' : '',
      coordinatorName: item.coordinatorName,
      attendance: makeAttendance(item.pattern),
      additionalRemark: item.remark,
      pendingContract: item.pendingContract,
    };
  });

  let runningSr = maxSr + handCraftedAgents.length + 1;
  const generatedRemaining: AgentRecord[] = [];

  const tlPattern: ('P' | 'PNW' | 'A' | '')[] = [
    'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P',
  ];
  const fa1Pattern: ('P' | 'PNW' | 'A' | '')[] = [
    'P', 'P', 'P', 'PNW', 'P', 'P', 'P', 'P', 'A', 'P', 'P', 'P', 'P', 'P',
  ];
  const fa2Pattern: ('P' | 'PNW' | 'A' | '')[] = [
    'P', 'P', 'A', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', '',
  ];

  for (const shape of INDIA_STATE_SHAPES) {
    if (existingStates.has(shape.name)) continue;
    const blueprint = STATE_DIRECTORY_BLUEPRINTS[shape.name];
    const hubs: [string, string] = blueprint?.hubs ?? [shape.name, shape.name];
    const coord1 = blueprint?.coordinator ?? `${shape.code} Lead Coordinator`;
    const coord2 = blueprint?.secondCoordinator ?? coord1;
    const tlName = blueprint?.tl ?? `${shape.name} Team Lead`;
    const fa1Name = blueprint?.fa1 ?? `${shape.name} Field Associate 1`;
    const fa2Name = blueprint?.fa2;

    const codePrefix = `${shape.code}F`;
    const emp1 = `${codePrefix}-101`;
    const emp2 = `${codePrefix}-102`;
    const emp3 = `${codePrefix}-103`;

    generatedRemaining.push({
      id: emp1,
      state: shape.name,
      srNo: runningSr++,
      employeeCode: emp1,
      teamCode: `${codePrefix}001`,
      agentName: tlName,
      status: 'Active',
      projectArea: hubs[0],
      levels: 'Team Leader',
      reJoiningDate: '1-Dec-2026',
      exitDate: '',
      coordinatorName: coord1,
      attendance: makeAttendance(tlPattern),
      additionalRemark: `${hubs[0]} cluster lead`,
      pendingContract: 0,
    });

    generatedRemaining.push({
      id: emp2,
      state: shape.name,
      srNo: runningSr++,
      employeeCode: emp2,
      teamCode: `${codePrefix}001`,
      agentName: fa1Name,
      status: 'Active',
      projectArea: hubs[0],
      levels: 'Field Associate',
      reJoiningDate: '1-Dec-2026',
      exitDate: '',
      coordinatorName: coord1,
      attendance: makeAttendance(fa1Pattern),
      additionalRemark: '',
      pendingContract: 0,
    });

    if (fa2Name) {
      generatedRemaining.push({
        id: emp3,
        state: shape.name,
        srNo: runningSr++,
        employeeCode: emp3,
        teamCode: `${codePrefix}002`,
        agentName: fa2Name,
        status: 'Active',
        projectArea: hubs[1],
        levels: 'Field Associate',
        reJoiningDate: '1-Dec-2026',
        exitDate: '',
        coordinatorName: coord2,
        attendance: makeAttendance(fa2Pattern),
        additionalRemark: `${hubs[1]} field deployment`,
        pendingContract: 1,
      });
    }
  }

  return [...uttarakhandAgents, ...handCraftedAgents, ...generatedRemaining];
}

export const BOOTSTRAPPED_SUPER_USER_EMAILS = [
  'rishavpapaji@gmail.com',
  'rishav@kamakhyaanalytics.com',
] as const;

export function isBootstrappedSuperUserEmail(email?: string): boolean {
  const clean = (email ?? '').trim().toLowerCase();
  return BOOTSTRAPPED_SUPER_USER_EMAILS.some((e) => e === clean);
}

export function buildAllStateRoleAssignments(
  agents: AgentRecord[],
): RoleAssignment[] {
  const assignments: RoleAssignment[] = [
    {
      id: emailToAssignmentId('rishavpapaji@gmail.com'),
      email: 'rishavpapaji@gmail.com',
      role: 'super_admin',
      state: ALL_STATES_SCOPE,
      coordinatorName: 'Super User',
      active: true,
      canAccessCapiSheet: true,
      canEditPlanningSheet: true,
    },
    {
      id: emailToAssignmentId('rishav@kamakhyaanalytics.com'),
      email: 'rishav@kamakhyaanalytics.com',
      role: 'super_admin',
      state: ALL_STATES_SCOPE,
      coordinatorName: 'Super User (National)',
      active: true,
      canAccessCapiSheet: true,
      canEditPlanningSheet: true,
    },
  ];
  const seenIds = new Set<string>(assignments.map((a) => a.id));

  for (const shape of INDIA_STATE_SHAPES) {
    const headEmail = `statehead.${shape.code.toLowerCase()}@cct.org`;
    const headId = emailToAssignmentId(headEmail);
    if (!seenIds.has(headId)) {
      seenIds.add(headId);
      assignments.push({
        id: headId,
        email: headEmail,
        role: 'state_head',
        state: shape.name,
        coordinatorName: `${shape.name} State Head`,
        active: true,
        canAccessCapiSheet: true,
        canEditPlanningSheet: true,
      });
    }
  }

  for (const agent of agents) {
    const coord = agent.coordinatorName.trim();
    if (!coord) continue;
    const state = normalizeIndianState(agent.state, DEFAULT_STATE);
    const shape = INDIA_STATE_SHAPES.find((s) => s.name === state);
    const stateSlug = (shape?.code ?? 'IN').toLowerCase();
    const coordSlug = coord
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.+|\.+$/g, '');
    if (!coordSlug) continue;

    const email = `${coordSlug}.${stateSlug}@cct.org`;
    const id = emailToAssignmentId(email);
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    assignments.push({
      id,
      email,
      role: 'coordinator',
      state,
      coordinatorName: coord,
      active: true,
      canAccessCapiSheet: isDefaultCapiCoordinator(state, coord),
      canEditPlanningSheet: isDefaultPlanningEditor(state, coord),
    });
  }

  return assignments;
}
