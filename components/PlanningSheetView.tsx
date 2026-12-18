'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  CloudUpload,
  Download,
  ExternalLink,
  Lock,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { isStateLeadership, normalizeIndianState } from '@/lib/indiaStates';
import {
  computePlanningCoordinatorWorkloads,
  computePlanningDistrictSummaries,
  computePlanningKpis,
  exportDailyRemarksToCsv,
  exportDistrictSummaryToCsv,
  exportPlanningEntriesToCsv,
  filterPlanningEntries,
  getSafeQuestionnaireLink,
  parsePlanningSheetCsv,
  scopePlanningEntriesByState,
} from '@/lib/planningLogic';
import type {
  CustomSheetTab,
  PlanningFilterState,
  PlanningSheetEntry,
  PlanningSurveyStatus,
  RoleAssignment,
  UserRole,
} from '@/lib/types';
import {
  buildSheetTabId,
  parseCustomCsvTab,
  parseExcelWorkbookTabs,
} from '@/lib/workbookLogic';
import { CustomWorkbookTabPanel } from './CustomWorkbookTabPanel';
import { PlanningEntryModal } from './PlanningEntryModal';

interface PlanningSheetViewProps {
  entries: PlanningSheetEntry[];
  customTabs: CustomSheetTab[];
  canEdit: boolean;
  role: UserRole;
  activeState: string;
  mode: 'cloud' | 'sandbox';
  loading: boolean;
  hasCloudSeedForState: boolean;
  roleAssignments: RoleAssignment[];
  knownCoordinators: string[];
  onSaveEntry: (entry: PlanningSheetEntry, isNew: boolean) => Promise<void> | void;
  onDeleteEntry: (entryId: string) => Promise<void> | void;
  onImportEntries: (entries: PlanningSheetEntry[], sourceName: string) => Promise<void> | void;
  onSaveCustomTab: (tab: CustomSheetTab) => Promise<void> | void;
  onDeleteCustomTab: (tabId: string) => Promise<void> | void;
  onImportCustomTabs: (tabs: CustomSheetTab[], sourceName: string) => Promise<void> | void;
  onSeedCloudPlanning?: () => Promise<void> | void;
  onOpenAccessControl?: () => void;
}

const STATUS_TEXT_CLASS: Record<PlanningSurveyStatus, string> = {
  Completed: 'text-emerald-700 font-semibold',
  Ongoing: 'text-amber-700 font-semibold',
  Pending: 'text-slate-500 font-medium',
  'On Hold': 'text-red-700 font-semibold',
};

