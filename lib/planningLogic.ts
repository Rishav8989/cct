import { DEFAULT_STATE, hasNationalAccess, normalizeIndianState } from './indiaStates';
import type {
  PlanningCoordinatorWorkload,
  PlanningDistrictSummary,
  PlanningFilterState,
  PlanningKpiMetrics,
  PlanningPriority,
  PlanningQuestionnaireQc,
  PlanningQuestionnaireStatus,
  PlanningSheetEntry,
  PlanningSurveyStatus,
  UserRole,
} from './types';

export const PLANNING_LIMITS = {
  stateMax: 80,
  zoneMax: 60,
  districtMax: 80,
  pcNameMax: 100,
  acNameMax: 120,
  teamCodeMax: 200,
  coordinatorMax: 240,
  dateMax: 40,
  remarksMax: 1500,
  teamTypeMax: 40,
  acTypeMax: 40,
  linkMax: 500,
  acNoMin: 1,
  acNoMax: 5000,
  pcNoMin: 0,
  pcNoMax: 1000,
  sequenceMin: 0,
  sequenceMax: 1000,
  teamStrengthMin: 0,
  teamStrengthMax: 100,
  noOfDaysMin: 0,
  noOfDaysMax: 3650,
} as const;

/**
 * Default selected coordinators granted Planning Sheet edit access per state.
 * State Heads always have edit access; all other coordinators have View-Only access
 * unless explicitly granted by the State Head in the centralized Access Control page.
 */
export const DEFAULT_PLANNING_EDITOR_GRANTS: Record<string, string[]> = {
  Uttarakhand: ['Rishav', 'Sony Amar'],
};

export function isDefaultPlanningEditor(state: string, coordinatorName: string): boolean {
  const normalizedState = normalizeIndianState(state, DEFAULT_STATE);
  const allowed = DEFAULT_PLANNING_EDITOR_GRANTS[normalizedState] ?? [];
  const target = coordinatorName.trim().toLowerCase();
  if (!target) return false;
  return allowed.some((name) => name.toLowerCase() === target);
}

export function canViewPlanningSheet(
  role: UserRole,
  assignedState: string,
  targetState: string,
): boolean {
  if (hasNationalAccess(role, assignedState)) return true;
  return normalizeIndianState(assignedState) === normalizeIndianState(targetState);
}

export function canEditPlanningSheet(
  role: UserRole,
  assignedState: string,
  targetState: string,
  hasPlanningEditGrant: boolean,
): boolean {
  if (role === 'super_admin') return true;
  if (!canViewPlanningSheet(role, assignedState, targetState)) return false;
  return hasPlanningEditGrant === true;
}

export function normalizePlanningPriority(raw: string): PlanningPriority {
  const clean = raw.trim().toUpperCase();
  if (clean === 'P1' || clean === 'P2' || clean === 'P3') return clean;
  return '';
}

export function normalizePlanningSurveyStatus(raw: string): PlanningSurveyStatus {
  const clean = raw.trim().toLowerCase();
  if (clean === 'completed' || clean === 'complete' || clean === 'done') return 'Completed';
  if (clean === 'ongoing' || clean === 'in progress' || clean === 'active') return 'Ongoing';
  if (clean === 'on hold' || clean === 'hold' || clean === 'paused') return 'On Hold';
  return 'Pending';
}

export function normalizeQuestionnaireStatus(raw: string): PlanningQuestionnaireStatus {
  const clean = raw.trim().toLowerCase();
  if (clean === 'pending') return 'Pending';
  if (clean === 'in progress' || clean === 'ongoing') return 'In Progress';
  if (clean === 'approved') return 'Approved';
  if (clean === 'completed' || clean === 'done') return 'Completed';
  return '';
}

export function normalizeQuestionnaireQc(raw: string): PlanningQuestionnaireQc {
  const clean = raw.trim().toLowerCase();
  if (clean === 'pending') return 'Pending';
  if (clean === 'pass' || clean === 'passed' || clean === 'ok') return 'Pass';
  if (clean === 'rework' || clean === 'fail' || clean === 'failed') return 'Rework';
  return '';
}

export function getSafeQuestionnaireLink(raw?: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\/[^\s]+$/i.test(trimmed)) {
    return trimmed.slice(0, PLANNING_LIMITS.linkMax);
  }
  return '';
}

