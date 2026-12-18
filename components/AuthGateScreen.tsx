'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  KeyRound,
  Lock,
  LogOut,
  MapPin,
  ShieldCheck,
  ShieldPlus,
  Users,
} from 'lucide-react';
import {
  ALL_INDIA_STATES,
  ALL_STATES_SCOPE,
  DEFAULT_STATE,
  INDIA_MAP_VIEWBOX,
  INDIA_STATE_SHAPES,
} from '@/lib/indiaStates';
import type { RoleAssignment, StateSummary, UserProfile, UserRole } from '@/lib/types';
import { DOC_CHAPTERS, DocumentationView } from './DocumentationView';

interface AuthGateScreenProps {
  stateSummaries: StateSummary[];
  roleAssignments: RoleAssignment[];
  coordinatorsByState: Record<string, string[]>;
  totalAgentCount: number;
  authLoading: boolean;
  authError: string | null;
  cloudUser?: UserProfile | null;
  initialSection?: 'map' | 'docs';
  onGoogleSignIn: () => Promise<void>;
  onResumeCloud?: (initialState?: string) => void;
  onCloudSignOut?: () => Promise<void>;
  onEnterSandbox: (
    role: UserRole,
    coordinatorName: string,
    assignedState: string,
    initialViewState?: string,
  ) => void;
}

