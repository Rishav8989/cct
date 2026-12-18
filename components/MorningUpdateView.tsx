'use client';

import React, { useMemo, useState } from 'react';
import {
  Check,
  ClipboardCheck,
  Copy,
  Download,
  Eye,
  EyeOff,
  Lock,
  PencilLine,
  Search,
} from 'lucide-react';
import {
  buildActiveTeamMorningUpdates,
  canEditMorningUpdateRemark,
  exportMorningUpdateToCsv,
  formatMorningUpdateBrief,
  getDecemberDateOptions,
  MORNING_UPDATE_LIMITS,
} from '@/lib/morningUpdateLogic';
import { isStateLeadership } from '@/lib/indiaStates';
import type {
  AgentRecord,
  MorningUpdateRemarkRecord,
  MorningUpdateRow,
  UserRole,
} from '@/lib/types';

interface MorningUpdateViewProps {
  agents: AgentRecord[];
  savedRemarks: MorningUpdateRemarkRecord[];
  role: UserRole;
  assignedState: string;
  activeState: string;
  sessionCoordinatorName: string;
  cutoffDay: number;
  onCutoffDayChange: (day: number) => void;
  onSaveRemark: (input: {
    state: string;
    updateDate: string;
    teamCode: string;
    coordinatorName: string;
    operationalRemarks: string;
  }) => Promise<void>;
}

interface RemarkCellProps {
  row: MorningUpdateRow;
  canEdit: boolean;
  onSave: (remark: string) => Promise<void>;
}

function RemarkEditorCell({ row, canEdit, onSave }: RemarkCellProps) {
  const [draft, setDraft] = useState(row.operationalRemarks);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  const trimmedDraft = draft.trim();
  const trimmedSaved = row.operationalRemarks.trim();
  const isDirty = trimmedDraft !== trimmedSaved;

  const commitSave = async () => {
    if (!canEdit || !isDirty || saving) return;
    setSaving(true);
    try {
      await onSave(draft.slice(0, MORNING_UPDATE_LIMITS.remarkMax));
      setJustSaved(true);
    } finally {
      setSaving(false);
    }
  };

  if (!canEdit) {
    return (
      <div className="min-w-[260px] text-xs text-slate-700 leading-relaxed">
        {row.operationalRemarks || <span className="text-slate-400">No operational remarks</span>}
      </div>
    );
  }

  return (
    <div className="min-w-[215px] max-w-[280px] space-y-1">
      <textarea
        rows={2}
        value={draft}
        maxLength={MORNING_UPDATE_LIMITS.remarkMax}
        aria-label={`Operational remarks for ${row.teamCode}`}
        placeholder="Enter sample focus, ward/village target, or instruction..."
        onChange={(e) => {
          setDraft(e.target.value);
          setJustSaved(false);
        }}
        onBlur={() => {
          if (isDirty) {
            void commitSave();
          }
        }}
        className="w-full px-2 py-1 text-[11px] bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-teal-600 resize-y leading-snug"
      />
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="font-mono tabular-nums text-slate-400">
          {draft.length}/{MORNING_UPDATE_LIMITS.remarkMax}
        </span>
        {isDirty ? (
          <button
            type="button"
            disabled={saving}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => void commitSave()}
            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-white bg-teal-700 rounded hover:bg-teal-800 disabled:opacity-60 transition-colors"
          >
            {saving ? 'Saving...' : 'Save Remark'}
          </button>
        ) : justSaved ? (
          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
            <Check className="w-3 h-3" />
            Saved
          </span>
        ) : (
          <span className="text-slate-400">Editable remark</span>
        )}
      </div>
    </div>
  );
}