export function buildPlanningEntryId(state: string, acNo: number, suffix?: number): string {
  const stateSlug = normalizeIndianState(state, DEFAULT_STATE)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  const base = `plan_${stateSlug}_ac${Math.max(1, Math.round(acNo))}`;
  const full = suffix && suffix > 1 ? `${base}_${suffix}` : base;
  return full.slice(0, 120);
}

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

export function parsePlanningDateToUtcMs(raw: string): number | null {
  const cleaned = raw
    .trim()
    .replace(/(\d+)(st|nd|rd|th)\b/gi, '$1')
    .replace(/\s+/g, ' ');
  if (!cleaned) return null;

  // Match "28 Nov 2026" or "28-Nov-2026" or "28 Nov 26"
  const dmy = cleaned.match(/^(\d{1,2})[\s\-\/]+([A-Za-z]+)[\s\-\/]+(\d{2,4})$/);
  if (dmy) {
    const day = Number.parseInt(dmy[1], 10);
    const month = MONTH_MAP[dmy[2].toLowerCase()];
    let year = Number.parseInt(dmy[3], 10);
    if (year < 100) year += 2000;
    if (month !== undefined && day >= 1 && day <= 31) {
      return Date.UTC(year, month, day);
    }
  }

  // Match ISO "2026-11-28"
  const iso = cleaned.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) {
    const year = Number.parseInt(iso[1], 10);
    const month = Number.parseInt(iso[2], 10) - 1;
    const day = Number.parseInt(iso[3], 10);
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      return Date.UTC(year, month, day);
    }
  }

  return null;
}

export function computeSurveyDays(startDate: string, closureDate: string): number {
  const startMs = parsePlanningDateToUtcMs(startDate);
  const endMs = parsePlanningDateToUtcMs(closureDate);
  if (startMs === null || endMs === null) return 0;
  const diffDays = Math.round((endMs - startMs) / (24 * 60 * 60 * 1000));
  if (diffDays < 0) return 0;
  return Math.min(PLANNING_LIMITS.noOfDaysMax, diffDays + 1);
}

/**
 * RFC 4180 compliant multi-line CSV parser preserving quoted commas and embedded newlines.
 */