export function PlanningSheetView({
  entries,
  customTabs,
  canEdit,
  role,
  activeState,
  mode,
  loading,
  hasCloudSeedForState,
  roleAssignments,
  knownCoordinators,
  onSaveEntry,
  onDeleteEntry,
  onImportEntries,
  onSaveCustomTab,
  onDeleteCustomTab,
  onImportCustomTabs,
  onSeedCloudPlanning,
  onOpenAccessControl,
}: PlanningSheetViewProps) {
  const [filters, setFilters] = useState<PlanningFilterState>({
    search: '',
    zone: 'ALL',
    district: 'ALL',
    priority: 'ALL',
    surveyStatus: 'ALL',
    coordinator: 'ALL',
  });
  const [activeTabId, setActiveTabId] = useState<string>('plan');
  const [expandedRemarkId, setExpandedRemarkId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [entryModal, setEntryModal] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    entry: PlanningSheetEntry | null;
  }>({ open: false, mode: 'create', entry: null });
  const [importError, setImportError] = useState<string | null>(null);
  const [creatingBlankTab, setCreatingBlankTab] = useState(false);
  const [blankTabName, setBlankTabName] = useState('');
  const [blankTabCols, setBlankTabCols] = useState('Date, AC Name, Team Code, Update, Owner');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const extraTabFileRef = useRef<HTMLInputElement | null>(null);

  const scopedEntries = useMemo(
    () => scopePlanningEntriesByState(entries, activeState),
    [entries, activeState],
  );

  const stateCustomTabs = useMemo(() => {
    const normalized = normalizeIndianState(activeState);
    return customTabs.filter(
      (t) => t.workbook === 'planning' && normalizeIndianState(t.state) === normalized,
    );
  }, [customTabs, activeState]);

  const activeCustomTab = useMemo(
    () => stateCustomTabs.find((t) => t.id === activeTabId) ?? null,
    [stateCustomTabs, activeTabId],
  );

  const filteredEntries = useMemo(
    () => filterPlanningEntries(scopedEntries, filters),
    [scopedEntries, filters],
  );

  const kpis = useMemo(() => computePlanningKpis(filteredEntries), [filteredEntries]);

  const dailyRemarksEntries = useMemo(
    () => filteredEntries.filter((e) => e.dailyRemarks.trim().length > 0),
    [filteredEntries],
  );

  const districtSummaries = useMemo(
    () => computePlanningDistrictSummaries(filteredEntries),
    [filteredEntries],
  );

  const coordinatorWorkloads = useMemo(
    () => computePlanningCoordinatorWorkloads(filteredEntries),
    [filteredEntries],
  );

  const knownZones = useMemo(() => {
    const set = new Set<string>();
    for (const item of scopedEntries) {
      if (item.zone.trim()) set.add(item.zone.trim());
    }
    return Array.from(set).sort();
  }, [scopedEntries]);

  const knownDistricts = useMemo(() => {
    const set = new Set<string>();
    for (const item of scopedEntries) {
      if (filters.zone !== 'ALL' && item.zone !== filters.zone) continue;
      if (item.district.trim()) set.add(item.district.trim());
    }
    return Array.from(set).sort();
  }, [scopedEntries, filters.zone]);

  const planningCoordinators = useMemo(() => {
    const set = new Set<string>(knownCoordinators);
    for (const item of scopedEntries) {
      for (const part of item.coordinator.split(',')) {
        const clean = part.trim();
        if (clean) set.add(clean);
      }
    }
    return Array.from(set).sort();
  }, [scopedEntries, knownCoordinators]);

  const authorizedEditors = useMemo(() => {
    const normalized = normalizeIndianState(activeState);
    return roleAssignments
      .filter(
        (r) =>
          r.role === 'coordinator' &&
          r.active &&
          r.canEditPlanningSheet === true &&
          normalizeIndianState(r.state) === normalized,
      )
      .map((r) => r.coordinatorName);
  }, [roleAssignments, activeState]);

  const existingIds = useMemo(() => new Set(entries.map((e) => e.id)), [entries]);

  const handleFilterChange = (patch: Partial<PlanningFilterState>) => {
    setFilters((prev) => {
      const next = { ...prev, ...patch };
      if (patch.zone !== undefined && patch.zone !== prev.zone) {
        next.district = 'ALL';
      }
      return next;
    });
    setConfirmDeleteId(null);
  };

  const handleExportCsv = () => {
    let csv = '';
    let filename = `Planning_Sheet_${activeState.replace(/\s+/g, '_')}.csv`;
    if (activeTabId === 'daily_remarks') {
      csv = exportDailyRemarksToCsv(dailyRemarksEntries);
      filename = `Planning_Daily_Remarks_${activeState.replace(/\s+/g, '_')}.csv`;
    } else if (activeTabId === 'workload') {
      csv = exportDistrictSummaryToCsv(districtSummaries);
      filename = `Planning_District_Progress_${activeState.replace(/\s+/g, '_')}.csv`;
    } else {
      csv = exportPlanningEntriesToCsv(filteredEntries);
    }
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleImportWorkbookOrCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !canEdit) return;
    setImportError(null);
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        const buffer = await file.arrayBuffer();
        const result = parseExcelWorkbookTabs(buffer, 'planning', activeState, file.name, {
          importPrimary: true,
        });
        if (result.primaryPlanningEntries.length === 0 && result.extraTabs.length === 0) {
          setImportError('No non-empty worksheets found inside this Excel workbook.');
          return;
        }
        if (result.primaryPlanningEntries.length > 0) {
          await onImportEntries(result.primaryPlanningEntries, file.name);
        }
        if (result.extraTabs.length > 0) {
          await onImportCustomTabs(result.extraTabs, file.name);
          if (result.primaryPlanningEntries.length === 0) {
            setActiveTabId(result.extraTabs[0].id);
          }
        }
      } else {
        const text = await file.text();
        const parsed = parsePlanningSheetCsv(text, activeState);
        if (parsed.length === 0) {
          setImportError(
            'No valid Planning Sheet rows found. Expected AC No., AC Name, Zone, District, and Survey Status columns — or use "+ Import Tab" to add an extra sheet tab.',
          );
          return;
        }
        await onImportEntries(parsed, file.name);
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Unable to import file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleImportExtraTab = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !canEdit) return;
    setImportError(null);
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        const buffer = await file.arrayBuffer();
        const result = parseExcelWorkbookTabs(buffer, 'planning', activeState, file.name, {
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
        const tab = parseCustomCsvTab(
          text,
          'planning',
          activeState,
          defaultName || 'Extra Tab',
          file.name,
        );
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
    if (!canEdit) return;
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
      id: buildSheetTabId('planning', activeState, cleanName),
      workbook: 'planning',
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

  const hasActiveFilters =
    Boolean(filters.search.trim()) ||
    filters.zone !== 'ALL' ||
    filters.district !== 'ALL' ||
    filters.priority !== 'ALL' ||
    filters.surveyStatus !== 'ALL' ||
    filters.coordinator !== 'ALL';

  const completedPct =
    kpis.totalAcs > 0 ? Math.round((kpis.completedAcs / kpis.totalAcs) * 1000) / 10 : 0;
  const ongoingPct =
    kpis.totalAcs > 0 ? Math.round((kpis.ongoingAcs / kpis.totalAcs) * 1000) / 10 : 0;
  const remainingPct = Math.max(0, Math.round((100 - completedPct - ongoingPct) * 10) / 10);

  return (
    <section className="space-y-4">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 space-y-1 border-b border-r lg:border-b-0 border-slate-200">
          <p className="text-xs font-medium text-slate-500">Planned ACs</p>
          <p
            data-testid="planning-kpi-total"
            className="text-2xl font-semibold text-slate-900 font-mono tabular-nums"
          >
            {kpis.totalAcs}
          </p>
          <p className="text-[11px] text-slate-500 truncate">
            {kpis.zoneBreakdown.length > 0
              ? kpis.zoneBreakdown.map((z) => `${z.zone} ${z.total}`).join(' · ')
              : `${activeState} baseline plan`}
          </p>
        </div>

        <div className="p-4 space-y-1 border-b lg:border-b-0 lg:border-r border-slate-200">
          <p className="text-xs font-medium text-slate-500">Completed Surveys</p>
          <p
            data-testid="planning-kpi-completed"
            className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums"
          >
            {kpis.completedAcs}
          </p>
          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
            {kpis.completionPercent.toFixed(1)}% completion rate
          </p>
        </div>

        <div className="p-4 space-y-1 border-r border-slate-200">
          <p className="text-xs font-medium text-slate-500">Ongoing Surveys</p>
          <p
            data-testid="planning-kpi-ongoing"
            className="text-2xl font-semibold text-amber-700 font-mono tabular-nums"
          >
            {kpis.ongoingAcs}
          </p>
          <p className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
            P1 {kpis.p1Count} · P2 {kpis.p2Count} · P3 {kpis.p3Count}
          </p>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Avg. Completion Window</p>
          <p
            data-testid="planning-kpi-days"
            className="text-2xl font-semibold text-slate-900 font-mono tabular-nums"
          >
            {kpis.avgDays > 0 ? `${kpis.avgDays}d` : '—'}
          </p>
          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
            {kpis.totalTeamStrength.toLocaleString('en-IN')} planned team strength
          </p>
        </div>
      </div>

      {/* Survey Completion Progress Bar */}
      {kpis.totalAcs > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-700">
              Baseline CAPI Survey Progress · {activeState}
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 font-mono tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-emerald-600" aria-hidden="true" />
                <span className="font-sans font-medium text-slate-700">Completed</span>
                <span>{kpis.completedAcs} ({completedPct}%)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-xs bg-amber-500" aria-hidden="true" />
                <span className="font-sans font-medium text-slate-700">Ongoing</span>
                <span>{kpis.ongoingAcs} ({ongoingPct}%)</span>
              </span>
              {(kpis.pendingAcs > 0 || kpis.onHoldAcs > 0) && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-slate-300" aria-hidden="true" />
                  <span className="font-sans font-medium text-slate-700">Pending / Hold</span>
                  <span>{kpis.pendingAcs + kpis.onHoldAcs} ({remainingPct}%)</span>
                </span>
              )}
            </div>
          </div>
          <div
            className="h-2 w-full bg-slate-100 rounded-full overflow-hidden flex"
            role="img"
            aria-label={`Survey progress: ${kpis.completedAcs} completed, ${kpis.ongoingAcs} ongoing, ${kpis.pendingAcs + kpis.onHoldAcs} pending`}
          >
            {completedPct > 0 && (
              <div
                style={{ width: `${completedPct}%` }}
                className="bg-emerald-600 h-full transition-all"
              />
            )}
            {ongoingPct > 0 && (
              <div
                style={{ width: `${ongoingPct}%` }}
                className="bg-amber-500 h-full transition-all"
              />
            )}
            {remainingPct > 0 && (
              <div
                style={{ width: `${remainingPct}%` }}
                className="bg-slate-300 h-full transition-all"
              />
            )}
          </div>
        </div>
      )}

      {/* Cloud Seed Prompt */}
      {mode === 'cloud' &&
        canEdit &&
        scopedEntries.length === 0 &&
        hasCloudSeedForState &&
        !loading &&
        onSeedCloudPlanning && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-slate-900">
                Cloud Planning Sheet Empty for {activeState}
              </h2>
              <p className="text-xs text-slate-600">
                Load the 70-AC Uttarakhand Baseline CAPI Survey Planning Sheet to Cloud Firestore so authorized editors can update status, teams, and daily remarks live.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onSeedCloudPlanning()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap"
            >
              <CloudUpload className="w-4 h-4" />
              Load 70 ACs to Cloud
            </button>
          </div>
        )}

      {/* Workbook Multi-Tab Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-3 py-2.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Planning workbook tabs"
            className="flex items-center gap-1 overflow-x-auto pb-0.5 max-w-full"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTabId === 'plan'}
              onClick={() => setActiveTabId('plan')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                activeTabId === 'plan'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              AC Baseline Plan ({scopedEntries.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTabId === 'daily_remarks'}
              onClick={() => setActiveTabId('daily_remarks')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                activeTabId === 'daily_remarks'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              Daily Remarks Log ({scopedEntries.filter((e) => e.dailyRemarks.trim()).length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTabId === 'workload'}
              onClick={() => setActiveTabId('workload')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                activeTabId === 'workload'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              Zone &amp; Coordinator Workload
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

          {canEdit && (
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
          )}
        </div>

        {creatingBlankTab && canEdit && (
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
                placeholder="e.g. Daily_Remarks or Team Deployment"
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

      {/* Controls & Action Toolbar */}
      {!activeCustomTab && (
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2.5">
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 flex-1 min-w-0">
            <div className="relative w-full sm:flex-1 sm:min-w-[210px] xl:max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search Planning Sheet by AC, district, team, or remarks"
                value={filters.search}
                onChange={(e) => handleFilterChange({ search: e.target.value })}
                placeholder="Search AC, district, team code, or remarks..."
                className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="min-w-0 sm:w-36">
                <label htmlFor="plan-filter-zone" className="sr-only">
                  Filter by Zone
                </label>
                <select
                  id="plan-filter-zone"
                  aria-label="Filter by Zone"
                  value={filters.zone}
                  onChange={(e) => handleFilterChange({ zone: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="ALL">All Zones ({knownZones.length})</option>
                  {knownZones.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0 sm:w-44">
                <label htmlFor="plan-filter-district" className="sr-only">
                  Filter by District
                </label>
                <select
                  id="plan-filter-district"
                  aria-label="Filter by District"
                  value={filters.district}
                  onChange={(e) => handleFilterChange({ district: e.target.value })}
                  className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="ALL">All Districts ({knownDistricts.length})</option>
                  {knownDistricts.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-span-2 sm:col-span-1 min-w-0 sm:w-32">
                <label htmlFor="plan-filter-priority" className="sr-only">
                  Filter by Priority
                </label>
                <select
                  id="plan-filter-priority"
                  aria-label="Filter by Priority"
                  value={filters.priority}
                  onChange={(e) =>
                    handleFilterChange({
                      priority: e.target.value as PlanningFilterState['priority'],
                    })
                  }
                  className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="ALL">All Priorities</option>
                  <option value="P1">P1</option>
                  <option value="P2">P2</option>
                  <option value="P3">P3</option>
                </select>
              </div>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Filter by survey status"
            className="grid grid-cols-4 sm:flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0"
          >
            {(['ALL', 'Completed', 'Ongoing', 'Pending'] as const).map((statusVal) => (
              <button
                key={statusVal}
                type="button"
                role="tab"
                aria-selected={filters.surveyStatus === statusVal}
                onClick={() => handleFilterChange({ surveyStatus: statusVal })}
                className={`px-2.5 py-1.5 sm:py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap text-center ${
                  filters.surveyStatus === statusVal
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {statusVal === 'ALL' ? 'All' : statusVal}
              </button>
            ))}
          </div>
        </div>

        {/* Access Context & Primary Actions Strip */}
        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            {canEdit ? (
              <span>
                Edit access: {activeState} State Head
                {authorizedEditors.length > 0
                  ? ` & ${authorizedEditors.length} selected coordinator${authorizedEditors.length === 1 ? '' : 's'} (${authorizedEditors.join(', ')})`
                  : ' only'}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-slate-600 font-medium">
                <Lock className="w-3.5 h-3.5 text-slate-400" />
                <span>View Only · Edit access managed by {activeState} State Head</span>
              </span>
            )}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() =>
                  handleFilterChange({
                    search: '',
                    zone: 'ALL',
                    district: 'ALL',
                    priority: 'ALL',
                    surveyStatus: 'ALL',
                    coordinator: 'ALL',
                  })
                }
                className="text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap"
              >
                Reset filters
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isStateLeadership(role) && onOpenAccessControl && (
              <button
                type="button"
                onClick={onOpenAccessControl}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-teal-700" />
                <span>Manage Access</span>
              </button>
            )}

            {canEdit && (
              <>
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
              </>
            )}

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredEntries.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>

            {canEdit && (
              <button
                type="button"
                onClick={() =>
                  setEntryModal({ open: true, mode: 'create', entry: null })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add AC Plan</span>
              </button>
            )}
          </div>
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

      {/* Main Planning Sheet Surface */}
      {activeCustomTab ? (
        <CustomWorkbookTabPanel
          tab={activeCustomTab}
          canEdit={canEdit}
          onSaveTab={onSaveCustomTab}
          onDeleteTab={async (tabId) => {
            await onDeleteCustomTab(tabId);
            setActiveTabId('plan');
          }}
        />
      ) : activeTabId === 'daily_remarks' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-800">
              Daily Remarks Log · {dailyRemarksEntries.length} ACs with recorded remarks
            </span>
            <span className="text-slate-500">
              Full unwrapped field updates fetched from Daily_Remarks across {activeState}
            </span>
          </div>
          {dailyRemarksEntries.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No ACs have Daily Remarks recorded under the current filter.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {dailyRemarksEntries.map((item) => (
                <div
                  key={item.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 hover:bg-slate-50/60 transition-colors"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                      <span className="font-semibold text-slate-900">
                        <span className="font-mono tabular-nums text-slate-500 mr-1">
                          AC {item.acNo}
                        </span>
                        {item.acName}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-600">
                        {item.zone} / {item.district}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className={STATUS_TEXT_CLASS[item.surveyStatus]}>
                        {item.surveyStatus}
                      </span>
                      {item.coordinator && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="text-slate-600">{item.coordinator}</span>
                        </>
                      )}
                      {item.teamCode && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {item.teamCode}
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                      {item.dailyRemarks}
                    </p>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => setEntryModal({ open: true, mode: 'edit', entry: item })}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-white border border-slate-200 rounded-lg hover:bg-teal-50 transition-colors whitespace-nowrap shrink-0 self-start"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit Remark</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : activeTabId === 'workload' ? (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800">
                Zone &amp; District Progress ({districtSummaries.length} districts)
              </span>
              <span className="text-slate-500">
                Derived from {filteredEntries.length} planned ACs
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Zone</th>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">District</th>
                    <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">ACs</th>
                    <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                      Completed
                    </th>
                    <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                      Ongoing
                    </th>
                    <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                      Pending
                    </th>
                    <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                      P1 / P2 / P3
                    </th>
                    <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                      Strength
                    </th>
                    <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                      Avg Days
                    </th>
                    <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                      Progress
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {districtSummaries.map((d) => (
                    <tr
                      key={`${d.zone}-${d.district}`}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{d.zone}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                        {d.district}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-800">
                        {d.totalAcs}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right text-emerald-700 font-semibold">
                        {d.completedAcs}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right text-amber-700 font-semibold">
                        {d.ongoingAcs}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-500">
                        {d.pendingAcs + d.onHoldAcs}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-600 whitespace-nowrap">
                        {d.p1Count} · {d.p2Count} · {d.p3Count}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-800">
                        {d.totalStrength}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-600">
                        {d.avgDays > 0 ? `${d.avgDays}d` : '—'}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right font-semibold text-slate-900">
                        {d.completionPercent.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800">
                Coordinator Workload ({coordinatorWorkloads.length} coordinators)
              </span>
              <span className="text-slate-500">
                Assigned ACs, completion split, and active team codes
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Coordinator</th>
                    <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Zones</th>
                    <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                      Assigned ACs
                    </th>
                    <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                      Completed
                    </th>
                    <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                      Ongoing
                    </th>
                    <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                      Pending
                    </th>
                    <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                      Team Strength
                    </th>
                    <th className="px-4 py-2.5 font-semibold">Team Codes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {coordinatorWorkloads.map((w) => (
                    <tr key={w.coordinator} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                        {w.coordinator}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                        {w.zones.join(', ') || '—'}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-900 font-semibold">
                        {w.totalAcs}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right text-emerald-700 font-semibold">
                        {w.completedAcs}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right text-amber-700 font-semibold">
                        {w.ongoingAcs}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-500">
                        {w.pendingAcs}
                      </td>
                      <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-800">
                        {w.totalStrength}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 max-w-[260px] break-words">
                        {w.teamCodes.join(', ') || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3" aria-busy="true">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-10 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-800">
              {scopedEntries.length === 0
                ? `No Planning Sheet records mapped for ${activeState} yet.`
                : 'No planning entries match your active filters.'}
            </p>
            <p className="text-xs text-slate-500">
              {scopedEntries.length === 0
                ? canEdit
                  ? 'Add an Assembly Constituency plan or import a Planning Sheet CSV to begin.'
                  : 'Entries will appear here once your State Head adds or imports a planning sheet.'
                : 'Try adjusting your search query, zone, district, or survey status filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">AC</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Zone / District</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Prio · Seq</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Team &amp; Coordinator</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Status</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Schedule</th>
                  <th className="px-3 py-2.5 font-semibold">Daily Remarks</th>
                  <th className="px-3 py-2.5 font-semibold whitespace-nowrap">Questionnaire</th>
                  {canEdit && (
                    <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">
                      Actions
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredEntries.map((item) => {
                  const safeLink = getSafeQuestionnaireLink(item.questionnaireLink);
                  const isRemarkLong = item.dailyRemarks.length > 90 || item.dailyRemarks.includes('\n');
                  const isExpanded = expandedRemarkId === item.id;

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 transition-colors align-top"
                    >
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">
                          <span className="font-mono tabular-nums text-slate-500 mr-1.5">
                            {item.acNo}.
                          </span>
                          {item.acName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          PC {item.pcNo || '—'} · {item.pcName || '—'}
                          {item.acType ? ` · ${item.acType}` : ''}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="text-slate-800 font-medium">{item.district || '—'}</div>
                        <div className="text-[11px] text-slate-500">{item.zone || '—'}</div>
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap font-mono tabular-nums">
                        <span
                          className={
                            item.priority === 'P1'
                              ? 'font-semibold text-teal-800'
                              : item.priority === 'P2'
                                ? 'font-medium text-amber-700'
                                : 'text-slate-600'
                          }
                        >
                          {item.priority || '—'}
                        </span>
                        <span className="text-slate-300 mx-1">·</span>
                        <span className="text-slate-600">#{item.sequence || '—'}</span>
                      </td>

                      <td className="px-3 py-2.5 max-w-[230px]">
                        <div className="font-mono text-slate-900 text-[11px] leading-snug break-words">
                          {item.teamCode || 'Unassigned'}
                        </div>
                        <div className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                          {item.coordinator || '—'}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                          {item.teamStrength} agents
                          {item.teamType ? ` · ${item.teamType}` : ''}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className={STATUS_TEXT_CLASS[item.surveyStatus]}>
                          {item.surveyStatus}
                        </span>
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap font-mono tabular-nums">
                        <div className="text-slate-800 text-[11px]">
                          {item.acStartDate || '—'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.acClosureDate ? `→ ${item.acClosureDate}` : '→ In progress'}
                        </div>
                        {item.noOfDays > 0 && (
                          <div className="text-[11px] text-slate-400">
                            {item.noOfDays} {item.noOfDays === 1 ? 'day' : 'days'}
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-2.5 max-w-[270px]">
                        {item.dailyRemarks ? (
                          <div className="space-y-1">
                            <p
                              className={`text-[11px] text-slate-700 whitespace-pre-line leading-relaxed ${
                                isExpanded ? '' : 'line-clamp-2'
                              }`}
                            >
                              {item.dailyRemarks}
                            </p>
                            {isRemarkLong && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedRemarkId(isExpanded ? null : item.id)
                                }
                                className="text-[11px] font-medium text-teal-700 hover:text-teal-900"
                              >
                                {isExpanded ? 'Show less' : 'Read full remark'}
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="text-slate-700 font-medium">
                          {item.questionnaireStatus || '—'}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                          {item.questionnaireQc && <span>QC: {item.questionnaireQc}</span>}
                          {safeLink && (
                            <a
                              href={safeLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-teal-700 hover:text-teal-900 font-medium"
                            >
                              <span>Link</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </td>

                      {canEdit && (
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          {confirmDeleteId === item.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteId(null);
                                  void onDeleteEntry(item.id);
                                }}
                                className="px-2 py-1 text-[11px] font-semibold text-white bg-red-700 rounded hover:bg-red-800 transition-colors"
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
                                aria-label={`Edit AC ${item.acNo} ${item.acName}`}
                                onClick={() =>
                                  setEntryModal({ open: true, mode: 'edit', entry: item })
                                }
                                className="p-1.5 text-slate-500 hover:text-teal-800 hover:bg-teal-50 rounded transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete AC ${item.acNo} ${item.acName}`}
                                onClick={() => setConfirmDeleteId(item.id)}
                                className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      )}

      {entryModal.open && canEdit && (
        <PlanningEntryModal
          mode={entryModal.mode}
          activeState={activeState}
          initialEntry={entryModal.entry}
          knownZones={knownZones}
          knownDistricts={knownDistricts}
          knownCoordinators={planningCoordinators}
          existingIds={existingIds}
          nextSrNo={scopedEntries.length + 1}
          onClose={() => setEntryModal({ open: false, mode: 'create', entry: null })}
          onSave={onSaveEntry}
          onDelete={onDeleteEntry}
        />
      )}
    </section>
  );
}
