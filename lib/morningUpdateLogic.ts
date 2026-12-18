import { DEFAULT_CUTOFF_DAY, DECEMBER_DAYS, scopeAgentsByRole } from './cctLogic';
import {
  ALL_STATES_SCOPE,
  DEFAULT_STATE,
  hasNationalAccess,
  isStateLeadership,
  normalizeIndianState,
} from './indiaStates';
import type {
  AgentRecord,
  MorningSurveyStatus,
  MorningUpdateRemarkRecord,
  MorningUpdateRow,
  TeamFieldMeta,
  UserRole,
} from './types';

export const MORNING_UPDATE_LIMITS = {
  remarkMax: 500,
  updateDateMax: 32,
  teamCodeMax: 32,
} as const;

export const MORNING_UPDATE_HEADERS = [
  'Sr. No.',
  'Zone',
  'PC Name',
  'District',
  'AC No',
  'AC Name',
  'Team Code',
  'Team Coordinator',
  'Team Strength',
  'Survey Status',
  'AC Start Date',
  'Operational Remarks',
] as const;

/**
 * Deterministic field metadata (Zone, PC Name, District, AC No, AC Name, AC Start Date,
 * and baseline Operational Remarks) for known field teams.
 * Only Operational Remarks is editable by users; all other fields are strictly fetched
 * from the active team roster and field deployment directory.
 */
