'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Download,
  Lock,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  buildCapiMasterDirectory,
  computeCapiAcSummaries,
  computeCapiKpis,
  exportCapiEntriesToCsv,
  exportCapiMasterToCsv,
  filterCapiEntries,
  parseCapiInputSheetCsv,
  scopeCapiEntriesByAccess,
} from '@/lib/capiLogic';
import { isStateLeadership, normalizeIndianState } from '@/lib/indiaStates';
import type {
  CapiCategory,
  CapiFilterState,
  CapiInputEntry,
  CapiMasterCasteSeed,
  CustomSheetTab,
  RoleAssignment,
  UserRole,
} from '@/lib/types';
import {
  buildSheetTabId,
  parseCustomCsvTab,
  parseExcelWorkbookTabs,
} from '@/lib/workbookLogic';
import { CapiEntryModal } from './CapiEntryModal';
import { CustomWorkbookTabPanel } from './CustomWorkbookTabPanel';

interface CapiInputSheetViewProps {
  entries: CapiInputEntry[];
  masterCastes: CapiMasterCasteSeed[];
  customTabs: CustomSheetTab[];
  hasAccess: boolean;
  role: UserRole;
  activeState: string;
  mode: 'cloud' | 'sandbox';
  loading: boolean;
  hasCloudSeedForState: boolean;
  roleAssignments: RoleAssignment[];
  onSaveEntry: (
    entry: CapiInputEntry,
    isNew: boolean,
    syncAcTotals?: { acNo: number; acName: string; totalVotersPerAc: number },
  ) => Promise<void> | void;
  onDeleteEntry: (entryId: string) => Promise<void> | void;
  onImportEntries: (entries: CapiInputEntry[], sourceName: string) => Promise<void> | void;
  onSaveCustomTab: (tab: CustomSheetTab) => Promise<void> | void;
  onDeleteCustomTab: (tabId: string) => Promise<void> | void;
  onImportCustomTabs: (tabs: CustomSheetTab[], sourceName: string) => Promise<void> | void;
  onSeedCloudCapi?: () => Promise<void> | void;
  onOpenAccessControl?: () => void;
}

const PAGE_SIZE = 50;

const CATEGORY_BAR_STYLES: Record<CapiCategory, { bar: string; text: string }> = {
  GEN: { bar: 'bg-teal-700', text: 'text-teal-800' },
  SC: { bar: 'bg-indigo-600', text: 'text-indigo-700' },
  OBC: { bar: 'bg-amber-600', text: 'text-amber-700' },
  MIN: { bar: 'bg-emerald-600', text: 'text-emerald-700' },
  ST: { bar: 'bg-slate-600', text: 'text-slate-700' },
  '': { bar: 'bg-slate-300', text: 'text-slate-500' },
};

