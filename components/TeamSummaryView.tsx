'use client';

import React, { useMemo } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { computeCoordinatorSummaries } from '@/lib/cctLogic';
import { isStateLeadership } from '@/lib/indiaStates';
import type { AgentRecord, UserRole } from '@/lib/types';

interface TeamSummaryViewProps {
  agents: AgentRecord[];
  role: UserRole;
  activeState: string;
  cutoffDay: number;
  onInspectCoordinator: (coordinatorName: string) => void;
}

export function TeamSummaryView({
  agents,
  role,
  activeState,
  cutoffDay,
  onInspectCoordinator,
}: TeamSummaryViewProps) {
  const summaries = useMemo(
    () => computeCoordinatorSummaries(agents, cutoffDay),
    [agents, cutoffDay],
  );

  return (
    <section className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2
              className="text-base font-semibold text-slate-900"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Coordinator &amp; Team Breakdown ({activeState})
            </h2>
            <p className="text-xs text-slate-500">
              {isStateLeadership(role)
                ? `State performance, active headcount, and compliance metrics per coordinator in ${activeState}.`
                : `Summary of your assigned teams and daily marking progress in ${activeState}.`}
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            Cutoff: {cutoffDay}-Dec-26
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-3 font-semibold">Coordinator</th>
                <th className="px-4 py-3 font-semibold">Assigned Teams</th>
                <th className="px-4 py-3 font-semibold text-right font-mono">Total</th>
                <th className="px-4 py-3 font-semibold text-right font-mono">Active</th>
                <th className="px-4 py-3 font-semibold text-right font-mono">Inactive</th>
                <th className="px-4 py-3 font-semibold text-right font-mono">
                  Present ({cutoffDay}-Dec)
                </th>
                <th className="px-4 py-3 font-semibold text-right font-mono">
                  Blank ({cutoffDay}-Dec)
                </th>
                <th className="px-4 py-3 font-semibold text-right font-mono">
                  Total Present Days
                </th>
                <th className="px-4 py-3 font-semibold text-right font-mono">
                  Pending Contracts
                </th>
                <th className="px-4 py-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {summaries.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-slate-500">
                    No coordinator teams recorded in {activeState} yet.
                  </td>
                </tr>
              ) : (
                summaries.map((item) => (
                  <tr
                    key={`${item.state}-${item.coordinatorName}`}
                    className="hover:bg-slate-50/70"
                  >
                    <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                      {item.coordinatorName}
                    </td>
                    <td className="px-4 py-3 text-slate-600 font-mono">
                      {item.teamCodes.length > 0 ? item.teamCodes.join(' · ') : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {item.totalAgents}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                      {item.activeAgents}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                      {item.inactiveAgents}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900">
                      {item.presentToday}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono tabular-nums ${
                        item.blankToday > 0 ? 'text-amber-700 font-semibold' : 'text-slate-500'
                      }`}
                    >
                      {item.blankToday}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                      {item.totalPresentDays}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono tabular-nums ${
                        item.pendingContracts > 0
                          ? 'text-amber-700 font-semibold'
                          : 'text-slate-500'
                      }`}
                    >
                      {item.pendingContracts}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onInspectCoordinator(item.coordinatorName)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900"
                      >
                        Open Sheet
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
