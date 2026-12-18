'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  BookOpen,
  ClipboardList,
  CloudUpload,
  Database,
  Download,
  FileSpreadsheet,
  Lock,
  LogOut,
  Menu,
  Plus,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Sun,
  Upload,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  computeVotersFromPercentage,
  hasCapiSheetAccess,
  isDefaultCapiCoordinator,
} from '@/lib/capiLogic';
import {
  buildAllStateRoleAssignments,
  computeKpiMetrics,
  computeStateSummaries,
  DEFAULT_CUTOFF_DAY,
  emailToAssignmentId,
  exportAgentsToCsv,
  filterAgentsForSession,
  isBootstrappedSuperUserEmail,
  parseCctSheetCsv,
  scopeAgentsByRole,
} from '@/lib/cctLogic';
import {
  buildAllIndiaSeedAllowances,
  buildAllIndiaSeedReimbursements,
  scopeExpensesByRole,
} from '@/lib/expenseLogic';
import { auth, logOut, signInWithGoogle } from '@/lib/firebase';
import {
  createAllowanceInFirestore,
  createReimbursementInFirestore,
  deleteAgentByStateHead,
  deleteAllowanceInFirestore,
  deleteCapiEntryInFirestore,
  deletePlanningEntryInFirestore,
  deleteReimbursementInFirestore,
  deleteSheetTabInFirestore,
  ensureUserProfileAndRole,
  fetchRoleAssignments,
  fetchScopedAgents,
  fetchScopedAllowances,
  fetchScopedCapiEntries,
  fetchScopedMorningUpdates,
  fetchScopedPlanningEntries,
  fetchScopedReimbursements,
  fetchScopedSheetTabs,
  importAgentsBatchToFirestore,
  importCapiEntriesBatchToFirestore,
  importPlanningEntriesBatchToFirestore,
  removeRoleAssignment,
  reviewAllowanceInFirestore,
  reviewReimbursementInFirestore,
  saveAgentByStateHead,
  saveCapiEntryInFirestore,
  saveMorningUpdateRemarkInFirestore,
  savePlanningEntryInFirestore,
  saveRoleAssignment,
  saveSheetTabInFirestore,
  syncAcTotalVotersInFirestore,
  updateAgentAttendanceAndRemark,
} from '@/lib/firestoreService';
import {
  ALL_INDIA_STATES,
  ALL_STATES_SCOPE,
  canAccessState,
  DEFAULT_STATE,
  getRoleDisplayLabel,
  hasNationalAccess,
  isNationalScope,
  isStateLeadership,
  isSuperUser,
  normalizeIndianState,
} from '@/lib/indiaStates';
import {
  buildMorningUpdateId,
  sanitizeMorningUpdateRemarkPayload,
} from '@/lib/morningUpdateLogic';
import { canEditPlanningSheet, isDefaultPlanningEditor } from '@/lib/planningLogic';
import type {
  AgentRecord,
  AllowanceRecord,
  AttendanceStatus,
  CapiInputEntry,
  CapiMasterCasteSeed,
  CustomSheetTab,
  ExpenseStatus,
  FilterState,
  MorningUpdateRemarkRecord,
  PlanningSheetEntry,
  ReimbursementRecord,
  RoleAssignment,
  UserProfile,
  UserRole,
} from '@/lib/types';
import { AgentModal } from './AgentModal';
import { AllowancesView } from './AllowancesView';
import { AttendanceGrid } from './AttendanceGrid';
import { AuthGateScreen } from './AuthGateScreen';
import { CapiInputSheetView } from './CapiInputSheetView';
import { DocumentationView } from './DocumentationView';
import { FilterToolbar } from './FilterToolbar';
import { KpiStrip } from './KpiStrip';
import { MorningUpdateView } from './MorningUpdateView';
import { PlanningSheetView } from './PlanningSheetView';
import { ReimbursementsView } from './ReimbursementsView';
import { RoleDirectoryView } from './RoleDirectoryView';
import { TeamSummaryView } from './TeamSummaryView';

const SANDBOX_AGENTS_KEY = 'cct_india_sandbox_agents_v3';
const SANDBOX_ROLES_KEY = 'cct_india_sandbox_roles_v4';
const SANDBOX_SESSION_KEY = 'cct_india_sandbox_session_v4';
const SANDBOX_REIMBURSEMENTS_KEY = 'cct_india_sandbox_reimbursements_v3';
const SANDBOX_ALLOWANCES_KEY = 'cct_india_sandbox_allowances_v3';
const SANDBOX_MORNING_UPDATES_KEY = 'cct_india_sandbox_morning_updates_v1';
const SANDBOX_CAPI_KEY = 'cct_india_sandbox_capi_v1';
const SANDBOX_PLANNING_KEY = 'cct_india_sandbox_planning_v1';
const SANDBOX_SHEET_TABS_KEY = 'cct_india_sandbox_sheet_tabs_v1';

interface WorkspaceShellProps {
  initialSeedAgents: AgentRecord[];
  initialSeedCapiEntries: CapiInputEntry[];
  initialSeedCapiMaster: CapiMasterCasteSeed[];
  initialSeedPlanningEntries: PlanningSheetEntry[];
}

type ActiveTab =
  | 'sheet'
  | 'summary'
  | 'morning'
  | 'capi'
  | 'planning'
  | 'reimbursements'
  | 'allowances'
  | 'roles'
  | 'docs';

const DEFAULT_FILTERS: FilterState = {
  search: '',
  status: 'ALL',
  teamCode: 'ALL',
  coordinator: 'ALL',
  level: 'ALL',
  pendingContractOnly: false,
  blankTodayOnly: false,
};

function parseTabParam(raw: string | null): ActiveTab {
  if (raw === 'access') return 'roles';
  if (raw === 'documentation' || raw === 'guide' || raw === 'help') return 'docs';
  if (
    raw === 'sheet' ||
    raw === 'summary' ||
    raw === 'morning' ||
    raw === 'capi' ||
    raw === 'planning' ||
    raw === 'reimbursements' ||
    raw === 'allowances' ||
    raw === 'roles' ||
    raw === 'docs'
  ) {
    return raw;
  }
  return 'sheet';
}

function parseRoleParam(raw: string | null): UserRole {
  if (raw === 'super_admin' || raw === 'super_user' || raw === 'superuser') return 'super_admin';
  if (raw === 'state_head') return 'state_head';
  return 'coordinator';
}