function parseCsvMatrix(rawCsv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const text = rawCsv.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function parseIntSafe(raw: string | undefined, fallback = 0): number {
  if (!raw) return fallback;
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return fallback;
  const num = Number.parseInt(cleaned, 10);
  return Number.isFinite(num) ? num : fallback;
}

export function parsePlanningSheetCsv(
  rawCsv: string,
  stateName: string = DEFAULT_STATE,
): PlanningSheetEntry[] {
  const matrix = parseCsvMatrix(rawCsv);
  if (matrix.length < 2) return [];

  const cleanState = normalizeIndianState(stateName, DEFAULT_STATE);
  const header = matrix[0].map((h) => h.trim().toLowerCase());

  const findCol = (predicates: ((h: string) => boolean)[], fallback: number): number => {
    for (const pred of predicates) {
      const idx = header.findIndex(pred);
      if (idx !== -1) return idx;
    }
    return fallback;
  };

  const colZone = findCol([(h) => h === 'zone'], 1);
  const colDistrict = findCol([(h) => h === 'district'], 2);
  const colPcNo = findCol([(h) => h.startsWith('pc no')], 3);
  const colPcName = findCol([(h) => h === 'pc name'], 4);
  const colAcNo = findCol([(h) => h.startsWith('ac no')], 5);
  const colAcName = findCol([(h) => h === 'ac name'], 6);
  const colPriority = findCol([(h) => h === 'priority'], 7);
  const colSequence = findCol([(h) => h === 'sequence'], 8);
  const colTeamCode = findCol([(h) => h.includes('team code')], 9);
  const colCoordinator = findCol([(h) => h === 'coordinator'], 10);
  const colTeamStrength = findCol([(h) => h.includes('team strength')], 11);
  const colSurveyStatus = findCol([(h) => h.includes('survey status')], 12);
  const colStartDate = findCol([(h) => h.includes('start date')], 13);
  const colClosureDate = findCol([(h) => h.includes('closure date')], 14);
  const colNoOfDays = findCol([(h) => h.includes('no of days') || h === 'days'], 15);
  const colRemarks = findCol(
    [(h) => h.includes('daily_remarks') || h.includes('daily remarks') || h.includes('remarks')],
    16,
  );
  const colTeamType = findCol([(h) => h === 'team type'], 18);
  const colAcType = findCol([(h) => h === 'ac type'], 19);
  const colQStatus = findCol([(h) => h.includes('questionnaire status')], 20);
  const colQLink = findCol([(h) => h.includes('questionnaire link')], 21);
  const colQQc = findCol([(h) => h.includes('questionnaire qc')], 22);

  const entries: PlanningSheetEntry[] = [];
  const usedIds = new Map<string, number>();

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i];
    if (!row || row.every((c) => !c.trim())) continue;

    const acNo = parseIntSafe(row[colAcNo], 0);
    const acName = (row[colAcName] ?? '').trim();
    if (acNo < PLANNING_LIMITS.acNoMin || acNo > PLANNING_LIMITS.acNoMax || !acName) {
      continue;
    }

    const baseId = buildPlanningEntryId(cleanState, acNo);
    const count = (usedIds.get(baseId) ?? 0) + 1;
    usedIds.set(baseId, count);
    const id = count === 1 ? baseId : buildPlanningEntryId(cleanState, acNo, count);

    const acStartDate = (row[colStartDate] ?? '').trim().slice(0, PLANNING_LIMITS.dateMax);
    const acClosureDate = (row[colClosureDate] ?? '').trim().slice(0, PLANNING_LIMITS.dateMax);
    const rawDays = parseIntSafe(row[colNoOfDays], 0);
    const noOfDays = rawDays > 0 ? rawDays : computeSurveyDays(acStartDate, acClosureDate);

    const rawRemarks = (row[colRemarks] ?? '').trim();
    const cleanRemarks = rawRemarks === '#REF!' ? '' : rawRemarks;

    const rawTeamType = (row[colTeamType] ?? '').trim();
    const cleanTeamType = rawTeamType === '#REF!' ? '' : rawTeamType;

    entries.push({
      id,
      state: cleanState,
      srNo: entries.length + 1,
      zone: (row[colZone] ?? '').trim().slice(0, PLANNING_LIMITS.zoneMax),
      district: (row[colDistrict] ?? '').trim().slice(0, PLANNING_LIMITS.districtMax),
      pcNo: Math.min(PLANNING_LIMITS.pcNoMax, Math.max(0, parseIntSafe(row[colPcNo], 0))),
      pcName: (row[colPcName] ?? '').trim().slice(0, PLANNING_LIMITS.pcNameMax),
      acNo,
      acName: acName.slice(0, PLANNING_LIMITS.acNameMax),
      priority: normalizePlanningPriority(row[colPriority] ?? ''),
      sequence: Math.min(PLANNING_LIMITS.sequenceMax, Math.max(0, parseIntSafe(row[colSequence], 0))),
      teamCode: (row[colTeamCode] ?? '').trim().slice(0, PLANNING_LIMITS.teamCodeMax),
      coordinator: (row[colCoordinator] ?? '').trim().slice(0, PLANNING_LIMITS.coordinatorMax),
      teamStrength: Math.min(
        PLANNING_LIMITS.teamStrengthMax,
        Math.max(0, parseIntSafe(row[colTeamStrength], 0)),
      ),
      surveyStatus: normalizePlanningSurveyStatus(row[colSurveyStatus] ?? ''),
      acStartDate,
      acClosureDate,
      noOfDays: Math.min(PLANNING_LIMITS.noOfDaysMax, Math.max(0, noOfDays)),
      dailyRemarks: cleanRemarks.slice(0, PLANNING_LIMITS.remarksMax),
      teamType: cleanTeamType.slice(0, PLANNING_LIMITS.teamTypeMax),
      acType: (row[colAcType] ?? '').trim().slice(0, PLANNING_LIMITS.acTypeMax),
      questionnaireStatus: normalizeQuestionnaireStatus(row[colQStatus] ?? ''),
      questionnaireLink: getSafeQuestionnaireLink(row[colQLink] ?? ''),
      questionnaireQc: normalizeQuestionnaireQc(row[colQQc] ?? ''),
    });
  }

  return entries
    .sort((a, b) => a.acNo - b.acNo)
    .map((item, idx) => ({ ...item, srNo: idx + 1 }));
}