const TEAM_FIELD_DIRECTORY: Record<string, TeamFieldMeta> = {
  // Uttarakhand active teams from CCT sheet
  UTF062: {
    zone: 'Garhwal',
    pcName: 'Tehri Garhwal',
    district: 'Dehradun',
    acNo: '22',
    acName: 'Mussoorie',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on female, youth, Brahmin, Thakur and SC samples along with geographical coverage.',
  },
  UTF061: {
    zone: 'Garhwal',
    pcName: 'Hardwar',
    district: 'Haridwar',
    acNo: '25',
    acName: 'Haridwar',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on youth, OBC, Brahmin, Muslim and SC samples along with geographical coverage.',
  },
  UTF036: {
    zone: 'Garhwal',
    pcName: 'Hardwar',
    district: 'Haridwar',
    acNo: '31',
    acName: 'Roorkee',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on female, youth, Saini, Tyagi, Muslim and Dalit samples along with geographical coverage.',
  },
  UTF038: {
    zone: 'Garhwal',
    pcName: 'Tehri Garhwal',
    district: 'Dehradun',
    acNo: '18',
    acName: 'Dharampur',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on female, youth, Garhwali Rajput, Brahmin and Baniya samples along with geographical coverage.',
  },
  UTF091: {
    zone: 'Garhwal',
    pcName: 'Garhwal',
    district: 'Pauri Garhwal',
    acNo: '38',
    acName: 'Srinagar',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on youth, Rajput, Brahmin and SC samples across rural panchayats.',
  },
  UTF043: {
    zone: 'Garhwal',
    pcName: 'Hardwar',
    district: 'Dehradun',
    acNo: '24',
    acName: 'Rishikesh',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on female, youth, Brahmin, Rajput and urban migrant samples along with geographical coverage.',
  },
  UTF046: {
    zone: 'Kumaon',
    pcName: 'Nainital-Udhamsingh Nagar',
    district: 'Nainital',
    acNo: '59',
    acName: 'Haldwani',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on female, youth, Kumaoni Brahmin, Thakur and Muslim samples along with geographical coverage.',
  },
  UTF048: {
    zone: 'Garhwal',
    pcName: 'Tehri Garhwal',
    district: 'Dehradun',
    acNo: '16',
    acName: 'Vikasnagar',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on youth, Jaunsari ST, OBC, Muslim and Rajput samples along with geographical coverage.',
  },
  UTF094: {
    zone: 'Kumaon',
    pcName: 'Nainital-Udhamsingh Nagar',
    district: 'Udham Singh Nagar',
    acNo: '66',
    acName: 'Rudrapur',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on female, youth, Sikh, Bengali, OBC and SC samples along with geographical coverage.',
  },
  UTF083: {
    zone: 'Kumaon',
    pcName: 'Almora',
    district: 'Almora',
    acNo: '50',
    acName: 'Almora',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on female, youth, Thakur, Brahmin and Shilpkar SC samples along with geographical coverage.',
  },
  UTF080: {
    zone: 'Kumaon',
    pcName: 'Nainital-Udhamsingh Nagar',
    district: 'Nainital',
    acNo: '58',
    acName: 'Nainital',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on youth, Thakur, Brahmin, SC and hill block samples along with geographical coverage.',
  },
  UTF095: {
    zone: 'Kumaon',
    pcName: 'Nainital-Udhamsingh Nagar',
    district: 'Udham Singh Nagar',
    acNo: '63',
    acName: 'Kashipur',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on female, youth, Muslim, Saini, Sikh and Brahmin samples along with geographical coverage.',
  },
  UTF105: {
    zone: 'Garhwal',
    pcName: 'Garhwal',
    district: 'Pauri Garhwal',
    acNo: '41',
    acName: 'Kotdwar',
    acStartDate: '13 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on female, youth, Rajput, Brahmin and Muslim samples along with geographical coverage.',
  },

  // Punjab starter teams
  PBF001: {
    zone: 'Central Malwa',
    pcName: 'Ludhiana',
    district: 'Ludhiana',
    acNo: '64',
    acName: 'Ludhiana West',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on female, youth, Jatt Sikh, Ravidasia, Brahmin and Baniya samples along with geographical coverage.',
  },
  PBF002: {
    zone: 'Majha',
    pcName: 'Amritsar',
    district: 'Amritsar',
    acNo: '18',
    acName: 'Amritsar East',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on female, youth, Jatt Sikh, Ravidasia, Balmiki and Baniya samples along with geographical coverage.',
  },

  // Uttar Pradesh starter teams
  UPF011: {
    zone: 'Awadh',
    pcName: 'Lucknow',
    district: 'Lucknow',
    acNo: '174',
    acName: 'Lucknow East',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on female, youth, Brahmin, Thakur, OBC and SC samples along with geographical coverage.',
  },
  UPF018: {
    zone: 'Central UP',
    pcName: 'Kanpur',
    district: 'Kanpur Nagar',
    acNo: '213',
    acName: 'Sisamau',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on youth, Muslim, Brahmin, Vaishya and Dalit samples along with geographical coverage.',
  },
  UPF024: {
    zone: 'Purvanchal',
    pcName: 'Varanasi',
    district: 'Varanasi',
    acNo: '390',
    acName: 'Varanasi Cantt',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on female, youth, Kurmi, Yadav, Brahmin and Muslim samples along with geographical coverage.',
  },

  // Maharashtra starter teams
  MHF004: {
    zone: 'Western Maharashtra',
    pcName: 'Pune',
    district: 'Pune',
    acNo: '215',
    acName: 'Kasba Peth',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on female, youth, Maratha, OBC, Brahmin and SC samples along with geographical coverage.',
  },
  MHF012: {
    zone: 'Vidarbha',
    pcName: 'Nagpur',
    district: 'Nagpur',
    acNo: '56',
    acName: 'Nagpur West',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on youth, Kunbi, Dalit, Muslim and Teli samples along with geographical coverage.',
  },

  // Himachal Pradesh, Rajasthan, Karnataka starter teams
  HPF002: {
    zone: 'Shimla Hills',
    pcName: 'Shimla',
    district: 'Shimla',
    acNo: '63',
    acName: 'Shimla',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on female, youth, Rajput, Brahmin and SC samples along with geographical coverage.',
  },
  HPF009: {
    zone: 'Mandi Zone',
    pcName: 'Mandi',
    district: 'Mandi',
    acNo: '33',
    acName: 'Mandi',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on youth, Rajput, Brahmin, OBC and SC samples along with geographical coverage.',
  },
  RJF005: {
    zone: 'Dhundhar',
    pcName: 'Jaipur',
    district: 'Jaipur',
    acNo: '50',
    acName: 'Civil Lines',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on female, youth, Brahmin, Baniya, Mali and SC samples along with geographical coverage.',
  },
  RJF014: {
    zone: 'Mewar',
    pcName: 'Udaipur',
    district: 'Udaipur',
    acNo: '153',
    acName: 'Udaipur',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on female, youth, Bhil ST, Rajput, Jain and OBC samples along with geographical coverage.',
  },
  KAR001: {
    zone: 'Old Mysuru',
    pcName: 'Bangalore South',
    district: 'Bengaluru Urban',
    acNo: '170',
    acName: 'Basavanagudi',
    acStartDate: '12 Dec 2026',
    defaultRemark:
      'Team has been asked to focus on female, youth, Vokkaliga, Lingayat, OBC and SC samples along with geographical coverage.',
  },
};