export function CapiInputSheetView({
  entries,
  masterCastes,
  customTabs,
  hasAccess,
  role,
  activeState,
  mode,
  loading,
  hasCloudSeedForState,
  roleAssignments,
  onSaveEntry,
  onDeleteEntry,
  onImportEntries,
  onSaveCustomTab,
  onDeleteCustomTab,
  onImportCustomTabs,
  onSeedCloudCapi,
  onOpenAccessControl,
}: CapiInputSheetViewProps) {
  const [filters, setFilters] = useState<CapiFilterState>({
    search: '',
    acNo: 'ALL',
    category: 'ALL',
  });
  const [activeTabId, setActiveTabId] = useState<string>('entries');
  const [page, setPage] = useState<number>(1);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [entryModal, setEntryModal] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    entry: CapiInputEntry | null;
  }>({ open: false, mode: 'create', entry: null });
  const [importError, setImportError] = useState<string | null>(null);
  const [creatingBlankTab, setCreatingBlankTab] = useState(false);
  const [blankTabName, setBlankTabName] = useState('');
  const [blankTabCols, setBlankTabCols] = useState('AC No, AC Name, Notes, Status');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const extraTabFileRef = useRef<HTMLInputElement | null>(null);

  const scopedEntries = useMemo(
    () => scopeCapiEntriesByAccess(entries, activeState, hasAccess),
    [entries, activeState, hasAccess],
  );

  const stateCustomTabs = useMemo(() => {
    const normalized = normalizeIndianState(activeState);
    return customTabs.filter(
      (t) => t.workbook === 'capi' && normalizeIndianState(t.state) === normalized,
    );
  }, [customTabs, activeState]);

  const activeCustomTab = useMemo(
    () => stateCustomTabs.find((t) => t.id === activeTabId) ?? null,
    [stateCustomTabs, activeTabId],
  );

  const masterDirectory = useMemo(
    () =>
      buildCapiMasterDirectory(
        scopedEntries,
        normalizeIndianState(activeState) === 'Uttarakhand' ? masterCastes : [],
      ),
    [scopedEntries, masterCastes, activeState],
  );

  const filteredMasterDirectory = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return masterDirectory.filter((item) => {
      if (filters.category !== 'ALL') {
        if (filters.category === 'UNASSIGNED') {
          if (item.category !== '') return false;
        } else if (item.category !== filters.category) {
          return false;
        }
      }
      if (!q) return true;
      return `${item.caste} ${item.category}`.toLowerCase().includes(q);
    });
  }, [masterDirectory, filters.search, filters.category]);

  const acSummaries = useMemo(
    () => computeCapiAcSummaries(scopedEntries),
    [scopedEntries],
  );

  const knownCastes = useMemo(() => {
    const set = new Set<string>();
    for (const item of scopedEntries) {
      if (item.caste.trim()) set.add(item.caste.trim());
    }
    return Array.from(set).sort();
  }, [scopedEntries]);

  const filteredEntries = useMemo(
    () => filterCapiEntries(scopedEntries, filters),
    [scopedEntries, filters],
  );

  const kpis = useMemo(() => computeCapiKpis(filteredEntries), [filteredEntries]);

  const existingIds = useMemo(() => new Set(entries.map((e) => e.id)), [entries]);

  const authorizedStateCoordinators = useMemo(() => {
    const normalized = normalizeIndianState(activeState);
    return roleAssignments
      .filter(
        (r) =>
          r.role === 'coordinator' &&
          r.active &&
          r.canAccessCapiSheet === true &&
          normalizeIndianState(r.state) === normalized,
      )
      .map((r) => r.coordinatorName);
  }, [roleAssignments, activeState]);

  const selectedAcSummary = useMemo(() => {
    if (filters.acNo === 'ALL') return null;
    return acSummaries.find((ac) => String(ac.acNo) === filters.acNo) ?? null;
  }, [acSummaries, filters.acNo]);

  const filteredAcSummaries = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return acSummaries.filter((ac) => {
      if (filters.acNo !== 'ALL' && String(ac.acNo) !== filters.acNo) return false;
      if (!q) return true;
      return `${ac.acNo} ${ac.acName} ${ac.topCaste}`.toLowerCase().includes(q);
    });
  }, [acSummaries, filters.acNo, filters.search]);

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedEntries = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredEntries.slice(start, start + PAGE_SIZE);
  }, [filteredEntries, safePage]);

  if (!hasAccess) {
    return (
      <section className="bg-white border border-slate-200 rounded-xl p-8 max-w-2xl mx-auto text-center space-y-3">
        <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
          <Lock className="w-5 h-5" />
        </div>
        <h2
          className="text-base font-semibold text-slate-900"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Restricted Access · CAPI Input Sheet
        </h2>
        <p className="text-xs text-slate-600 leading-relaxed max-w-md mx-auto">
          The Assembly Constituency CAPI Demographic Input Sheet is restricted exclusively to the State Head and specifically authorized Coordinators for {activeState}. Contact your State Head to request access in Access Control.
        </p>
      </section>
    );
  }

  const handleExportCsv = () => {
    const isMaster = activeTabId === 'caste_master';
    const csv = isMaster
      ? exportCapiMasterToCsv(filteredMasterDirectory)
      : exportCapiEntriesToCsv(filteredEntries);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const stateSlug = activeState.replace(/\s+/g, '_');
    const acSuffix = !isMaster && filters.acNo !== 'ALL' ? `_AC${filters.acNo}` : '';
    link.href = url;
    link.download = isMaster
      ? `CAPI_Caste_Master_${stateSlug}.csv`
      : `CAPI_InputSheet_${stateSlug}${acSuffix}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleImportWorkbookOrCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        const buffer = await file.arrayBuffer();
        const result = parseExcelWorkbookTabs(buffer, 'capi', activeState, file.name, {
          importPrimary: true,
        });
        if (result.primaryCapiEntries.length === 0 && result.extraTabs.length === 0) {
          setImportError('No non-empty worksheets found inside this Excel workbook.');
          return;
        }
        if (result.primaryCapiEntries.length > 0) {
          await onImportEntries(result.primaryCapiEntries, file.name);
        }
        if (result.extraTabs.length > 0) {
          await onImportCustomTabs(result.extraTabs, file.name);
          if (result.primaryCapiEntries.length === 0) {
            setActiveTabId(result.extraTabs[0].id);
          }
        }
        setPage(1);
      } else {
        const text = await file.text();
        const parsed = parseCapiInputSheetCsv(text, activeState);
        if (parsed.length === 0) {
          setImportError(
            'No valid CAPI rows found. Expected columns: AC No, AC Name, Caste, Category, Caste Percentage, Total Voter by Caste, Total Voters per AC — or use "+ Import Tab" to add a custom sheet tab.',
          );
          return;
        }
        await onImportEntries(parsed, file.name);
        setPage(1);
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Unable to import file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleImportExtraTab = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        const buffer = await file.arrayBuffer();
        const result = parseExcelWorkbookTabs(buffer, 'capi', activeState, file.name, {
          importPrimary: false,
        });
        if (result.extraTabs.length === 0) {
          setImportError('No worksheet data found in the uploaded Excel file.');
          return;
        }
        await onImportCustomTabs(result.extraTabs, file.name);
        setActiveTabId(result.extraTabs[0].id);
      } else {
        const text = await file.text();
        const defaultName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        const tab = parseCustomCsvTab(text, 'capi', activeState, defaultName || 'Extra Tab', file.name);
        if (!tab) {
          setImportError('Could not read any columns or rows from that CSV file.');
          return;
        }
        await onImportCustomTabs([tab], file.name);
        setActiveTabId(tab.id);
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Unable to import extra tab.');
    } finally {
      e.target.value = '';
    }
  };

  const handleCreateBlankTab = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = blankTabName.trim();
    const headers = blankTabCols
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!cleanName) {
      setImportError('Enter a name for the new worksheet tab.');
      return;
    }
    if (headers.length === 0) {
      setImportError('Enter at least one comma-separated column header.');
      return;
    }
    const newTab: CustomSheetTab = {
      id: buildSheetTabId('capi', activeState, cleanName),
      workbook: 'capi',
      state: activeState,
      tabName: cleanName,
      headers,
      rows: [],
      sourceFileName: 'Manual Tab',
    };
    await onSaveCustomTab(newTab);
    setActiveTabId(newTab.id);
    setCreatingBlankTab(false);
    setBlankTabName('');
    setImportError(null);
  };

  const handleFilterChange = (patch: Partial<CapiFilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
    setPage(1);
    setConfirmDeleteId(null);
  };

  return (
    <section className="space-y-4">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 space-y-1 border-b border-r lg:border-b-0 border-slate-200">
          <p className="text-xs font-medium text-slate-500">Assembly Constituencies</p>
          <p
            data-testid="capi-kpi-ac-count"
            className="text-2xl font-semibold text-slate-900 font-mono tabular-nums"
          >
            {kpis.acCount}
          </p>
          <p className="text-[11px] text-slate-500 truncate">
            {filters.acNo === 'ALL'
              ? `${activeState} mapped ACs`
              : selectedAcSummary
                ? `AC #${selectedAcSummary.acNo} · ${selectedAcSummary.acName}`
                : 'Filtered AC'}
          </p>
        </div>

        <div className="p-4 space-y-1 border-b lg:border-b-0 lg:border-r border-slate-200">
          <p className="text-xs font-medium text-slate-500">Caste Entries</p>
          <p
            data-testid="capi-kpi-entry-count"
            className="text-2xl font-semibold text-slate-900 font-mono tabular-nums"
          >
            {kpis.entryCount.toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
            {kpis.uniqueCasteCount} distinct caste groups
          </p>
        </div>

        <div className="p-4 space-y-1 border-r border-slate-200">
          <p className="text-xs font-medium text-slate-500">Total Electorate</p>
          <p
            data-testid="capi-kpi-electorate"
            className="text-2xl font-semibold text-slate-900 font-mono tabular-nums"
          >
            {kpis.totalElectorate.toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
            {kpis.mappedVotersTotal.toLocaleString('en-IN')} mapped voters
          </p>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Category Share</p>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm font-semibold text-slate-900 font-mono tabular-nums leading-snug pt-0.5">
            {kpis.categoryBreakdown.length > 0 ? (
              kpis.categoryBreakdown.slice(0, 3).map((c) => (
                <span key={c.label} className="whitespace-nowrap">
                  {c.label} {c.sharePercent.toFixed(1)}%
                </span>
              ))
            ) : (
              <span>—</span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 truncate">
            {kpis.categoryBreakdown.length > 3
              ? kpis.categoryBreakdown
                  .slice(3)
                  .map((c) => `${c.label} ${c.sharePercent.toFixed(1)}%`)
                  .join(' · ')
              : 'Based on mapped voters'}
          </p>
        </div>
      </div>

      {/* Category Distribution Bar */}
      {kpis.categoryBreakdown.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-700">
              Demographic Category Distribution
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 font-mono tabular-nums">
              {kpis.categoryBreakdown.map((item) => (
                <span key={item.label} className="inline-flex items-center gap-1.5">
                  <span
                    className={`w-2 h-2 rounded-xs ${CATEGORY_BAR_STYLES[item.category].bar}`}
                    aria-hidden="true"
                  />
                  <span className="font-sans font-medium text-slate-700">{item.label}</span>
                  <span>{item.sharePercent.toFixed(1)}%</span>
                </span>
              ))}
            </div>
          </div>
          <div
            className="h-2 w-full bg-slate-100 rounded-full overflow-hidden flex"
            role="img"
            aria-label={`Category mix: ${kpis.categoryBreakdown.map((c) => `${c.label} ${c.sharePercent.toFixed(1)}%`).join(', ')}`}
          >
            {kpis.categoryBreakdown.map((item) => (
              <div
                key={item.label}
                style={{ width: `${Math.max(item.sharePercent, 0.5)}%` }}
                className={`${CATEGORY_BAR_STYLES[item.category].bar} h-full transition-all`}
                title={`${item.label}: ${item.voters.toLocaleString('en-IN')} voters (${item.sharePercent.toFixed(1)}%)`}
              />
            ))}
          </div>
        </div>
      )}

      {/* Cloud Seed Prompt when empty in Cloud mode */}
      {mode === 'cloud' &&
        isStateLeadership(role) &&
        scopedEntries.length === 0 &&
        hasCloudSeedForState &&
        !loading &&
        onSeedCloudCapi && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-slate-900">
                Cloud CAPI Input Sheet Empty for {activeState}
              </h2>
              <p className="text-xs text-slate-600">
                Push the mapped 70-AC Uttarakhand CAPI Input Sheet (844 caste demographic rows) to Cloud Firestore so authorized State Heads and Coordinators can edit live.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onSeedCloudCapi()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap"
            >
              <CloudUpload className="w-4 h-4" />
              Load 844 CAPI Rows to Cloud
            </button>
          </div>
        )}

      {/* Workbook Multi-Tab Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-3 py-2.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="CAPI workbook tabs"
            className="flex items-center gap-1 overflow-x-auto pb-0.5 max-w-full"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTabId === 'entries'}
              onClick={() => setActiveTabId('entries')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                activeTabId === 'entries'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              AC Caste Sheet ({scopedEntries.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTabId === 'ac_summary'}
              onClick={() => setActiveTabId('ac_summary')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                activeTabId === 'ac_summary'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              AC Summary ({acSummaries.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTabId === 'caste_master'}
              onClick={() => setActiveTabId('caste_master')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                activeTabId === 'caste_master'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              Caste Master ({masterDirectory.length})
            </button>
            {stateCustomTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTabId === tab.id}
                onClick={() => setActiveTabId(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  activeTabId === tab.id
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {tab.tabName} ({tab.rows.length})
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <input
              ref={extraTabFileRef}
              type="file"
              accept=".xlsx,.xls,.csv,text/csv"
              onChange={handleImportExtraTab}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => extraTabFileRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>+ Import Tab</span>
            </button>
            <button
              type="button"
              onClick={() => setCreatingBlankTab((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Blank Tab</span>
            </button>
          </div>
        </div>

        {creatingBlankTab && (
          <form
            onSubmit={handleCreateBlankTab}
            className="pt-2.5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
          >
            <div className="sm:col-span-4 space-y-1">
              <label className="block text-[11px] font-medium text-slate-600">
                New Tab Name
              </label>
              <input
                type="text"
                value={blankTabName}
                onChange={(e) => setBlankTabName(e.target.value)}
                placeholder="e.g. Booth Quotas or Religion Mix"
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div className="sm:col-span-6 space-y-1">
              <label className="block text-[11px] font-medium text-slate-600">
                Columns (comma-separated)
              </label>
              <input
                type="text"
                value={blankTabCols}
                onChange={(e) => setBlankTabCols(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div className="sm:col-span-2 flex items-center gap-1.5">
              <button
                type="submit"
                className="flex-1 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800"
              >
                Create
              </button>
              <button
                type="button"
                onClick={() => setCreatingBlankTab(false)}
                className="px-2 py-1.5 text-xs text-slate-500 hover:text-slate-900"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Controls & Action Toolbar (shown for built-in CAPI tabs) */}
      {!activeCustomTab && (
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 flex-1 min-w-0">
            <div className="relative w-full sm:flex-1 sm:min-w-[200px] lg:max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search CAPI entries by AC or Caste"
                value={filters.search}
                onChange={(e) => handleFilterChange({ search: e.target.value })}
                placeholder={
                  activeTabId === 'caste_master'
                    ? 'Search master caste or category...'
                    : 'Search AC name, AC no, or caste...'
                }
                className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
              {activeTabId !== 'caste_master' && (
                <div className="min-w-0 sm:w-52">
                  <label htmlFor="capi-filter-ac" className="sr-only">
                    Filter by Assembly Constituency
                  </label>
                  <select
                    id="capi-filter-ac"
                    aria-label="Filter by Assembly Constituency"
                    value={filters.acNo}
                    onChange={(e) => handleFilterChange({ acNo: e.target.value })}
                    className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    <option value="ALL">All ACs ({acSummaries.length})</option>
                    {acSummaries.map((ac) => (
                      <option key={ac.acNo} value={String(ac.acNo)}>
                        {ac.acNo}. {ac.acName} ({ac.entryCount})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="min-w-0 sm:w-36">
                <label htmlFor="capi-filter-category" className="sr-only">
                  Filter by Category
                </label>
                <select
                  id="capi-filter-category"
                  aria-label="Filter by Category"
                  value={filters.category}
                  onChange={(e) =>
                    handleFilterChange({
                      category: e.target.value as CapiFilterState['category'],
                    })
                  }
                  className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="ALL">All Categories</option>
                  <option value="GEN">GEN</option>
                  <option value="SC">SC</option>
                  <option value="ST">ST</option>
                  <option value="OBC">OBC</option>
                  <option value="MIN">MIN</option>
                  <option value="UNASSIGNED">Unassigned</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isStateLeadership(role) && onOpenAccessControl && (
              <button
                type="button"
                onClick={onOpenAccessControl}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-teal-700" />
                <span>Manage Access ({authorizedStateCoordinators.length})</span>
              </button>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,text/csv"
              onChange={handleImportWorkbookOrCsv}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import Excel / CSV</span>
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={
                activeTabId === 'caste_master'
                  ? filteredMasterDirectory.length === 0
                  : filteredEntries.length === 0
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setEntryModal({ open: true, mode: 'create', entry: null })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Entry</span>
            </button>
          </div>
        </div>

        {/* Access Context Strip */}
        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5 text-xs text-slate-500">
          <span>
            Restricted to Super User, authorized {activeState} State Head
            {authorizedStateCoordinators.length > 0
              ? ` & ${authorizedStateCoordinators.length} selected coordinator${authorizedStateCoordinators.length === 1 ? '' : 's'} (${authorizedStateCoordinators.join(', ')})`
              : ''}
            {' · '}Multi-tab Excel (.xlsx) workbooks import every sheet automatically.
          </span>
          {(filters.search || filters.acNo !== 'ALL' || filters.category !== 'ALL') && (
            <button
              type="button"
              onClick={() =>
                handleFilterChange({ search: '', acNo: 'ALL', category: 'ALL' })
              }
              className="text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap"
            >
              Reset filters
            </button>
          )}
        </div>

        {importError && (
          <p role="alert" className="text-xs text-red-700 font-medium">
            {importError}
          </p>
        )}
      </div>
      )}

      {activeCustomTab && importError && (
        <p role="alert" className="text-xs text-red-700 font-medium bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {importError}
        </p>
      )}

      {/* Focused Single-AC Coverage Strip */}
      {selectedAcSummary && activeTabId === 'entries' && (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700">
            <span className="font-semibold text-slate-900">
              AC #{selectedAcSummary.acNo} · {selectedAcSummary.acName}
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono tabular-nums">
              {selectedAcSummary.entryCount} caste rows
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span
              className={`font-mono tabular-nums font-semibold ${
                selectedAcSummary.totalPercentage > 100.5
                  ? 'text-red-700'
                  : selectedAcSummary.totalPercentage >= 95
                    ? 'text-emerald-700'
                    : 'text-amber-700'
              }`}
            >
              {selectedAcSummary.totalPercentage.toFixed(1)}% mapped
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono tabular-nums">
              {selectedAcSummary.totalVotersPerAc.toLocaleString('en-IN')} total AC voters
            </span>
          </div>
          <button
            type="button"
            onClick={() => setEntryModal({ open: true, mode: 'create', entry: null })}
            className="text-teal-700 hover:text-teal-900 font-semibold whitespace-nowrap"
          >
            + Add caste to AC #{selectedAcSummary.acNo}
          </button>
        </div>
      )}

      {/* Main Data Surface */}
      {activeCustomTab ? (
        <CustomWorkbookTabPanel
          tab={activeCustomTab}
          canEdit={hasAccess}
          onSaveTab={onSaveCustomTab}
          onDeleteTab={async (tabId) => {
            await onDeleteCustomTab(tabId);
            setActiveTabId('entries');
          }}
        />
      ) : activeTabId === 'entries' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-2.5 font-semibold whitespace-nowrap">AC No</th>
                  <th className="px-4 py-2.5 font-semibold whitespace-nowrap">
                    Assembly Constituency
                  </th>
                  <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Caste</th>
                  <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Category</th>
                  <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                    Caste %
                  </th>
                  <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                    Total Voter by Caste
                  </th>
                  <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                    Total Voters per AC
                  </th>
                  <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading ? (
                  Array.from({ length: 8 }).map((_, idx) => (
                    <tr key={idx}>
                      <td colSpan={8} className="px-4 py-3">
                        <div className="h-4 bg-slate-100 rounded animate-pulse" />
                      </td>
                    </tr>
                  ))
                ) : paginatedEntries.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center space-y-2">
                      <p className="text-sm font-medium text-slate-700">
                        {scopedEntries.length === 0
                          ? `No CAPI Input Sheet entries exist for ${activeState} yet.`
                          : 'No CAPI entries match your current filter.'}
                      </p>
                      <p className="text-xs text-slate-500">
                        {scopedEntries.length === 0
                          ? 'Add your first Assembly Constituency caste entry or import a CAPI CSV file.'
                          : 'Try clearing search or changing the AC/Category filter.'}
                      </p>
                      <div className="pt-2 flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setEntryModal({ open: true, mode: 'create', entry: null })
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add First Entry
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  paginatedEntries.map((entry) => {
                    const isDeleting = confirmDeleteId === entry.id;
                    return (
                      <tr
                        key={entry.id}
                        className="hover:bg-slate-50/80 transition-colors"
                      >
                        <td className="px-4 py-2.5 font-mono tabular-nums font-medium text-slate-700 whitespace-nowrap">
                          {entry.acNo}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                          {entry.acName}
                        </td>
                        <td className="px-4 py-2.5 text-slate-800">{entry.caste}</td>
                        <td
                          className={`px-4 py-2.5 font-medium whitespace-nowrap ${CATEGORY_BAR_STYLES[entry.category].text}`}
                        >
                          {entry.category || 'Unassigned'}
                        </td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-900 whitespace-nowrap">
                          {entry.castePercentage.toFixed(
                            Number.isInteger(entry.castePercentage * 10) ? 1 : 2,
                          )}
                          %
                        </td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-800 whitespace-nowrap">
                          {entry.totalVoterByCaste.toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-600 whitespace-nowrap">
                          {entry.totalVotersPerAc.toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap">
                          {isDeleting ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                aria-label={`Confirm delete ${entry.caste} in AC ${entry.acNo}`}
                                onClick={async () => {
                                  await onDeleteEntry(entry.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 rounded hover:bg-red-700 transition-colors"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                aria-label={`Edit ${entry.caste} in AC ${entry.acNo}`}
                                onClick={() =>
                                  setEntryModal({ open: true, mode: 'edit', entry })
                                }
                                className="p-1.5 text-slate-500 hover:text-teal-800 hover:bg-teal-50 rounded transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${entry.caste} in AC ${entry.acNo}`}
                                onClick={() => setConfirmDeleteId(entry.id)}
                                className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {filteredEntries.length > 0 && (
            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
              <span className="font-mono tabular-nums">
                Showing {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filteredEntries.length)} of{' '}
                {filteredEntries.length.toLocaleString('en-IN')} entries
              </span>
              {totalPages > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    aria-label="Previous page"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Prev
                  </button>
                  <span className="px-2 font-mono tabular-nums">
                    Page {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    aria-label="Next page"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                  >
                    Next
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      ) : activeTabId === 'ac_summary' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-2.5 font-semibold whitespace-nowrap">AC No</th>
                  <th className="px-4 py-2.5 font-semibold whitespace-nowrap">
                    Assembly Constituency
                  </th>
                  <th className="px-4 py-2.5 font-semibold whitespace-nowrap">
                    Largest Caste Group
                  </th>
                  <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                    Entries
                  </th>
                  <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                    Mapped %
                  </th>
                  <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                    Total AC Voters
                  </th>
                  <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                    Inspect
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredAcSummaries.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No Assembly Constituencies match your search.
                    </td>
                  </tr>
                ) : (
                  filteredAcSummaries.map((ac) => (
                    <tr key={ac.acNo} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-2.5 font-mono tabular-nums font-medium text-slate-700">
                        {ac.acNo}
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{ac.acName}</td>
                      <td className="px-4 py-2.5 text-slate-700">
                        {ac.topCaste}{' '}
                        <span className="font-mono tabular-nums text-slate-500">
                          ({ac.topCastePercentage.toFixed(1)}%)
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-700">
                        {ac.entryCount}
                      </td>
                      <td
                        className={`px-4 py-2.5 font-mono tabular-nums text-right font-medium ${
                          ac.totalPercentage > 100.5
                            ? 'text-red-700'
                            : ac.totalPercentage >= 95
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {ac.totalPercentage.toFixed(1)}%
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-900">
                        {ac.totalVotersPerAc.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            handleFilterChange({ acNo: String(ac.acNo) });
                            setActiveTabId('entries');
                          }}
                          className="text-xs font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap"
                        >
                          Edit AC
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-800">
              Caste Master Reference Directory · {filteredMasterDirectory.length} groups
            </span>
            <span className="text-slate-500">
              Extracted from embedded Caste Master reference columns &amp; aggregated across {acSummaries.length} ACs
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Caste</th>
                  <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Category</th>
                  <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                    ACs Present
                  </th>
                  <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                    Total Mapped Voters
                  </th>
                  <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                    Avg AC Share
                  </th>
                  <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Reference</th>
                  <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                    Filter
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredMasterDirectory.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No master castes match your filter.
                    </td>
                  </tr>
                ) : (
                  filteredMasterDirectory.map((item) => (
                    <tr key={item.caste} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-2.5 font-medium text-slate-900">{item.caste}</td>
                      <td
                        className={`px-4 py-2.5 font-medium whitespace-nowrap ${CATEGORY_BAR_STYLES[item.category].text}`}
                      >
                        {item.category || 'Unassigned'}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-700">
                        {item.acCount}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-900">
                        {item.totalVoters.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-700">
                        {item.avgPercentage > 0 ? `${item.avgPercentage.toFixed(1)}%` : '—'}
                      </td>
                      <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                        {item.inMasterSheet ? 'Master Lookup' : 'Custom Entry'}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            handleFilterChange({ search: item.caste, acNo: 'ALL' });
                            setActiveTabId('entries');
                          }}
                          className="text-xs font-semibold text-teal-700 hover:text-teal-900"
                        >
                          View in ACs
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {entryModal.open && (
        <CapiEntryModal
          mode={entryModal.mode}
          activeState={activeState}
          initialEntry={entryModal.entry}
          defaultAc={selectedAcSummary}
          acSummaries={acSummaries}
          knownCastes={knownCastes}
          existingIds={existingIds}
          onClose={() => setEntryModal({ open: false, mode: 'create', entry: null })}
          onSave={onSaveEntry}
          onDelete={onDeleteEntry}
        />
      )}
    </section>
  );
}