export function scopePlanningEntriesByState(
  entries: PlanningSheetEntry[],
  activeState: string,
): PlanningSheetEntry[] {
  const normalized = normalizeIndianState(activeState, DEFAULT_STATE);
  return entries
    .filter((entry) => normalizeIndianState(entry.state, DEFAULT_STATE) === normalized)
    .sort((a, b) => a.acNo - b.acNo);
}

export function filterPlanningEntries(
  entries: PlanningSheetEntry[],
  filters: PlanningFilterState,
): PlanningSheetEntry[] {
  const q = filters.search.trim().toLowerCase();
  const coordFilter = filters.coordinator.trim().toLowerCase();

  return entries.filter((entry) => {
    if (filters.zone !== 'ALL' && entry.zone !== filters.zone) return false;
    if (filters.district !== 'ALL' && entry.district !== filters.district) return false;
    if (filters.priority !== 'ALL' && entry.priority !== filters.priority) return false;
    if (filters.surveyStatus !== 'ALL' && entry.surveyStatus !== filters.surveyStatus) {
      return false;
    }
    if (coordFilter && filters.coordinator !== 'ALL') {
      const names = entry.coordinator
        .split(',')
        .map((c) => c.trim().toLowerCase())
        .filter(Boolean);
      const matches = names.some(
        (n) => n === coordFilter || n.includes(coordFilter) || coordFilter.includes(n),
      );
      if (!matches) return false;
    }
    if (q) {
      const hay =
        `${entry.acNo} ${entry.acName} ${entry.district} ${entry.zone} ${entry.pcName} ${entry.teamCode} ${entry.coordinator} ${entry.dailyRemarks}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function computePlanningKpis(entries: PlanningSheetEntry[]): PlanningKpiMetrics {
  let completedAcs = 0;
  let ongoingAcs = 0;
  let pendingAcs = 0;
  let onHoldAcs = 0;
  let p1Count = 0;
  let p2Count = 0;
  let p3Count = 0;
  let totalTeamStrength = 0;
  let daysSum = 0;
  let daysCount = 0;

  const zoneMap = new Map<
    string,
    { zone: string; total: number; completed: number; ongoing: number; pending: number }
  >();

  for (const item of entries) {
    if (item.surveyStatus === 'Completed') completedAcs++;
    else if (item.surveyStatus === 'Ongoing') ongoingAcs++;
    else if (item.surveyStatus === 'On Hold') onHoldAcs++;
    else pendingAcs++;

    if (item.priority === 'P1') p1Count++;
    else if (item.priority === 'P2') p2Count++;
    else if (item.priority === 'P3') p3Count++;

    totalTeamStrength += item.teamStrength;
    if (item.noOfDays > 0) {
      daysSum += item.noOfDays;
      daysCount++;
    }

    const zName = item.zone.trim() || 'Other';
    const zPrev = zoneMap.get(zName) ?? {
      zone: zName,
      total: 0,
      completed: 0,
      ongoing: 0,
      pending: 0,
    };
    zPrev.total += 1;
    if (item.surveyStatus === 'Completed') zPrev.completed += 1;
    else if (item.surveyStatus === 'Ongoing') zPrev.ongoing += 1;
    else zPrev.pending += 1;
    zoneMap.set(zName, zPrev);
  }

  const totalAcs = entries.length;
  const completionPercent =
    totalAcs > 0 ? Math.round((completedAcs / totalAcs) * 1000) / 10 : 0;
  const avgDays = daysCount > 0 ? Math.round((daysSum / daysCount) * 10) / 10 : 0;

  return {
    totalAcs,
    completedAcs,
    ongoingAcs,
    pendingAcs,
    onHoldAcs,
    completionPercent,
    p1Count,
    p2Count,
    p3Count,
    totalTeamStrength,
    avgDays,
    zoneBreakdown: Array.from(zoneMap.values()).sort((a, b) => b.total - a.total),
  };
}

export function computePlanningDistrictSummaries(
  entries: PlanningSheetEntry[],
): PlanningDistrictSummary[] {
  const map = new Map<
    string,
    {
      zone: string;
      district: string;
      totalAcs: number;
      completedAcs: number;
      ongoingAcs: number;
      pendingAcs: number;
      onHoldAcs: number;
      p1Count: number;
      p2Count: number;
      p3Count: number;
      totalStrength: number;
      daysSum: number;
      daysCount: number;
    }
  >();

  for (const item of entries) {
    const zone = item.zone.trim() || 'Other';
    const district = item.district.trim() || 'Unassigned';
    const key = `${zone}::${district}`;
    const prev = map.get(key) ?? {
      zone,
      district,
      totalAcs: 0,
      completedAcs: 0,
      ongoingAcs: 0,
      pendingAcs: 0,
      onHoldAcs: 0,
      p1Count: 0,
      p2Count: 0,
      p3Count: 0,
      totalStrength: 0,
      daysSum: 0,
      daysCount: 0,
    };

    prev.totalAcs += 1;
    if (item.surveyStatus === 'Completed') prev.completedAcs += 1;
    else if (item.surveyStatus === 'Ongoing') prev.ongoingAcs += 1;
    else if (item.surveyStatus === 'On Hold') prev.onHoldAcs += 1;
    else prev.pendingAcs += 1;

    if (item.priority === 'P1') prev.p1Count += 1;
    else if (item.priority === 'P2') prev.p2Count += 1;
    else if (item.priority === 'P3') prev.p3Count += 1;

    prev.totalStrength += item.teamStrength;
    if (item.noOfDays > 0) {
      prev.daysSum += item.noOfDays;
      prev.daysCount += 1;
    }

    map.set(key, prev);
  }

  return Array.from(map.values())
    .map((d) => ({
      zone: d.zone,
      district: d.district,
      totalAcs: d.totalAcs,
      completedAcs: d.completedAcs,
      ongoingAcs: d.ongoingAcs,
      pendingAcs: d.pendingAcs,
      onHoldAcs: d.onHoldAcs,
      p1Count: d.p1Count,
      p2Count: d.p2Count,
      p3Count: d.p3Count,
      totalStrength: d.totalStrength,
      avgDays: d.daysCount > 0 ? Math.round((d.daysSum / d.daysCount) * 10) / 10 : 0,
      completionPercent:
        d.totalAcs > 0 ? Math.round((d.completedAcs / d.totalAcs) * 1000) / 10 : 0,
    }))
    .sort((a, b) => {
      if (a.zone !== b.zone) return a.zone.localeCompare(b.zone);
      return b.totalAcs - a.totalAcs;
    });
}

export function computePlanningCoordinatorWorkloads(
  entries: PlanningSheetEntry[],
): PlanningCoordinatorWorkload[] {
  const map = new Map<
    string,
    {
      coordinator: string;
      zones: Set<string>;
      teamCodes: Set<string>;
      totalAcs: number;
      completedAcs: number;
      ongoingAcs: number;
      pendingAcs: number;
      totalStrength: number;
    }
  >();

  for (const item of entries) {
    const names = item.coordinator
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const list = names.length > 0 ? names : ['Unassigned'];

    const teams = item.teamCode
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    for (const coord of list) {
      const key = coord.toLowerCase();
      const prev = map.get(key) ?? {
        coordinator: coord,
        zones: new Set<string>(),
        teamCodes: new Set<string>(),
        totalAcs: 0,
        completedAcs: 0,
        ongoingAcs: 0,
        pendingAcs: 0,
        totalStrength: 0,
      };
      if (item.zone.trim()) prev.zones.add(item.zone.trim());
      for (const tc of teams) prev.teamCodes.add(tc);
      prev.totalAcs += 1;
      if (item.surveyStatus === 'Completed') prev.completedAcs += 1;
      else if (item.surveyStatus === 'Ongoing') prev.ongoingAcs += 1;
      else prev.pendingAcs += 1;
      prev.totalStrength += item.teamStrength;
      map.set(key, prev);
    }
  }

  return Array.from(map.values())
    .map((w) => ({
      coordinator: w.coordinator,
      zones: Array.from(w.zones).sort(),
      teamCodes: Array.from(w.teamCodes).sort(),
      totalAcs: w.totalAcs,
      completedAcs: w.completedAcs,
      ongoingAcs: w.ongoingAcs,
      pendingAcs: w.pendingAcs,
      totalStrength: w.totalStrength,
    }))
    .sort((a, b) => {
      if (a.coordinator === 'Unassigned') return 1;
      if (b.coordinator === 'Unassigned') return -1;
      return b.totalAcs - a.totalAcs;
    });
}

export function validatePlanningEntryInput(input: {
  acNo: number | string;
  acName: string;
  zone: string;
  district: string;
  pcNo?: number | string;
  sequence?: number | string;
  teamStrength?: number | string;
  noOfDays?: number | string;
  questionnaireLink?: string;
}): string | null {
  const acNoNum = Number(input.acNo);
  if (
    !Number.isInteger(acNoNum) ||
    acNoNum < PLANNING_LIMITS.acNoMin ||
    acNoNum > PLANNING_LIMITS.acNoMax
  ) {
    return `AC No must be a whole number between ${PLANNING_LIMITS.acNoMin} and ${PLANNING_LIMITS.acNoMax}.`;
  }
  if (!input.acName.trim()) {
    return 'Assembly Constituency name is required.';
  }
  if (!input.zone.trim()) {
    return 'Zone is required.';
  }
  if (!input.district.trim()) {
    return 'District is required.';
  }
  if (input.pcNo !== undefined && String(input.pcNo).trim() !== '') {
    const pcNoNum = Number(input.pcNo);
    if (!Number.isInteger(pcNoNum) || pcNoNum < 0 || pcNoNum > PLANNING_LIMITS.pcNoMax) {
      return `PC No must be between 0 and ${PLANNING_LIMITS.pcNoMax}.`;
    }
  }
  if (input.teamStrength !== undefined && String(input.teamStrength).trim() !== '') {
    const strength = Number(input.teamStrength);
    if (!Number.isFinite(strength) || strength < 0 || strength > PLANNING_LIMITS.teamStrengthMax) {
      return `Team Strength must be between 0 and ${PLANNING_LIMITS.teamStrengthMax}.`;
    }
  }
  if (input.noOfDays !== undefined && String(input.noOfDays).trim() !== '') {
    const days = Number(input.noOfDays);
    if (!Number.isFinite(days) || days < 0 || days > PLANNING_LIMITS.noOfDaysMax) {
      return `No of Days must be between 0 and ${PLANNING_LIMITS.noOfDaysMax}.`;
    }
  }
  const rawLink = (input.questionnaireLink ?? '').trim();
  if (rawLink && !/^https?:\/\/[^\s]+$/i.test(rawLink)) {
    return 'Questionnaire Link must start with http:// or https://.';
  }
  return null;
}

export function sanitizePlanningEntryPayload(
  entry: Omit<PlanningSheetEntry, 'id' | 'createdAt' | 'updatedAt'> & {
    updatedByUid: string;
  },
) {
  const cleanState = normalizeIndianState(entry.state, DEFAULT_STATE).slice(
    0,
    PLANNING_LIMITS.stateMax,
  );
  const acStartDate = entry.acStartDate.trim().slice(0, PLANNING_LIMITS.dateMax);
  const acClosureDate = entry.acClosureDate.trim().slice(0, PLANNING_LIMITS.dateMax);
  const rawDays = Number.isFinite(entry.noOfDays) ? Math.round(entry.noOfDays) : 0;
  const computedDays = rawDays > 0 ? rawDays : computeSurveyDays(acStartDate, acClosureDate);

  return {
    state: cleanState,
    srNo: Math.min(10000, Math.max(1, Math.round(entry.srNo || entry.acNo || 1))),
    zone: entry.zone.trim().slice(0, PLANNING_LIMITS.zoneMax),
    district: entry.district.trim().slice(0, PLANNING_LIMITS.districtMax),
    pcNo: Math.min(PLANNING_LIMITS.pcNoMax, Math.max(0, Math.round(entry.pcNo || 0))),
    pcName: entry.pcName.trim().slice(0, PLANNING_LIMITS.pcNameMax),
    acNo: Math.min(
      PLANNING_LIMITS.acNoMax,
      Math.max(PLANNING_LIMITS.acNoMin, Math.round(entry.acNo)),
    ),
    acName: entry.acName.trim().slice(0, PLANNING_LIMITS.acNameMax),
    priority: normalizePlanningPriority(entry.priority),
    sequence: Math.min(
      PLANNING_LIMITS.sequenceMax,
      Math.max(0, Math.round(entry.sequence || 0)),
    ),
    teamCode: entry.teamCode.trim().slice(0, PLANNING_LIMITS.teamCodeMax),
    coordinator: entry.coordinator.trim().slice(0, PLANNING_LIMITS.coordinatorMax),
    teamStrength: Math.min(
      PLANNING_LIMITS.teamStrengthMax,
      Math.max(0, Math.round(entry.teamStrength || 0)),
    ),
    surveyStatus: normalizePlanningSurveyStatus(entry.surveyStatus),
    acStartDate,
    acClosureDate,
    noOfDays: Math.min(PLANNING_LIMITS.noOfDaysMax, Math.max(0, computedDays)),
    dailyRemarks: entry.dailyRemarks.trim().slice(0, PLANNING_LIMITS.remarksMax),
    teamType: entry.teamType.trim().slice(0, PLANNING_LIMITS.teamTypeMax),
    acType: entry.acType.trim().slice(0, PLANNING_LIMITS.acTypeMax),
    questionnaireStatus: normalizeQuestionnaireStatus(entry.questionnaireStatus),
    questionnaireLink: getSafeQuestionnaireLink(entry.questionnaireLink),
    questionnaireQc: normalizeQuestionnaireQc(entry.questionnaireQc),
    updatedByUid: entry.updatedByUid.slice(0, 128),
  };
}

function escapeCsvCell(value: string | number): string {
  const s = String(value ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportPlanningEntriesToCsv(entries: PlanningSheetEntry[]): string {
  const header = [
    'Sr No',
    'Zone',
    'District',
    'PC No.',
    'PC Name',
    'AC No.',
    'AC Name',
    'Priority',
    'Sequence',
    'Team code',
    'Coordinator',
    'Team Strength',
    'Survey Status',
    'AC Start Date (Actual)',
    'AC Closure Date (Actual)',
    'No of Days',
    'Daily Remarks',
    'Team Type',
    'AC Type',
    'Questionnaire Status',
    'Questionnaire Link',
    'Questionnaire QC',
  ];

  const lines = [header.map(escapeCsvCell).join(',')];
  entries.forEach((item, idx) => {
    lines.push(
      [
        idx + 1,
        item.zone,
        item.district,
        item.pcNo,
        item.pcName,
        item.acNo,
        item.acName,
        item.priority,
        item.sequence,
        item.teamCode,
        item.coordinator,
        item.teamStrength,
        item.surveyStatus,
        item.acStartDate,
        item.acClosureDate,
        item.noOfDays > 0 ? item.noOfDays : '',
        item.dailyRemarks,
        item.teamType,
        item.acType,
        item.questionnaireStatus,
        item.questionnaireLink,
        item.questionnaireQc,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  });

  return lines.join('\n');
}

export function exportDailyRemarksToCsv(entries: PlanningSheetEntry[]): string {
  const header = [
    'AC No.',
    'AC Name',
    'Zone',
    'District',
    'Coordinator',
    'Team Code',
    'Survey Status',
    'AC Start Date',
    'AC Closure Date',
    'Daily Remarks',
  ];
  const lines = [header.map(escapeCsvCell).join(',')];
  for (const item of entries) {
    if (!item.dailyRemarks.trim()) continue;
    lines.push(
      [
        item.acNo,
        item.acName,
        item.zone,
        item.district,
        item.coordinator,
        item.teamCode,
        item.surveyStatus,
        item.acStartDate,
        item.acClosureDate,
        item.dailyRemarks,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\n');
}

export function exportDistrictSummaryToCsv(items: PlanningDistrictSummary[]): string {
  const header = [
    'Zone',
    'District',
    'Total ACs',
    'Completed',
    'Ongoing',
    'Pending',
    'On Hold',
    'P1',
    'P2',
    'P3',
    'Team Strength',
    'Avg Days',
    'Completion %',
  ];
  const lines = [header.map(escapeCsvCell).join(',')];
  for (const d of items) {
    lines.push(
      [
        d.zone,
        d.district,
        d.totalAcs,
        d.completedAcs,
        d.ongoingAcs,
        d.pendingAcs,
        d.onHoldAcs,
        d.p1Count,
        d.p2Count,
        d.p3Count,
        d.totalStrength,
        d.avgDays,
        `${d.completionPercent.toFixed(1)}%`,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  return lines.join('\n');
}