const STATE_ZONE_FALLBACK: Record<string, { zone: string; acBase: number }> = {
  'Andaman and Nicobar Islands': { zone: 'Island Zone', acBase: 1 },
  'Andhra Pradesh': { zone: 'Coastal Andhra', acBase: 79 },
  'Arunachal Pradesh': { zone: 'Central Arunachal', acBase: 13 },
  Assam: { zone: 'Lower Assam', acBase: 51 },
  Bihar: { zone: 'Magadh', acBase: 181 },
  Chandigarh: { zone: 'UT Urban', acBase: 1 },
  Chhattisgarh: { zone: 'Central Plains', acBase: 47 },
  'Dadra and Nagar Haveli and Daman and Diu': { zone: 'UT Coastal', acBase: 1 },
  Delhi: { zone: 'South Delhi', acBase: 48 },
  Goa: { zone: 'North Goa', acBase: 11 },
  Gujarat: { zone: 'Central Gujarat', acBase: 45 },
  Haryana: { zone: 'NCR & Ahirwal', acBase: 75 },
  'Himachal Pradesh': { zone: 'Shimla Hills', acBase: 60 },
  'Jammu and Kashmir': { zone: 'Jammu Division', acBase: 72 },
  Jharkhand: { zone: 'South Chotanagpur', acBase: 63 },
  Karnataka: { zone: 'Old Mysuru', acBase: 165 },
  Kerala: { zone: 'Central Kerala', acBase: 76 },
  Ladakh: { zone: 'Indus Valley', acBase: 1 },
  Lakshadweep: { zone: 'Island Cluster', acBase: 1 },
  'Madhya Pradesh': { zone: 'Malwa & Bhopal', acBase: 152 },
  Maharashtra: { zone: 'Western Maharashtra', acBase: 205 },
  Manipur: { zone: 'Imphal Valley', acBase: 10 },
  Meghalaya: { zone: 'Khasi Hills', acBase: 17 },
  Mizoram: { zone: 'Central Mizoram', acBase: 12 },
  Nagaland: { zone: 'Kohima Zone', acBase: 9 },
  Odisha: { zone: 'Coastal Odisha', acBase: 112 },
  Puducherry: { zone: 'Coastal UT', acBase: 14 },
  Punjab: { zone: 'Central Malwa', acBase: 61 },
  Rajasthan: { zone: 'Dhundhar', acBase: 48 },
  Sikkim: { zone: 'East Sikkim', acBase: 24 },
  'Tamil Nadu': { zone: 'Northern TN', acBase: 19 },
  Telangana: { zone: 'Hyderabad Metro', acBase: 58 },
  Tripura: { zone: 'West Tripura', acBase: 7 },
  'Uttar Pradesh': { zone: 'Awadh', acBase: 172 },
  Uttarakhand: { zone: 'Garhwal', acBase: 21 },
  'West Bengal': { zone: 'Presidency', acBase: 159 },
};

const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export function formatDayAsUpdateDate(day: number): string {
  const safeDay = Math.max(1, Math.min(31, Math.round(day || DEFAULT_CUTOFF_DAY)));
  return `${safeDay} Dec 2026`;
}

export function buildMorningUpdateId(
  state: string,
  updateDate: string,
  teamCode: string,
): string {
  const cleanState = normalizeIndianState(state, DEFAULT_STATE)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const cleanDate = updateDate
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const cleanTeam = teamCode
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_');
  return `${cleanState}_${cleanDate}_${cleanTeam}`.slice(0, 120);
}

function parseSortableDateValue(rawDate: string): number {
  const trimmed = rawDate.trim();
  if (!trimmed) return Number.MAX_SAFE_INTEGER;
  const match = trimmed.match(/^(\d{1,2})[-/\s]([A-Za-z]{3}|\d{1,2})[-/\s](\d{2,4})$/);
  if (!match) return Number.MAX_SAFE_INTEGER;
  const day = Number.parseInt(match[1], 10);
  const monRaw = match[2];
  let monthIdx = Number.parseInt(monRaw, 10) - 1;
  if (Number.isNaN(monthIdx)) {
    monthIdx = MONTH_SHORT.findIndex((m) => m.toLowerCase() === monRaw.toLowerCase());
  }
  const year = match[3].length === 2 ? 2000 + Number.parseInt(match[3], 10) : Number.parseInt(match[3], 10);
  if (monthIdx < 0 || monthIdx > 11 || Number.isNaN(day) || Number.isNaN(year)) {
    return Number.MAX_SAFE_INTEGER;
  }
  return new Date(year, monthIdx, day).getTime();
}