export function AuthGateScreen({
  stateSummaries,
  roleAssignments,
  coordinatorsByState,
  totalAgentCount,
  authLoading,
  authError,
  cloudUser = null,
  initialSection = 'map',
  onGoogleSignIn,
  onResumeCloud,
  onCloudSignOut,
  onEnterSandbox,
}: AuthGateScreenProps) {
  const [mainSection, setMainSection] = useState<'map' | 'docs'>(initialSection);
  const [selectedDocChapter, setSelectedDocChapter] = useState<string | null>(null);
  const [selectedState, setSelectedState] = useState<string>(DEFAULT_STATE);
  const [hoveredState, setHoveredState] = useState<string | null>(null);
  const [selectedRole, setSelectedRole] = useState<UserRole>('coordinator');

  const superUserAccounts = useMemo(
    () => roleAssignments.filter((r) => r.role === 'super_admin' && r.active),
    [roleAssignments],
  );
  const [selectedSuperEmail, setSelectedSuperEmail] = useState<string>(
    'rishavpapaji@gmail.com',
  );
  const effectiveSuperEmail = superUserAccounts.some(
    (s) => s.email.toLowerCase() === selectedSuperEmail.toLowerCase(),
  )
    ? selectedSuperEmail
    : superUserAccounts[0]?.email || 'rishavpapaji@gmail.com';

  const summaryMap = useMemo(() => {
    const map = new Map<string, StateSummary>();
    for (const item of stateSummaries) {
      map.set(item.stateName, item);
    }
    return map;
  }, [stateSummaries]);

  const coordinatorsForSelectedState = useMemo(
    () => coordinatorsByState[selectedState] ?? [],
    [coordinatorsByState, selectedState],
  );

  const [selectedCoordinator, setSelectedCoordinator] = useState<string>(
    coordinatorsByState[DEFAULT_STATE]?.[0] || 'Sony Amar',
  );

  const effectiveCoordinator = coordinatorsForSelectedState.includes(selectedCoordinator)
    ? selectedCoordinator
    : coordinatorsForSelectedState[0] || '';

  const activeSummary = summaryMap.get(selectedState);
  const previewedSummary = summaryMap.get(hoveredState || selectedState);

  const matchedPermission = useMemo(() => {
    if (selectedRole === 'super_admin') {
      return (
        superUserAccounts.find(
          (r) => r.email.toLowerCase() === effectiveSuperEmail.toLowerCase(),
        ) ?? superUserAccounts[0]
      );
    }
    if (selectedRole === 'state_head') {
      return roleAssignments.find(
        (r) => r.role === 'state_head' && r.state === selectedState && r.active,
      );
    }
    return roleAssignments.find(
      (r) =>
        r.role === 'coordinator' &&
        r.state === selectedState &&
        r.coordinatorName.toLowerCase() === effectiveCoordinator.toLowerCase() &&
        r.active,
    );
  }, [roleAssignments, superUserAccounts, effectiveSuperEmail, selectedRole, selectedState, effectiveCoordinator]);

  const handleStatePick = (stateName: string) => {
    setSelectedState(stateName);
    const nextCoords = coordinatorsByState[stateName] ?? [];
    setSelectedCoordinator(nextCoords[0] || '');
  };

  const openDocumentation = (chapterId: string | null = null) => {
    setSelectedDocChapter(chapterId);
    setMainSection('docs');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const returnToMapMain = () => {
    setMainSection('map');
    setSelectedDocChapter(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="w-full border-b border-slate-200 bg-white sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4 sm:gap-8">
          <button
            type="button"
            onClick={returnToMapMain}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            CCT India Operations
          </button>

          <nav
            aria-label="Main page navigation"
            className="flex items-center gap-4 sm:gap-6 text-xs sm:text-sm font-medium"
          >
            <button
              type="button"
              data-testid="main-nav-map"
              onClick={returnToMapMain}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                mainSection === 'map'
                  ? 'text-teal-800 border-teal-700'
                  : 'text-slate-600 border-transparent hover:text-slate-900'
              }`}
            >
              India Map
            </button>
            <button
              type="button"
              data-testid="main-nav-docs"
              onClick={() => openDocumentation(null)}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                mainSection === 'docs'
                  ? 'text-teal-800 border-teal-700'
                  : 'text-slate-600 border-transparent hover:text-slate-900'
              }`}
            >
              Documentation
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {cloudUser && onResumeCloud ? (
              <button
                type="button"
                data-testid="resume-cloud-btn"
                onClick={() => onResumeCloud(selectedState)}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
              >
                Resume Workspace
              </button>
            ) : (
              <button
                type="button"
                onClick={onGoogleSignIn}
                disabled={authLoading}
                className="px-3.5 py-2 text-xs font-semibold text-slate-900 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {authLoading ? 'Signing in...' : 'Google Cloud Login'}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {mainSection === 'docs' ? (
          <DocumentationView
            role="super_admin"
            activeState={selectedState}
            canAccessCapi={true}
            canEditPlanning={true}
            context="main"
            initialChapterId={selectedDocChapter}
            onNavigateTab={() => returnToMapMain()}
            onBackToMain={returnToMapMain}
          />
        ) : (
          <>
            {cloudUser && onResumeCloud && (
              <div className="bg-teal-50/70 border border-teal-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5">
                  <div className="font-semibold text-teal-950">
                    Signed in to Cloud Workspace as {cloudUser.email}
                  </div>
                  <div className="text-teal-800">
                    Select any unlocked state on the map below or click Resume Workspace to continue.
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onResumeCloud(selectedState)}
                    className="px-3 py-1.5 font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap"
                  >
                    Resume Workspace
                  </button>
                  {onCloudSignOut && (
                    <button
                      type="button"
                      data-testid="main-signout-btn"
                      onClick={() => void onCloudSignOut()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Sign Out
                    </button>
                  )}
                </div>
              </div>
            )}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <section
                aria-label="Select state on India map to sign in"
                className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3"
              >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1
                  className="text-lg sm:text-xl font-bold tracking-tight text-slate-900"
                  style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
                >
                  Select Your State or Union Territory
                </h1>
                <p className="text-xs text-slate-500">
                  Click any region on the India map to sign in exclusively to that state&apos;s teams and claims.
                </p>
              </div>

              <div className="w-full sm:w-56">
                <label htmlFor="login-state-select" className="sr-only">
                  Jump to State or Union Territory
                </label>
                <select
                  id="login-state-select"
                  aria-label="Select State or Union Territory"
                  value={selectedState}
                  onChange={(e) => handleStatePick(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  {ALL_INDIA_STATES.map((st) => {
                    const count = summaryMap.get(st)?.totalAgents ?? 0;
                    return (
                      <option key={st} value={st}>
                        {st} ({count})
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-3 space-y-2">
              {previewedSummary && (
                <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <MapPin className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                    <span className="font-semibold text-slate-900 truncate">
                      {previewedSummary.stateName}
                    </span>
                    <span className="text-slate-500 font-mono">
                      {previewedSummary.code} · {previewedSummary.regionType}
                    </span>
                  </div>
                  <div className="font-mono tabular-nums text-slate-600">
                    {previewedSummary.totalAgents} agents · {previewedSummary.coordinators.length} coordinators
                  </div>
                </div>
              )}

              <svg
                viewBox={INDIA_MAP_VIEWBOX}
                className="w-full h-auto max-h-[500px] select-none"
                role="img"
                aria-label="Interactive login map of all 36 Indian States and Union Territories"
                data-testid="login-india-map-svg"
              >
                <g>
                  {INDIA_STATE_SHAPES.map((shape) => {
                    const summary = summaryMap.get(shape.name);
                    const isSelected = shape.name === selectedState;
                    const isHovered = shape.name === hoveredState;

                    let fill = '#CCFBF1';
                    let stroke = '#0D9488';
                    let strokeWidth = 0.95;

                    if (isSelected) {
                      fill = '#0F766E';
                      stroke = '#042F2E';
                      strokeWidth = 1.6;
                    } else if (isHovered) {
                      fill = '#5EEAD4';
                      stroke = '#0F766E';
                      strokeWidth = 1.4;
                    } else if ((summary?.totalAgents ?? 0) >= 20) {
                      fill = '#99F6E4';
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
                          tabIndex={0}
                          aria-pressed={isSelected}
                          aria-label={`Select ${shape.name} (${shape.regionType}): ${summary?.totalAgents ?? 0} agents`}
                          data-testid={`login-map-state-${shape.code}`}
                          data-state-name={shape.name}
                          onMouseEnter={() => setHoveredState(shape.name)}
                          onMouseLeave={() => setHoveredState(null)}
                          onFocus={() => setHoveredState(shape.name)}
                          onBlur={() => setHoveredState(null)}
                          onClick={() => handleStatePick(shape.name)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleStatePick(shape.name);
                            }
                          }}
                          className="cursor-pointer transition-colors duration-150 outline-none"
                        />

                        {shape.isSmallMarker && (
                          <g
                            onMouseEnter={() => setHoveredState(shape.name)}
                            onMouseLeave={() => setHoveredState(null)}
                            onClick={() => handleStatePick(shape.name)}
                            className="cursor-pointer"
                          >
                            <circle cx={shape.cx} cy={shape.cy} r={11} fill="transparent" />
                            <circle
                              cx={shape.cx}
                              cy={shape.cy}
                              r={4.2}
                              fill={isSelected ? '#0F766E' : '#14B8A6'}
                              stroke={isSelected ? '#042F2E' : '#0F766E'}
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
                    const isSelected = shape.name === selectedState;
                    const count = summary?.totalAgents ?? 0;
                    return (
                      <g key={`login-label-${shape.code}`}>
                        <text
                          x={shape.cx}
                          y={shape.cy}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize={9.5}
                          fontWeight={700}
                          fontFamily="var(--font-mono), monospace"
                          fill={isSelected ? '#FFFFFF' : '#134E4A'}
                        >
                          {shape.code}
                        </text>
                        <text
                          x={shape.cx}
                          y={shape.cy + 10.5}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize={8}
                          fontWeight={600}
                          fontFamily="var(--font-mono), monospace"
                          fill={isSelected ? '#CCFBF1' : '#0F766E'}
                        >
                          {count}
                        </text>
                      </g>
                    );
                  })}
                </g>
              </svg>
            </div>
          </section>

          <section
            aria-label="State-locked role sign in"
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
          >
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-teal-700">
                {selectedRole === 'super_admin'
                  ? 'All-India Super User Access'
                  : 'State-Locked Role Entry'}
              </p>
              <h2
                className="text-xl sm:text-2xl font-bold text-slate-900 truncate"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {selectedRole === 'super_admin'
                  ? 'Enter All India Console'
                  : `Enter ${selectedState}`}
              </h2>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {selectedRole === 'super_admin'
                  ? `ALL · 36 States & UTs · ${totalAgentCount} mapped agents · Governs State Heads & Coordinators`
                  : `${activeSummary?.code ?? 'IN'} · ${activeSummary?.regionType ?? 'State'} · ${
                      activeSummary?.totalAgents ?? 0
                    } agents · ${activeSummary?.presentToday ?? 0} present · ${
                      activeSummary?.pendingClaims ?? 0
                    } pending claims`}
              </p>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-start gap-2.5 text-xs text-slate-700">
              {selectedRole === 'super_admin' ? (
                <>
                  <ShieldPlus className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>Super User</strong> sits above State Heads with full All-India access
                    and exclusive control to add, edit, or revoke State Head permissions.
                  </span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                  <span>
                    Signing in here restricts your session strictly to <strong>{selectedState}</strong>.
                    All other 35 states and territories stay locked.
                  </span>
                </>
              )}
            </div>

            <div className="space-y-4">
              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1.5">
                  Select Your Role
                </span>
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setSelectedRole('coordinator')}
                    className={`flex items-center justify-center gap-1 px-2 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      selectedRole === 'coordinator'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5 shrink-0" />
                    Coordinator
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedRole('state_head')}
                    className={`flex items-center justify-center gap-1 px-2 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      selectedRole === 'state_head'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    State Head
                  </button>
                  <button
                    type="button"
                    data-testid="login-role-super-admin"
                    onClick={() => setSelectedRole('super_admin')}
                    className={`flex items-center justify-center gap-1 px-2 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      selectedRole === 'super_admin'
                        ? 'bg-white text-teal-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ShieldPlus className="w-3.5 h-3.5 shrink-0" />
                    Super User
                  </button>
                </div>
              </div>

              {selectedRole === 'coordinator' ? (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-coordinator-select"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Assigned Coordinator ({selectedState})
                    </label>
                    <select
                      id="login-coordinator-select"
                      value={effectiveCoordinator}
                      onChange={(e) => setSelectedCoordinator(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    >
                      {coordinatorsForSelectedState.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 space-y-0.5">
                    <div className="font-medium text-slate-800">
                      Mapped Permission: {matchedPermission?.email ?? 'Assigned Coordinator'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Can mark daily attendance and submit travel reimbursements &amp; allowances only for {effectiveCoordinator} in {selectedState}.
                    </div>
                  </div>
                </div>
              ) : selectedRole === 'state_head' ? (
                <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 space-y-1">
                  <div className="font-medium text-slate-800">
                    State Head Credential: {matchedPermission?.email ?? `statehead.${activeSummary?.code.toLowerCase() ?? 'in'}@cct.org`}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Full control over agents, attendance, reimbursements, allowances, and coordinator permissions strictly within {selectedState}.
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {superUserAccounts.length > 0 && (
                    <div className="space-y-1.5">
                      <label
                        htmlFor="login-super-select"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Super User Account (All India)
                      </label>
                      <select
                        id="login-super-select"
                        value={effectiveSuperEmail}
                        onChange={(e) => setSelectedSuperEmail(e.target.value)}
                        className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
                      >
                        {superUserAccounts.map((su) => (
                          <option key={su.email} value={su.email}>
                            {su.email}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="text-xs text-slate-600 bg-teal-50/50 border border-teal-200 rounded-lg px-3 py-2.5 space-y-1">
                    <div className="font-medium text-teal-950">
                      Super User Credential: {effectiveSuperEmail}
                    </div>
                    <div className="text-[11px] text-slate-600">
                      Unrestricted access across all 36 States &amp; UTs (starting on{' '}
                      {selectedState}), multi-tab CAPI &amp; Planning workbooks, and exclusive
                      authority to manage State Head permissions.
                    </div>
                  </div>
                </div>
              )}

              <button
                type="button"
                data-testid="login-enter-state-btn"
                onClick={() =>
                  selectedRole === 'super_admin'
                    ? onEnterSandbox('super_admin', 'Super User', ALL_STATES_SCOPE, selectedState)
                    : onEnterSandbox(
                        selectedRole,
                        selectedRole === 'state_head'
                          ? `${selectedState} State Head`
                          : effectiveCoordinator,
                        selectedState,
                        selectedState,
                      )
                }
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors"
              >
                <span>
                  {selectedRole === 'super_admin'
                    ? `Enter All India as Super User`
                    : `Enter ${selectedState} as ${
                        selectedRole === 'state_head' ? 'State Head' : 'Coordinator'
                      }`}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="space-y-1">
                <h3 className="text-xs font-semibold text-slate-900">
                  Cloud Workspace Authentication
                </h3>
                <p className="text-[11px] text-slate-500">
                  Sign in with your Google account (including Super User emails like{' '}
                  {effectiveSuperEmail}) to sync live changes and enforce Firestore permissions.
                </p>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
                >
                  {authError}
                </div>
              )}

              <button
                type="button"
                onClick={onGoogleSignIn}
                disabled={authLoading}
                className="w-full flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 disabled:opacity-50 transition-colors"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{authLoading ? 'Connecting to Firebase...' : 'Continue with Google'}</span>
              </button>

              <button
                type="button"
                data-testid="login-super-user-btn"
                onClick={() =>
                  onEnterSandbox('super_admin', 'Super User', ALL_STATES_SCOPE, selectedState)
                }
                className="w-full text-center text-[11px] font-medium text-teal-800 hover:underline py-1"
              >
                Quick Launch: Super User All-India Console (Manage State Heads &amp; 36 States)
              </button>
            </div>
          </section>
        </div>

            {/* Platform Documentation Summary Section Directly on Main Page */}
            <section
              aria-label="Platform documentation on main page"
              data-testid="main-page-docs-preview"
              className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-teal-700 shrink-0" />
                    <h2
                      className="text-base sm:text-lg font-bold text-slate-900"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      Platform Documentation &amp; User Guide
                    </h2>
                  </div>
                  <p className="text-xs text-slate-500">
                    Read the full manual covering Super User &amp; State Head permissions, daily
                    attendance, Morning Update, expense proofs, and multi-tab Excel workbooks before
                    signing in.
                  </p>
                </div>

                <button
                  type="button"
                  data-testid="main-open-full-docs-btn"
                  onClick={() => openDocumentation(null)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Open Full Documentation</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {DOC_CHAPTERS.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => openDocumentation(ch.id)}
                    className="text-left p-3.5 bg-slate-50/70 border border-slate-200 rounded-lg hover:bg-teal-50/50 hover:border-teal-300 transition-colors space-y-1.5 group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-teal-800">
                        Chapter {ch.number}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-teal-700 transition-colors" />
                    </div>
                    <div className="text-xs font-semibold text-slate-900 leading-snug">
                      {ch.title}
                    </div>
                    <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">
                      {ch.subtitle}
                    </p>
                  </button>
                ))}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