export function MorningUpdateView({
  agents,
  savedRemarks,
  role,
  assignedState,
  activeState,
  sessionCoordinatorName,
  cutoffDay,
  onCutoffDayChange,
  onSaveRemark,
}: MorningUpdateViewProps) {
  const [selectedFieldKey, setSelectedFieldKey] = useState<string>('ALL');
  const [selectedCoordinator, setSelectedCoordinator] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showBriefPreview, setShowBriefPreview] = useState<boolean>(false);
  const [copiedBrief, setCopiedBrief] = useState<boolean>(false);

  const dateOptions = useMemo(() => getDecemberDateOptions(), []);

  const generated = useMemo(
    () =>
      buildActiveTeamMorningUpdates(agents, {
        role,
        coordinatorName: sessionCoordinatorName,
        assignedState,
        activeState,
        cutoffDay,
        selectedFieldKey,
        selectedCoordinator,
        searchQuery,
        savedRemarks,
      }),
    [
      agents,
      role,
      sessionCoordinatorName,
      assignedState,
      activeState,
      cutoffDay,
      selectedFieldKey,
      selectedCoordinator,
      searchQuery,
      savedRemarks,
    ],
  );

  const coordinatorOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of generated.allActiveTeamRows) {
      if (r.teamCoordinator) set.add(r.teamCoordinator);
    }
    return Array.from(set).sort();
  }, [generated.allActiveTeamRows]);

  const totalStrength = useMemo(
    () => generated.rows.reduce((sum, r) => sum + r.teamStrength, 0),
    [generated.rows],
  );
  const totalPresentOnDate = useMemo(
    () => generated.rows.reduce((sum, r) => sum + r.presentOnDate, 0),
    [generated.rows],
  );
  const remarksCompletedCount = useMemo(
    () => generated.rows.filter((r) => r.operationalRemarks.trim().length > 0).length,
    [generated.rows],
  );

  const selectedFieldLabel = useMemo(() => {
    if (selectedFieldKey === 'ALL') return `All Active Fields (${activeState})`;
    const match = generated.availableFields.find((f) => f.key === selectedFieldKey);
    return match ? match.label : `All Active Fields (${activeState})`;
  }, [selectedFieldKey, generated.availableFields, activeState]);

  const formattedBrief = useMemo(
    () =>
      formatMorningUpdateBrief(
        generated.rows,
        activeState,
        generated.updateDate,
        selectedFieldLabel,
      ),
    [generated.rows, activeState, generated.updateDate, selectedFieldLabel],
  );

  const handleCopyBrief = async () => {
    try {
      await navigator.clipboard.writeText(formattedBrief);
      setCopiedBrief(true);
      setTimeout(() => setCopiedBrief(false), 2000);
    } catch {
      setShowBriefPreview(true);
    }
  };

  const handleDownloadCsv = () => {
    const csv = exportMorningUpdateToCsv(generated.rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const stateSlug = activeState.replace(/\s+/g, '_');
    const dateSlug = generated.updateDate.replace(/\s+/g, '_');
    link.href = url;
    link.download = `Morning_Update_${stateSlug}_${dateSlug}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <section className="space-y-4">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 space-y-1 border-b border-r lg:border-b-0 border-slate-200">
          <p className="text-xs font-medium text-slate-500">Active Teams</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {generated.rows.length}
          </p>
          <p className="text-[11px] text-slate-500">
            Inactive-only teams automatically excluded
          </p>
        </div>

        <div className="p-4 space-y-1 border-b lg:border-b-0 lg:border-r border-slate-200">
          <p className="text-xs font-medium text-slate-500">Total Team Strength</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {totalStrength}
          </p>
          <p className="text-[11px] text-emerald-700 font-mono tabular-nums">
            Present on {generated.updateDate}: {totalPresentOnDate}
          </p>
        </div>

        <div className="p-4 space-y-1 border-r border-slate-200">
          <p className="text-xs font-medium text-slate-500">Operational Remarks</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {remarksCompletedCount} / {generated.rows.length}
          </p>
          <p className="text-[11px] text-slate-500">
            Only Operational Remarks is editable
          </p>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Particular Field Scope</p>
          <p className="text-sm font-semibold text-teal-800 truncate" title={selectedFieldLabel}>
            {selectedFieldKey === 'ALL' ? activeState : selectedFieldLabel}
          </p>
          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
            Update Date: {generated.updateDate}
          </p>
        </div>
      </div>

      {/* Controls & Export Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              className="text-base font-semibold text-slate-900"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Morning Update Generator · {activeState}
            </h2>
            <p className="text-xs text-slate-500">
              Auto-fetched from active teams for a specific field &amp; date. Only Operational Remarks can be edited.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowBriefPreview((prev) => !prev)}
              disabled={generated.rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              {showBriefPreview ? (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  Hide Brief
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  Preview Brief
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleCopyBrief()}
              disabled={generated.rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 disabled:opacity-50 transition-colors"
            >
              {copiedBrief ? (
                <>
                  <ClipboardCheck className="w-3.5 h-3.5" />
                  Copied Brief
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Morning Update
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadCsv}
              disabled={generated.rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Export Morning Update CSV
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div>
            <label
              htmlFor="morning-update-date"
              className="block text-[11px] font-medium text-slate-600 mb-1"
            >
              Update Date
            </label>
            <select
              id="morning-update-date"
              value={cutoffDay}
              onChange={(e) => onCutoffDayChange(Number(e.target.value))}
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {dateOptions.map((opt) => (
                <option key={opt.day} value={opt.day}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="morning-field-select"
              className="block text-[11px] font-medium text-slate-600 mb-1"
            >
              Particular Field (Zone · District / AC)
            </label>
            <select
              id="morning-field-select"
              value={selectedFieldKey}
              onChange={(e) => setSelectedFieldKey(e.target.value)}
              className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="ALL">
                All Active Fields ({generated.allActiveTeamRows.length} teams)
              </option>
              {generated.availableFields.map((field) => (
                <option key={field.key} value={field.key}>
                  {field.label} ({field.count})
                </option>
              ))}
            </select>
          </div>

          {isStateLeadership(role) ? (
            <div>
              <label
                htmlFor="morning-coordinator-select"
                className="block text-[11px] font-medium text-slate-600 mb-1"
              >
                Team Coordinator
              </label>
              <select
                id="morning-coordinator-select"
                value={selectedCoordinator}
                onChange={(e) => {
                  setSelectedCoordinator(e.target.value);
                  setSelectedFieldKey('ALL');
                }}
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="ALL">All Coordinators</option>
                {coordinatorOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <span className="block text-[11px] font-medium text-slate-600 mb-1">
                Coordinator Scope
              </span>
              <div className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 truncate">
                {sessionCoordinatorName || 'Assigned Coordinator'}
              </div>
            </div>
          )}

          <div>
            <label
              htmlFor="morning-search"
              className="block text-[11px] font-medium text-slate-600 mb-1"
            >
              Search Active Team / AC
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                id="morning-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Team code, AC, district..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Formatted Morning Update Brief Preview */}
      {showBriefPreview && (
        <div className="bg-slate-900 text-slate-100 border border-slate-800 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-teal-300">
              Generated Morning Update Brief ({generated.updateDate})
            </span>
            <button
              type="button"
              onClick={() => void handleCopyBrief()}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-200 hover:text-white"
            >
              <Copy className="w-3.5 h-3.5" />
              {copiedBrief ? 'Copied' : 'Copy Text'}
            </button>
          </div>
          <pre className="text-xs font-mono whitespace-pre-wrap leading-relaxed text-slate-200 max-h-72 overflow-y-auto">
            {formattedBrief}
          </pre>
        </div>
      )}

      {/* Active Teams Morning Update Sheet */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-slate-400" />
            Columns 1–11 are read-only and auto-fetched from active teams in {activeState}.
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-teal-800">
            <PencilLine className="w-3.5 h-3.5" />
            Operational Remarks is editable per team for {generated.updateDate}.
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[11px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600">
                <th className="px-2 py-2.5 font-semibold whitespace-nowrap font-mono">Sr.</th>
                <th className="px-2 py-2.5 font-semibold whitespace-nowrap">Zone</th>
                <th className="px-2 py-2.5 font-semibold whitespace-nowrap">PC Name</th>
                <th className="px-2 py-2.5 font-semibold whitespace-nowrap">District</th>
                <th className="px-2 py-2.5 font-semibold whitespace-nowrap text-right font-mono">
                  AC No
                </th>
                <th className="px-2 py-2.5 font-semibold whitespace-nowrap">AC Name</th>
                <th className="px-2 py-2.5 font-semibold whitespace-nowrap font-mono">Team Code</th>
                <th className="px-2 py-2.5 font-semibold whitespace-nowrap">Coordinator</th>
                <th className="px-2 py-2.5 font-semibold whitespace-nowrap text-right font-mono">
                  Strength
                </th>
                <th className="px-2 py-2.5 font-semibold whitespace-nowrap">Status</th>
                <th className="px-2 py-2.5 font-semibold whitespace-nowrap font-mono">
                  AC Start
                </th>
                <th className="px-2.5 py-2.5 font-semibold whitespace-nowrap text-teal-900 bg-teal-50/50">
                  Operational Remarks (Editable)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {generated.rows.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-12 text-center text-slate-500">
                    No active teams match the selected field or filters in {activeState}.
                  </td>
                </tr>
              ) : (
                generated.rows.map((row) => {
                  const canEdit = canEditMorningUpdateRemark(
                    role,
                    row,
                    sessionCoordinatorName,
                    assignedState,
                  );

                  return (
                    <tr
                      key={`${row.state}-${row.teamCode}`}
                      data-testid={`morning-row-${row.teamCode}`}
                      className="align-top hover:bg-slate-50/60"
                    >
                      <td className="px-2 py-2.5 font-mono tabular-nums text-slate-600">
                        {row.srNo}
                      </td>
                      <td className="px-2 py-2.5 text-slate-700 whitespace-nowrap">{row.zone}</td>
                      <td className="px-2 py-2.5 text-slate-700 max-w-[115px] truncate" title={row.pcName}>
                        {row.pcName}
                      </td>
                      <td className="px-2 py-2.5 text-slate-700 whitespace-nowrap">
                        {row.district}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-700">
                        {row.acNo}
                      </td>
                      <td className="px-2 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                        {row.acName}
                      </td>
                      <td className="px-2 py-2.5 font-mono font-semibold text-teal-800 whitespace-nowrap">
                        {row.teamCode}
                      </td>
                      <td className="px-2 py-2.5 text-slate-800 whitespace-nowrap">
                        {row.teamCoordinator}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {row.teamStrength}
                      </td>
                      <td className="px-2 py-2.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-800">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              row.surveyStatus === 'Ongoing' ? 'bg-emerald-600' : 'bg-amber-500'
                            }`}
                          />
                          {row.surveyStatus}
                        </span>
                      </td>
                      <td className="px-2 py-2.5 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {row.acStartDate}
                      </td>
                      <td className="px-2.5 py-2 bg-teal-50/20">
                        <RemarkEditorCell
                          key={`${row.state}-${row.teamCode}-${generated.updateDate}-${row.operationalRemarks}`}
                          row={row}
                          canEdit={canEdit}
                          onSave={(nextRemark) =>
                            onSaveRemark({
                              state: row.state,
                              updateDate: generated.updateDate,
                              teamCode: row.teamCode,
                              coordinatorName: row.teamCoordinator,
                              operationalRemarks: nextRemark,
                            })
                          }
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