function formatDisplayDate(rawDate: string, fallback: string = '12 Dec 2026'): string {
  const trimmed = rawDate.trim();
  if (!trimmed) return fallback;
  const match = trimmed.match(/^(\d{1,2})[-/\s]([A-Za-z]{3}|\d{1,2})[-/\s](\d{2,4})$/);
  if (!match) return trimmed;
  const day = Number.parseInt(match[1], 10);
  const monRaw = match[2];
  let monthIdx = Number.parseInt(monRaw, 10) - 1;
  if (Number.isNaN(monthIdx)) {
    monthIdx = MONTH_SHORT.findIndex((m) => m.toLowerCase() === monRaw.toLowerCase());
  }
  const year = match[3].length === 2 ? 2000 + Number.parseInt(match[3], 10) : Number.parseInt(match[3], 10);
  if (monthIdx < 0 || monthIdx > 11 || Number.isNaN(day) || Number.isNaN(year)) {
    return trimmed;
  }
  return `${day} ${MONTH_SHORT[monthIdx]} ${year}`;
}

function deriveTeamNumericOffset(teamCode: string): number {
  const digits = teamCode.match(/\d+/);
  if (!digits) return 0;
  return Number.parseInt(digits[0], 10) % 15;
}

export function resolveTeamFieldMeta(
  teamCode: string,
  state: string,
  activeAgents: AgentRecord[],
): TeamFieldMeta {
  const cleanTeam = teamCode.trim().toUpperCase();
  const known = TEAM_FIELD_DIRECTORY[cleanTeam];
  if (known) {
    return known;
  }

  const canonicalState = normalizeIndianState(state, DEFAULT_STATE);
  const stateFallback = STATE_ZONE_FALLBACK[canonicalState] ?? {
    zone: `${canonicalState} Field Zone`,
    acBase: 1,
  };
  const primaryArea =
    activeAgents.find((a) => a.projectArea.trim() !== '')?.projectArea.trim() ||
    canonicalState;
  const offset = deriveTeamNumericOffset(cleanTeam);
  const acNo = String(stateFallback.acBase + offset);
  const suffix = offset > 0 && cleanTeam.endsWith('002') ? ' South' : '';

  return {
    zone: stateFallback.zone,
    pcName: primaryArea,
    district: primaryArea,
    acNo,
    acName: `${primaryArea}${suffix}`,
    defaultRemark: `Team has been asked to focus on female, youth and key demographic samples in ${primaryArea} along with geographical coverage.`,
  };
}

export function canEditMorningUpdateRemark(
  role: UserRole,
  row: Pick<MorningUpdateRow, 'state' | 'teamCoordinator'>,
  sessionCoordinatorName: string,
  assignedState: string = ALL_STATES_SCOPE,
): boolean {
  const rowState = normalizeIndianState(row.state, DEFAULT_STATE);
  const stateAllowed = hasNationalAccess(role, assignedState)
    ? true
    : normalizeIndianState(assignedState, '') === rowState;

  if (!stateAllowed) return false;
  if (isStateLeadership(role)) return true;

  const target = sessionCoordinatorName.trim().toLowerCase();
  if (!target) return false;
  return row.teamCoordinator.trim().toLowerCase() === target;
}

export interface GenerateMorningUpdateOptions {
  role: UserRole;
  coordinatorName: string;
  assignedState: string;
  activeState: string;
  cutoffDay: number;
  selectedFieldKey?: string;
  selectedCoordinator?: string;
  searchQuery?: string;
  savedRemarks?: MorningUpdateRemarkRecord[];
}

