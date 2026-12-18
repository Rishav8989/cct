'use client';

import React, { useMemo, useState } from 'react';
import { Lock, Plus, Search, ShieldCheck, ShieldPlus, Trash2 } from 'lucide-react';
import { emailToAssignmentId, isBootstrappedSuperUserEmail } from '@/lib/cctLogic';
import {
  ALL_INDIA_STATES,
  ALL_STATES_SCOPE,
  DEFAULT_STATE,
  hasNationalAccess,
  isNationalScope,
  isSuperUser,
  normalizeIndianState,
} from '@/lib/indiaStates';
import type { RoleAssignment, UserRole } from '@/lib/types';

interface RoleDirectoryViewProps {
  assignments: RoleAssignment[];
  currentRole: UserRole;
  currentEmail?: string;
  assignedState: string;
  activeState: string;
  coordinatorsByState: Record<string, string[]>;
  onSaveAssignment: (
    email: string,
    role: UserRole,
    state: string,
    coordinatorName: string,
    active: boolean,
    canAccessCapiSheet?: boolean,
    canEditPlanningSheet?: boolean,
  ) => Promise<void> | void;
  onRemoveAssignment: (assignmentId: string) => Promise<void> | void;
}

type PermissionFilter = 'all' | 'state_heads' | 'capi' | 'planning';

