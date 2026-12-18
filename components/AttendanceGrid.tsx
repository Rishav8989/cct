'use client';

import React, { useMemo, useState } from 'react';
import { Check, MessageSquare, Pencil, Plus, RotateCcw, X } from 'lucide-react';
import {
  ATTENDANCE_OPTIONS,
  calculateBlankCellsTillDay,
  calculatePresentDays,
  canEditAgentField,
  computeDuplicateCounts,
  DECEMBER_DAYS,
} from '@/lib/cctLogic';
import { isStateLeadership } from '@/lib/indiaStates';
import type { AgentRecord, AttendanceStatus, UserRole } from '@/lib/types';

interface AttendanceGridProps {
  agents: AgentRecord[];
  allScopedAgents: AgentRecord[];
  role: UserRole;
  assignedState: string;
  activeState: string;
  sessionCoordinatorName: string;
  cutoffDay: number;
  loading: boolean;
  onUpdateAttendance: (
    agent: AgentRecord,
    day: number,
    nextStatus: AttendanceStatus,
  ) => Promise<void> | void;
  onUpdateRemark: (agent: AgentRecord, remark: string) => Promise<void> | void;
  onEditAgent: (agent: AgentRecord) => void;
  onCreateAgent?: () => void;
  onClearFilters: () => void;
}

type DateWindow = 'active_week' | 'first_half' | 'second_half' | 'full';

function getCellBadgeMeta(status: AttendanceStatus): {
  short: string;
  classes: string;
  label: string;
} {
  switch (status) {
    case 'Present':
      return {
        short: 'P',
        classes: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100',
        label: 'Present',
      };
    case 'Present but not Working':
      return {
        short: 'PNW',
        classes: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100',
        label: 'Present but not Working',
      };
    case 'Absent':
      return {
        short: 'A',
        classes: 'bg-red-50 text-red-800 border-red-200 hover:bg-red-100',
        label: 'Absent',
      };
    case 'Left Job':
      return {
        short: 'LJ',
        classes: 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200',
        label: 'Left Job',
      };
    case 'NA':
      return {
        short: 'NA',
        classes: 'bg-slate-50 text-slate-400 border-slate-200 hover:bg-slate-100',
        label: 'NA',
      };
    default:
      return {
        short: '—',
        classes:
          'bg-white text-slate-400 border-dashed border-slate-200 hover:border-teal-500 hover:text-teal-700',
        label: 'Blank',
      };
  }
}

