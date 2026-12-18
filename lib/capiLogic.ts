import {
  ALL_STATES_SCOPE,
  DEFAULT_STATE,
  isNationalScope,
  normalizeIndianState,
} from './indiaStates';
import type {
  CapiAcSummary,
  CapiCategory,
  CapiCategoryBreakdown,
  CapiFilterState,
  CapiInputEntry,
  CapiKpiMetrics,
  CapiMasterCasteEntry,
  CapiMasterCasteSeed,
  RoleAssignment,
  UserRole,
} from './types';

export const CAPI_CATEGORIES: CapiCategory[] = ['GEN', 'SC', 'ST', 'OBC', 'MIN', ''];

export const CAPI_LIMITS = {
  stateMax: 80,
  acNoMin: 1,
  acNoMax: 5000,
  acNameMax: 120,
  casteMax: 120,
  percentageMin: 0,
  percentageMax: 100,
  votersMax: 50_000_000,
} as const;

export const DEFAULT_CAPI_COORDINATOR_GRANTS: Record<string, string[]> = {
  Uttarakhand: ['Rishav', 'Sony Amar'],
};

export function normalizeCapiCategory(raw: string | undefined): CapiCategory {
  const upper = (raw ?? '').trim().toUpperCase();
  if (
    upper === 'GEN' ||
    upper === 'SC' ||
    upper === 'ST' ||
    upper === 'OBC' ||
    upper === 'MIN'
  ) {
    return upper;
  }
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

function parseFormattedInteger(raw: string | undefined): number {
  const cleaned = (raw ?? '').replace(/[^0-9.\-]/g, '').trim();
  if (!cleaned) return 0;
  const num = Number.parseFloat(cleaned);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(CAPI_LIMITS.votersMax, Math.round(num));
}

function parsePercentage(raw: string | undefined): number {
  const cleaned = (raw ?? '').replace(/%/g, '').trim();
  if (!cleaned) return 0;
  const num = Number.parseFloat(cleaned);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(CAPI_LIMITS.percentageMax, Math.round(num * 100) / 100);
}

export function slugifyForId(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
}

export function buildCapiEntryId(
  state: string,
  acNo: number,
  caste: string,
  category: CapiCategory,
  suffix?: number,
): string {
  const stateSlug = slugifyForId(normalizeIndianState(state, DEFAULT_STATE)).slice(0, 18) || 'state';
  const casteSlug = slugifyForId(caste).slice(0, 32) || 'caste';
  const catSlug = (category || 'na').toLowerCase();
  const base = `capi_${stateSlug}_ac${acNo}_${casteSlug}_${catSlug}`;
  const full = suffix && suffix > 1 ? `${base}_${suffix}` : base;
  return full.slice(0, 120);
}

export function parseCapiInputSheetCsv(
  csvText: string,
  defaultState: string = DEFAULT_STATE,
): CapiInputEntry[] {
  const lines = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  if (lines.length < 2) return [];

  const canonicalState = normalizeIndianState(defaultState, DEFAULT_STATE);
  const entries: CapiInputEntry[] = [];
  const seenIds = new Map<string, number>();

  for (let i = 1; i < lines.length; i++) {
    const rawLine = lines[i];
    if (!rawLine || !rawLine.trim()) continue;

    const cols = parseCsvLine(rawLine);
    const acNo = Number.parseInt((cols[0] ?? '').trim(), 10);
    const acName = (cols[1] ?? '').trim().slice(0, CAPI_LIMITS.acNameMax);
    const caste = (cols[2] ?? '').trim().slice(0, CAPI_LIMITS.casteMax);

    if (Number.isNaN(acNo) || acNo < CAPI_LIMITS.acNoMin || acNo > CAPI_LIMITS.acNoMax) {
      continue;
    }
    if (!acName || !caste) {
      continue;
    }

    const category = normalizeCapiCategory(cols[3]);
    const castePercentage = parsePercentage(cols[4]);
    const totalVoterByCaste = parseFormattedInteger(cols[5]);
    const totalVotersPerAc = parseFormattedInteger(cols[6]);

    const baseId = buildCapiEntryId(canonicalState, acNo, caste, category);
    const count = (seenIds.get(baseId) ?? 0) + 1;
    seenIds.set(baseId, count);
    const id = count === 1 ? baseId : buildCapiEntryId(canonicalState, acNo, caste, category, count);

    entries.push({
      id,
      state: canonicalState,
      acNo,
      acName,
      caste,
      category,
      castePercentage,
      totalVoterByCaste,
      totalVotersPerAc,
    });
  }

  return entries;
}

/**
 * Extracts the embedded Caste Master reference table from columns 9-10 (0-based indices 8 & 9)
 * of the uploaded Uttarakhand CAPI Input Sheet CSV, skipping empty rows and #N/A error rows.
 */
export function parseCapiMasterDictionaryCsv(csvText: string): CapiMasterCasteSeed[] {
  const lines = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  if (lines.length < 2) return [];

  const seen = new Set<string>();
  const master: CapiMasterCasteSeed[] = [];

  for (let i = 1; i < lines.length; i++) {
    const rawLine = lines[i];
    if (!rawLine || !rawLine.trim()) continue;
    const cols = parseCsvLine(rawLine);
    if (cols.length < 10) continue;

    const caste = (cols[8] ?? '').trim().slice(0, CAPI_LIMITS.casteMax);
    const rawCat = (cols[9] ?? '').trim();
    if (!caste || caste.toUpperCase() === '#N/A' || rawCat.toUpperCase() === '#N/A') {
      continue;
    }

    const key = caste.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    master.push({
      caste,
      category: normalizeCapiCategory(rawCat),
    });
  }

  return master;
}

export function buildCapiMasterDirectory(
  entries: CapiInputEntry[],
  seedMaster: CapiMasterCasteSeed[] = [],
): CapiMasterCasteEntry[] {
  const map = new Map<
    string,
    {
      caste: string;
      category: CapiCategory;
      acNos: Set<number>;
      totalVoters: number;
      pctSum: number;
      rowCount: number;
      inMasterSheet: boolean;
    }
  >();

  for (const item of seedMaster) {
    const key = item.caste.trim().toLowerCase();
    if (!key) continue;
    map.set(key, {
      caste: item.caste.trim(),
      category: item.category,
      acNos: new Set<number>(),
      totalVoters: 0,
      pctSum: 0,
      rowCount: 0,
      inMasterSheet: true,
    });
  }

  for (const entry of entries) {
    const cleanCaste = entry.caste.trim();
    if (!cleanCaste) continue;
    const key = cleanCaste.toLowerCase();
    const existing = map.get(key);
    if (existing) {
      existing.acNos.add(entry.acNo);
      existing.totalVoters += entry.totalVoterByCaste;
      existing.pctSum += entry.castePercentage;
      existing.rowCount += 1;
      if (!existing.category && entry.category) {
        existing.category = entry.category;
      }
    } else {
      map.set(key, {
        caste: cleanCaste,
        category: entry.category,
        acNos: new Set<number>([entry.acNo]),
        totalVoters: entry.totalVoterByCaste,
        pctSum: entry.castePercentage,
        rowCount: 1,
        inMasterSheet: false,
      });
    }
  }

  return Array.from(map.values())
    .map((item) => ({
      caste: item.caste,
      category: item.category,
      acCount: item.acNos.size,
      totalVoters: item.totalVoters,
      avgPercentage:
        item.rowCount > 0 ? Math.round((item.pctSum / item.rowCount) * 100) / 100 : 0,
      inMasterSheet: item.inMasterSheet,
    }))
    .sort((a, b) => {
      if (b.totalVoters !== a.totalVoters) return b.totalVoters - a.totalVoters;
      if (b.acCount !== a.acCount) return b.acCount - a.acCount;
      return a.caste.localeCompare(b.caste);
    });
}

export function exportCapiMasterToCsv(items: CapiMasterCasteEntry[]): string {
  const header = ['Caste', 'Category', 'ACs Present', 'Total Mapped Voters', 'Avg AC Share (%)', 'Source'].join(',');
  const rows = items.map((item) =>
    [
      escapeCsvCell(item.caste),
      escapeCsvCell(item.category || 'Unassigned'),
      item.acCount,
      escapeCsvCell(item.totalVoters.toLocaleString('en-US')),
      `${item.avgPercentage.toFixed(1)}%`,
      item.inMasterSheet ? 'Master Reference' : 'Sheet Entry',
    ].join(','),
  );
  return [header, ...rows].join('\n');
}

export function computeVotersFromPercentage(
  totalVotersPerAc: number,
  castePercentage: number,
): number {
  if (!Number.isFinite(totalVotersPerAc) || !Number.isFinite(castePercentage)) return 0;
  const clampedVoters = Math.max(0, Math.min(CAPI_LIMITS.votersMax, totalVotersPerAc));
  const clampedPct = Math.max(0, Math.min(CAPI_LIMITS.percentageMax, castePercentage));
  return Math.round((clampedVoters * clampedPct) / 100);
}

export function isDefaultCapiCoordinator(state: string, coordinatorName: string): boolean {
  const canonical = normalizeIndianState(state, DEFAULT_STATE);
  const allowed = DEFAULT_CAPI_COORDINATOR_GRANTS[canonical] ?? [];
  const target = coordinatorName.trim().toLowerCase();
  if (!target) return false;
  return allowed.some((name) => name.toLowerCase() === target);
}

export function hasCapiSheetAccess(params: {
  role: UserRole;
  assignedState: string;
  activeState: string;
  coordinatorName: string;
  userEmail?: string;
  cloudUserCanAccessCapi?: boolean;
  roleAssignments: RoleAssignment[];
  mode: 'cloud' | 'sandbox';
}): boolean {
  const {
    role,
    assignedState,
    activeState,
    coordinatorName,
    userEmail,
    cloudUserCanAccessCapi,
    roleAssignments,
    mode,
  } = params;

  if (role === 'super_admin') {
    return true;
  }

  const targetState = normalizeIndianState(activeState, DEFAULT_STATE);

  if (role === 'state_head') {
    const stateAllowed =
      isNationalScope(assignedState) || normalizeIndianState(assignedState, '') === targetState;
    if (!stateAllowed) return false;

    if (mode === 'cloud') {
      return cloudUserCanAccessCapi !== false;
    }

    const emailLower = (userEmail ?? '').trim().toLowerCase();
    const matchedHead = roleAssignments.find((a) => {
      if (a.role !== 'state_head') return false;
      if (emailLower && a.email.trim().toLowerCase() === emailLower) return true;
      if (isNationalScope(assignedState)) return isNationalScope(a.state);
      return normalizeIndianState(a.state, '') === normalizeIndianState(assignedState, '');
    });

    if (matchedHead) {
      return matchedHead.active && matchedHead.canAccessCapiSheet !== false;
    }
    return true;
  }

  // Coordinator must be inside their assigned state AND explicitly granted CAPI access
  const normalizedAssigned = normalizeIndianState(assignedState, '');
  if (!normalizedAssigned || normalizedAssigned !== targetState) {
    return false;
  }

  if (mode === 'cloud') {
    return cloudUserCanAccessCapi === true;
  }

  const targetCoord = coordinatorName.trim().toLowerCase();
  if (!targetCoord) return false;

  const matched = roleAssignments.find(
    (a) =>
      a.role === 'coordinator' &&
      a.active &&
      normalizeIndianState(a.state, '') === normalizedAssigned &&
      a.coordinatorName.trim().toLowerCase() === targetCoord,
  );

  if (matched) {
    return matched.canAccessCapiSheet === true;
  }
  return false;
}

export function scopeCapiEntriesByAccess(
  entries: CapiInputEntry[],
  activeState: string,
  hasAccess: boolean,
): CapiInputEntry[] {
  if (!hasAccess) return [];
  const targetState = normalizeIndianState(activeState, DEFAULT_STATE);
  return entries
    .filter((entry) => normalizeIndianState(entry.state, DEFAULT_STATE) === targetState)
    .sort((a, b) => {
      if (a.acNo !== b.acNo) return a.acNo - b.acNo;
      if (b.castePercentage !== a.castePercentage) return b.castePercentage - a.castePercentage;
      return a.caste.localeCompare(b.caste);
    });
}

export function filterCapiEntries(
  scopedEntries: CapiInputEntry[],
  filters: CapiFilterState,
): CapiInputEntry[] {
  const q = filters.search.trim().toLowerCase();
  return scopedEntries.filter((entry) => {
    if (filters.acNo !== 'ALL' && String(entry.acNo) !== filters.acNo) {
      return false;
    }
    if (filters.category !== 'ALL') {
      if (filters.category === 'UNASSIGNED') {
        if (entry.category !== '') return false;
      } else if (entry.category !== filters.category) {
        return false;
      }
    }
    if (q) {
      const hay = `${entry.acNo} ${entry.acName} ${entry.caste} ${entry.category}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function computeCapiAcSummaries(entries: CapiInputEntry[]): CapiAcSummary[] {
  const byAc = new Map<number, CapiInputEntry[]>();
  for (const entry of entries) {
    const list = byAc.get(entry.acNo) ?? [];
    list.push(entry);
    byAc.set(entry.acNo, list);
  }

  const summaries: CapiAcSummary[] = [];
  for (const [acNo, list] of byAc.entries()) {
    const sorted = [...list].sort((a, b) => b.castePercentage - a.castePercentage);
    const top = sorted[0];
    const totalPercentage =
      Math.round(list.reduce((sum, item) => sum + item.castePercentage, 0) * 100) / 100;
    const totalMappedVoters = list.reduce((sum, item) => sum + item.totalVoterByCaste, 0);
    const totalVotersPerAc = list.reduce(
      (max, item) => (item.totalVotersPerAc > max ? item.totalVotersPerAc : max),
      0,
    );

    summaries.push({
      acNo,
      acName: top?.acName ?? `AC ${acNo}`,
      entryCount: list.length,
      totalPercentage,
      totalMappedVoters,
      totalVotersPerAc,
      topCaste: top?.caste ?? '',
      topCastePercentage: top?.castePercentage ?? 0,
    });
  }

  return summaries.sort((a, b) => a.acNo - b.acNo);
}

export function computeCapiKpis(entries: CapiInputEntry[]): CapiKpiMetrics {
  const acVoterMap = new Map<number, number>();
  const uniqueCastes = new Set<string>();
  const catVoters: Record<CapiCategory, number> = {
    GEN: 0,
    SC: 0,
    ST: 0,
    OBC: 0,
    MIN: 0,
    '': 0,
  };
  const catRows: Record<CapiCategory, number> = {
    GEN: 0,
    SC: 0,
    ST: 0,
    OBC: 0,
    MIN: 0,
    '': 0,
  };

  let mappedVotersTotal = 0;

  for (const entry of entries) {
    const prevAcTotal = acVoterMap.get(entry.acNo) ?? 0;
    if (entry.totalVotersPerAc > prevAcTotal) {
      acVoterMap.set(entry.acNo, entry.totalVotersPerAc);
    } else if (!acVoterMap.has(entry.acNo)) {
      acVoterMap.set(entry.acNo, entry.totalVotersPerAc);
    }

    if (entry.caste.trim()) {
      uniqueCastes.add(entry.caste.trim());
    }
    const cat = normalizeCapiCategory(entry.category);
    catVoters[cat] += entry.totalVoterByCaste;
    catRows[cat] += 1;
    mappedVotersTotal += entry.totalVoterByCaste;
  }

  let totalElectorate = 0;
  for (const v of acVoterMap.values()) {
    totalElectorate += v;
  }

  const denominator = mappedVotersTotal > 0 ? mappedVotersTotal : 1;
  const orderedCats: CapiCategory[] = ['GEN', 'SC', 'OBC', 'MIN', 'ST', ''];
  const categoryBreakdown: CapiCategoryBreakdown[] = orderedCats
    .map((cat) => ({
      category: cat,
      label: cat || 'Unassigned',
      voters: catVoters[cat],
      rowCount: catRows[cat],
      sharePercent:
        mappedVotersTotal > 0 ? Math.round((catVoters[cat] / denominator) * 1000) / 10 : 0,
    }))
    .filter((item) => item.rowCount > 0);

  return {
    acCount: acVoterMap.size,
    entryCount: entries.length,
    uniqueCasteCount: uniqueCastes.size,
    totalElectorate,
    mappedVotersTotal,
    categoryBreakdown,
  };
}

export function sanitizeCapiEntryPayload(
  entry: Omit<CapiInputEntry, 'id' | 'createdAt' | 'updatedAt'> & { updatedByUid: string },
): Omit<CapiInputEntry, 'id' | 'createdAt' | 'updatedAt'> & { updatedByUid: string } {
  const cleanState = normalizeIndianState(entry.state, DEFAULT_STATE).slice(
    0,
    CAPI_LIMITS.stateMax,
  );
  const cleanAcNo = Math.max(
    CAPI_LIMITS.acNoMin,
    Math.min(CAPI_LIMITS.acNoMax, Math.round(Number(entry.acNo) || 1)),
  );
  const cleanPct = Math.max(
    CAPI_LIMITS.percentageMin,
    Math.min(
      CAPI_LIMITS.percentageMax,
      Math.round((Number(entry.castePercentage) || 0) * 100) / 100,
    ),
  );
  const cleanVoterByCaste = Math.max(
    0,
    Math.min(CAPI_LIMITS.votersMax, Math.round(Number(entry.totalVoterByCaste) || 0)),
  );
  const cleanVotersPerAc = Math.max(
    0,
    Math.min(CAPI_LIMITS.votersMax, Math.round(Number(entry.totalVotersPerAc) || 0)),
  );

  return {
    state: cleanState === ALL_STATES_SCOPE ? DEFAULT_STATE : cleanState,
    acNo: cleanAcNo,
    acName: entry.acName.trim().slice(0, CAPI_LIMITS.acNameMax),
    caste: entry.caste.trim().slice(0, CAPI_LIMITS.casteMax),
    category: normalizeCapiCategory(entry.category),
    castePercentage: cleanPct,
    totalVoterByCaste: cleanVoterByCaste,
    totalVotersPerAc: cleanVotersPerAc,
    updatedByUid: entry.updatedByUid.trim().slice(0, 128),
  };
}

export function validateCapiEntryInput(input: {
  acNo: string | number;
  acName: string;
  caste: string;
  category: string;
  castePercentage: string | number;
  totalVoterByCaste: string | number;
  totalVotersPerAc: string | number;
}): string | null {
  const acNo = Number(input.acNo);
  if (!Number.isInteger(acNo) || acNo < CAPI_LIMITS.acNoMin || acNo > CAPI_LIMITS.acNoMax) {
    return `AC No must be a whole number between ${CAPI_LIMITS.acNoMin} and ${CAPI_LIMITS.acNoMax}.`;
  }
  if (!input.acName.trim()) {
    return 'Assembly Constituency name is required.';
  }
  if (!input.caste.trim()) {
    return 'Caste name is required.';
  }
  const pct = Number(input.castePercentage);
  if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
    return 'Caste Percentage must be between 0 and 100.';
  }
  const acVoters = Number(input.totalVotersPerAc);
  if (!Number.isFinite(acVoters) || acVoters < 0 || acVoters > CAPI_LIMITS.votersMax) {
    return 'Total Voters per AC must be a valid non-negative number.';
  }
  const casteVoters = Number(input.totalVoterByCaste);
  if (!Number.isFinite(casteVoters) || casteVoters < 0 || casteVoters > CAPI_LIMITS.votersMax) {
    return 'Total Voter by Caste must be a valid non-negative number.';
  }
  return null;
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportCapiEntriesToCsv(entries: CapiInputEntry[]): string {
  const header = [
    'AC No',
    'AC Name',
    'Caste',
    'Category',
    'Caste Percentage',
    'Total Voter by Caste',
    'Total Voters per AC',
  ].join(',');

  const rows = entries.map((entry) =>
    [
      entry.acNo,
      escapeCsvCell(entry.acName),
      escapeCsvCell(entry.caste),
      escapeCsvCell(entry.category),
      `${entry.castePercentage.toFixed(1)}%`,
      escapeCsvCell(entry.totalVoterByCaste.toLocaleString('en-US')),
      escapeCsvCell(entry.totalVotersPerAc.toLocaleString('en-US')),
    ].join(','),
  );

  return [header, ...rows].join('\n');
}
