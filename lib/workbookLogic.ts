import * as XLSX from 'xlsx';
import { parseCapiInputSheetCsv } from './capiLogic';
import { ALL_STATES_SCOPE, DEFAULT_STATE, normalizeIndianState } from './indiaStates';
import { parsePlanningSheetCsv } from './planningLogic';
import type {
  CapiInputEntry,
  CustomSheetTab,
  PlanningSheetEntry,
  SheetWorkbookType,
} from './types';

export const WORKBOOK_TAB_LIMITS = {
  maxTabsPerWorkbook: 20,
  maxCols: 40,
  maxRows: 500,
  maxCellChars: 500,
  tabNameMax: 80,
  headerMax: 80,
  sourceFileMax: 120,
} as const;

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

export function buildSheetTabId(
  workbook: SheetWorkbookType,
  state: string,
  tabName: string,
  suffix?: number,
): string {
  const stateSlug = slugify(normalizeIndianState(state, DEFAULT_STATE)).slice(0, 22) || 'state';
  const tabSlug = slugify(tabName).slice(0, 44) || 'tab';
  const base = `tab_${workbook}_${stateSlug}_${tabSlug}`;
  return (suffix && suffix > 1 ? `${base}_${suffix}` : base).slice(0, 120);
}

function escapeCsvCell(value: string): string {
  const s = String(value ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function parseCsvToMatrix(rawCsv: string): string[][] {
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

function matrixToCustomTab(
  matrix: string[][],
  workbook: SheetWorkbookType,
  state: string,
  tabName: string,
  sourceFileName?: string,
): CustomSheetTab | null {
  const nonEmptyRows = matrix.filter((r) => r.some((cell) => String(cell ?? '').trim() !== ''));
  if (nonEmptyRows.length === 0) return null;

  const rawHeaders = nonEmptyRows[0].slice(0, WORKBOOK_TAB_LIMITS.maxCols);
  const usedHeaders = new Map<string, number>();
  const headers: string[] = [];

  for (let c = 0; c < rawHeaders.length; c++) {
    const base = String(rawHeaders[c] ?? '')
      .trim()
      .slice(0, WORKBOOK_TAB_LIMITS.headerMax) || `Column ${c + 1}`;
    const count = (usedHeaders.get(base.toLowerCase()) ?? 0) + 1;
    usedHeaders.set(base.toLowerCase(), count);
    headers.push(count === 1 ? base : `${base} (${count})`);
  }

  if (headers.length === 0) return null;

  const rows: Record<string, string>[] = [];
  for (let r = 1; r < nonEmptyRows.length && rows.length < WORKBOOK_TAB_LIMITS.maxRows; r++) {
    const sourceRow = nonEmptyRows[r];
    const obj: Record<string, string> = {};
    let hasValue = false;
    for (let c = 0; c < headers.length; c++) {
      const val = String(sourceRow[c] ?? '').trim().slice(0, WORKBOOK_TAB_LIMITS.maxCellChars);
      obj[headers[c]] = val;
      if (val) hasValue = true;
    }
    if (hasValue) rows.push(obj);
  }

  const canonicalState = normalizeIndianState(state, DEFAULT_STATE);
  const cleanTabName = tabName.trim().slice(0, WORKBOOK_TAB_LIMITS.tabNameMax) || 'Extra Tab';

  return {
    id: buildSheetTabId(workbook, canonicalState, cleanTabName),
    workbook,
    state: canonicalState === ALL_STATES_SCOPE ? DEFAULT_STATE : canonicalState,
    tabName: cleanTabName,
    headers,
    rows,
    sourceFileName: (sourceFileName ?? '').trim().slice(0, WORKBOOK_TAB_LIMITS.sourceFileMax),
  };
}

export function parseCustomCsvTab(
  csvText: string,
  workbook: SheetWorkbookType,
  state: string,
  tabName: string,
  sourceFileName?: string,
): CustomSheetTab | null {
  const matrix = parseCsvToMatrix(csvText);
  return matrixToCustomTab(matrix, workbook, state, tabName, sourceFileName);
}

function sheetToCsvAndMatrix(ws: XLSX.WorkSheet): { csv: string; matrix: string[][] } {
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: '',
    raw: false,
  });
  const matrix: string[][] = rawMatrix.map((row) =>
    Array.isArray(row) ? row.map((cell) => String(cell ?? '')) : [],
  );
  const csv = XLSX.utils.sheet_to_csv(ws);
  return { csv, matrix };
}

function looksLikeCapiPrimaryHeaders(headers: string[]): boolean {
  const lower = headers.map((h) => h.trim().toLowerCase());
  const hasAc = lower.some((h) => h.includes('ac no') || h === 'ac');
  const hasCaste = lower.some((h) => h === 'caste' || h.includes('caste'));
  const hasPctOrVoter = lower.some(
    (h) => h.includes('percentage') || h.includes('voter') || h.includes('category'),
  );
  return hasAc && hasCaste && hasPctOrVoter;
}

function looksLikePlanningPrimaryHeaders(headers: string[]): boolean {
  const lower = headers.map((h) => h.trim().toLowerCase());
  const hasAc = lower.some((h) => h.startsWith('ac no') || h === 'ac name');
  const hasZoneOrDistrict = lower.some((h) => h === 'zone' || h === 'district');
  const hasStatusOrPriority = lower.some(
    (h) => h.includes('survey status') || h === 'priority' || h.includes('coordinator'),
  );
  return hasAc && hasZoneOrDistrict && hasStatusOrPriority;
}

export interface ParsedWorkbookResult {
  sheetNames: string[];
  primarySheetName: string | null;
  primaryCapiEntries: CapiInputEntry[];
  primaryPlanningEntries: PlanningSheetEntry[];
  extraTabs: CustomSheetTab[];
}

/**
 * Parses a multi-tab Excel (.xlsx / .xls) workbook.
 * - If a tab matches the primary structured CAPI or Planning schema (when importPrimary is true),
 *   its rows are parsed into `primaryCapiEntries` / `primaryPlanningEntries`.
 * - Every other non-empty tab in the workbook is parsed into `extraTabs` so no sheet data is ever skipped!
 */
export function parseExcelWorkbookTabs(
  buffer: ArrayBuffer,
  workbookType: SheetWorkbookType,
  state: string,
  sourceFileName: string,
  options?: { importPrimary?: boolean },
): ParsedWorkbookResult {
  const importPrimary = options?.importPrimary !== false;
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetNames = wb.SheetNames ?? [];
  const canonicalState = normalizeIndianState(state, DEFAULT_STATE);

  let primarySheetName: string | null = null;
  let primaryCapiEntries: CapiInputEntry[] = [];
  let primaryPlanningEntries: PlanningSheetEntry[] = [];
  const extraTabs: CustomSheetTab[] = [];
  const usedTabIds = new Map<string, number>();

  for (const name of sheetNames) {
    const ws = wb.Sheets[name];
    if (!ws) continue;

    const { csv, matrix } = sheetToCsvAndMatrix(ws);
    const firstNonEmpty = matrix.find((r) => r.some((c) => c.trim() !== ''));
    if (!firstNonEmpty) continue;

    if (importPrimary && !primarySheetName) {
      if (workbookType === 'capi' && looksLikeCapiPrimaryHeaders(firstNonEmpty)) {
        const parsed = parseCapiInputSheetCsv(csv, canonicalState);
        if (parsed.length > 0) {
          primarySheetName = name;
          primaryCapiEntries = parsed;
          continue;
        }
      }
      if (workbookType === 'planning' && looksLikePlanningPrimaryHeaders(firstNonEmpty)) {
        const parsed = parsePlanningSheetCsv(csv, canonicalState);
        if (parsed.length > 0) {
          primarySheetName = name;
          primaryPlanningEntries = parsed;
          continue;
        }
      }
    }

    const customTab = matrixToCustomTab(
      matrix,
      workbookType,
      canonicalState,
      name,
      sourceFileName,
    );
    if (customTab) {
      const count = (usedTabIds.get(customTab.id) ?? 0) + 1;
      usedTabIds.set(customTab.id, count);
      if (count > 1) {
        customTab.id = buildSheetTabId(workbookType, canonicalState, name, count);
      }
      extraTabs.push(customTab);
    }
  }

  return {
    sheetNames,
    primarySheetName,
    primaryCapiEntries,
    primaryPlanningEntries,
    extraTabs,
  };
}

export function validateCustomSheetTab(input: {
  tabName: string;
  headers: string[];
  rows: Record<string, string>[];
}): string | null {
  if (!input.tabName.trim()) {
    return 'Tab name is required.';
  }
  if (input.tabName.trim().length > WORKBOOK_TAB_LIMITS.tabNameMax) {
    return `Tab name cannot exceed ${WORKBOOK_TAB_LIMITS.tabNameMax} characters.`;
  }
  if (!Array.isArray(input.headers) || input.headers.length === 0) {
    return 'At least one column header is required.';
  }
  if (input.headers.length > WORKBOOK_TAB_LIMITS.maxCols) {
    return `Maximum ${WORKBOOK_TAB_LIMITS.maxCols} columns allowed per tab.`;
  }
  if (input.rows.length > WORKBOOK_TAB_LIMITS.maxRows) {
    return `Maximum ${WORKBOOK_TAB_LIMITS.maxRows} rows allowed per tab.`;
  }
  return null;
}

export function sanitizeCustomSheetTabPayload(
  tab: Omit<CustomSheetTab, 'id' | 'createdAt' | 'updatedAt'> & { updatedByUid: string },
): Omit<CustomSheetTab, 'id' | 'createdAt' | 'updatedAt'> & { updatedByUid: string } {
  const canonicalState = normalizeIndianState(tab.state, DEFAULT_STATE);
  const cleanHeaders = tab.headers
    .slice(0, WORKBOOK_TAB_LIMITS.maxCols)
    .map((h, idx) => h.trim().slice(0, WORKBOOK_TAB_LIMITS.headerMax) || `Column ${idx + 1}`);

  const cleanRows = tab.rows.slice(0, WORKBOOK_TAB_LIMITS.maxRows).map((row) => {
    const out: Record<string, string> = {};
    for (const h of cleanHeaders) {
      out[h] = String(row[h] ?? '').trim().slice(0, WORKBOOK_TAB_LIMITS.maxCellChars);
    }
    return out;
  });

  return {
    workbook: tab.workbook === 'planning' ? 'planning' : 'capi',
    state: canonicalState === ALL_STATES_SCOPE ? DEFAULT_STATE : canonicalState,
    tabName: tab.tabName.trim().slice(0, WORKBOOK_TAB_LIMITS.tabNameMax) || 'Extra Tab',
    headers: cleanHeaders,
    rows: cleanRows,
    sourceFileName: (tab.sourceFileName ?? '').trim().slice(0, WORKBOOK_TAB_LIMITS.sourceFileMax),
    updatedByUid: tab.updatedByUid.trim().slice(0, 128) || 'local_user',
  };
}

export function exportCustomTabToCsv(tab: CustomSheetTab): string {
  const lines = [tab.headers.map(escapeCsvCell).join(',')];
  for (const row of tab.rows) {
    lines.push(tab.headers.map((h) => escapeCsvCell(row[h] ?? '')).join(','));
  }
  return lines.join('\n');
}