export function buildActiveTeamMorningUpdates(
  agents: AgentRecord[],
  options: GenerateMorningUpdateOptions,
): {
  rows: MorningUpdateRow[];
  allActiveTeamRows: MorningUpdateRow[];
  availableFields: { key: string; label: string; count: number }[];
  updateDate: string;
} {
  const cutoffDay = Math.max(1, Math.min(31, Math.round(options.cutoffDay || DEFAULT_CUTOFF_DAY)));
  const updateDate = formatDayAsUpdateDate(cutoffDay);

  const scopedAgents = scopeAgentsByRole(
    agents,
    options.role,
    options.coordinatorName,
    options.assignedState,
    options.activeState,
  );

  // Strict rule: ONLY Active agents & active teams appear in the Morning Update.
  const activeOnly = scopedAgents.filter(
    (agent) => agent.status === 'Active' && agent.teamCode.trim() !== '',
  );

  const groupedByTeam = new Map<string, AgentRecord[]>();
  for (const agent of activeOnly) {
    const code = agent.teamCode.trim().toUpperCase();
    const list = groupedByTeam.get(code) ?? [];
    list.push(agent);
    groupedByTeam.set(code, list);
  }

  const savedMap = new Map<string, MorningUpdateRemarkRecord>();
  for (const rec of options.savedRemarks ?? []) {
    const recState = normalizeIndianState(rec.state, DEFAULT_STATE);
    const key = `${recState}::${rec.updateDate.trim().toLowerCase()}::${rec.teamCode.trim().toUpperCase()}`;
    savedMap.set(key, rec);
  }

  const allRowsRaw: Omit<MorningUpdateRow, 'srNo'>[] = [];

  for (const [teamCode, teamAgents] of groupedByTeam.entries()) {
    const rowState = normalizeIndianState(teamAgents[0].state, options.activeState);
    const meta = resolveTeamFieldMeta(teamCode, rowState, teamAgents);

    // Pick reporting coordinator (Team Leader's coordinator or first non-empty)
    const tlAgent = teamAgents.find((a) => a.levels === 'Team Leader' && a.coordinatorName.trim());
    const firstCoord = teamAgents.find((a) => a.coordinatorName.trim());
    const teamCoordinator = (tlAgent?.coordinatorName || firstCoord?.coordinatorName || 'Unassigned').trim();

    // Compute present count on cutoffDay and survey status purely from active team data
    let presentOnDate = 0;
    let totalMarksTillDate = 0;
    let earliestJoinRaw = '';
    let earliestJoinTs = Number.MAX_SAFE_INTEGER;

    for (const a of teamAgents) {
      const todayStatus = a.attendance[String(cutoffDay)] ?? '';
      if (todayStatus === 'Present' || todayStatus === 'Present but not Working') {
        presentOnDate++;
      }
      for (let d = 1; d <= cutoffDay; d++) {
        if ((a.attendance[String(d)] ?? '') !== '') {
          totalMarksTillDate++;
        }
      }
      if (a.reJoiningDate.trim()) {
        const ts = parseSortableDateValue(a.reJoiningDate);
        if (ts < earliestJoinTs) {
          earliestJoinTs = ts;
          earliestJoinRaw = a.reJoiningDate;
        } else if (!earliestJoinRaw) {
          earliestJoinRaw = a.reJoiningDate;
        }
      }
    }

    const surveyStatus: MorningSurveyStatus =
      presentOnDate > 0 || totalMarksTillDate > 0 ? 'Ongoing' : 'Deploying';

    const acStartDate =
      meta.acStartDate ?? formatDisplayDate(earliestJoinRaw, '12 Dec 2026');

    const savedKey = `${rowState}::${updateDate.toLowerCase()}::${teamCode}`;
    const saved = savedMap.get(savedKey);

    const operationalRemarks =
      saved !== undefined
        ? saved.operationalRemarks
        : (meta.defaultRemark ?? '');

    const fieldKey = `${meta.zone}::${meta.district}::${meta.acName}`;
    const fieldLabel = `${meta.zone} · ${meta.district} — ${meta.acName} (AC ${meta.acNo})`;

    allRowsRaw.push({
      state: rowState,
      zone: meta.zone,
      pcName: meta.pcName,
      district: meta.district,
      acNo: meta.acNo,
      acName: meta.acName,
      teamCode,
      teamCoordinator,
      teamStrength: teamAgents.length,
      presentOnDate,
      surveyStatus,
      acStartDate,
      operationalRemarks,
      fieldKey,
      fieldLabel,
    });
  }

  // Sort deterministically by AC No numeric then Team Code
  allRowsRaw.sort((a, b) => {
    const numA = Number.parseInt(a.acNo, 10);
    const numB = Number.parseInt(b.acNo, 10);
    if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA !== numB) {
      return numA - numB;
    }
    return a.teamCode.localeCompare(b.teamCode);
  });

  const allActiveTeamRows: MorningUpdateRow[] = allRowsRaw.map((item, idx) => ({
    ...item,
    srNo: idx + 1,
  }));

  const fieldCounts = new Map<string, { label: string; count: number }>();
  for (const r of allActiveTeamRows) {
    const prev = fieldCounts.get(r.fieldKey);
    fieldCounts.set(r.fieldKey, {
      label: r.fieldLabel,
      count: (prev?.count ?? 0) + 1,
    });
  }
  const availableFields = Array.from(fieldCounts.entries()).map(([key, info]) => ({
    key,
    label: info.label,
    count: info.count,
  }));

  const targetField = options.selectedFieldKey?.trim() || 'ALL';
  const targetCoord = options.selectedCoordinator?.trim() || 'ALL';
  const query = (options.searchQuery ?? '').trim().toLowerCase();

  const filtered = allActiveTeamRows.filter((row) => {
    if (targetField !== 'ALL' && row.fieldKey !== targetField) return false;
    if (
      isStateLeadership(options.role) &&
      targetCoord !== 'ALL' &&
      row.teamCoordinator.toLowerCase() !== targetCoord.toLowerCase()
    ) {
      return false;
    }
    if (query) {
      const hay = `${row.zone} ${row.pcName} ${row.district} ${row.acNo} ${row.acName} ${row.teamCode} ${row.teamCoordinator} ${row.operationalRemarks}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  const rows: MorningUpdateRow[] = filtered.map((row, idx) => ({
    ...row,
    srNo: idx + 1,
  }));

  return {
    rows,
    allActiveTeamRows,
    availableFields,
    updateDate,
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportMorningUpdateToCsv(rows: MorningUpdateRow[]): string {
  const lines = [MORNING_UPDATE_HEADERS.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(
      [
        row.srNo,
        row.zone,
        row.pcName,
        row.district,
        row.acNo,
        row.acName,
        row.teamCode,
        row.teamCoordinator,
        row.teamStrength,
        row.surveyStatus,
        row.acStartDate,
        row.operationalRemarks,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\n');
}

export function formatMorningUpdateBrief(
  rows: MorningUpdateRow[],
  stateName: string,
  updateDate: string,
  fieldTitle: string,
): string {
  const totalStrength = rows.reduce((sum, r) => sum + r.teamStrength, 0);
  const header = [
    `*MORNING UPDATE — ${stateName.toUpperCase()}*`,
    `Field: ${fieldTitle}`,
    `Date: ${updateDate}`,
    `Active Teams: ${rows.length} | Total Team Strength: ${totalStrength}`,
    '',
  ];

  const body = rows.map(
    (r) =>
      `${r.srNo}. *${r.teamCode}* | ${r.zone} · ${r.pcName} · ${r.district} | AC ${r.acNo} (${r.acName})\n` +
      `   Coordinator: ${r.teamCoordinator} | Strength: ${r.teamStrength} | Status: ${r.surveyStatus} | AC Start: ${r.acStartDate}\n` +
      `   Remarks: ${r.operationalRemarks.trim() || 'No operational remarks entered yet.'}`,
  );

  return [...header, ...body].join('\n');
}

export function sanitizeMorningUpdateRemarkPayload(input: {
  state: string;
  updateDate: string;
  teamCode: string;
  coordinatorName: string;
  operationalRemarks: string;
  updatedByUid: string;
}): Omit<MorningUpdateRemarkRecord, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    state: normalizeIndianState(input.state, DEFAULT_STATE),
    updateDate: input.updateDate.trim().slice(0, MORNING_UPDATE_LIMITS.updateDateMax),
    teamCode: input.teamCode.trim().toUpperCase().slice(0, MORNING_UPDATE_LIMITS.teamCodeMax),
    coordinatorName: input.coordinatorName.trim().slice(0, 120),
    operationalRemarks: input.operationalRemarks.trim().slice(0, MORNING_UPDATE_LIMITS.remarkMax),
    updatedByUid: input.updatedByUid.trim() || 'local_user',
  };
}

export function getDecemberDateOptions(): { day: number; label: string }[] {
  return DECEMBER_DAYS.map((d) => ({
    day: d.day,
    label: formatDayAsUpdateDate(d.day),
  }));
}
