'use client';

import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Lock, MapPin, Plus, Search } from 'lucide-react';
import {
  INDIA_MAP_VIEWBOX,
  INDIA_STATE_SHAPES,
  canAccessState,
  hasNationalAccess,
  isStateLeadership,
} from '@/lib/indiaStates';
import { formatInr } from '@/lib/expenseLogic';
import type { StateSummary, UserRole } from '@/lib/types';

interface IndiaMapViewProps {
  summaries: StateSummary[];
  activeState: string;
  role: UserRole;
  assignedState: string;
  coordinatorName: string;
  cutoffDay: number;
  onSelectState: (stateName: string) => void;
  onOpenStateLedger: (stateName: string) => void;
  onAddAgentInState?: (stateName: string) => void;
}

export function IndiaMapView({
  summaries,
  activeState,
  role,
  assignedState,
  coordinatorName,
  cutoffDay,
  onSelectState,
  onOpenStateLedger,
  onAddAgentInState,
}: IndiaMapViewProps) {
  const [hoveredState, setHoveredState] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [onlyPopulated, setOnlyPopulated] = useState(false);

  const summaryMap = useMemo(() => {
    const map = new Map<string, StateSummary>();
    for (const item of summaries) {
      map.set(item.stateName, item);
    }
    return map;
  }, [summaries]);

  const totals = useMemo(() => {
    let activeStates = 0;
    let totalAgents = 0;
    let presentToday = 0;
    let pendingClaims = 0;
    let pendingAmount = 0;
    for (const s of summaries) {
      if (s.totalAgents > 0) activeStates++;
      totalAgents += s.totalAgents;
      presentToday += s.presentToday;
      pendingClaims += s.pendingClaims;
      pendingAmount += s.pendingClaimAmount;
    }
    return { activeStates, totalAgents, presentToday, pendingClaims, pendingAmount };
  }, [summaries]);

  const inspectedStateName = hoveredState || activeState;
  const inspectedSummary = summaryMap.get(inspectedStateName);
  const activeSummary = summaryMap.get(activeState);

  const nationalAdmin = hasNationalAccess(role, assignedState);

  const filteredDirectory = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = summaries.filter((item) => {
      if (onlyPopulated && item.totalAgents === 0) return false;
      if (!q) return true;
      return (
        item.stateName.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.regionType.toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      const aAllowed = canAccessState(role, assignedState, a.stateName) ? 1 : 0;
      const bAllowed = canAccessState(role, assignedState, b.stateName) ? 1 : 0;
      if (aAllowed !== bAllowed) return bAllowed - aAllowed;
      if (a.stateName === activeState) return -1;
      if (b.stateName === activeState) return 1;
      if (a.totalAgents !== b.totalAgents) return b.totalAgents - a.totalAgents;
      return a.stateName.localeCompare(b.stateName);
    });
  }, [summaries, search, onlyPopulated, role, assignedState, activeState]);

  const handleStateActivate = (stateName: string) => {
    if (!canAccessState(role, assignedState, stateName)) {
      return;
    }
    onSelectState(stateName);
  };

  return (
    <div className="space-y-5">
      <section
        aria-label="National coverage metrics"
        className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 overflow-hidden"
      >
        <div className="p-4 sm:px-5 space-y-1 border-b lg:border-b-0 border-r border-slate-200">
          <p className="text-xs font-medium text-slate-500">
            {nationalAdmin ? 'India Coverage' : 'Territory Scope'}
          </p>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {nationalAdmin ? summaries.length : 1}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums truncate">
              {nationalAdmin
                ? `${totals.activeStates} with active teams`
                : `Locked to ${assignedState}`}
            </span>
          </div>
        </div>

        <div className="p-4 sm:px-5 space-y-1 border-b lg:border-b-0 lg:border-r border-slate-200">
          <p className="text-xs font-medium text-slate-500">Selected State Ledger</p>
          <div className="text-lg font-semibold text-teal-800 truncate">{activeState}</div>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {activeSummary?.totalAgents ?? 0} agents · {activeSummary?.coordinatorCount ?? 0} coordinators
          </p>
        </div>

        <div className="p-4 sm:px-5 space-y-1 border-r border-slate-200">
          <p className="text-xs font-medium text-slate-500">
            {nationalAdmin ? 'All-India Visible Roster' : `${assignedState} Roster`}
          </p>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {totals.totalAgents}
            </span>
            <span className="text-xs text-emerald-700 font-mono tabular-nums">
              {totals.presentToday} present ({cutoffDay}-Dec)
            </span>
          </div>
        </div>

        <div className="p-4 sm:px-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Pending Claims in Scope</p>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-amber-700 font-mono tabular-nums">
              {totals.pendingClaims}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {formatInr(totals.pendingAmount)}
            </span>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section
          aria-label="Interactive Map of India"
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2
                className="text-base font-semibold text-slate-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Interactive Map of India (All 36 States &amp; UTs)
              </h2>
              <p className="text-xs text-slate-500">
                {nationalAdmin
                  ? 'Select any Indian State or Union Territory to inspect its attendance roster, teams, and claims.'
                  : isStateLeadership(role)
                    ? `Your State Head access is scoped exclusively to ${assignedState}. Other states are locked.`
                    : `Your Coordinator access (${coordinatorName}) is scoped exclusively to ${assignedState}.`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-teal-700 border border-teal-900 inline-block" />
                Selected
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-teal-100 border border-teal-500 inline-block" />
                Active Roster
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-sm bg-slate-50 border border-slate-300 inline-block" />
                Empty State
              </span>
              {!nationalAdmin && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-slate-200 border border-slate-300 inline-block" />
                  Locked
                </span>
              )}
            </div>
          </div>

          <div className="relative bg-slate-50/70 border border-slate-200 rounded-xl p-3 sm:p-4 space-y-3">
            {inspectedSummary && (
              <div
                data-testid="map-inspector-card"
                className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                    <span className="text-sm font-semibold text-slate-900 truncate">
                      {inspectedSummary.stateName}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {inspectedSummary.code} · {inspectedSummary.regionType}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 font-mono tabular-nums">
                    {canAccessState(role, assignedState, inspectedSummary.stateName)
                      ? `${inspectedSummary.totalAgents} agents · ${inspectedSummary.activeAgents} active · ${inspectedSummary.presentToday} present · ${inspectedSummary.pendingClaims} pending claims`
                      : `Locked · Restricted to ${assignedState}`}
                  </p>
                </div>

                {canAccessState(role, assignedState, inspectedSummary.stateName) && (
                  <div className="flex items-center gap-2">
                    {isStateLeadership(role) && onAddAgentInState && (
                      <button
                        type="button"
                        onClick={() => onAddAgentInState(inspectedSummary.stateName)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Agent
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenStateLedger(inspectedSummary.stateName)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap"
                    >
                      Open Sheet
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}

            <svg
              viewBox={INDIA_MAP_VIEWBOX}
              className="w-full h-auto max-h-[470px] select-none"
              role="img"
              aria-label="Interactive map of Indian States and Union Territories"
              data-testid="india-map-svg"
            >
              <g>
                {INDIA_STATE_SHAPES.map((shape) => {
                  const summary = summaryMap.get(shape.name);
                  const allowed = canAccessState(role, assignedState, shape.name);
                  const isSelected = shape.name === activeState;
                  const isHovered = shape.name === hoveredState;
                  const hasAgents = (summary?.totalAgents ?? 0) > 0;

                  let fill = '#F8FAFC';
                  let stroke = '#94A3B8';
                  let strokeWidth = 0.9;

                  if (!allowed) {
                    fill = '#E2E8F0';
                    stroke = '#CBD5E1';
                    strokeWidth = 0.7;
                  } else if (isSelected) {
                    fill = '#0F766E';
                    stroke = '#042F2E';
                    strokeWidth = 1.6;
                  } else if (isHovered) {
                    fill = hasAgents ? '#5EEAD4' : '#CCFBF1';
                    stroke = '#0F766E';
                    strokeWidth = 1.4;
                  } else if (hasAgents) {
                    fill = (summary?.totalAgents ?? 0) >= 20 ? '#99F6E4' : '#CCFBF1';
                    stroke = '#0D9488';
                    strokeWidth = 1;
                  }

                  return (
                    <g key={shape.name}>
                      <path
                        d={shape.d}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={strokeWidth}
                        strokeLinejoin="round"
                        role="button"
                        tabIndex={allowed ? 0 : -1}
                        aria-disabled={!allowed}
                        aria-pressed={isSelected}
                        aria-label={`${shape.name} (${shape.regionType}): ${
                          allowed
                            ? `${summary?.totalAgents ?? 0} agents`
                            : 'Restricted outside your assigned state'
                        }`}
                        data-testid={`map-state-${shape.code}`}
                        data-state-name={shape.name}
                        onMouseEnter={() => setHoveredState(shape.name)}
                        onMouseLeave={() => setHoveredState(null)}
                        onFocus={() => setHoveredState(shape.name)}
                        onBlur={() => setHoveredState(null)}
                        onClick={() => handleStateActivate(shape.name)}
                        onKeyDown={(e) => {
                          if ((e.key === 'Enter' || e.key === ' ') && allowed) {
                            e.preventDefault();
                            handleStateActivate(shape.name);
                          }
                        }}
                        className={`transition-colors duration-150 outline-none ${
                          allowed ? 'cursor-pointer' : 'cursor-not-allowed opacity-65'
                        }`}
                      />

                      {shape.isSmallMarker && (
                        <g
                          onMouseEnter={() => setHoveredState(shape.name)}
                          onMouseLeave={() => setHoveredState(null)}
                          onClick={() => handleStateActivate(shape.name)}
                          className={allowed ? 'cursor-pointer' : 'cursor-not-allowed'}
                        >
                          <circle cx={shape.cx} cy={shape.cy} r={11} fill="transparent" />
                          <circle
                            cx={shape.cx}
                            cy={shape.cy}
                            r={4.2}
                            fill={
                              !allowed
                                ? '#CBD5E1'
                                : isSelected
                                  ? '#0F766E'
                                  : hasAgents
                                    ? '#14B8A6'
                                    : '#FFFFFF'
                            }
                            stroke={
                              !allowed
                                ? '#94A3B8'
                                : isSelected
                                  ? '#042F2E'
                                  : '#0F766E'
                            }
                            strokeWidth={1.2}
                          />
                        </g>
                      )}
                    </g>
                  );
                })}
              </g>

              <g className="pointer-events-none">
                {INDIA_STATE_SHAPES.filter((s) => !s.isSmallMarker).map((shape) => {
                  const summary = summaryMap.get(shape.name);
                  const allowed = canAccessState(role, assignedState, shape.name);
                  const isSelected = shape.name === activeState;
                  const count = summary?.totalAgents ?? 0;
                  return (
                    <g key={`label-${shape.code}`}>
                      <text
                        x={shape.cx}
                        y={shape.cy}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={count > 0 ? 10 : 8.5}
                        fontWeight={isSelected || count > 0 ? 700 : 500}
                        fontFamily="var(--font-mono), monospace"
                        fill={
                          !allowed
                            ? '#94A3B8'
                            : isSelected
                              ? '#FFFFFF'
                              : count > 0
                                ? '#134E4A'
                                : '#64748B'
                        }
                      >
                        {shape.code}
                      </text>
                      {count > 0 && allowed && (
                        <text
                          x={shape.cx}
                          y={shape.cy + 11}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize={8.5}
                          fontWeight={600}
                          fontFamily="var(--font-mono), monospace"
                          fill={isSelected ? '#CCFBF1' : '#0F766E'}
                        >
                          {count}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            </svg>
          </div>
        </section>

        <section
          aria-label="States and Union Territories directory"
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="p-4 border-b border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2
                className="text-base font-semibold text-slate-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                States &amp; Union Territories
              </h2>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {filteredDirectory.length} / {summaries.length}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  aria-label="Search Indian states and union territories"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search state or UT (e.g. Delhi, Kerala)..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <button
                type="button"
                onClick={() => setOnlyPopulated((v) => !v)}
                className={`px-2.5 py-1.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap ${
                  onlyPopulated
                    ? 'bg-teal-50 border-teal-300 text-teal-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                Active Only
              </button>
            </div>
          </div>

          <div className="max-h-[540px] overflow-y-auto divide-y divide-slate-200">
            {filteredDirectory.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No states or union territories match your search.
              </div>
            ) : (
              filteredDirectory.map((item) => {
                const allowed = canAccessState(role, assignedState, item.stateName);
                const isSelected = item.stateName === activeState;
                return (
                  <button
                    key={item.stateName}
                    type="button"
                    disabled={!allowed}
                    data-testid={`state-list-${item.code}`}
                    onMouseEnter={() => setHoveredState(item.stateName)}
                    onMouseLeave={() => setHoveredState(null)}
                    onClick={() => handleStateActivate(item.stateName)}
                    className={`w-full px-4 py-2.5 text-left flex items-center justify-between gap-3 transition-colors ${
                      !allowed
                        ? 'bg-slate-50/50 text-slate-400 cursor-not-allowed'
                        : isSelected
                          ? 'bg-teal-50/80 text-teal-950'
                          : 'hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-8 text-center py-0.5 text-[11px] font-mono font-semibold rounded border shrink-0 ${
                          isSelected
                            ? 'bg-teal-700 text-white border-teal-800'
                            : allowed && item.totalAgents > 0
                              ? 'bg-teal-50 text-teal-800 border-teal-200'
                              : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {item.code}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{item.stateName}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {item.regionType}
                          {item.coordinators.length > 0
                            ? ` · ${item.coordinators.slice(0, 2).join(', ')}${
                                item.coordinators.length > 2
                                  ? ` +${item.coordinators.length - 2}`
                                  : ''
                              }`
                            : ''}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      {!allowed ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                          <Lock className="w-3 h-3" />
                          Locked
                        </span>
                      ) : (
                        <>
                          <div className="text-xs font-mono font-semibold tabular-nums">
                            {item.totalAgents} agents
                          </div>
                          {item.pendingClaims > 0 && (
                            <div className="text-[11px] font-mono text-amber-700 tabular-nums">
                              {item.pendingClaims} claims
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
