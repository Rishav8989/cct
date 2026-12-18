'use client';

import React from 'react';
import type { KpiMetrics } from '@/lib/types';

interface KpiStripProps {
  metrics: KpiMetrics;
  cutoffDay: number;
}

export function KpiStrip({ metrics, cutoffDay }: KpiStripProps) {
  const attendanceRate =
    metrics.activeAgents > 0
      ? Math.round(
          ((metrics.presentToday + metrics.presentButNotWorkingToday) / metrics.activeAgents) * 100,
        )
      : 0;

  const unsetCount = Math.max(0, metrics.totalAgents - metrics.activeAgents - metrics.inactiveAgents);

  return (
    <section
      aria-label="Key workforce metrics"
      className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 overflow-hidden"
    >
      <div className="p-4 sm:px-5 sm:py-4 space-y-1 border-b lg:border-b-0 border-r border-slate-200">
        <p className="text-xs font-medium text-slate-500">Visible Roster</p>
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {metrics.totalAgents}
          </span>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {metrics.activeAgents} Active · {metrics.inactiveAgents} Inactive
            {unsetCount > 0 ? ` · ${unsetCount} Unset` : ''}
          </span>
        </div>
      </div>

      <div className="p-4 sm:px-5 sm:py-4 space-y-1 border-b lg:border-b-0 lg:border-r border-slate-200">
        <p className="text-xs font-medium text-slate-500">
          Present on {cutoffDay}-Dec-26
        </p>
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
            {metrics.presentToday + metrics.presentButNotWorkingToday}
          </span>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {attendanceRate}% of active · {metrics.presentButNotWorkingToday} PNW
          </span>
        </div>
      </div>

      <div className="p-4 sm:px-5 sm:py-4 space-y-1 border-r border-slate-200">
        <p className="text-xs font-medium text-slate-500">
          Unmarked on {cutoffDay}-Dec-26
        </p>
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span
            className={`text-2xl font-semibold font-mono tabular-nums ${
              metrics.blankToday > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {metrics.blankToday}
          </span>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {metrics.absentToday} Absent today
          </span>
        </div>
      </div>

      <div className="p-4 sm:px-5 sm:py-4 space-y-1">
        <p className="text-xs font-medium text-slate-500">Pending Contracts</p>
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span
            className={`text-2xl font-semibold font-mono tabular-nums ${
              metrics.pendingContracts > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {metrics.pendingContracts}
          </span>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {metrics.duplicateCodes} Duplicate IDs
          </span>
        </div>
      </div>
    </section>
  );
}