export function RoleDirectoryView({
  assignments,
  currentRole,
  currentEmail = '',
  assignedState,
  activeState,
  coordinatorsByState,
  onSaveAssignment,
  onRemoveAssignment,
}: RoleDirectoryViewProps) {
  const isSuper = isSuperUser(currentRole);
  const canBrowseAllStates = hasNationalAccess(currentRole, assignedState);
  const initialTargetState = canBrowseAllStates
    ? activeState || DEFAULT_STATE
    : assignedState || DEFAULT_STATE;

  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('coordinator');
  const [targetState, setTargetState] = useState<string>(initialTargetState);
  const [coordinatorName, setCoordinatorName] = useState(
    coordinatorsByState[initialTargetState]?.[0] || '',
  );
  const [canAccessCapiSheet, setCanAccessCapiSheet] = useState(false);
  const [canEditPlanningSheet, setCanEditPlanningSheet] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const [roleSearch, setRoleSearch] = useState('');
  const [permissionFilter, setPermissionFilter] = useState<PermissionFilter>('all');
  const [stateFilter, setStateFilter] = useState<string>(() => {
    if (!canBrowseAllStates) return assignedState;
    const hasActiveStateRows = assignments.some(
      (a) => normalizeIndianState(a.state) === normalizeIndianState(activeState),
    );
    return hasActiveStateRows ? normalizeIndianState(activeState) : 'ALL';
  });

  const effectiveRole: UserRole = isSuper ? role : 'coordinator';
  const effectiveTargetState =
    effectiveRole === 'super_admin'
      ? ALL_STATES_SCOPE
      : canBrowseAllStates
        ? targetState
        : assignedState;

  const coordinatorSuggestions = useMemo(() => {
    if (isNationalScope(effectiveTargetState)) {
      const set = new Set<string>();
      for (const arr of Object.values(coordinatorsByState)) {
        for (const name of arr) set.add(name);
      }
      return Array.from(set).sort();
    }
    return coordinatorsByState[effectiveTargetState] ?? [];
  }, [coordinatorsByState, effectiveTargetState]);

  const statesInDirectory = useMemo(() => {
    const set = new Set<string>();
    for (const item of assignments) {
      if (!isNationalScope(item.state)) {
        set.add(normalizeIndianState(item.state, DEFAULT_STATE));
      }
    }
    return Array.from(set).sort();
  }, [assignments]);

  const scopedByTerritory = useMemo(() => {
    if (!canBrowseAllStates) {
      return assignments.filter(
        (a) =>
          a.role !== 'super_admin' &&
          normalizeIndianState(a.state) === normalizeIndianState(assignedState),
      );
    }
    if (stateFilter === 'ALL') return assignments;
    return assignments.filter(
      (a) =>
        isNationalScope(a.state) ||
        normalizeIndianState(a.state) === normalizeIndianState(stateFilter),
    );
  }, [assignments, canBrowseAllStates, assignedState, stateFilter]);

  const summaryStats = useMemo(() => {
    const superUsers = scopedByTerritory.filter((a) => a.role === 'super_admin' && a.active);
    const stateHeads = scopedByTerritory.filter((a) => a.role === 'state_head');
    const activeStateHeads = stateHeads.filter((a) => a.active);
    const coordinators = scopedByTerritory.filter((a) => a.role === 'coordinator');
    const activeCoordinators = coordinators.filter((a) => a.active);
    const capiAuthorized = scopedByTerritory.filter((a) => {
      if (!a.active) return false;
      if (a.role === 'super_admin') return true;
      if (a.role === 'state_head') return a.canAccessCapiSheet !== false;
      return a.canAccessCapiSheet === true;
    });
    const planningEditors = scopedByTerritory.filter((a) => {
      if (!a.active) return false;
      if (a.role === 'super_admin') return true;
      if (a.role === 'state_head') return a.canEditPlanningSheet !== false;
      return a.canEditPlanningSheet === true;
    });

    return {
      totalAccounts: scopedByTerritory.length,
      superUserCount: superUsers.length,
      activeStateHeadCount: activeStateHeads.length,
      totalStateHeadCount: stateHeads.length,
      activeCoordinatorCount: activeCoordinators.length,
      totalCoordinatorCount: coordinators.length,
      capiAuthorizedCount: capiAuthorized.length,
      planningEditorCount: planningEditors.length,
    };
  }, [scopedByTerritory]);

  const visibleAssignments = useMemo(() => {
    const q = roleSearch.trim().toLowerCase();
    const roleRank = (r: UserRole) => (r === 'super_admin' ? 0 : r === 'state_head' ? 1 : 2);
    return scopedByTerritory
      .filter((a) => {
        if (permissionFilter === 'state_heads') {
          if (a.role !== 'state_head' && a.role !== 'super_admin') return false;
        } else if (permissionFilter === 'capi') {
          const hasCapi =
            a.role === 'super_admin' ||
            (a.role === 'state_head'
              ? a.canAccessCapiSheet !== false
              : a.canAccessCapiSheet === true);
          if (!hasCapi) return false;
        } else if (permissionFilter === 'planning') {
          const hasPlan =
            a.role === 'super_admin' ||
            (a.role === 'state_head'
              ? a.canEditPlanningSheet !== false
              : a.canEditPlanningSheet === true);
          if (!hasPlan) return false;
        }
        if (!q) return true;
        return (
          a.email.toLowerCase().includes(q) ||
          a.state.toLowerCase().includes(q) ||
          a.coordinatorName.toLowerCase().includes(q) ||
          a.role.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const rankDiff = roleRank(a.role) - roleRank(b.role);
        if (rankDiff !== 0) return rankDiff;
        return a.email.localeCompare(b.email);
      });
  }, [scopedByTerritory, permissionFilter, roleSearch]);

  const handleRoleSelectChange = (nextRole: UserRole) => {
    setRole(nextRole);
    setError(null);
    if (nextRole === 'super_admin') {
      setTargetState(ALL_STATES_SCOPE);
      setCanAccessCapiSheet(true);
      setCanEditPlanningSheet(true);
    } else if (nextRole === 'state_head') {
      if (isNationalScope(targetState) && activeState) {
        setTargetState(activeState);
      }
      setCanAccessCapiSheet(true);
      setCanEditPlanningSheet(true);
    } else {
      if (isNationalScope(targetState)) {
        setTargetState(activeState || DEFAULT_STATE);
      }
      setCanAccessCapiSheet(false);
      setCanEditPlanningSheet(false);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (effectiveRole === 'coordinator' && !coordinatorName.trim()) {
      setError('Specify the Coordinator Name this account manages.');
      return;
    }
    if (effectiveRole === 'coordinator' && isNationalScope(effectiveTargetState)) {
      setError('Coordinators must be assigned to a specific State or Union Territory.');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      const resolvedState =
        effectiveRole === 'super_admin'
          ? ALL_STATES_SCOPE
          : effectiveRole === 'coordinator' && isNationalScope(effectiveTargetState)
            ? DEFAULT_STATE
            : effectiveTargetState;
      const resolvedName =
        effectiveRole === 'super_admin'
          ? 'Super User'
          : effectiveRole === 'state_head'
            ? isNationalScope(resolvedState)
              ? 'National State Head'
              : `${resolvedState} State Head`
            : coordinatorName.trim();

      await onSaveAssignment(
        cleanEmail,
        effectiveRole,
        resolvedState,
        resolvedName,
        true,
        effectiveRole === 'super_admin' ? true : canAccessCapiSheet,
        effectiveRole === 'super_admin' ? true : canEditPlanningSheet,
      );
      setEmail('');
      if (effectiveRole === 'coordinator') {
        setCanAccessCapiSheet(false);
        setCanEditPlanningSheet(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save role assignment.');
    } finally {
      setSaving(false);
    }
  };

  const scopeLabel = canBrowseAllStates
    ? stateFilter === 'ALL'
      ? 'All States & UTs'
      : stateFilter
    : assignedState;

  const filterTabs = isSuper
    ? ([
        { id: 'all', label: 'All Accounts' },
        { id: 'state_heads', label: 'State Heads & Super' },
        { id: 'capi', label: 'CAPI Sheet Authorized' },
        { id: 'planning', label: 'Planning Editors' },
      ] as const)
    : ([
        { id: 'all', label: 'All Accounts' },
        { id: 'capi', label: 'CAPI Sheet Authorized' },
        { id: 'planning', label: 'Planning Editors' },
      ] as const);

  return (
    <section className="space-y-5">
      {/* Centralized Access Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 space-y-1 border-b border-r lg:border-b-0 border-slate-200">
          <p className="text-xs font-medium text-slate-500">Managed Accounts</p>
          <p
            data-testid="access-kpi-total"
            className="text-2xl font-semibold text-slate-900 font-mono tabular-nums"
          >
            {summaryStats.totalAccounts}
          </p>
          <p className="text-[11px] text-slate-500 truncate">
            {summaryStats.superUserCount > 0 ? `${summaryStats.superUserCount} Super · ` : ''}
            {scopeLabel}
          </p>
        </div>

        <div className="p-4 space-y-1 border-b lg:border-b-0 lg:border-r border-slate-200">
          <p className="text-xs font-medium text-slate-500">
            {isSuper ? 'State Heads' : 'Active Coordinators'}
          </p>
          <p
            data-testid="access-kpi-coordinators"
            className="text-2xl font-semibold text-slate-900 font-mono tabular-nums"
          >
            {isSuper ? summaryStats.activeStateHeadCount : summaryStats.activeCoordinatorCount}
          </p>
          <p className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
            {isSuper
              ? `of ${summaryStats.totalStateHeadCount} State Heads · ${summaryStats.activeCoordinatorCount} Coords`
              : `of ${summaryStats.totalCoordinatorCount} assigned coordinators`}
          </p>
        </div>

        <div className="p-4 space-y-1 border-r border-slate-200">
          <p className="text-xs font-medium text-slate-500">CAPI Input Sheet</p>
          <p
            data-testid="access-kpi-capi"
            className="text-2xl font-semibold text-teal-800 font-mono tabular-nums"
          >
            {summaryStats.capiAuthorizedCount}
          </p>
          <p className="text-[11px] text-slate-500 truncate">
            Authorized accounts · Super User always
          </p>
        </div>

        <div className="p-4 space-y-1">
          <p className="text-xs font-medium text-slate-500">Planning Sheet Editors</p>
          <p
            data-testid="access-kpi-planning"
            className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums"
          >
            {summaryStats.planningEditorCount}
          </p>
          <p className="text-[11px] text-slate-500 truncate">
            Edit access · others remain View Only
          </p>
        </div>
      </div>

      {/* Full-Width Centralized Permissions Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                {isSuper ? (
                  <ShieldPlus className="w-4 h-4 text-teal-700 shrink-0" />
                ) : (
                  <ShieldCheck className="w-4 h-4 text-teal-700 shrink-0" />
                )}
                <h2
                  className="text-base font-semibold text-slate-900"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Centralized Access Control Directory
                </h2>
              </div>
              <p className="text-xs text-slate-500">
                {isSuper
                  ? 'Super User control panel: add, suspend, or grant/revoke CAPI Input Sheet and Planning Sheet permissions for both State Heads and Coordinators across all 36 States & UTs.'
                  : `State Head access panel: manage Coordinator roles and sheet permissions in ${assignedState}. State Head permissions are governed exclusively by Super Users.`}
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
              {visibleAssignments.length} Accounts
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div
              role="tablist"
              aria-label="Filter by permission grant"
              className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
            >
              {filterTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={permissionFilter === tab.id}
                  onClick={() => setPermissionFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    permissionFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canBrowseAllStates && (
                <div>
                  <label htmlFor="access-state-filter" className="sr-only">
                    Filter accounts by state
                  </label>
                  <select
                    id="access-state-filter"
                    aria-label="Filter accounts by state"
                    value={stateFilter}
                    onChange={(e) => setStateFilter(e.target.value)}
                    className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    <option value="ALL">All States ({assignments.length})</option>
                    {statesInDirectory.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  aria-label="Filter role assignments"
                  value={roleSearch}
                  onChange={(e) => setRoleSearch(e.target.value)}
                  placeholder="Search email, state, or name..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600 w-52 sm:w-64"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 sticky top-0 z-10">
                <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Account</th>
                <th className="px-4 py-2.5 font-semibold whitespace-nowrap">State</th>
                <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Scope / Team</th>
                <th className="px-4 py-2.5 font-semibold whitespace-nowrap">CAPI Input Sheet</th>
                <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Planning Sheet</th>
                <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Status</th>
                <th className="px-4 py-2.5 font-semibold text-right whitespace-nowrap">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleAssignments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    No role assignments match the current filter.
                  </td>
                </tr>
              ) : (
                visibleAssignments.map((item) => {
                  const rowId = item.id || emailToAssignmentId(item.email);
                  const isBootstrappedSuper =
                    item.role === 'super_admin' && isBootstrappedSuperUserEmail(item.email);
                  const isSelf =
                    currentEmail.trim().length > 0 &&
                    item.email.trim().toLowerCase() === currentEmail.trim().toLowerCase();

                  const canModifyRow =
                    item.role === 'super_admin'
                      ? isSuper && !isBootstrappedSuper && !isSelf
                      : item.role === 'state_head'
                        ? isSuper
                        : isSuper ||
                          canBrowseAllStates ||
                          normalizeIndianState(item.state) === normalizeIndianState(assignedState);

                  const hasCapi =
                    item.role === 'super_admin'
                      ? true
                      : item.role === 'state_head'
                        ? item.canAccessCapiSheet !== false
                        : item.canAccessCapiSheet === true;

                  const hasPlanningEdit =
                    item.role === 'super_admin'
                      ? true
                      : item.role === 'state_head'
                        ? item.canEditPlanningSheet !== false
                        : item.canEditPlanningSheet === true;

                  const roleLabel =
                    item.role === 'super_admin'
                      ? 'Super User'
                      : item.role === 'state_head'
                        ? isNationalScope(item.state)
                          ? 'National State Head'
                          : 'State Head'
                        : 'Coordinator';

                  return (
                    <tr
                      key={rowId}
                      data-testid={`access-row-${rowId}`}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="px-4 py-2.5">
                        <div className="font-mono text-slate-900 leading-snug">{item.email}</div>
                        <div
                          className={`text-[11px] font-medium ${
                            item.role === 'super_admin'
                              ? 'text-teal-800'
                              : item.role === 'state_head'
                                ? 'text-slate-700'
                                : 'text-slate-500'
                          }`}
                        >
                          {roleLabel}
                          {isBootstrappedSuper ? ' · Root' : ''}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">
                        {isNationalScope(item.state) ? 'All India' : item.state}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">
                        {item.role === 'super_admin'
                          ? 'All 36 States & State Heads'
                          : item.role === 'state_head'
                            ? isNationalScope(item.state)
                              ? 'All 36 States & UTs'
                              : `All ${item.state} Teams`
                            : item.coordinatorName}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {item.role === 'super_admin' ? (
                          <span className="text-xs font-medium text-teal-800">Always</span>
                        ) : canModifyRow ? (
                          <button
                            type="button"
                            aria-label={
                              hasCapi
                                ? `Revoke CAPI Input Sheet access for ${item.email}`
                                : `Grant CAPI Input Sheet access to ${item.email}`
                            }
                            onClick={() =>
                              onSaveAssignment(
                                item.email,
                                item.role,
                                item.state,
                                item.coordinatorName,
                                item.active,
                                !hasCapi,
                                hasPlanningEdit,
                              )
                            }
                            className={`text-xs font-semibold transition-colors underline-offset-2 hover:underline ${
                              hasCapi
                                ? 'text-teal-800 hover:text-teal-950'
                                : 'text-slate-400 hover:text-slate-700'
                            }`}
                          >
                            {hasCapi ? 'View & Edit' : 'No Access'}
                          </button>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-medium ${
                              hasCapi ? 'text-teal-800' : 'text-slate-400'
                            }`}
                          >
                            <Lock className="w-3 h-3 text-slate-400" />
                            {hasCapi ? 'View & Edit' : 'Revoked'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {item.role === 'super_admin' ? (
                          <span className="text-xs font-medium text-emerald-700">Always</span>
                        ) : canModifyRow ? (
                          <button
                            type="button"
                            aria-label={
                              hasPlanningEdit
                                ? `Revoke Planning Sheet edit access for ${item.email}`
                                : `Grant Planning Sheet edit access to ${item.email}`
                            }
                            onClick={() =>
                              onSaveAssignment(
                                item.email,
                                item.role,
                                item.state,
                                item.coordinatorName,
                                item.active,
                                hasCapi,
                                !hasPlanningEdit,
                              )
                            }
                            className={`text-xs font-semibold transition-colors underline-offset-2 hover:underline ${
                              hasPlanningEdit
                                ? 'text-emerald-700 hover:text-emerald-900'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            {hasPlanningEdit ? 'Edit Access' : 'View Only'}
                          </button>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-medium ${
                              hasPlanningEdit ? 'text-emerald-700' : 'text-slate-500'
                            }`}
                          >
                            <Lock className="w-3 h-3 text-slate-400" />
                            {hasPlanningEdit ? 'Edit Access' : 'View Only'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {canModifyRow ? (
                          <button
                            type="button"
                            aria-label={
                              item.active
                                ? `Suspend ${item.email}`
                                : `Activate ${item.email}`
                            }
                            onClick={() =>
                              onSaveAssignment(
                                item.email,
                                item.role,
                                item.state,
                                item.coordinatorName,
                                !item.active,
                                hasCapi,
                                hasPlanningEdit,
                              )
                            }
                            className={`text-xs font-medium underline-offset-2 hover:underline ${
                              item.active ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            {item.active ? 'Active' : 'Suspended'}
                          </button>
                        ) : (
                          <span
                            className={`text-xs font-medium ${
                              item.active ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            {item.active ? 'Active' : 'Suspended'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        {canModifyRow ? (
                          pendingDeleteId === rowId ? (
                            <span className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setPendingDeleteId(null);
                                  void onRemoveAssignment(item.id);
                                }}
                                className="px-2 py-0.5 text-[11px] font-semibold text-white bg-red-600 rounded hover:bg-red-700"
                              >
                                Remove
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingDeleteId(null)}
                                className="px-1.5 py-0.5 text-[11px] text-slate-600 hover:text-slate-900"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              aria-label={`Remove role for ${item.email}`}
                              onClick={() => setPendingDeleteId(rowId)}
                              className="p-1.5 text-slate-400 hover:text-red-700 rounded transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            {item.role === 'super_admin' ? 'Protected' : 'Super Only'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Update Account & Sheet Permissions Form */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div>
          <h2
            className="text-base font-semibold text-slate-900"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Assign User Role &amp; Sheet Permissions
          </h2>
          <p className="text-xs text-slate-500">
            {isSuper
              ? 'Bind a Google account email to a Super User, State Head, or Coordinator role and configure CAPI & Planning sheet permissions.'
              : `Assign Coordinators and sheet edit permissions exclusively within ${assignedState}.`}
          </p>
        </div>

        <form onSubmit={handleAdd} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label
                htmlFor="role-email-input"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                User Email *
              </label>
              <input
                id="role-email-input"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError(null);
                }}
                placeholder={isSuper ? 'statehead@company.com' : 'coordinator@company.com'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="role-type-select"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Assigned Role
              </label>
              <select
                id="role-type-select"
                value={effectiveRole}
                disabled={!isSuper}
                onChange={(e) => handleRoleSelectChange(e.target.value as UserRole)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600 disabled:bg-slate-100"
              >
                <option value="coordinator">Coordinator (State &amp; Team)</option>
                {isSuper && <option value="state_head">State Head (State / National)</option>}
                {isSuper && <option value="super_admin">Super User (All-India Admin)</option>}
              </select>
            </div>

            <div>
              <label
                htmlFor="role-state-select"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Assigned State Scope *
              </label>
              <select
                id="role-state-select"
                value={effectiveTargetState}
                disabled={!canBrowseAllStates || effectiveRole === 'super_admin'}
                onChange={(e) => {
                  const nextState = e.target.value;
                  setTargetState(nextState);
                  const stateCoords = coordinatorsByState[nextState] ?? [];
                  setCoordinatorName(stateCoords[0] || '');
                  setError(null);
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600 disabled:bg-slate-100"
              >
                {effectiveRole === 'super_admin' && (
                  <option value={ALL_STATES_SCOPE}>ALL (Super User · All 36 States/UTs)</option>
                )}
                {isSuper && effectiveRole === 'state_head' && (
                  <option value={ALL_STATES_SCOPE}>ALL (National State Head · All 36 States/UTs)</option>
                )}
                {ALL_INDIA_STATES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            {effectiveRole === 'coordinator' ? (
              <div>
                <label
                  htmlFor="role-coordinator-input"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Reporting Coordinator Name *
                </label>
                <input
                  id="role-coordinator-input"
                  type="text"
                  list="role-coordinator-options"
                  value={coordinatorName}
                  onChange={(e) => {
                    setCoordinatorName(e.target.value);
                    setError(null);
                  }}
                  placeholder="e.g. Sony Amar or Rishav"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                <datalist id="role-coordinator-options">
                  {coordinatorSuggestions.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </div>
            ) : (
              <div className="flex items-end">
                <p className="text-xs text-slate-500 pb-2">
                  {effectiveRole === 'super_admin'
                    ? 'Super Users automatically hold unrestricted access across all 36 states and manage State Heads.'
                    : 'Choose CAPI Input Sheet and Planning Sheet edit permissions for this State Head below.'}
                </p>
              </div>
            )}
          </div>

          {effectiveRole !== 'super_admin' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label
                htmlFor="role-capi-access-checkbox"
                className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
              >
                <input
                  id="role-capi-access-checkbox"
                  type="checkbox"
                  checked={canAccessCapiSheet}
                  onChange={(e) => setCanAccessCapiSheet(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                <span className="text-xs text-slate-700 leading-snug">
                  <span className="font-medium text-slate-900 block">
                    CAPI Input Sheet Access (View &amp; Edit)
                  </span>
                  Allow this {effectiveRole === 'state_head' ? 'State Head' : 'coordinator'} to access, edit, and import multi-tab AC caste sheets in{' '}
                  {isNationalScope(effectiveTargetState) ? 'All States' : effectiveTargetState}.
                </span>
              </label>

              <label
                htmlFor="role-planning-edit-checkbox"
                className="flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
              >
                <input
                  id="role-planning-edit-checkbox"
                  type="checkbox"
                  checked={canEditPlanningSheet}
                  onChange={(e) => setCanEditPlanningSheet(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                />
                <span className="text-xs text-slate-700 leading-snug">
                  <span className="font-medium text-slate-900 block">
                    Planning Sheet Edit Access
                  </span>
                  Allow this {effectiveRole === 'state_head' ? 'State Head' : 'coordinator'} to edit rows and import workbook tabs in the Planning Sheet. Unchecked accounts remain View Only.
                </span>
              </label>
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs text-red-700 font-medium">
              {error}
            </p>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              {saving ? 'Saving Assignment...' : 'Save Role & Permissions'}
            </button>
          </div>
        </form>
      </div>

      {/* 3-Tier Role Permission Matrix */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3
            className="text-sm font-semibold text-slate-900"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            3-Tier Role Hierarchy &amp; Permission Matrix
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-2.5 font-semibold">Capability</th>
                <th className="px-4 py-2.5 font-semibold">Coordinator</th>
                <th className="px-4 py-2.5 font-semibold">State Head</th>
                <th className="px-4 py-2.5 font-semibold">Super User</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-slate-700">
              <tr>
                <td className="px-4 py-2.5 font-medium">India Map &amp; State Access</td>
                <td className="px-4 py-2.5">Assigned state only</td>
                <td className="px-4 py-2.5">Assigned state (or All if National)</td>
                <td className="px-4 py-2.5 text-teal-800 font-semibold">All 36 States &amp; UTs</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-medium">Attendance, Roster &amp; Expense Claims</td>
                <td className="px-4 py-2.5">Own team attendance &amp; claim submission</td>
                <td className="px-4 py-2.5">Full state roster edit &amp; approvals</td>
                <td className="px-4 py-2.5 text-teal-800 font-semibold">Full national control</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-medium">CAPI Input Sheet &amp; Extra Tabs</td>
                <td className="px-4 py-2.5">Selected coordinators only (View &amp; Edit)</td>
                <td className="px-4 py-2.5">Enabled by default (revocable by Super User)</td>
                <td className="px-4 py-2.5 text-teal-800 font-semibold">Always Full Access</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-medium">Planning Sheet &amp; Extra Tabs</td>
                <td className="px-4 py-2.5">View Only (Edit for selected coordinators)</td>
                <td className="px-4 py-2.5">Edit by default (revocable to View Only by Super User)</td>
                <td className="px-4 py-2.5 text-teal-800 font-semibold">Always Full Edit</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-medium">Manage Coordinator Permissions</td>
                <td className="px-4 py-2.5 text-slate-400">Hidden / Restricted</td>
                <td className="px-4 py-2.5 text-emerald-700 font-medium">
                  Within assigned state
                </td>
                <td className="px-4 py-2.5 text-teal-800 font-semibold">All 36 States &amp; UTs</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-medium">Add / Edit / Revoke State Heads</td>
                <td className="px-4 py-2.5 text-slate-400">Restricted</td>
                <td className="px-4 py-2.5 text-slate-400">Read-only (Locked)</td>
                <td className="px-4 py-2.5 text-teal-800 font-semibold">Exclusive Super User Control</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
