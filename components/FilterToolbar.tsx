'use client';

import React from 'react';
import { RotateCcw, Search } from 'lucide-react';
import { isStateLeadership } from '@/lib/indiaStates';
import type { FilterState, UserRole } from '@/lib/types';

interface FilterToolbarProps {
  filters: FilterState;
  onChange: (next: FilterState) => void;
  role: UserRole;
  teamCodes: string[];
  coordinators: string[];
  visibleCount: number;
  totalScopedCount: number;
  cutoffDay: number;
  onCutoffDayChange: (day: number) => void;
}

export function FilterToolbar({
  filters,
  onChange,
  role,
  teamCodes,
  coordinators,
  visibleCount,
  totalScopedCount,
  cutoffDay,
  onCutoffDayChange,
}: FilterToolbarProps) {
  const hasActiveFilters =
    filters.search !== '' ||
    filters.status !== 'ALL' ||
    filters.teamCode !== 'ALL' ||
    filters.coordinator !== 'ALL' ||
    filters.level !== 'ALL' ||
    filters.pendingContractOnly ||
    filters.blankTodayOnly;

  const resetFilters = () =>
    onChange({
      search: '',
      status: 'ALL',
      teamCode: 'ALL',
      coordinator: 'ALL',
      level: 'ALL',
      pendingContractOnly: false,
      blankTodayOnly: false,
    });

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label="Search agents"
            value={filters.search}
            onChange={(e) => onChange({ ...filters, search: e.target.value })}
            placeholder="Search KAF code, agent name, or team..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
          />
        </div>

        <div
          role="group"
          aria-label="Filter by agent status"
          className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0"
        >
          {(
            [
              { value: 'ALL', label: 'All' },
              { value: 'Active', label: 'Active' },
              { value: 'Inactive', label: 'Inactive' },
            ] as const
          ).map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => onChange({ ...filters, status: item.value })}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                filters.status === item.value
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter by Team Code"
          value={filters.teamCode}
          onChange={(e) => onChange({ ...filters, teamCode: e.target.value })}
          className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-600"
        >
          <option value="ALL">All Teams</option>
          {teamCodes.map((code) => (
            <option key={code} value={code}>
              Team {code}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Level"
          value={filters.level}
          onChange={(e) => onChange({ ...filters, level: e.target.value })}
          className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-600"
        >
          <option value="ALL">All Levels</option>
          <option value="Team Leader">Team Leader</option>
          <option value="Field Associate">Field Associate</option>
        </select>

        {isStateLeadership(role) && (
          <select
            aria-label="Filter by Coordinator"
            value={filters.coordinator}
            onChange={(e) => onChange({ ...filters, coordinator: e.target.value })}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-600"
          >
            <option value="ALL">All Coordinators</option>
            {coordinators.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
            <option value="__UNASSIGNED__">Unassigned</option>
          </select>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={filters.pendingContractOnly}
              onChange={(e) =>
                onChange({ ...filters, pendingContractOnly: e.target.checked })
              }
              className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <span>Pending contract only</span>
          </label>

          <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={filters.blankTodayOnly}
              onChange={(e) =>
                onChange({ ...filters, blankTodayOnly: e.target.checked })
              }
              className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <span>Blank on {cutoffDay}-Dec-26</span>
          </label>

          <div className="flex items-center gap-2">
            <label htmlFor="cutoff-day-select" className="text-slate-500">
              Active Date:
            </label>
            <select
              id="cutoff-day-select"
              value={cutoffDay}
              onChange={(e) => onCutoffDayChange(Number(e.target.value))}
              className="px-2 py-1 text-xs font-mono bg-slate-50 border border-slate-200 rounded text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  {d}-Dec-26
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-slate-500 font-mono tabular-nums" data-testid="visible-count">
            Showing {visibleCount} of {totalScopedCount} agents
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Clear filters
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