export function WorkspaceShell({
  initialSeedAgents,
  initialSeedCapiEntries,
  initialSeedCapiMaster,
  initialSeedPlanningEntries,
}: WorkspaceShellProps) {
  const seedRoleAssignments = useMemo(
    () => buildAllStateRoleAssignments(initialSeedAgents),
    [initialSeedAgents],
  );
  const seedReimbursements = useMemo(
    () => buildAllIndiaSeedReimbursements(initialSeedAgents),
    [initialSeedAgents],
  );
  const seedAllowances = useMemo(
    () => buildAllIndiaSeedAllowances(initialSeedAgents),
    [initialSeedAgents],
  );
  const gateStateSummaries = useMemo(
    () =>
      computeStateSummaries(
        initialSeedAgents,
        seedReimbursements,
        seedAllowances,
        DEFAULT_CUTOFF_DAY,
      ),
    [initialSeedAgents, seedReimbursements, seedAllowances],
  );

  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cloudUser, setCloudUser] = useState<UserProfile | null>(null);

  const [mode, setMode] = useState<'gate' | 'cloud' | 'sandbox'>('gate');
  const [sandboxRole, setSandboxRole] = useState<UserRole>('coordinator');
  const [sandboxState, setSandboxState] = useState<string>(DEFAULT_STATE);
  const [sandboxCoordinator, setSandboxCoordinator] = useState<string>('Sony Amar');
  const [selectedState, setSelectedState] = useState<string>(DEFAULT_STATE);

  const [agents, setAgents] = useState<AgentRecord[]>(initialSeedAgents);
  const [roleAssignments, setRoleAssignments] = useState<RoleAssignment[]>(seedRoleAssignments);
  const [reimbursements, setReimbursements] = useState<ReimbursementRecord[]>(seedReimbursements);
  const [allowances, setAllowances] = useState<AllowanceRecord[]>(seedAllowances);
  const [morningUpdates, setMorningUpdates] = useState<MorningUpdateRemarkRecord[]>([]);
  const [capiEntries, setCapiEntries] = useState<CapiInputEntry[]>(initialSeedCapiEntries);
  const [planningEntries, setPlanningEntries] = useState<PlanningSheetEntry[]>(
    initialSeedPlanningEntries,
  );
  const [sheetTabs, setSheetTabs] = useState<CustomSheetTab[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{
    type: 'info' | 'error';
    text: string;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('sheet');
  const [tabHistory, setTabHistory] = useState<ActiveTab[]>([]);
  const [gateInitialSection, setGateInitialSection] = useState<'map' | 'docs'>('map');
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [cutoffDay, setCutoffDay] = useState<number>(DEFAULT_CUTOFF_DAY);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [modalState, setModalState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    agent: AgentRecord | null;
    defaultState?: string;
  }>({ open: false, mode: 'create', agent: null });

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const coordinatorsByState = useMemo(() => {
    const grouped: Record<string, Set<string>> = {};
    for (const st of ALL_INDIA_STATES) {
      grouped[st] = new Set<string>();
    }
    for (const item of [...initialSeedAgents, ...agents]) {
      const st = normalizeIndianState(item.state, DEFAULT_STATE);
      const coord = item.coordinatorName.trim();
      if (coord) {
        if (!grouped[st]) grouped[st] = new Set<string>();
        grouped[st].add(coord);
      }
    }
    const result: Record<string, string[]> = {};
    for (const [st, set] of Object.entries(grouped)) {
      result[st] = Array.from(set).sort();
    }
    return result;
  }, [initialSeedAgents, agents]);

  const loadSandboxData = () => {
    try {
      const savedAgents = localStorage.getItem(SANDBOX_AGENTS_KEY);
      if (savedAgents) {
        const parsed = JSON.parse(savedAgents) as AgentRecord[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setAgents(
            parsed.map((item) => ({
              ...item,
              state: normalizeIndianState(item.state, DEFAULT_STATE),
            })),
          );
        } else {
          setAgents(initialSeedAgents);
        }
      } else {
        setAgents(initialSeedAgents);
      }

      const savedRoles = localStorage.getItem(SANDBOX_ROLES_KEY);
      if (savedRoles) {
        const parsedRoles = JSON.parse(savedRoles) as RoleAssignment[];
        if (Array.isArray(parsedRoles) && parsedRoles.length > 0) {
          setRoleAssignments(
            parsedRoles.map((r) => ({
              ...r,
              canAccessCapiSheet:
                typeof r.canAccessCapiSheet === 'boolean'
                  ? r.canAccessCapiSheet
                  : isStateLeadership(r.role) || isDefaultCapiCoordinator(r.state, r.coordinatorName),
              canEditPlanningSheet:
                typeof r.canEditPlanningSheet === 'boolean'
                  ? r.canEditPlanningSheet
                  : isStateLeadership(r.role) || isDefaultPlanningEditor(r.state, r.coordinatorName),
            })),
          );
        } else {
          setRoleAssignments(seedRoleAssignments);
        }
      } else {
        setRoleAssignments(seedRoleAssignments);
      }

      const savedReimbursements = localStorage.getItem(SANDBOX_REIMBURSEMENTS_KEY);
      if (savedReimbursements) {
        const parsedReimb = JSON.parse(savedReimbursements) as ReimbursementRecord[];
        setReimbursements(Array.isArray(parsedReimb) ? parsedReimb : seedReimbursements);
      } else {
        setReimbursements(seedReimbursements);
      }

      const savedAllowances = localStorage.getItem(SANDBOX_ALLOWANCES_KEY);
      if (savedAllowances) {
        const parsedAllow = JSON.parse(savedAllowances) as AllowanceRecord[];
        setAllowances(Array.isArray(parsedAllow) ? parsedAllow : seedAllowances);
      } else {
        setAllowances(seedAllowances);
      }

      const savedMorning = localStorage.getItem(SANDBOX_MORNING_UPDATES_KEY);
      if (savedMorning) {
        const parsedMorning = JSON.parse(savedMorning) as MorningUpdateRemarkRecord[];
        setMorningUpdates(Array.isArray(parsedMorning) ? parsedMorning : []);
      } else {
        setMorningUpdates([]);
      }

      const savedCapi = localStorage.getItem(SANDBOX_CAPI_KEY);
      if (savedCapi) {
        const parsedCapi = JSON.parse(savedCapi) as CapiInputEntry[];
        setCapiEntries(Array.isArray(parsedCapi) ? parsedCapi : initialSeedCapiEntries);
      } else {
        setCapiEntries(initialSeedCapiEntries);
      }

      const savedPlanning = localStorage.getItem(SANDBOX_PLANNING_KEY);
      if (savedPlanning) {
        const parsedPlanning = JSON.parse(savedPlanning) as PlanningSheetEntry[];
        setPlanningEntries(
          Array.isArray(parsedPlanning) ? parsedPlanning : initialSeedPlanningEntries,
        );
      } else {
        setPlanningEntries(initialSeedPlanningEntries);
      }

      const savedTabs = localStorage.getItem(SANDBOX_SHEET_TABS_KEY);
      if (savedTabs) {
        const parsedTabs = JSON.parse(savedTabs) as CustomSheetTab[];
        setSheetTabs(Array.isArray(parsedTabs) ? parsedTabs : []);
      } else {
        setSheetTabs([]);
      }
    } catch {
      setAgents(initialSeedAgents);
      setRoleAssignments(seedRoleAssignments);
      setReimbursements(seedReimbursements);
      setAllowances(seedAllowances);
      setMorningUpdates([]);
      setCapiEntries(initialSeedCapiEntries);
      setPlanningEntries(initialSeedPlanningEntries);
      setSheetTabs([]);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';
    const paramRole = params.get('role');
    const paramState = params.get('state');
    const paramCoord = params.get('coordinator');
    const paramTab = params.get('tab');

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        setDataLoading(true);
        try {
          const profile = await ensureUserProfileAndRole(firebaseUser);
          setCloudUser(profile);
          setMode('cloud');
          if (!hasNationalAccess(profile.role, profile.state)) {
            setSelectedState(normalizeIndianState(profile.state, DEFAULT_STATE));
          } else {
            setSelectedState(DEFAULT_STATE);
          }

          const profileCapiAllowed =
            profile.role === 'super_admin'
              ? true
              : profile.role === 'state_head'
                ? profile.canAccessCapiSheet !== false
                : profile.canAccessCapiSheet === true;

          const [
            loadedAgents,
            loadedReimbursements,
            loadedAllowances,
            loadedMorningUpdates,
            loadedCapiEntries,
            loadedPlanningEntries,
            loadedSheetTabs,
          ] = await Promise.all([
            fetchScopedAgents(profile.role, profile.coordinatorName, profile.state),
            fetchScopedReimbursements(profile.role, profile.coordinatorName, profile.state),
            fetchScopedAllowances(profile.role, profile.coordinatorName, profile.state),
            fetchScopedMorningUpdates(profile.role, profile.coordinatorName, profile.state),
            fetchScopedCapiEntries(profile.role, profile.state, profileCapiAllowed),
            fetchScopedPlanningEntries(profile.role, profile.state),
            fetchScopedSheetTabs(profile.role, profile.state, profileCapiAllowed),
          ]);
          setAgents(loadedAgents);
          setReimbursements(loadedReimbursements);
          setAllowances(loadedAllowances);
          setMorningUpdates(loadedMorningUpdates);
          setCapiEntries(loadedCapiEntries);
          setPlanningEntries(loadedPlanningEntries);
          setSheetTabs(loadedSheetTabs);
          if (isStateLeadership(profile.role)) {
            const assignments = await fetchRoleAssignments(profile.state);
            setRoleAssignments(assignments);
          } else {
            setRoleAssignments([]);
          }
          setAuthError(null);
        } catch (err) {
          setAuthError(
            err instanceof Error ? err.message : 'Unable to load workspace from Firebase.',
          );
        } finally {
          setDataLoading(false);
          setAuthReady(true);
        }
        return;
      }

      setCloudUser(null);

      if (autostart) {
        const nextRole = parseRoleParam(paramRole);
        const nextAssignedState =
          nextRole === 'super_admin'
            ? ALL_STATES_SCOPE
            : nextRole === 'state_head' && isNationalScope(paramState ?? '')
              ? ALL_STATES_SCOPE
              : normalizeIndianState(paramState ?? '', DEFAULT_STATE);
        const nextSelectedState =
          paramState && !isNationalScope(paramState)
            ? normalizeIndianState(paramState, DEFAULT_STATE)
            : isNationalScope(nextAssignedState)
              ? DEFAULT_STATE
              : nextAssignedState;
        const fallbackCoord =
          nextRole === 'super_admin'
            ? 'Super User'
            : nextRole === 'state_head'
              ? isNationalScope(nextAssignedState)
                ? 'National State Head'
                : `${nextAssignedState} State Head`
              : 'Sony Amar';
        const nextCoord = paramCoord || fallbackCoord;
        const nextTab = parseTabParam(paramTab);

        setSandboxRole(nextRole);
        setSandboxState(nextAssignedState);
        setSandboxCoordinator(nextCoord);
        setSelectedState(nextSelectedState);
        setActiveTab(nextTab);
        setTabHistory([]);
        loadSandboxData();
        setMode('sandbox');
        setAuthReady(true);
        return;
      }

      if (paramTab === 'docs' || paramTab === 'documentation') {
        setGateInitialSection('docs');
      }

      try {
        const savedSession = localStorage.getItem(SANDBOX_SESSION_KEY);
        if (savedSession) {
          const parsed = JSON.parse(savedSession) as {
            role: UserRole;
            state?: string;
            coordinatorName: string;
          };
          const restoredRole = parseRoleParam(parsed.role);
          const restoredState =
            restoredRole === 'super_admin'
              ? ALL_STATES_SCOPE
              : restoredRole === 'state_head' && isNationalScope(parsed.state ?? '')
                ? ALL_STATES_SCOPE
                : normalizeIndianState(parsed.state ?? '', DEFAULT_STATE);
          setSandboxRole(restoredRole);
          setSandboxState(restoredState);
          setSandboxCoordinator(parsed.coordinatorName || 'Sony Amar');
          setSelectedState(isNationalScope(restoredState) ? DEFAULT_STATE : restoredState);
          loadSandboxData();
          setMode('sandbox');
        }
      } catch {
        // stay on gate
      }

      setAuthReady(true);
    });

    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const persistSandboxAgents = (next: AgentRecord[]) => {
    setAgents(next);
    try {
      localStorage.setItem(SANDBOX_AGENTS_KEY, JSON.stringify(next));
    } catch {
      // ignore quota error
    }
  };

  const persistSandboxRoles = (next: RoleAssignment[]) => {
    setRoleAssignments(next);
    try {
      localStorage.setItem(SANDBOX_ROLES_KEY, JSON.stringify(next));
    } catch {
      // ignore quota error
    }
  };

  const persistSandboxReimbursements = (next: ReimbursementRecord[]) => {
    setReimbursements(next);
    try {
      localStorage.setItem(SANDBOX_REIMBURSEMENTS_KEY, JSON.stringify(next));
    } catch {
      // ignore quota error
    }
  };

  const persistSandboxAllowances = (next: AllowanceRecord[]) => {
    setAllowances(next);
    try {
      localStorage.setItem(SANDBOX_ALLOWANCES_KEY, JSON.stringify(next));
    } catch {
      // ignore quota error
    }
  };

  const persistSandboxMorningUpdates = (next: MorningUpdateRemarkRecord[]) => {
    setMorningUpdates(next);
    try {
      localStorage.setItem(SANDBOX_MORNING_UPDATES_KEY, JSON.stringify(next));
    } catch {
      // ignore quota error
    }
  };

  const persistSandboxCapiEntries = (next: CapiInputEntry[]) => {
    setCapiEntries(next);
    try {
      localStorage.setItem(SANDBOX_CAPI_KEY, JSON.stringify(next));
    } catch {
      // ignore quota error
    }
  };

  const persistSandboxPlanningEntries = (next: PlanningSheetEntry[]) => {
    setPlanningEntries(next);
    try {
      localStorage.setItem(SANDBOX_PLANNING_KEY, JSON.stringify(next));
    } catch {
      // ignore quota error
    }
  };

  const persistSandboxSheetTabs = (next: CustomSheetTab[]) => {
    setSheetTabs(next);
    try {
      localStorage.setItem(SANDBOX_SHEET_TABS_KEY, JSON.stringify(next));
    } catch {
      // ignore quota error
    }
  };

  const navigateToTab = (nextTab: ActiveTab) => {
    setBannerMessage((prev) => (prev?.type === 'info' ? null : prev));
    setMobileMenuOpen(false);
    setActiveTab((current) => {
      if (current !== nextTab) {
        setTabHistory((hist) => [...hist.slice(-14), current]);
      }
      return nextTab;
    });
  };

  const handleBackStep = () => {
    setBannerMessage((prev) => (prev?.type === 'info' ? null : prev));
    if (tabHistory.length > 0) {
      const prevTab = tabHistory[tabHistory.length - 1];
      setTabHistory((hist) => hist.slice(0, -1));
      setActiveTab(prevTab);
      return;
    }
    if (activeTab !== 'sheet') {
      setActiveTab('sheet');
      return;
    }
    handleBackToMainPage();
  };

  const handleBackToMainPage = (section: 'map' | 'docs' = 'map') => {
    setMobileMenuOpen(false);
    setGateInitialSection(section);
    setTabHistory([]);
    if (mode !== 'cloud') {
      try {
        localStorage.removeItem(SANDBOX_SESSION_KEY);
      } catch {
        // ignore
      }
    }
    setMode('gate');
  };

  const handleEnterSandbox = (
    role: UserRole,
    coordinatorName: string,
    assignedStateInput: string = isStateLeadership(role) ? ALL_STATES_SCOPE : DEFAULT_STATE,
    initialViewState?: string,
  ) => {
    const normalizedAssigned =
      role === 'super_admin'
        ? ALL_STATES_SCOPE
        : role === 'state_head' && isNationalScope(assignedStateInput)
          ? ALL_STATES_SCOPE
          : normalizeIndianState(assignedStateInput, DEFAULT_STATE);

    setSandboxRole(role);
    setSandboxState(normalizedAssigned);
    setSandboxCoordinator(coordinatorName);

    if (!isNationalScope(normalizedAssigned)) {
      setSelectedState(normalizedAssigned);
    } else if (initialViewState && !isNationalScope(initialViewState)) {
      setSelectedState(normalizeIndianState(initialViewState, DEFAULT_STATE));
    }

    if (mode === 'gate') {
      setActiveTab('sheet');
      setTabHistory([]);
    } else if (role === 'coordinator' && activeTab === 'roles') {
      setActiveTab('sheet');
    }

    setFilters(DEFAULT_FILTERS);
    loadSandboxData();
    try {
      localStorage.setItem(
        SANDBOX_SESSION_KEY,
        JSON.stringify({ role, state: normalizedAssigned, coordinatorName }),
      );
    } catch {
      // ignore
    }
    setMode('sandbox');
  };

  const handleExitSandbox = () => {
    try {
      localStorage.removeItem(SANDBOX_SESSION_KEY);
    } catch {
      // ignore
    }
    setGateInitialSection('map');
    setTabHistory([]);
    setMode('gate');
  };

  const handleGoogleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google Sign-In was cancelled or failed.',
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    try {
      if (mode === 'cloud' || cloudUser) {
        await logOut();
      }
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to sign out cleanly.',
      });
    } finally {
      setCloudUser(null);
      handleExitSandbox();
    }
  };

  const activeRole: UserRole =
    mode === 'cloud' && cloudUser ? cloudUser.role : sandboxRole;
  const assignedState: string =
    mode === 'cloud' && cloudUser ? cloudUser.state : sandboxState;
  const activeCoordinatorName: string =
    mode === 'cloud' && cloudUser ? cloudUser.coordinatorName : sandboxCoordinator;
  const activeEmail: string =
    mode === 'cloud' && cloudUser
      ? cloudUser.email
      : activeRole === 'super_admin'
        ? 'rishavpapaji@gmail.com'
        : '';
  const nationalHead = hasNationalAccess(activeRole, assignedState);
  const isLeadership = isStateLeadership(activeRole);

  const activeState: string = useMemo(() => {
    if (!nationalHead) {
      return normalizeIndianState(assignedState, DEFAULT_STATE);
    }
    return normalizeIndianState(selectedState, DEFAULT_STATE);
  }, [nationalHead, assignedState, selectedState]);

  const canAccessCapiSheet = useMemo(
    () =>
      hasCapiSheetAccess({
        role: activeRole,
        assignedState,
        activeState,
        coordinatorName: activeCoordinatorName,
        userEmail: activeEmail,
        cloudUserCanAccessCapi: cloudUser?.canAccessCapiSheet,
        roleAssignments,
        mode: mode === 'cloud' ? 'cloud' : 'sandbox',
      }),
    [
      activeRole,
      assignedState,
      activeState,
      activeCoordinatorName,
      activeEmail,
      cloudUser?.canAccessCapiSheet,
      roleAssignments,
      mode,
    ],
  );

  const hasPlanningEditAccess = useMemo(() => {
    if (activeRole === 'super_admin') {
      return true;
    }
    if (activeRole === 'state_head') {
      if (mode === 'cloud') {
        return canEditPlanningSheet(
          activeRole,
          assignedState,
          activeState,
          cloudUser?.canEditPlanningSheet !== false,
        );
      }
      const matchedHead = roleAssignments.find((a) => {
        if (a.role !== 'state_head') return false;
        if (isNationalScope(assignedState)) return isNationalScope(a.state);
        return normalizeIndianState(a.state, '') === normalizeIndianState(assignedState, '');
      });
      const stateHeadGrant = matchedHead
        ? matchedHead.active && matchedHead.canEditPlanningSheet !== false
        : true;
      return canEditPlanningSheet(activeRole, assignedState, activeState, stateHeadGrant);
    }
    const hasGrant =
      mode === 'cloud'
        ? cloudUser?.canEditPlanningSheet === true
        : roleAssignments.some(
            (r) =>
              r.role === 'coordinator' &&
              r.active &&
              r.canEditPlanningSheet === true &&
              normalizeIndianState(r.state) === normalizeIndianState(activeState) &&
              r.coordinatorName.trim().toLowerCase() ===
                activeCoordinatorName.trim().toLowerCase(),
          );
    return canEditPlanningSheet(activeRole, assignedState, activeState, hasGrant);
  }, [
    activeRole,
    assignedState,
    activeState,
    mode,
    cloudUser?.canEditPlanningSheet,
    roleAssignments,
    activeCoordinatorName,
  ]);

  const activeDisplayName: string =
    mode === 'cloud' && cloudUser
      ? cloudUser.displayName
      : activeRole === 'super_admin'
        ? 'Super User (All India)'
        : activeRole === 'state_head'
          ? nationalHead
            ? 'National State Head'
            : `${activeState} State Head`
          : activeCoordinatorName || 'Coordinator (Preview)';

  const handleSelectActiveState = (stateName: string) => {
    const normalized = normalizeIndianState(stateName, DEFAULT_STATE);
    if (!canAccessState(activeRole, assignedState, normalized)) {
      setBannerMessage({
        type: 'error',
        text: `Your role is restricted to ${assignedState}. You do not have access to ${normalized}.`,
      });
      return;
    }
    setSelectedState(normalized);
    setFilters(DEFAULT_FILTERS);
  };

  // Scope strictly by role + assignedState + activeState
  const scopedAgents = useMemo(
    () =>
      scopeAgentsByRole(
        agents,
        activeRole,
        activeCoordinatorName,
        assignedState,
        activeState,
      ),
    [agents, activeRole, activeCoordinatorName, assignedState, activeState],
  );

  const filteredAgents = useMemo(
    () =>
      filterAgentsForSession(
        agents,
        activeRole,
        activeCoordinatorName,
        filters,
        cutoffDay,
        assignedState,
        activeState,
      ),
    [agents, activeRole, activeCoordinatorName, filters, cutoffDay, assignedState, activeState],
  );

  const kpiMetrics = useMemo(
    () => computeKpiMetrics(filteredAgents, cutoffDay),
    [filteredAgents, cutoffDay],
  );

  // Scoped records across all states the user is legally allowed to view on the India Map
  const accessibleAgentsForMap = useMemo(
    () => scopeAgentsByRole(agents, activeRole, activeCoordinatorName, assignedState),
    [agents, activeRole, activeCoordinatorName, assignedState],
  );

  const accessibleReimbursementsForMap = useMemo(
    () => scopeExpensesByRole(reimbursements, activeRole, activeCoordinatorName, assignedState),
    [reimbursements, activeRole, activeCoordinatorName, assignedState],
  );

  const accessibleAllowancesForMap = useMemo(
    () => scopeExpensesByRole(allowances, activeRole, activeCoordinatorName, assignedState),
    [allowances, activeRole, activeCoordinatorName, assignedState],
  );

  const stateSummaries = useMemo(
    () =>
      computeStateSummaries(
        accessibleAgentsForMap,
        accessibleReimbursementsForMap,
        accessibleAllowancesForMap,
        cutoffDay,
      ),
    [
      accessibleAgentsForMap,
      accessibleReimbursementsForMap,
      accessibleAllowancesForMap,
      cutoffDay,
    ],
  );

  const coordinatorsForActiveState = useMemo(() => {
    const set = new Set<string>(coordinatorsByState[activeState] ?? []);
    for (const a of scopedAgents) {
      if (a.coordinatorName.trim()) set.add(a.coordinatorName.trim());
    }
    return Array.from(set).sort();
  }, [coordinatorsByState, activeState, scopedAgents]);

  const teamCodes = useMemo(() => {
    const set = new Set<string>();
    for (const a of scopedAgents) {
      if (a.teamCode.trim()) set.add(a.teamCode.trim());
    }
    return Array.from(set).sort();
  }, [scopedAgents]);

  const existingIds = useMemo(() => new Set(agents.map((a) => a.id)), [agents]);

  const nextSrNo = useMemo(() => {
    const pool = scopedAgents.length > 0 ? scopedAgents : agents;
    const maxSr = pool.reduce((max, a) => (a.srNo > max ? a.srNo : max), 0);
    return maxSr + 1;
  }, [scopedAgents, agents]);

  const handleUpdateAttendance = async (
    agent: AgentRecord,
    day: number,
    nextStatus: AttendanceStatus,
  ) => {
    const nextAttendance = { ...agent.attendance };
    if (nextStatus === '') {
      delete nextAttendance[String(day)];
    } else {
      nextAttendance[String(day)] = nextStatus;
    }

    const updatedAgents = agents.map((a) =>
      a.id === agent.id ? { ...a, attendance: nextAttendance } : a,
    );

    if (mode === 'sandbox') {
      persistSandboxAgents(updatedAgents);
      return;
    }

    if (mode === 'cloud' && cloudUser) {
      const previousAgents = agents;
      setAgents(updatedAgents);
      try {
        await updateAgentAttendanceAndRemark(
          agent.id,
          nextAttendance,
          agent.additionalRemark,
          cloudUser.uid,
        );
      } catch (err) {
        setAgents(previousAgents);
        setBannerMessage({
          type: 'error',
          text: err instanceof Error ? err.message : 'Failed to save attendance.',
        });
      }
    }
  };

  const handleUpdateRemark = async (agent: AgentRecord, remark: string) => {
    const cleanRemark = remark.trim().slice(0, 500);
    const updatedAgents = agents.map((a) =>
      a.id === agent.id ? { ...a, additionalRemark: cleanRemark } : a,
    );

    if (mode === 'sandbox') {
      persistSandboxAgents(updatedAgents);
      return;
    }

    if (mode === 'cloud' && cloudUser) {
      const previousAgents = agents;
      setAgents(updatedAgents);
      try {
        await updateAgentAttendanceAndRemark(
          agent.id,
          agent.attendance,
          cleanRemark,
          cloudUser.uid,
        );
      } catch (err) {
        setAgents(previousAgents);
        setBannerMessage({
          type: 'error',
          text: err instanceof Error ? err.message : 'Failed to update remark.',
        });
      }
    }
  };

  const handleSaveAgent = async (record: AgentRecord, isNew: boolean) => {
    if (!canAccessState(activeRole, assignedState, record.state)) {
      const msg = `Permission denied: your account is scoped to ${assignedState}.`;
      setBannerMessage({ type: 'error', text: msg });
      throw new Error(msg);
    }

    const nextAgents = isNew
      ? [...agents, record]
      : agents.map((a) => (a.id === record.id ? record : a));

    if (mode === 'sandbox') {
      persistSandboxAgents(nextAgents);
      setBannerMessage({
        type: 'info',
        text: isNew
          ? `Added ${record.agentName} (${record.employeeCode}) in ${record.state}.`
          : `Updated ${record.employeeCode} in ${record.state}.`,
      });
      return;
    }

    if (mode === 'cloud' && cloudUser) {
      try {
        await saveAgentByStateHead(record, cloudUser.uid, isNew);
        setAgents(nextAgents.sort((a, b) => a.srNo - b.srNo));
        setBannerMessage({
          type: 'info',
          text: isNew
            ? `Saved ${record.agentName} (${record.employeeCode}) to ${record.state}.`
            : `Updated ${record.employeeCode} in Firestore.`,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to save agent record.';
        setBannerMessage({ type: 'error', text: msg });
        throw err;
      }
    }
  };

  const handleDeleteAgent = async (agentId: string) => {
    const nextAgents = agents.filter((a) => a.id !== agentId);
    if (mode === 'sandbox') {
      persistSandboxAgents(nextAgents);
      setBannerMessage({ type: 'info', text: `Deleted agent record ${agentId}.` });
      return;
    }
    if (mode === 'cloud' && cloudUser) {
      try {
        await deleteAgentByStateHead(agentId);
        setAgents(nextAgents);
        setBannerMessage({ type: 'info', text: `Deleted ${agentId} from Firestore.` });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete agent record.';
        setBannerMessage({ type: 'error', text: msg });
        throw err;
      }
    }
  };

  const handleSeedCloudFromSheet = async () => {
    if (mode !== 'cloud' || !cloudUser || !isStateLeadership(cloudUser.role)) return;
    const seedSubset = hasNationalAccess(cloudUser.role, cloudUser.state)
      ? initialSeedAgents
      : initialSeedAgents.filter(
          (item) => normalizeIndianState(item.state) === normalizeIndianState(cloudUser.state),
        );

    if (seedSubset.length === 0) {
      setBannerMessage({
        type: 'info',
        text: `No starter sheet rows exist for ${cloudUser.state}. Use "Add Agent" or "Import CSV" to populate this state.`,
      });
      return;
    }

    setDataLoading(true);
    try {
      const count = await importAgentsBatchToFirestore(seedSubset, cloudUser.uid);
      const reloaded = await fetchScopedAgents(
        cloudUser.role,
        cloudUser.coordinatorName,
        cloudUser.state,
      );
      setAgents(reloaded);
      setBannerMessage({
        type: 'info',
        text: `Synced ${count} mapped roster rows to Cloud Firestore.`,
      });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Cloud import failed.',
      });
    } finally {
      setDataLoading(false);
    }
  };

  const handleImportCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseCctSheetCsv(text, activeState);
      if (parsed.length === 0) {
        setBannerMessage({
          type: 'error',
          text: 'No valid agent rows found in CSV. Ensure it matches the CCT sheet format.',
        });
        return;
      }

      const unauthorizedRow = parsed.find(
        (row) => !canAccessState(activeRole, assignedState, row.state),
      );
      if (unauthorizedRow) {
        setBannerMessage({
          type: 'error',
          text: `CSV contains rows for ${unauthorizedRow.state}, outside your assigned ${assignedState} territory.`,
        });
        return;
      }

      if (mode === 'sandbox') {
        const mergedMap = new Map<string, AgentRecord>();
        for (const existing of agents) {
          mergedMap.set(existing.id, existing);
        }
        for (const imported of parsed) {
          mergedMap.set(imported.id, imported);
        }
        const merged = Array.from(mergedMap.values()).sort((a, b) => a.srNo - b.srNo);
        persistSandboxAgents(merged);
        setBannerMessage({
          type: 'info',
          text: `Imported ${parsed.length} rows into ${activeState} from ${file.name}.`,
        });
      } else if (mode === 'cloud' && cloudUser && isStateLeadership(cloudUser.role)) {
        setDataLoading(true);
        const count = await importAgentsBatchToFirestore(parsed, cloudUser.uid);
        const reloaded = await fetchScopedAgents(
          cloudUser.role,
          cloudUser.coordinatorName,
          cloudUser.state,
        );
        setAgents(reloaded);
        setBannerMessage({
          type: 'info',
          text: `Imported ${count} rows from ${file.name} to Cloud Firestore.`,
        });
      }
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'CSV import failed.',
      });
    } finally {
      setDataLoading(false);
      e.target.value = '';
    }
  };

  const handleExportCsv = () => {
    const csv = exportAgentsToCsv(filteredAgents, cutoffDay);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const stateSlug = activeState.replace(/\s+/g, '_');
    const suffix =
      activeRole === 'super_admin'
        ? `${stateSlug}_SuperUser`
        : activeRole === 'state_head'
          ? `${stateSlug}_StateHead`
          : `${stateSlug}_${activeCoordinatorName.replace(/\s+/g, '_')}`;
    link.href = url;
    link.download = `CCT_${suffix}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleSaveRoleAssignment = async (
    email: string,
    role: UserRole,
    state: string,
    coordinatorName: string,
    active: boolean,
    canAccessCapiSheetFlag?: boolean,
    canEditPlanningSheetFlag?: boolean,
  ) => {
    const normalizedTargetState =
      role === 'super_admin'
        ? ALL_STATES_SCOPE
        : role === 'state_head' && isNationalScope(state)
          ? ALL_STATES_SCOPE
          : normalizeIndianState(state, DEFAULT_STATE);

    if (!isSuperUser(activeRole)) {
      if (role !== 'coordinator') {
        const msg = 'Only a Super User can add or modify State Head or Super User permissions.';
        setBannerMessage({ type: 'error', text: msg });
        throw new Error(msg);
      }
      if (!nationalHead && normalizedTargetState !== normalizeIndianState(assignedState)) {
        const msg = `Per-state State Heads can only assign coordinators within ${assignedState}.`;
        setBannerMessage({ type: 'error', text: msg });
        throw new Error(msg);
      }
    }

    const id = emailToAssignmentId(email);
    const existingRecord = roleAssignments.find((r) => r.id === id);
    if (!isSuperUser(activeRole) && existingRecord && existingRecord.role !== 'coordinator') {
      const msg = 'Only a Super User can update State Head or Super User accounts.';
      setBannerMessage({ type: 'error', text: msg });
      throw new Error(msg);
    }

    const effectiveCapiGrant =
      role === 'super_admin'
        ? true
        : typeof canAccessCapiSheetFlag === 'boolean'
          ? canAccessCapiSheetFlag
          : role === 'state_head'
            ? existingRecord?.canAccessCapiSheet !== false
            : existingRecord?.canAccessCapiSheet === true;

    const effectivePlanningGrant =
      role === 'super_admin'
        ? true
        : typeof canEditPlanningSheetFlag === 'boolean'
          ? canEditPlanningSheetFlag
          : role === 'state_head'
            ? existingRecord?.canEditPlanningSheet !== false
            : existingRecord?.canEditPlanningSheet === true;

    const grantSummaryParts: string[] = [];
    if (role !== 'super_admin') {
      grantSummaryParts.push(effectiveCapiGrant ? 'CAPI On' : 'CAPI Off');
      grantSummaryParts.push(effectivePlanningGrant ? 'Planning Edit' : 'Planning View Only');
    }
    const grantSummary = grantSummaryParts.length > 0 ? ` · ${grantSummaryParts.join(', ')}` : '';

    if (mode === 'sandbox') {
      const exists = Boolean(existingRecord);
      const next = exists
        ? roleAssignments.map((r) =>
            r.id === id
              ? {
                  ...r,
                  email,
                  role,
                  state: normalizedTargetState,
                  coordinatorName,
                  active,
                  canAccessCapiSheet: effectiveCapiGrant,
                  canEditPlanningSheet: effectivePlanningGrant,
                }
              : r,
          )
        : [
            ...roleAssignments,
            {
              id,
              email,
              role,
              state: normalizedTargetState,
              coordinatorName,
              active,
              canAccessCapiSheet: effectiveCapiGrant,
              canEditPlanningSheet: effectivePlanningGrant,
            },
          ];
      persistSandboxRoles(next);
      setBannerMessage({
        type: 'info',
        text: `Saved ${getRoleDisplayLabel(role)} permissions for ${email} (${normalizedTargetState}${grantSummary}).`,
      });
      return;
    }
    if (mode === 'cloud' && cloudUser) {
      try {
        const saved = await saveRoleAssignment(
          email,
          role,
          normalizedTargetState,
          coordinatorName,
          active,
          cloudUser.uid,
          effectiveCapiGrant,
          effectivePlanningGrant,
        );
        const exists = roleAssignments.some((r) => r.id === saved.id);
        setRoleAssignments(
          exists
            ? roleAssignments.map((r) => (r.id === saved.id ? saved : r))
            : [...roleAssignments, saved],
        );
        setBannerMessage({
          type: 'info',
          text: `Saved ${getRoleDisplayLabel(saved.role)} permissions for ${email} (${saved.state}${grantSummary}).`,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to save role assignment.';
        setBannerMessage({ type: 'error', text: msg });
        throw err;
      }
    }
  };

  const handleRemoveRoleAssignment = async (assignmentId: string) => {
    const target = roleAssignments.find((r) => r.id === assignmentId);
    if (target && target.role === 'super_admin' && isBootstrappedSuperUserEmail(target.email)) {
      setBannerMessage({
        type: 'error',
        text: 'Root Super User accounts cannot be deleted.',
      });
      return;
    }
    if (!isSuperUser(activeRole) && target && target.role !== 'coordinator') {
      setBannerMessage({
        type: 'error',
        text: 'Only a Super User can remove State Head or Super User accounts.',
      });
      return;
    }

    if (mode === 'sandbox') {
      persistSandboxRoles(roleAssignments.filter((r) => r.id !== assignmentId));
      setBannerMessage({ type: 'info', text: 'Removed role assignment.' });
      return;
    }
    if (mode === 'cloud' && cloudUser) {
      try {
        await removeRoleAssignment(assignmentId);
        setRoleAssignments(roleAssignments.filter((r) => r.id !== assignmentId));
        setBannerMessage({ type: 'info', text: 'Removed role assignment from Firestore.' });
      } catch (err) {
        setBannerMessage({
          type: 'error',
          text: err instanceof Error ? err.message : 'Failed to remove role assignment.',
        });
      }
    }
  };

  const handleCreateReimbursement = async (record: ReimbursementRecord) => {
    const nextRecord: ReimbursementRecord = {
      ...record,
      state: activeState,
      submittedByUid: mode === 'cloud' && cloudUser ? cloudUser.uid : 'sandbox_user',
    };
    const next = [nextRecord, ...reimbursements];
    if (mode === 'sandbox') {
      persistSandboxReimbursements(next);
      setBannerMessage({
        type: 'info',
        text: `Submitted reimbursement claim (${nextRecord.category}) in ${nextRecord.state}.`,
      });
      return;
    }
    if (mode === 'cloud' && cloudUser) {
      try {
        await createReimbursementInFirestore(nextRecord, cloudUser.uid);
        setReimbursements(next);
        setBannerMessage({
          type: 'info',
          text: `Saved reimbursement claim (${nextRecord.state}) to Cloud Firestore.`,
        });
      } catch (err) {
        setBannerMessage({
          type: 'error',
          text: err instanceof Error ? err.message : 'Failed to submit reimbursement.',
        });
      }
    }
  };

  const handleReviewReimbursement = async (
    id: string,
    status: ExpenseStatus,
    reviewNote: string,
  ) => {
    if (!isLeadership) return;
    const next = reimbursements.map((item) =>
      item.id === id ? { ...item, status, reviewNote } : item,
    );
    if (mode === 'sandbox') {
      persistSandboxReimbursements(next);
      setBannerMessage({ type: 'info', text: `Marked reimbursement ${status.toLowerCase()}.` });
      return;
    }
    if (mode === 'cloud' && cloudUser) {
      try {
        await reviewReimbursementInFirestore(id, status, reviewNote);
        setReimbursements(next);
        setBannerMessage({ type: 'info', text: `Marked reimbursement ${status.toLowerCase()}.` });
      } catch (err) {
        setBannerMessage({
          type: 'error',
          text: err instanceof Error ? err.message : 'Failed to update reimbursement.',
        });
      }
    }
  };

  const handleDeleteReimbursement = async (id: string) => {
    const next = reimbursements.filter((item) => item.id !== id);
    if (mode === 'sandbox') {
      persistSandboxReimbursements(next);
      setBannerMessage({ type: 'info', text: 'Removed reimbursement claim.' });
      return;
    }
    if (mode === 'cloud' && cloudUser) {
      try {
        await deleteReimbursementInFirestore(id);
        setReimbursements(next);
        setBannerMessage({ type: 'info', text: 'Removed reimbursement claim.' });
      } catch (err) {
        setBannerMessage({
          type: 'error',
          text: err instanceof Error ? err.message : 'Failed to delete reimbursement.',
        });
      }
    }
  };

  const handleCreateAllowance = async (record: AllowanceRecord) => {
    const nextRecord: AllowanceRecord = {
      ...record,
      state: activeState,
      submittedByUid: mode === 'cloud' && cloudUser ? cloudUser.uid : 'sandbox_user',
    };
    const next = [nextRecord, ...allowances];
    if (mode === 'sandbox') {
      persistSandboxAllowances(next);
      setBannerMessage({
        type: 'info',
        text: `Added ${nextRecord.allowanceType} entry in ${nextRecord.state}.`,
      });
      return;
    }
    if (mode === 'cloud' && cloudUser) {
      try {
        await createAllowanceInFirestore(nextRecord, cloudUser.uid);
        setAllowances(next);
        setBannerMessage({
          type: 'info',
          text: `Saved allowance entry (${nextRecord.state}) to Cloud Firestore.`,
        });
      } catch (err) {
        setBannerMessage({
          type: 'error',
          text: err instanceof Error ? err.message : 'Failed to submit allowance.',
        });
      }
    }
  };

  const handleReviewAllowance = async (
    id: string,
    status: ExpenseStatus,
    reviewNote: string,
  ) => {
    if (!isLeadership) return;
    const next = allowances.map((item) =>
      item.id === id ? { ...item, status, reviewNote } : item,
    );
    if (mode === 'sandbox') {
      persistSandboxAllowances(next);
      setBannerMessage({ type: 'info', text: `Marked allowance ${status.toLowerCase()}.` });
      return;
    }
    if (mode === 'cloud' && cloudUser) {
      try {
        await reviewAllowanceInFirestore(id, status, reviewNote);
        setAllowances(next);
        setBannerMessage({ type: 'info', text: `Marked allowance ${status.toLowerCase()}.` });
      } catch (err) {
        setBannerMessage({
          type: 'error',
          text: err instanceof Error ? err.message : 'Failed to update allowance.',
        });
      }
    }
  };

  const handleDeleteAllowance = async (id: string) => {
    const next = allowances.filter((item) => item.id !== id);
    if (mode === 'sandbox') {
      persistSandboxAllowances(next);
      setBannerMessage({ type: 'info', text: 'Removed allowance entry.' });
      return;
    }
    if (mode === 'cloud' && cloudUser) {
      try {
        await deleteAllowanceInFirestore(id);
        setAllowances(next);
        setBannerMessage({ type: 'info', text: 'Removed allowance entry.' });
      } catch (err) {
        setBannerMessage({
          type: 'error',
          text: err instanceof Error ? err.message : 'Failed to delete allowance.',
        });
      }
    }
  };

  const handleSaveMorningRemark = async (input: {
    state: string;
    updateDate: string;
    teamCode: string;
    coordinatorName: string;
    operationalRemarks: string;
  }) => {
    if (!canAccessState(activeRole, assignedState, input.state)) {
      const msg = `Permission denied: your account is scoped to ${assignedState}.`;
      setBannerMessage({ type: 'error', text: msg });
      return;
    }
    const sanitized = sanitizeMorningUpdateRemarkPayload({
      ...input,
      updatedByUid: mode === 'cloud' && cloudUser ? cloudUser.uid : 'sandbox_user',
    });
    const id = buildMorningUpdateId(sanitized.state, sanitized.updateDate, sanitized.teamCode);
    const nextRecord: MorningUpdateRemarkRecord = {
      id,
      ...sanitized,
    };
    const exists = morningUpdates.some((r) => r.id === id);
    const nextList = exists
      ? morningUpdates.map((r) => (r.id === id ? nextRecord : r))
      : [...morningUpdates, nextRecord];

    if (mode === 'sandbox') {
      persistSandboxMorningUpdates(nextList);
      setBannerMessage({
        type: 'info',
        text: `Saved Morning Update remark for ${sanitized.teamCode} (${sanitized.updateDate}).`,
      });
      return;
    }

    if (mode === 'cloud' && cloudUser) {
      try {
        const saved = await saveMorningUpdateRemarkInFirestore(input, cloudUser.uid);
        const savedList = morningUpdates.some((r) => r.id === saved.id)
          ? morningUpdates.map((r) => (r.id === saved.id ? saved : r))
          : [...morningUpdates, saved];
        setMorningUpdates(savedList);
        setBannerMessage({
          type: 'info',
          text: `Synced Morning Update remark for ${saved.teamCode} (${saved.updateDate}).`,
        });
      } catch (err) {
        setBannerMessage({
          type: 'error',
          text: err instanceof Error ? err.message : 'Failed to save morning update remark.',
        });
      }
    }
  };

  const handleSaveCapiEntry = async (
    entry: CapiInputEntry,
    isNew: boolean,
    syncAcTotals?: { acNo: number; acName: string; totalVotersPerAc: number },
  ) => {
    if (!canAccessCapiSheet) {
      const msg = 'Permission denied: you do not have access to edit the CAPI Input Sheet.';
      setBannerMessage({ type: 'error', text: msg });
      throw new Error(msg);
    }

    const normalizedEntry: CapiInputEntry = {
      ...entry,
      state: normalizeIndianState(entry.state || activeState, activeState),
      updatedByUid: mode === 'cloud' && cloudUser ? cloudUser.uid : 'sandbox_user',
    };

    let nextEntries = isNew
      ? [...capiEntries, normalizedEntry]
      : capiEntries.map((item) => (item.id === normalizedEntry.id ? normalizedEntry : item));

    const siblingUpdates: CapiInputEntry[] = [];
    if (syncAcTotals) {
      nextEntries = nextEntries.map((item) => {
        if (
          item.id !== normalizedEntry.id &&
          normalizeIndianState(item.state) === normalizedEntry.state &&
          item.acNo === syncAcTotals.acNo
        ) {
          const recalculated: CapiInputEntry = {
            ...item,
            acName: syncAcTotals.acName,
            totalVotersPerAc: syncAcTotals.totalVotersPerAc,
            totalVoterByCaste: computeVotersFromPercentage(
              syncAcTotals.totalVotersPerAc,
              item.castePercentage,
            ),
            updatedByUid: normalizedEntry.updatedByUid,
          };
          siblingUpdates.push(recalculated);
          return recalculated;
        }
        return item;
      });
    }

    if (mode === 'sandbox') {
      persistSandboxCapiEntries(nextEntries);
      setBannerMessage({
        type: 'info',
        text: isNew
          ? `Added ${normalizedEntry.caste} (${normalizedEntry.castePercentage}%) to AC #${normalizedEntry.acNo} ${normalizedEntry.acName}.`
          : `Updated ${normalizedEntry.caste} in AC #${normalizedEntry.acNo} ${normalizedEntry.acName}${siblingUpdates.length > 0 ? ` and synced ${siblingUpdates.length} AC sibling rows` : ''}.`,
      });
      return;
    }

    if (mode === 'cloud' && cloudUser) {
      try {
        await saveCapiEntryInFirestore(normalizedEntry, cloudUser.uid, isNew);
        if (siblingUpdates.length > 0) {
          await syncAcTotalVotersInFirestore(siblingUpdates, cloudUser.uid);
        }
        setCapiEntries(nextEntries);
        setBannerMessage({
          type: 'info',
          text: isNew
            ? `Saved ${normalizedEntry.caste} in AC #${normalizedEntry.acNo} to Cloud Firestore.`
            : `Updated ${normalizedEntry.caste} in AC #${normalizedEntry.acNo} in Cloud Firestore.`,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to save CAPI entry.';
        setBannerMessage({ type: 'error', text: msg });
        throw err;
      }
    }
  };

  const handleDeleteCapiEntry = async (entryId: string) => {
    if (!canAccessCapiSheet) {
      const msg = 'Permission denied: you do not have access to delete CAPI entries.';
      setBannerMessage({ type: 'error', text: msg });
      throw new Error(msg);
    }
    const target = capiEntries.find((item) => item.id === entryId);
    const nextEntries = capiEntries.filter((item) => item.id !== entryId);
    if (mode === 'sandbox') {
      persistSandboxCapiEntries(nextEntries);
      setBannerMessage({
        type: 'info',
        text: target
          ? `Deleted ${target.caste} from AC #${target.acNo} ${target.acName}.`
          : 'Deleted CAPI entry.',
      });
      return;
    }
    if (mode === 'cloud' && cloudUser) {
      try {
        await deleteCapiEntryInFirestore(entryId);
        setCapiEntries(nextEntries);
        setBannerMessage({
          type: 'info',
          text: target
            ? `Deleted ${target.caste} (AC #${target.acNo}) from Cloud Firestore.`
            : 'Deleted CAPI entry from Cloud Firestore.',
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete CAPI entry.';
        setBannerMessage({ type: 'error', text: msg });
        throw err;
      }
    }
  };

  const handleImportCapiEntries = async (parsed: CapiInputEntry[], sourceName: string) => {
    if (!canAccessCapiSheet) {
      const msg = 'Permission denied: you do not have access to import CAPI entries.';
      setBannerMessage({ type: 'error', text: msg });
      throw new Error(msg);
    }
    const mergedMap = new Map<string, CapiInputEntry>();
    for (const existing of capiEntries) {
      mergedMap.set(existing.id, existing);
    }
    for (const row of parsed) {
      mergedMap.set(row.id, { ...row, state: activeState });
    }
    const merged = Array.from(mergedMap.values());

    if (mode === 'sandbox') {
      persistSandboxCapiEntries(merged);
      setBannerMessage({
        type: 'info',
        text: `Imported ${parsed.length} CAPI rows into ${activeState} from ${sourceName}.`,
      });
      return;
    }
    if (mode === 'cloud' && cloudUser) {
      setDataLoading(true);
      try {
        const count = await importCapiEntriesBatchToFirestore(
          parsed.map((r) => ({ ...r, state: activeState })),
          cloudUser.uid,
        );
        const reloaded = await fetchScopedCapiEntries(
          cloudUser.role,
          cloudUser.state,
          cloudUser.role === 'super_admin'
            ? true
            : cloudUser.role === 'state_head'
              ? cloudUser.canAccessCapiSheet !== false
              : cloudUser.canAccessCapiSheet === true,
        );
        setCapiEntries(reloaded);
        setBannerMessage({
          type: 'info',
          text: `Imported ${count} CAPI rows from ${sourceName} to Cloud Firestore.`,
        });
      } catch (err) {
        setBannerMessage({
          type: 'error',
          text: err instanceof Error ? err.message : 'Failed to import CAPI rows.',
        });
      } finally {
        setDataLoading(false);
      }
    }
  };

  const handleSeedCloudCapi = async () => {
    if (mode !== 'cloud' || !cloudUser || !isStateLeadership(cloudUser.role)) return;
    const seedSubset = initialSeedCapiEntries.filter(
      (item) => normalizeIndianState(item.state) === normalizeIndianState(activeState),
    );
    if (seedSubset.length === 0) return;

    setDataLoading(true);
    try {
      const count = await importCapiEntriesBatchToFirestore(seedSubset, cloudUser.uid);
      const reloaded = await fetchScopedCapiEntries(
        cloudUser.role,
        cloudUser.state,
        cloudUser.role === 'super_admin' || cloudUser.canAccessCapiSheet !== false,
      );
      setCapiEntries(reloaded);
      setBannerMessage({
        type: 'info',
        text: `Loaded ${count} CAPI Input Sheet rows for ${activeState} into Cloud Firestore.`,
      });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load CAPI sheet to Cloud Firestore.',
      });
    } finally {
      setDataLoading(false);
    }
  };

  const handleSavePlanningEntry = async (entry: PlanningSheetEntry, isNew: boolean) => {
    if (!hasPlanningEditAccess) {
      const msg =
        'Permission denied: you have View Only access to the Planning Sheet. Ask your State Head for edit permissions.';
      setBannerMessage({ type: 'error', text: msg });
      throw new Error(msg);
    }

    const normalizedEntry: PlanningSheetEntry = {
      ...entry,
      state: normalizeIndianState(entry.state || activeState, activeState),
      updatedByUid: mode === 'cloud' && cloudUser ? cloudUser.uid : 'sandbox_user',
    };

    const nextEntries = isNew
      ? [...planningEntries, normalizedEntry]
      : planningEntries.map((item) => (item.id === normalizedEntry.id ? normalizedEntry : item));

    if (mode === 'sandbox') {
      persistSandboxPlanningEntries(nextEntries);
      setBannerMessage({
        type: 'info',
        text: isNew
          ? `Added AC #${normalizedEntry.acNo} ${normalizedEntry.acName} to ${normalizedEntry.state} Planning Sheet.`
          : `Updated AC #${normalizedEntry.acNo} ${normalizedEntry.acName} (${normalizedEntry.surveyStatus}).`,
      });
      return;
    }

    if (mode === 'cloud' && cloudUser) {
      try {
        await savePlanningEntryInFirestore(normalizedEntry, cloudUser.uid, isNew);
        setPlanningEntries(nextEntries);
        setBannerMessage({
          type: 'info',
          text: isNew
            ? `Saved AC #${normalizedEntry.acNo} ${normalizedEntry.acName} to Cloud Firestore.`
            : `Updated AC #${normalizedEntry.acNo} ${normalizedEntry.acName} in Cloud Firestore.`,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to save planning entry.';
        setBannerMessage({ type: 'error', text: msg });
        throw err;
      }
    }
  };

  const handleDeletePlanningEntry = async (entryId: string) => {
    if (!hasPlanningEditAccess) {
      const msg = 'Permission denied: you do not have permission to delete Planning Sheet rows.';
      setBannerMessage({ type: 'error', text: msg });
      throw new Error(msg);
    }
    const target = planningEntries.find((item) => item.id === entryId);
    const nextEntries = planningEntries.filter((item) => item.id !== entryId);

    if (mode === 'sandbox') {
      persistSandboxPlanningEntries(nextEntries);
      setBannerMessage({
        type: 'info',
        text: target
          ? `Deleted AC #${target.acNo} ${target.acName} from Planning Sheet.`
          : 'Deleted planning entry.',
      });
      return;
    }

    if (mode === 'cloud' && cloudUser) {
      try {
        await deletePlanningEntryInFirestore(entryId);
        setPlanningEntries(nextEntries);
        setBannerMessage({
          type: 'info',
          text: target
            ? `Deleted AC #${target.acNo} ${target.acName} from Cloud Firestore.`
            : 'Deleted planning entry from Cloud Firestore.',
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete planning entry.';
        setBannerMessage({ type: 'error', text: msg });
        throw err;
      }
    }
  };

  const handleImportPlanningEntries = async (
    parsed: PlanningSheetEntry[],
    sourceName: string,
  ) => {
    if (!hasPlanningEditAccess) {
      const msg = 'Permission denied: you do not have permission to import Planning Sheet rows.';
      setBannerMessage({ type: 'error', text: msg });
      throw new Error(msg);
    }
    const mergedMap = new Map<string, PlanningSheetEntry>();
    for (const existing of planningEntries) {
      mergedMap.set(existing.id, existing);
    }
    for (const row of parsed) {
      mergedMap.set(row.id, { ...row, state: activeState });
    }
    const merged = Array.from(mergedMap.values());

    if (mode === 'sandbox') {
      persistSandboxPlanningEntries(merged);
      setBannerMessage({
        type: 'info',
        text: `Imported ${parsed.length} Planning Sheet rows into ${activeState} from ${sourceName}.`,
      });
      return;
    }

    if (mode === 'cloud' && cloudUser) {
      setDataLoading(true);
      try {
        const count = await importPlanningEntriesBatchToFirestore(
          parsed.map((r) => ({ ...r, state: activeState })),
          cloudUser.uid,
        );
        const reloaded = await fetchScopedPlanningEntries(cloudUser.role, cloudUser.state);
        setPlanningEntries(reloaded);
        setBannerMessage({
          type: 'info',
          text: `Imported ${count} Planning Sheet rows from ${sourceName} to Cloud Firestore.`,
        });
      } catch (err) {
        setBannerMessage({
          type: 'error',
          text: err instanceof Error ? err.message : 'Failed to import Planning Sheet rows.',
        });
      } finally {
        setDataLoading(false);
      }
    }
  };

  const handleSeedCloudPlanning = async () => {
    if (mode !== 'cloud' || !cloudUser || !isStateLeadership(cloudUser.role)) return;
    const seedSubset = initialSeedPlanningEntries.filter(
      (item) => normalizeIndianState(item.state) === normalizeIndianState(activeState),
    );
    if (seedSubset.length === 0) return;

    setDataLoading(true);
    try {
      const count = await importPlanningEntriesBatchToFirestore(seedSubset, cloudUser.uid);
      const reloaded = await fetchScopedPlanningEntries(cloudUser.role, cloudUser.state);
      setPlanningEntries(reloaded);
      setBannerMessage({
        type: 'info',
        text: `Loaded ${count} Planning Sheet ACs for ${activeState} into Cloud Firestore.`,
      });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to load Planning Sheet into Cloud Firestore.',
      });
    } finally {
      setDataLoading(false);
    }
  };

  const handleSaveCustomSheetTab = async (tab: CustomSheetTab) => {
    const canEditTarget = tab.workbook === 'capi' ? canAccessCapiSheet : hasPlanningEditAccess;
    if (!canEditTarget) {
      const msg =
        tab.workbook === 'capi'
          ? 'Permission denied: you do not have access to edit CAPI workbook tabs.'
          : 'Permission denied: you have View Only access to Planning workbook tabs.';
      setBannerMessage({ type: 'error', text: msg });
      throw new Error(msg);
    }

    const normalizedTab: CustomSheetTab = {
      ...tab,
      state: normalizeIndianState(tab.state || activeState, activeState),
      updatedByUid: mode === 'cloud' && cloudUser ? cloudUser.uid : 'sandbox_user',
    };

    const exists = sheetTabs.some((t) => t.id === normalizedTab.id);
    const nextTabs = exists
      ? sheetTabs.map((t) => (t.id === normalizedTab.id ? normalizedTab : t))
      : [...sheetTabs, normalizedTab];

    if (mode === 'sandbox') {
      persistSandboxSheetTabs(nextTabs);
      setBannerMessage({
        type: 'info',
        text: `Saved workbook tab "${normalizedTab.tabName}" (${normalizedTab.rows.length} rows).`,
      });
      return;
    }

    if (mode === 'cloud' && cloudUser) {
      try {
        await saveSheetTabInFirestore(normalizedTab, cloudUser.uid);
        setSheetTabs(nextTabs);
        setBannerMessage({
          type: 'info',
          text: `Synced workbook tab "${normalizedTab.tabName}" to Cloud Firestore.`,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to save workbook tab.';
        setBannerMessage({ type: 'error', text: msg });
        throw err;
      }
    }
  };

  const handleDeleteCustomSheetTab = async (tabId: string) => {
    const target = sheetTabs.find((t) => t.id === tabId);
    if (!target) return;
    const canEditTarget = target.workbook === 'capi' ? canAccessCapiSheet : hasPlanningEditAccess;
    if (!canEditTarget) {
      const msg = 'Permission denied: you cannot delete workbook tabs.';
      setBannerMessage({ type: 'error', text: msg });
      throw new Error(msg);
    }

    const nextTabs = sheetTabs.filter((t) => t.id !== tabId);
    if (mode === 'sandbox') {
      persistSandboxSheetTabs(nextTabs);
      setBannerMessage({
        type: 'info',
        text: `Removed workbook tab "${target.tabName}".`,
      });
      return;
    }

    if (mode === 'cloud' && cloudUser) {
      try {
        await deleteSheetTabInFirestore(tabId);
        setSheetTabs(nextTabs);
        setBannerMessage({
          type: 'info',
          text: `Deleted workbook tab "${target.tabName}" from Cloud Firestore.`,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to delete workbook tab.';
        setBannerMessage({ type: 'error', text: msg });
        throw err;
      }
    }
  };

  const handleImportCustomSheetTabs = async (tabs: CustomSheetTab[], sourceName: string) => {
    if (tabs.length === 0) return;
    const workbook = tabs[0].workbook;
    const canEditTarget = workbook === 'capi' ? canAccessCapiSheet : hasPlanningEditAccess;
    if (!canEditTarget) {
      const msg = 'Permission denied: you cannot import workbook tabs.';
      setBannerMessage({ type: 'error', text: msg });
      throw new Error(msg);
    }

    const normalizedList = tabs.map((t) => ({
      ...t,
      state: normalizeIndianState(t.state || activeState, activeState),
      updatedByUid: mode === 'cloud' && cloudUser ? cloudUser.uid : 'sandbox_user',
    }));

    const mergedMap = new Map<string, CustomSheetTab>();
    for (const existing of sheetTabs) {
      mergedMap.set(existing.id, existing);
    }
    for (const incoming of normalizedList) {
      mergedMap.set(incoming.id, incoming);
    }
    const merged = Array.from(mergedMap.values());

    if (mode === 'sandbox') {
      persistSandboxSheetTabs(merged);
      setBannerMessage({
        type: 'info',
        text: `Imported ${normalizedList.length} worksheet tab${normalizedList.length === 1 ? '' : 's'} from ${sourceName}.`,
      });
      return;
    }

    if (mode === 'cloud' && cloudUser) {
      setDataLoading(true);
      try {
        for (const tab of normalizedList) {
          await saveSheetTabInFirestore(tab, cloudUser.uid);
        }
        setSheetTabs(merged);
        setBannerMessage({
          type: 'info',
          text: `Synced ${normalizedList.length} worksheet tab${normalizedList.length === 1 ? '' : 's'} from ${sourceName} to Cloud Firestore.`,
        });
      } catch (err) {
        setBannerMessage({
          type: 'error',
          text: err instanceof Error ? err.message : 'Failed to import worksheet tabs.',
        });
      } finally {
        setDataLoading(false);
      }
    }
  };

  const handleRefreshAccess = async () => {
    const firebaseUser = auth.currentUser;
    if (!firebaseUser) return;
    setDataLoading(true);
    try {
      const profile = await ensureUserProfileAndRole(firebaseUser);
      setCloudUser(profile);
      if (!hasNationalAccess(profile.role, profile.state)) {
        setSelectedState(normalizeIndianState(profile.state, DEFAULT_STATE));
      }
      const profileCapiAllowed =
        profile.role === 'super_admin'
          ? true
          : profile.role === 'state_head'
            ? profile.canAccessCapiSheet !== false
            : profile.canAccessCapiSheet === true;

      const [
        updatedAgents,
        updatedReimb,
        updatedAllow,
        updatedMorning,
        updatedCapi,
        updatedPlanning,
        updatedTabs,
      ] = await Promise.all([
        fetchScopedAgents(profile.role, profile.coordinatorName, profile.state),
        fetchScopedReimbursements(profile.role, profile.coordinatorName, profile.state),
        fetchScopedAllowances(profile.role, profile.coordinatorName, profile.state),
        fetchScopedMorningUpdates(profile.role, profile.coordinatorName, profile.state),
        fetchScopedCapiEntries(profile.role, profile.state, profileCapiAllowed),
        fetchScopedPlanningEntries(profile.role, profile.state),
        fetchScopedSheetTabs(profile.role, profile.state, profileCapiAllowed),
      ]);
      setAgents(updatedAgents);
      setReimbursements(updatedReimb);
      setAllowances(updatedAllow);
      setMorningUpdates(updatedMorning);
      setCapiEntries(updatedCapi);
      setPlanningEntries(updatedPlanning);
      setSheetTabs(updatedTabs);
      if (isStateLeadership(profile.role)) {
        const assignments = await fetchRoleAssignments(profile.state);
        setRoleAssignments(assignments);
      }
      setBannerMessage({
        type: 'info',
        text: `Synced workspace access (${getRoleDisplayLabel(profile.role)} · ${profile.state}).`,
      });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to refresh workspace access.',
      });
    } finally {
      setDataLoading(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm text-slate-600 font-medium">Loading workspace...</div>
      </div>
    );
  }

  if (mode === 'gate') {
    return (
      <AuthGateScreen
        stateSummaries={gateStateSummaries}
        roleAssignments={roleAssignments.length > 0 ? roleAssignments : seedRoleAssignments}
        coordinatorsByState={coordinatorsByState}
        totalAgentCount={initialSeedAgents.length}
        authLoading={authLoading}
        authError={authError}
        cloudUser={cloudUser}
        initialSection={gateInitialSection}
        onGoogleSignIn={handleGoogleSignIn}
        onResumeCloud={(pickedState) => {
          if (cloudUser && pickedState && hasNationalAccess(cloudUser.role, cloudUser.state)) {
            setSelectedState(normalizeIndianState(pickedState, DEFAULT_STATE));
          }
          setActiveTab('sheet');
          setTabHistory([]);
          setMode('cloud');
        }}
        onCloudSignOut={handleSignOut}
        onEnterSandbox={handleEnterSandbox}
      />
    );
  }

  const navItems: { id: ActiveTab; label: string; icon: React.ReactNode }[] = [
    {
      id: 'sheet',
      label: 'Attendance Sheet',
      icon: <FileSpreadsheet className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'summary',
      label: 'Team Summary',
      icon: <Users className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'morning',
      label: 'Morning Update',
      icon: <Sun className="w-4 h-4 shrink-0" />,
    },
    ...(canAccessCapiSheet
      ? [
          {
            id: 'capi' as const,
            label: 'CAPI Input Sheet',
            icon: <Database className="w-4 h-4 shrink-0" />,
          },
        ]
      : []),
    {
      id: 'planning',
      label: 'Planning Sheet',
      icon: <ClipboardList className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'reimbursements',
      label: 'Reimbursements',
      icon: <Receipt className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'allowances',
      label: 'Allowances',
      icon: <Wallet className="w-4 h-4 shrink-0" />,
    },
    ...(isLeadership
      ? [
          {
            id: 'roles' as const,
            label: 'Access Control',
            icon: <ShieldCheck className="w-4 h-4 shrink-0" />,
          },
        ]
      : []),
    {
      id: 'docs',
      label: 'Documentation',
      icon: <BookOpen className="w-4 h-4 shrink-0" />,
    },
  ];

  const sandboxCoordState = isNationalScope(sandboxState) ? DEFAULT_STATE : sandboxState;
  const sandboxStateCoordinators = coordinatorsByState[sandboxCoordState] ?? [];

  const sidebarContent = (
    <div className="flex flex-col h-full justify-between p-4 bg-white border-r border-slate-200 overflow-y-auto">
      <div className="space-y-5">
        <div className="px-2 pt-1 flex items-center justify-between">
          <span
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            CCT India
          </span>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1 text-slate-500 hover:text-slate-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          data-testid="sidebar-back-to-main-btn"
          onClick={() => handleBackToMainPage('map')}
          className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-teal-800 bg-teal-50/70 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
          <span>Main Page (India Map)</span>
        </button>

        <nav aria-label="Primary workspace navigation" className="space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateToTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 text-teal-900'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {mode === 'sandbox' && activeRole !== 'super_admin' && (
          <div className="border-t border-slate-200 pt-4 space-y-3 px-1">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-800">Role Switcher</p>
              <p className="text-[11px] text-slate-500">
                Preview Coordinator or State Head · Super User login is on the Main Page
              </p>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  const nextState = isNationalScope(sandboxState)
                    ? activeState || DEFAULT_STATE
                    : sandboxState;
                  const list = coordinatorsByState[nextState] ?? [];
                  const nextCoord = list.includes(activeCoordinatorName)
                    ? activeCoordinatorName
                    : list[0] || 'Sony Amar';
                  handleEnterSandbox('coordinator', nextCoord, nextState);
                }}
                className={`px-2 py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeRole === 'coordinator'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Coordinator
              </button>
              <button
                type="button"
                onClick={() =>
                  handleEnterSandbox(
                    'state_head',
                    `${activeState || DEFAULT_STATE} State Head`,
                    activeState || DEFAULT_STATE,
                  )
                }
                className={`px-2 py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeRole === 'state_head'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                State Head
              </button>
            </div>

            {activeRole === 'state_head' ? (
              <div>
                <label
                  htmlFor="sidebar-state-scope"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  Assigned Territory
                </label>
                <select
                  id="sidebar-state-scope"
                  value={assignedState}
                  onChange={(e) => {
                    const nextScope = e.target.value;
                    const label = isNationalScope(nextScope)
                      ? 'National State Head'
                      : `${nextScope} State Head`;
                    handleEnterSandbox('state_head', label, nextScope);
                  }}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value={ALL_STATES_SCOPE}>All India (National State Head)</option>
                  {ALL_INDIA_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st} (State Locked)
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div>
                  <label
                    htmlFor="sidebar-coord-state"
                    className="block text-[11px] font-medium text-slate-600 mb-1"
                  >
                    Assigned State
                  </label>
                  <select
                    id="sidebar-coord-state"
                    value={sandboxCoordState}
                    onChange={(e) => {
                      const nextSt = e.target.value;
                      const list = coordinatorsByState[nextSt] ?? [];
                      handleEnterSandbox('coordinator', list[0] || 'Team Lead', nextSt);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    {ALL_INDIA_STATES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="sidebar-coordinator-switch"
                    className="block text-[11px] font-medium text-slate-600 mb-1"
                  >
                    Assigned Coordinator
                  </label>
                  {sandboxStateCoordinators.length > 0 ? (
                    <select
                      id="sidebar-coordinator-switch"
                      value={
                        sandboxStateCoordinators.includes(activeCoordinatorName)
                          ? activeCoordinatorName
                          : sandboxStateCoordinators[0]
                      }
                      onChange={(e) =>
                        handleEnterSandbox('coordinator', e.target.value, sandboxCoordState)
                      }
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
                    >
                      {sandboxStateCoordinators.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
                      No coordinator seeded in {sandboxCoordState} yet.
                    </div>
                  )}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              className="w-full px-3 py-2 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors"
            >
              Connect Cloud Login
            </button>
          </div>
        )}
      </div>

      <div className="border-t border-slate-200 pt-4 space-y-3 px-2 mt-4">
        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-slate-900 truncate">
            {activeDisplayName}
          </div>
          <div className="text-[11px] text-slate-500">
            {activeRole === 'super_admin'
              ? 'Super User · All 36 States & State Heads'
              : activeRole === 'state_head'
                ? nationalHead
                  ? 'National State Head · All 36 States/UTs'
                  : `State Head · ${activeState}`
                : `${activeState} · ${activeCoordinatorName || 'Unassigned'}`}
          </div>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{mode === 'cloud' ? 'Sign Out' : 'Exit Sandbox'}</span>
        </button>
      </div>
    </div>
  );

  const tabTitle =
    activeTab === 'sheet'
      ? 'December 2026 Attendance'
      : activeTab === 'summary'
        ? 'Team Summary'
        : activeTab === 'morning'
          ? 'Morning Update'
          : activeTab === 'capi'
            ? 'CAPI Input Sheet'
            : activeTab === 'planning'
              ? 'Planning Sheet'
              : activeTab === 'reimbursements'
                ? 'Reimbursements'
                : activeTab === 'allowances'
                  ? 'Allowances'
                  : activeTab === 'docs'
                    ? 'Documentation'
                    : 'Access Control';

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Dismiss menu backdrop"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-slate-900/40"
          />
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2.5 sticky top-0 z-30">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <button
              type="button"
              data-testid="back-to-main-btn"
              onClick={() => handleBackToMainPage('map')}
              title="Back to Main Page (India Map & Role Login)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Main Page</span>
              <span className="sm:hidden">Main</span>
            </button>
            {tabHistory.length > 0 && (
              <button
                type="button"
                data-testid="workspace-back-btn"
                onClick={handleBackStep}
                title="Back to previous sheet"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                <span>Back</span>
              </button>
            )}
            <div className="min-w-0">
              <div className="text-xs text-slate-500 truncate">
                {activeState} Operations / {tabTitle}
              </div>
              <h1
                className="text-base sm:text-lg font-bold text-slate-900 truncate"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {activeRole === 'super_admin' ? (
                  <>
                    <span className="sm:hidden">Super · {activeState}</span>
                    <span className="hidden sm:inline">
                      Super User · {activeState} Operations
                    </span>
                  </>
                ) : activeRole === 'state_head' ? (
                  <>
                    <span className="sm:hidden">{activeState}</span>
                    <span className="hidden sm:inline">
                      {nationalHead
                        ? `National State Head · ${activeState} Ledger`
                        : `${activeState} State Head Ledger`}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="sm:hidden">{activeCoordinatorName || 'Team'}</span>
                    <span className="hidden sm:inline">
                      {activeCoordinatorName || 'Coordinator'} · {activeState}
                    </span>
                  </>
                )}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
            {nationalHead ? (
              <div className="flex items-center gap-1.5 min-w-0 flex-1 sm:flex-initial">
                <label htmlFor="header-state-select" className="sr-only">
                  Active State or Union Territory
                </label>
                <select
                  id="header-state-select"
                  aria-label="Select active Indian state"
                  value={activeState}
                  onChange={(e) => handleSelectActiveState(e.target.value)}
                  className="w-full sm:w-auto sm:max-w-[180px] px-2.5 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  {ALL_INDIA_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-lg"
                title={`Access locked to ${assignedState}`}
              >
                <Lock className="w-3 h-3 text-slate-500" />
                <span>{assignedState}</span>
              </div>
            )}

            {activeTab !== 'capi' &&
              activeTab !== 'planning' &&
              activeTab !== 'roles' &&
              activeTab !== 'docs' && (
              <>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  aria-label="Export CSV"
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Export CSV</span>
                </button>

                {isLeadership && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".csv,text/csv"
                      onChange={handleImportCsvFile}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      aria-label="Import CSV"
                      className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Import CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setModalState({
                          open: true,
                          mode: 'create',
                          agent: null,
                          defaultState: activeState,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span className="sm:hidden">Add</span>
                      <span className="hidden sm:inline">Add Agent</span>
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 space-y-5 max-w-[1600px] w-full mx-auto">
          {bannerMessage && (
            <div
              role="status"
              className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
                bannerMessage.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-teal-50 border-teal-200 text-teal-900'
              }`}
            >
              <span>{bannerMessage.text}</span>
              <button
                type="button"
                aria-label="Dismiss notice"
                onClick={() => setBannerMessage(null)}
                className="p-1 hover:opacity-70"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {mode === 'cloud' &&
            isLeadership &&
            agents.length === 0 &&
            !dataLoading && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-slate-900">
                    Cloud Database Empty
                  </h2>
                  <p className="text-xs text-slate-600">
                    {nationalHead
                      ? 'Load the mapped multi-state starter rows (including all 113 Uttarakhand CCT rows) into Cloud Firestore to begin live collaboration.'
                      : `Load available starter rows for ${assignedState} or add your first agent to begin.`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSeedCloudFromSheet}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap"
                >
                  <CloudUpload className="w-4 h-4" />
                  Load Starter Sheet to Cloud
                </button>
              </div>
            )}

          {mode === 'cloud' &&
            activeRole === 'coordinator' &&
            !activeCoordinatorName && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-amber-900">
                    Coordinator Assignment Pending
                  </h2>
                  <p className="text-xs text-amber-800">
                    Your Google account ({cloudUser?.email}) is not yet linked to a Reporting Coordinator name in {assignedState}. Ask your State Head to assign your email in Access Control.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRefreshAccess}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-900 bg-white border border-amber-300 rounded-lg hover:bg-amber-100"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Refresh Access
                </button>
              </div>
            )}

          <AnimatePresence mode="wait">
            <motion.div
              key={`${activeTab}-${activeState}`}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-5"
            >
              {activeTab === 'sheet' && (
                <>
                  <KpiStrip metrics={kpiMetrics} cutoffDay={cutoffDay} />

                  <FilterToolbar
                    filters={filters}
                    onChange={setFilters}
                    role={activeRole}
                    teamCodes={teamCodes}
                    coordinators={coordinatorsForActiveState}
                    visibleCount={filteredAgents.length}
                    totalScopedCount={scopedAgents.length}
                    cutoffDay={cutoffDay}
                    onCutoffDayChange={setCutoffDay}
                  />

                  <AttendanceGrid
                    agents={filteredAgents}
                    allScopedAgents={scopedAgents}
                    role={activeRole}
                    assignedState={assignedState}
                    activeState={activeState}
                    sessionCoordinatorName={activeCoordinatorName}
                    cutoffDay={cutoffDay}
                    loading={dataLoading}
                    onUpdateAttendance={handleUpdateAttendance}
                    onUpdateRemark={handleUpdateRemark}
                    onEditAgent={(agent) =>
                      setModalState({ open: true, mode: 'edit', agent })
                    }
                    onCreateAgent={
                      isLeadership
                        ? () =>
                            setModalState({
                              open: true,
                              mode: 'create',
                              agent: null,
                              defaultState: activeState,
                            })
                        : undefined
                    }
                    onClearFilters={() => setFilters(DEFAULT_FILTERS)}
                  />
                </>
              )}

              {activeTab === 'summary' && (
                <TeamSummaryView
                  agents={scopedAgents}
                  role={activeRole}
                  activeState={activeState}
                  cutoffDay={cutoffDay}
                  onInspectCoordinator={(coordinatorName) => {
                    setFilters({
                      ...DEFAULT_FILTERS,
                      coordinator: isLeadership
                        ? coordinatorName === 'Unassigned'
                          ? '__UNASSIGNED__'
                          : coordinatorName
                        : 'ALL',
                    });
                    navigateToTab('sheet');
                  }}
                />
              )}

              {activeTab === 'morning' && (
                <MorningUpdateView
                  key={`morning-${activeRole}-${assignedState}-${activeState}-${activeCoordinatorName}`}
                  agents={agents}
                  savedRemarks={morningUpdates}
                  role={activeRole}
                  assignedState={assignedState}
                  activeState={activeState}
                  sessionCoordinatorName={activeCoordinatorName}
                  cutoffDay={cutoffDay}
                  onCutoffDayChange={setCutoffDay}
                  onSaveRemark={handleSaveMorningRemark}
                />
              )}

              {activeTab === 'capi' && (
                <CapiInputSheetView
                  key={`capi-${activeRole}-${assignedState}-${activeState}-${activeCoordinatorName}`}
                  entries={capiEntries}
                  masterCastes={initialSeedCapiMaster}
                  customTabs={sheetTabs.filter(
                    (t) =>
                      t.workbook === 'capi' &&
                      normalizeIndianState(t.state) === normalizeIndianState(activeState),
                  )}
                  hasAccess={canAccessCapiSheet}
                  role={activeRole}
                  activeState={activeState}
                  mode={mode === 'cloud' ? 'cloud' : 'sandbox'}
                  loading={dataLoading}
                  hasCloudSeedForState={initialSeedCapiEntries.some(
                    (item) => normalizeIndianState(item.state) === normalizeIndianState(activeState),
                  )}
                  roleAssignments={roleAssignments}
                  onSaveEntry={handleSaveCapiEntry}
                  onDeleteEntry={handleDeleteCapiEntry}
                  onImportEntries={handleImportCapiEntries}
                  onSeedCloudCapi={handleSeedCloudCapi}
                  onSaveCustomTab={handleSaveCustomSheetTab}
                  onDeleteCustomTab={handleDeleteCustomSheetTab}
                  onImportCustomTabs={handleImportCustomSheetTabs}
                  onOpenAccessControl={isLeadership ? () => navigateToTab('roles') : undefined}
                />
              )}

              {activeTab === 'planning' && (
                <PlanningSheetView
                  key={`planning-${activeRole}-${assignedState}-${activeState}-${activeCoordinatorName}`}
                  entries={planningEntries}
                  customTabs={sheetTabs.filter(
                    (t) =>
                      t.workbook === 'planning' &&
                      normalizeIndianState(t.state) === normalizeIndianState(activeState),
                  )}
                  canEdit={hasPlanningEditAccess}
                  role={activeRole}
                  activeState={activeState}
                  mode={mode === 'cloud' ? 'cloud' : 'sandbox'}
                  loading={dataLoading}
                  hasCloudSeedForState={initialSeedPlanningEntries.some(
                    (item) => normalizeIndianState(item.state) === normalizeIndianState(activeState),
                  )}
                  roleAssignments={roleAssignments}
                  knownCoordinators={coordinatorsForActiveState}
                  onSaveEntry={handleSavePlanningEntry}
                  onDeleteEntry={handleDeletePlanningEntry}
                  onImportEntries={handleImportPlanningEntries}
                  onSeedCloudPlanning={handleSeedCloudPlanning}
                  onSaveCustomTab={handleSaveCustomSheetTab}
                  onDeleteCustomTab={handleDeleteCustomSheetTab}
                  onImportCustomTabs={handleImportCustomSheetTabs}
                  onOpenAccessControl={isLeadership ? () => navigateToTab('roles') : undefined}
                />
              )}

              {activeTab === 'reimbursements' && (
                <ReimbursementsView
                  key={`reimb-${activeRole}-${assignedState}-${activeState}-${activeCoordinatorName}`}
                  reimbursements={reimbursements}
                  scopedAgents={scopedAgents}
                  role={activeRole}
                  assignedState={assignedState}
                  activeState={activeState}
                  sessionCoordinatorName={activeCoordinatorName}
                  knownCoordinators={coordinatorsForActiveState}
                  onCreate={handleCreateReimbursement}
                  onReview={handleReviewReimbursement}
                  onDelete={handleDeleteReimbursement}
                />
              )}

              {activeTab === 'allowances' && (
                <AllowancesView
                  key={`allow-${activeRole}-${assignedState}-${activeState}-${activeCoordinatorName}`}
                  allowances={allowances}
                  scopedAgents={scopedAgents}
                  role={activeRole}
                  assignedState={assignedState}
                  activeState={activeState}
                  sessionCoordinatorName={activeCoordinatorName}
                  knownCoordinators={coordinatorsForActiveState}
                  onCreate={handleCreateAllowance}
                  onReview={handleReviewAllowance}
                  onDelete={handleDeleteAllowance}
                />
              )}

              {activeTab === 'roles' &&
                (isLeadership ? (
                  <RoleDirectoryView
                    key={`roles-${activeRole}-${assignedState}-${activeState}`}
                    assignments={roleAssignments}
                    currentRole={activeRole}
                    currentEmail={activeEmail}
                    assignedState={assignedState}
                    activeState={activeState}
                    coordinatorsByState={coordinatorsByState}
                    onSaveAssignment={handleSaveRoleAssignment}
                    onRemoveAssignment={handleRemoveRoleAssignment}
                  />
                ) : (
                  <section className="bg-white border border-slate-200 rounded-xl p-8 max-w-2xl mx-auto text-center space-y-3">
                    <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
                      <Lock className="w-5 h-5" />
                    </div>
                    <h2
                      className="text-base font-semibold text-slate-900"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      Restricted Access · Access Control
                    </h2>
                    <p className="text-xs text-slate-600 leading-relaxed max-w-md mx-auto">
                      Centralized Access Control is available exclusively to Super Users and State Heads. Coordinators cannot view or modify role assignments or sheet edit grants.
                    </p>
                  </section>
                ))}

              {activeTab === 'docs' && (
                <DocumentationView
                  role={activeRole}
                  activeState={activeState}
                  canAccessCapi={canAccessCapiSheet}
                  canEditPlanning={hasPlanningEditAccess}
                  context="workspace"
                  onNavigateTab={(tab) => {
                    if (tab === 'main' || tab === 'map') {
                      handleBackToMainPage('map');
                    } else {
                      navigateToTab(parseTabParam(tab));
                    }
                  }}
                  onBackToMain={() => handleBackToMainPage('map')}
                  onBackStep={tabHistory.length > 0 ? handleBackStep : undefined}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {modalState.open && isLeadership && (
        <AgentModal
          mode={modalState.mode}
          initialAgent={modalState.agent}
          activeState={modalState.defaultState || activeState}
          assignedState={assignedState}
          nextSrNo={nextSrNo}
          knownCoordinators={coordinatorsForActiveState}
          existingIds={existingIds}
          onClose={() => setModalState({ open: false, mode: 'create', agent: null })}
          onSave={handleSaveAgent}
          onDelete={handleDeleteAgent}
        />
      )}
    </div>
  );
}