export function AttendanceGrid({
  agents,
  allScopedAgents,
  role,
  assignedState,
  activeState,
  sessionCoordinatorName,
  cutoffDay,
  loading,
  onUpdateAttendance,
  onUpdateRemark,
  onEditAgent,
  onCreateAgent,
  onClearFilters,
}: AttendanceGridProps) {
  const [dateWindow, setDateWindow] = useState<DateWindow>('active_week');
  const [activeCell, setActiveCell] = useState<{ agentId: string; day: number } | null>(null);
  const [editingRemarkId, setEditingRemarkId] = useState<string | null>(null);
  const [remarkDraft, setRemarkDraft] = useState('');

  const dupCounts = useMemo(() => computeDuplicateCounts(allScopedAgents), [allScopedAgents]);

  const visibleDays = useMemo(() => {
    if (dateWindow === 'active_week') {
      const end = Math.max(8, Math.min(31, cutoffDay + 1));
      const start = Math.max(0, end - 8);
      return DECEMBER_DAYS.slice(start, end);
    }
    if (dateWindow === 'first_half') return DECEMBER_DAYS.slice(0, 15);
    if (dateWindow === 'second_half') return DECEMBER_DAYS.slice(15);
    return DECEMBER_DAYS;
  }, [dateWindow, cutoffDay]);

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3" aria-busy="true">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div
            key={idx}
            className="h-10 bg-slate-100 rounded animate-pulse"
          />
        ))}
      </div>
    );
  }

  return (
    <section
      aria-label="December 2026 Attendance Grid"
      onKeyDown={(e) => {
        if (e.key === 'Escape') setActiveCell(null);
      }}
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <span className="font-semibold text-slate-800">Legend:</span>
          <span>
            <strong className="font-mono text-emerald-800">P</strong> Present
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-mono text-amber-800">PNW</strong> Present not Working
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-mono text-red-800">A</strong> Absent
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-mono text-slate-700">LJ</strong> Left Job
          </span>
          <span aria-hidden="true">·</span>
          <span>
            <strong className="font-mono text-slate-500">NA</strong> Not Applicable
          </span>
        </div>

        <div
          role="group"
          aria-label="Date columns range"
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg"
        >
          {(
            [
              { id: 'active_week', label: 'Recent 8 Days' },
              { id: 'first_half', label: 'Dec 1–15' },
              { id: 'second_half', label: 'Dec 16–31' },
              { id: 'full', label: 'All 31 Days' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setDateWindow(tab.id);
                setActiveCell(null);
              }}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                dateWindow === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {agents.length === 0 ? (
        <div className="py-16 px-6 text-center space-y-3">
          {allScopedAgents.length === 0 ? (
            <>
              <p className="text-sm font-medium text-slate-900">
                No agent records logged in {activeState} yet.
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {isStateLeadership(role)
                  ? `Add your first agent in ${activeState} or import a CSV sheet to start tracking attendance.`
                  : `Your coordinator account has no assigned agents in ${activeState} yet.`}
              </p>
              {isStateLeadership(role) && onCreateAgent && (
                <button
                  type="button"
                  onClick={onCreateAgent}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add First Agent in {activeState}
                </button>
              )}
            </>
          ) : (
            <>
              <p className="text-sm font-medium text-slate-900">
                No matching agents found in {activeState}.
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Try adjusting your search query, team filter, or status toggle to view mapped records.
              </p>
              <button
                type="button"
                onClick={onClearFilters}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Filters
              </button>
            </>
          )}
        </div>
      ) : (
        <div
          className="overflow-x-auto relative"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveCell(null);
          }}
        >
          <table className="w-full border-collapse text-left text-xs" data-testid="attendance-table">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="md:sticky md:left-0 z-20 bg-slate-50 px-2.5 py-2.5 font-semibold border-r border-slate-200 w-12 text-right font-mono">
                  Sr
                </th>
                <th className="md:sticky md:left-12 z-20 bg-slate-50 px-2.5 py-2.5 font-semibold border-r border-slate-200 min-w-[96px]">
                  Emp Code
                </th>
                <th className="md:sticky md:left-[144px] z-20 bg-slate-50 px-3 py-2.5 font-semibold border-r border-slate-200 min-w-[195px] md:shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)]">
                  Agent &amp; Team
                </th>
                <th className="px-2 py-2.5 font-semibold border-r border-slate-200 min-w-[110px]">
                  Coordinator
                </th>
                <th className="px-2 py-2.5 font-semibold border-r border-slate-200 min-w-[94px]">
                  Dates
                </th>

                {visibleDays.map((d) => {
                  const isToday = d.day === cutoffDay;
                  return (
                    <th
                      key={d.day}
                      className={`px-1 py-2 text-center border-r border-slate-200 min-w-[40px] font-mono ${
                        isToday ? 'bg-teal-50 text-teal-900' : ''
                      }`}
                    >
                      <div className="font-semibold">{d.day}-Dec</div>
                      <div className="text-[10px] font-normal text-slate-500">
                        {d.shortWeekday}
                      </div>
                    </th>
                  );
                })}

                <th className="px-2 py-2.5 font-semibold border-r border-slate-200 min-w-[115px]">
                  Remark
                </th>
                <th
                  title="Total active/present days in December"
                  className="px-2.5 py-2.5 font-semibold border-r border-slate-200 text-right font-mono whitespace-nowrap"
                >
                  Present
                </th>
                <th
                  title="Agent ID Duplicate Check"
                  className="px-2.5 py-2.5 font-semibold border-r border-slate-200 text-right font-mono whitespace-nowrap"
                >
                  Dup
                </th>
                <th
                  title="Pending Contract Flag"
                  className="px-2.5 py-2.5 font-semibold border-r border-slate-200 text-right font-mono whitespace-nowrap"
                >
                  Pending
                </th>
                <th
                  title="Blank cells till active cutoff date"
                  className="px-2.5 py-2.5 font-semibold border-r border-slate-200 text-right font-mono whitespace-nowrap"
                >
                  Blank
                </th>
                {isStateLeadership(role) && (
                  <th className="px-2.5 py-2.5 font-semibold text-center whitespace-nowrap">
                    Manage
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {agents.map((agent) => {
                const presentDays = calculatePresentDays(agent.attendance);
                const blankTillToday = calculateBlankCellsTillDay(agent.attendance, cutoffDay);
                const dupCount = dupCounts.get(agent.employeeCode.trim().toUpperCase()) ?? 1;
                const canMarkAttendance = canEditAgentField(
                  role,
                  agent,
                  sessionCoordinatorName,
                  'attendance',
                  assignedState,
                );
                const canEditRemark = canEditAgentField(
                  role,
                  agent,
                  sessionCoordinatorName,
                  'additionalRemark',
                  assignedState,
                );
                const isEditingRemark = editingRemarkId === agent.id;

                return (
                  <tr
                    key={agent.id}
                    data-testid={`agent-row-${agent.employeeCode}`}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="md:sticky md:left-0 z-10 bg-white px-2.5 py-2 border-r border-slate-200 text-right font-mono tabular-nums text-slate-500">
                      {agent.srNo}
                    </td>
                    <td className="md:sticky md:left-12 z-10 bg-white px-2.5 py-2 border-r border-slate-200 font-mono font-medium text-slate-900 whitespace-nowrap">
                      {agent.employeeCode}
                    </td>
                    <td className="md:sticky md:left-[144px] z-10 bg-white px-3 py-2 border-r border-slate-200 md:shadow-[2px_0_4px_-2px_rgba(15,23,42,0.08)]">
                      <div className="font-medium text-slate-900 truncate max-w-[185px]">
                        {agent.agentName || 'Unnamed Agent'}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[185px]">
                        {agent.teamCode || 'No Team'} · {agent.levels || 'Unassigned'} ·{' '}
                        <span
                          className={
                            agent.status === 'Active'
                              ? 'text-emerald-700 font-medium'
                              : agent.status === 'Inactive'
                                ? 'text-slate-500'
                                : 'text-amber-700'
                          }
                        >
                          {agent.status || 'No Status'}
                        </span>
                      </div>
                    </td>
                    <td className="px-2.5 py-2 border-r border-slate-200 whitespace-nowrap text-slate-700">
                      {agent.coordinatorName || (
                        <span className="text-slate-400">Unassigned</span>
                      )}
                    </td>
                    <td className="px-2.5 py-2 border-r border-slate-200 whitespace-nowrap font-mono text-[11px] text-slate-500">
                      <div>In: {agent.reJoiningDate || '—'}</div>
                      {agent.exitDate && (
                        <div className="text-red-700">Out: {agent.exitDate}</div>
                      )}
                    </td>

                    {visibleDays.map((d) => {
                      const val = agent.attendance[String(d.day)] ?? '';
                      const meta = getCellBadgeMeta(val);
                      const isOpen =
                        activeCell?.agentId === agent.id && activeCell?.day === d.day;
                      const isToday = d.day === cutoffDay;

                      return (
                        <td
                          key={d.day}
                          className={`p-1 border-r border-slate-200 text-center relative ${
                            isToday ? 'bg-teal-50/40' : ''
                          }`}
                        >
                          <button
                            type="button"
                            disabled={!canMarkAttendance}
                            aria-label={`Attendance for ${agent.agentName || agent.employeeCode} on ${d.dateLabel}, currently ${meta.label}`}
                            onClick={() =>
                              setActiveCell(isOpen ? null : { agentId: agent.id, day: d.day })
                            }
                            className={`w-full h-7 px-1 text-[11px] font-mono font-semibold border rounded transition-colors ${meta.classes} disabled:opacity-60 disabled:cursor-not-allowed`}
                          >
                            {meta.short}
                          </button>

                          {isOpen && canMarkAttendance && (
                            <div
                              role="menu"
                              aria-label={`Select attendance for ${d.dateLabel}`}
                              className="absolute left-1/2 -translate-x-1/2 top-9 z-30 w-48 bg-white border border-slate-200 rounded-lg shadow-lg p-1.5 text-left space-y-0.5"
                            >
                              {ATTENDANCE_OPTIONS.map((opt) => {
                                const optMeta = getCellBadgeMeta(opt);
                                const isCurrent = val === opt;
                                return (
                                  <button
                                    key={opt || 'blank'}
                                    type="button"
                                    role="menuitem"
                                    onClick={async () => {
                                      setActiveCell(null);
                                      await onUpdateAttendance(agent, d.day, opt);
                                    }}
                                    className={`w-full flex items-center justify-between px-2.5 py-1.5 text-xs rounded-md transition-colors ${
                                      isCurrent
                                        ? 'bg-teal-50 text-teal-900 font-semibold'
                                        : 'text-slate-700 hover:bg-slate-100'
                                    }`}
                                  >
                                    <span>{opt || 'Clear (Blank)'}</span>
                                    <span className="font-mono text-[10px] text-slate-500">
                                      {optMeta.short}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </td>
                      );
                    })}

                    <td className="px-3 py-2 border-r border-slate-200 min-w-[180px]">
                      {isEditingRemark ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            aria-label={`Remark for ${agent.agentName || agent.employeeCode}`}
                            value={remarkDraft}
                            maxLength={500}
                            onChange={(e) => setRemarkDraft(e.target.value)}
                            className="w-full px-2 py-1 text-xs border border-teal-500 rounded focus:outline-none"
                            placeholder="Add remark..."
                          />
                          <button
                            type="button"
                            aria-label="Save remark"
                            onClick={async () => {
                              await onUpdateRemark(agent, remarkDraft);
                              setEditingRemarkId(null);
                            }}
                            className="p-1 text-emerald-700 hover:bg-emerald-50 rounded"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Cancel remark edit"
                            onClick={() => setEditingRemarkId(null)}
                            className="p-1 text-slate-500 hover:bg-slate-100 rounded"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-600 truncate max-w-[140px]">
                            {agent.additionalRemark || '—'}
                          </span>
                          {canEditRemark && (
                            <button
                              type="button"
                              aria-label={`Edit remark for ${agent.agentName || agent.employeeCode}`}
                              onClick={() => {
                                setEditingRemarkId(agent.id);
                                setRemarkDraft(agent.additionalRemark);
                              }}
                              className="p-1 text-slate-400 hover:text-teal-700 rounded transition-colors shrink-0"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>

                    <td
                      className="px-3 py-2 border-r border-slate-200 text-right font-mono tabular-nums font-semibold text-slate-900"
                      data-testid={`present-days-${agent.employeeCode}`}
                    >
                      {presentDays}
                    </td>
                    <td className="px-3 py-2 border-r border-slate-200 text-right font-mono tabular-nums text-slate-600">
                      {dupCount}
                    </td>
                    <td
                      className={`px-3 py-2 border-r border-slate-200 text-right font-mono tabular-nums ${
                        agent.pendingContract === 1
                          ? 'text-amber-700 font-semibold'
                          : 'text-slate-500'
                      }`}
                    >
                      {agent.pendingContract}
                    </td>
                    <td
                      className={`px-3 py-2 border-r border-slate-200 text-right font-mono tabular-nums ${
                        blankTillToday > 0 ? 'text-red-700 font-semibold' : 'text-slate-500'
                      }`}
                    >
                      {blankTillToday}
                    </td>

                    {isStateLeadership(role) && (
                      <td className="px-3 py-2 text-center">
                        <button
                          type="button"
                          aria-label={`Edit details for ${agent.agentName || agent.employeeCode}`}
                          onClick={() => onEditAgent(agent)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-slate-100 rounded hover:bg-slate-200 transition-colors"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
