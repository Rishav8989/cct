'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  CalendarRange,
  ClipboardList,
  Database,
  FileSpreadsheet,
  Lock,
  Map as MapIcon,
  Receipt,
  Search,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react';
import { getRoleDisplayLabel, isStateLeadership } from '@/lib/indiaStates';
import type { UserRole } from '@/lib/types';

interface DocumentationViewProps {
  role: UserRole;
  activeState: string;
  canAccessCapi: boolean;
  canEditPlanning: boolean;
  context?: 'main' | 'workspace';
  initialChapterId?: string | null;
  onNavigateTab: (tab: string) => void;
  onBackToMain?: () => void;
  onBackStep?: () => void;
}

interface DocChapter {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  keywords: string[];
  quickAction?: {
    label: string;
    tab: string;
    requiresLeadership?: boolean;
    requiresCapi?: boolean;
  };
  steps: {
    heading: string;
    detail: string;
  }[];
  notes?: string[];
}

export const DOC_CHAPTERS: DocChapter[] = [
  {
    id: 'overview',
    number: '01',
    title: 'Platform Overview & Quick Start',
    subtitle: 'How CCT India Operations organizes 36 States & UTs, Main Page Map login, and Documentation.',
    keywords: [
      'start',
      'overview',
      'india map',
      'cloud',
      'google',
      'sandbox',
      'login',
      'states',
      'uttarakhand',
      'back',
      'main page',
    ],
    quickAction: { label: 'Open India Map (Main Page)', tab: 'main' },
    steps: [
      {
        heading: 'Main Page India Map & Sign-In',
        detail:
          'The interactive 36-State India Map sits on the Main Page alongside role login. Select any State or Union Territory on the map, choose Coordinator, State Head, or Super User right inside the login panel, and enter either Cloud Mode (Google Sign-In) or Sandbox Mode.',
      },
      {
        heading: 'Back Navigation & Main Page Return',
        detail:
          'Every workspace view provides a Back button to step back to your previous sheet and a Main Page button in the top bar and sidebar so you can return to the India Map, switch roles, or read Documentation anytime.',
      },
      {
        heading: 'Consistent State Context',
        detail:
          'Your selected state governs Attendance, Team Summary, Morning Update, Reimbursements, Allowances, CAPI Input Sheet, and Planning Sheet. Super Users can switch across all 36 states from the top header dropdown or by returning to the Main Page map.',
      },
    ],
  },
  {
    id: 'roles',
    number: '02',
    title: '3-Tier Role Hierarchy & Access Control',
    subtitle: 'Super User sits above State Head and governs State Head & Coordinator permissions from one page.',
    keywords: [
      'super user',
      'super_admin',
      'state head',
      'coordinator',
      'permissions',
      'access control',
      'revoke',
      'grant',
      'roles',
    ],
    quickAction: { label: 'Open Access Control', tab: 'roles', requiresLeadership: true },
    steps: [
      {
        heading: 'Super User (Main Page Login Authority)',
        detail:
          'Super User sign-in lives exclusively on the Main Page login panel (never in the side panel). Super Users hold unrestricted access across all 36 States & UTs and are the only role permitted in Access Control to add, edit, suspend, or remove State Head accounts and toggle State Head CAPI or Planning edit rights.',
      },
      {
        heading: 'State Head (State Operations Lead)',
        detail:
          'Manages all teams, attendance, expense approvals, and Coordinator role assignments within their assigned state. State Heads receive CAPI Input Sheet and Planning Sheet edit rights by default, but a Super User can revoke either right at any time (reverting Planning to View Only or hiding CAPI). State Head rows appear read-only to other State Heads.',
      },
      {
        heading: 'Coordinator (Field Team Manager)',
        detail:
          'Scoped strictly to their assigned state and team. Coordinators mark daily attendance, write Morning Update operational remarks for their teams, submit reimbursement/allowance claims with receipt proofs, and view the Planning Sheet. CAPI Input Sheet access and Planning Sheet edit rights are granted individually by a State Head or Super User.',
      },
    ],
    notes: [
      'Every permission change made in Access Control updates immediately in Sandbox Mode and writes to Firestore /roleAssignments in Cloud Mode.',
      'Root Super User accounts cannot be accidentally deleted from the directory.',
    ],
  },
  {
    id: 'attendance',
    number: '03',
    title: 'Attendance Sheet, Team Summary & Morning Update',
    subtitle: 'Daily field attendance coding, active-date cutoff tracking, and Morning Update briefs.',
    keywords: [
      'attendance',
      'present',
      'absent',
      'pnw',
      'left job',
      'team summary',
      'morning update',
      'whatsapp',
      'brief',
      'remarks',
    ],
    quickAction: { label: 'Open Attendance Sheet', tab: 'sheet' },
    steps: [
      {
        heading: 'Daily Attendance Codes (Dec 1–31)',
        detail:
          'Click any day cell to mark P (Present), PNW (Present but not Working), A (Absent), LJ (Left Job), NA, or Blank. Switch the date window between Recent 8 Days, Dec 1–15, Dec 16–31, or All 31 Days, and adjust the Active Date cutoff to track blank cells accurately.',
      },
      {
        heading: 'Team Summary Drill-Down',
        detail:
          'Review active headcount, present count on cutoff date, blank marks, and pending contracts per Coordinator. Click Open Sheet on any coordinator row to filter the Attendance Sheet straight to that team.',
      },
      {
        heading: 'Morning Update Generator',
        detail:
          'Automatically pulls active teams (excluding inactive-only rosters) for the chosen date and field/zone. Columns 1–11 stay locked to guarantee clean structure while only Operational Remarks is editable. Use Copy Morning Update for WhatsApp or Export Morning Update CSV.',
      },
    ],
  },
  {
    id: 'expenses',
    number: '04',
    title: 'Reimbursements & Allowances with Proof Attachments',
    subtitle: 'Submitting claims with bill photos or receipt links and managing State Head approvals.',
    keywords: [
      'reimbursement',
      'allowance',
      'expense',
      'claim',
      'receipt',
      'proof',
      'upload',
      'approve',
      'reject',
      'inr',
    ],
    quickAction: { label: 'Open Reimbursements', tab: 'reimbursements' },
    steps: [
      {
        heading: 'Submitting Claims & Attaching Proofs',
        detail:
          'Select the team or specific agent, category/allowance type, date, INR amount, and optional Bill/UPI reference. Attach proof either by uploading an image file (JPG/PNG/WebP/GIF up to 5 MB) or pasting a receipt link (https://...).',
      },
      {
        heading: 'Proof Preview Modal',
        detail:
          'Every entry with an attached receipt displays a View Proof button that opens an in-app preview modal with direct link access so reviewers can inspect bills without leaving the table.',
      },
      {
        heading: 'Approval & Deletion Rules',
        detail:
          'Coordinators can submit claims for their own team and delete only their own Pending entries. State Heads and Super Users can filter across all coordinators, approve or reject claims, and remove entries.',
      },
    ],
  },
  {
    id: 'capi',
    number: '05',
    title: 'CAPI Input Sheet & Multi-Tab Excel Workbooks',
    subtitle: 'AC caste demographic shares, AC Summary, Caste Master dictionary, and importing multi-tab .xlsx files.',
    keywords: [
      'capi',
      'caste',
      'master',
      'ac summary',
      'excel',
      'xlsx',
      'tabs',
      'workbook',
      'import',
      'demographic',
      'uttarakhand',
    ],
    quickAction: { label: 'Open CAPI Input Sheet', tab: 'capi', requiresCapi: true },
    steps: [
      {
        heading: 'Built-In Workbook Tabs',
        detail:
          'Use the sheet tab bar at the top of CAPI Input Sheet to switch between AC Caste Sheet (editable AC × Caste demographic rows), AC Summary (per-AC totals and 100% validation audit), and Caste Master (all 73 standardized caste groups extracted from the workbook reference columns, with one-click View in ACs drill-down).',
      },
      {
        heading: 'Importing Multi-Tab Excel (.xlsx) & Extra CSV Tabs',
        detail:
          'Click + Import Tab to upload either a multi-worksheet Excel workbook (.xlsx / .xls) or an extra CSV sheet. When you upload a multi-tab Excel file, every additional worksheet is automatically created as its own persistent tab right beside Caste Master—with inline cell editing, Add Row, Add Column, Delete Row, and Export CSV.',
      },
      {
        heading: 'Creating Custom Blank Tabs',
        detail:
          'Click Blank Tab to spin up a new structured table tab inside the CAPI workbook (for example: Booth Sampling, QA Checklist, or Religion Split) and edit or export it alongside the main sheet.',
      },
    ],
    notes: [
      'Access to the CAPI Input Sheet is restricted to Super Users, authorized State Heads, and selected Coordinators granted access in Access Control.',
    ],
  },
  {
    id: 'planning',
    number: '06',
    title: 'Planning Sheet & Baseline CAPI Survey Tracking',
    subtitle: 'AC baseline survey targets, Daily Remarks Log, Zone & Coordinator Workload, and extra workbook tabs.',
    keywords: [
      'planning',
      'baseline',
      'survey',
      'target',
      'garhwal',
      'kumaon',
      'remarks',
      'workload',
      'excel',
      'xlsx',
      'view only',
      'edit',
    ],
    quickAction: { label: 'Open Planning Sheet', tab: 'planning' },
    steps: [
      {
        heading: 'AC Baseline Plan (Main Tab)',
        detail:
          'Tracks every Assembly Constituency across Zone, District, PC Name, Target, Day-1 through Day-4 progress, Total Completed, Completion %, Survey Status (Completed / Ongoing / Yet to Start / On Hold), Assigned Coordinator, and Daily Remarks.',
      },
      {
        heading: 'Daily Remarks Log & Zone/Coordinator Workload Tabs',
        detail:
          'Switch to Daily Remarks Log to read full unwrapped operational notes per AC (with direct Edit Remark shortcuts for editors). Switch to Zone & Coordinator Workload to monitor district-by-district and coordinator-by-coordinator completion percentages and export summary CSVs.',
      },
      {
        heading: 'View Only vs. Edit Access & Multi-Tab Excel Imports',
        detail:
          'All state members can view the Planning Sheet and its extra tabs. Editors (Super Users, authorized State Heads, and selected Coordinators) can add/edit/delete rows, upload multi-tab .xlsx Excel workbooks via + Import Tab, or create custom Blank Tabs.',
      },
    ],
  },
  {
    id: 'security',
    number: '07',
    title: 'Data Security, Cloud Sync & CSV/Excel Templates',
    subtitle: 'Firestore enforcement, state isolation, and column header formats for smooth imports.',
    keywords: [
      'security',
      'firestore',
      'rules',
      'csv',
      'template',
      'columns',
      'export',
      'backup',
      'sync',
    ],
    steps: [
      {
        heading: 'Server-Side Firestore Rule Enforcement',
        detail:
          'In Cloud Mode, Firebase Security Rules enforce every role boundary directly on the database: Coordinators can only read/write within their assigned state and team, State Heads cannot modify State Head or Super User accounts, and CAPI/Planning writes require verified active grants.',
      },
      {
        heading: 'Import File Format Guidelines',
        detail:
          'Attendance CSV expects Employee Code, Agent Name, Team Code, Coordinator Name, Status, and date columns (1-Dec-26 to 31-Dec-26). CAPI Input Sheet expects AC No, AC Name, Caste, Percentage, and Category. Planning Sheet expects Zone, District, AC No, AC Name, PC Name, Status, Target, Day 1–4, Coordinator, and Remarks. Any additional Excel worksheet tabs are imported with their exact column headers preserved.',
      },
      {
        heading: 'Exports & Offline Resilience',
        detail:
          'Every major sheet (Attendance, Morning Update, CAPI AC Sheet, Caste Master, Planning Sheet, District Summary, Daily Remarks, and all Custom Workbook Tabs) provides one-click CSV export for archiving or sharing.',
      },
    ],
  },
];

export function DocumentationView({
  role,
  activeState,
  canAccessCapi,
  canEditPlanning,
  context = 'workspace',
  initialChapterId = null,
  onNavigateTab,
  onBackToMain,
  onBackStep,
}: DocumentationViewProps) {
  const [search, setSearch] = useState('');
  const [activeChapterId, setActiveChapterId] = useState<string>(initialChapterId || 'overview');

  const isLeadership = isStateLeadership(role);
  const isMainPage = context === 'main';

  useEffect(() => {
    if (!initialChapterId) return;
    setActiveChapterId(initialChapterId);
    const timer = window.setTimeout(() => {
      const el = document.getElementById(`doc-chapter-${initialChapterId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [initialChapterId]);

  const filteredChapters = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return DOC_CHAPTERS;
    return DOC_CHAPTERS.filter(
      (ch) =>
        ch.title.toLowerCase().includes(q) ||
        ch.subtitle.toLowerCase().includes(q) ||
        ch.keywords.some((kw) => kw.includes(q)) ||
        ch.steps.some(
          (st) =>
            st.heading.toLowerCase().includes(q) || st.detail.toLowerCase().includes(q),
        ) ||
        (ch.notes ?? []).some((n) => n.toLowerCase().includes(q)),
    );
  }, [search]);

  const scrollToChapter = (id: string) => {
    setActiveChapterId(id);
    const el = document.getElementById(`doc-chapter-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <section className="space-y-5" data-testid="documentation-view">
      {/* Header & Search Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              {onBackStep && (
                <button
                  type="button"
                  onClick={onBackStep}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back
                </button>
              )}
              {onBackToMain && (
                <button
                  type="button"
                  data-testid="docs-back-to-map-btn"
                  onClick={onBackToMain}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Main Page &amp; India Map
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <BookOpen className="w-4 h-4 text-teal-700 shrink-0" />
              <h2
                className="text-base sm:text-lg font-semibold text-slate-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                CCT India Operations · Platform Documentation &amp; User Guide
              </h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Complete operational manual covering the 3-tier role hierarchy (Super User, State Head,
              Coordinator), daily attendance &amp; Morning Update workflows, expense proof approvals,
              and multi-tab CAPI &amp; Planning workbooks.
            </p>
          </div>

          <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 space-y-0.5 shrink-0">
            <div className="font-semibold text-slate-900">
              {isMainPage
                ? 'Public Platform Reference'
                : `Current Session: ${getRoleDisplayLabel(role)}`}
            </div>
            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
              {isMainPage
                ? '36 States & UTs · Roles & Workbook Guide'
                : `${activeState} · CAPI ${canAccessCapi ? 'Enabled' : 'Restricted'} · Planning ${
                    canEditPlanning ? 'Edit' : 'View Only'
                  }`}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              data-testid="docs-search-input"
              aria-label="Search documentation"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search topics (e.g. Super User, Excel tabs, Caste Master, Morning Update, Proof)..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          {/* Mobile Chapter Jumper */}
          <div className="lg:hidden w-full sm:w-64">
            <label htmlFor="mobile-doc-chapter" className="sr-only">
              Jump to chapter
            </label>
            <select
              id="mobile-doc-chapter"
              value={activeChapterId}
              onChange={(e) => scrollToChapter(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {DOC_CHAPTERS.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.number}. {ch.title}
                </option>
              ))}
            </select>
          </div>

          <span className="text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
            {filteredChapters.length} / {DOC_CHAPTERS.length} Chapters
          </span>
        </div>
      </div>

      {/* Main Content: Sticky Desktop TOC + Editorial Chapters */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <aside
          aria-label="Documentation chapters"
          className="hidden lg:block lg:col-span-3 sticky top-20 bg-white border border-slate-200 rounded-xl p-3 space-y-1"
        >
          <p className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Table of Contents
          </p>
          {DOC_CHAPTERS.map((ch) => {
            const isActive = activeChapterId === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => scrollToChapter(ch.id)}
                className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition-colors flex items-start gap-2 ${
                  isActive
                    ? 'bg-teal-50 text-teal-900 font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="font-mono text-[11px] text-teal-700 shrink-0 mt-0.5">
                  {ch.number}
                </span>
                <span className="leading-snug">{ch.title}</span>
              </button>
            );
          })}

          <div className="pt-3 mt-2 border-t border-slate-200 px-2.5 space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Quick Launch
            </p>
            <div className="grid grid-cols-1 gap-1">
              {isMainPage ? (
                <button
                  type="button"
                  onClick={() => (onBackToMain ? onBackToMain() : onNavigateTab('main'))}
                  className="flex items-center justify-between px-2 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-50 rounded transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <MapIcon className="w-3.5 h-3.5 text-teal-700" />
                    India Map &amp; Sign In
                  </span>
                  <ArrowLeft className="w-3 h-3 text-teal-700" />
                </button>
              ) : (
                [
                  { label: 'Main Page (India Map)', tab: 'main', icon: MapIcon, show: true },
                  { label: 'Attendance Sheet', tab: 'sheet', icon: FileSpreadsheet, show: true },
                  { label: 'Morning Update', tab: 'morning', icon: Sun, show: true },
                  { label: 'Reimbursements', tab: 'reimbursements', icon: Receipt, show: true },
                  { label: 'CAPI Input Sheet', tab: 'capi', icon: Database, show: canAccessCapi },
                  { label: 'Planning Sheet', tab: 'planning', icon: CalendarRange, show: true },
                  { label: 'Access Control', tab: 'roles', icon: ShieldCheck, show: isLeadership },
                ]
                  .filter((item) => item.show)
                  .map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.tab}
                        type="button"
                        onClick={() =>
                          item.tab === 'main' && onBackToMain
                            ? onBackToMain()
                            : onNavigateTab(item.tab)
                        }
                        className="flex items-center justify-between px-2 py-1.5 text-xs text-slate-600 hover:text-teal-800 hover:bg-slate-50 rounded transition-colors"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Icon className="w-3.5 h-3.5 text-slate-400" />
                          {item.label}
                        </span>
                        <ArrowUpRight className="w-3 h-3 text-slate-400" />
                      </button>
                    );
                  })
              )}
            </div>
          </div>
        </aside>

        <div className="lg:col-span-9 space-y-4">
          {filteredChapters.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-900">
                No documentation chapters match &ldquo;{search}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => setSearch('')}
                className="text-xs font-medium text-teal-800 hover:underline"
              >
                Clear documentation search
              </button>
            </div>
          ) : (
            filteredChapters.map((chapter) => {
              const canLaunch =
                chapter.quickAction &&
                (!chapter.quickAction.requiresLeadership || isLeadership) &&
                (!chapter.quickAction.requiresCapi || canAccessCapi);

              return (
                <article
                  key={chapter.id}
                  id={`doc-chapter-${chapter.id}`}
                  data-testid={`doc-chapter-${chapter.id}`}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden scroll-mt-20"
                >
                  <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/60 flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-teal-800">
                          {chapter.number}.
                        </span>
                        <h3
                          className="text-sm sm:text-base font-semibold text-slate-900"
                          style={{ fontFamily: 'var(--font-display)' }}
                        >
                          {chapter.title}
                        </h3>
                      </div>
                      <p className="text-xs text-slate-500">{chapter.subtitle}</p>
                    </div>

                    {chapter.quickAction &&
                      (isMainPage ? (
                        <button
                          type="button"
                          onClick={() => (onBackToMain ? onBackToMain() : onNavigateTab('main'))}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-white border border-slate-200 rounded-lg hover:bg-teal-50 hover:border-teal-300 transition-colors whitespace-nowrap"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          Sign In on Main Page
                        </button>
                      ) : canLaunch ? (
                        <button
                          type="button"
                          onClick={() =>
                            chapter.quickAction!.tab === 'main' && onBackToMain
                              ? onBackToMain()
                              : onNavigateTab(chapter.quickAction!.tab)
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-white border border-slate-200 rounded-lg hover:bg-teal-50 hover:border-teal-300 transition-colors whitespace-nowrap"
                        >
                          {chapter.quickAction.label}
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 whitespace-nowrap">
                          <Lock className="w-3 h-3" />
                          Restricted for current role
                        </span>
                      ))}
                  </div>

                  <div className="p-5 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {chapter.steps.map((step) => (
                        <div
                          key={step.heading}
                          className="p-3.5 bg-slate-50/70 border border-slate-200 rounded-lg space-y-1.5"
                        >
                          <h4 className="text-xs font-semibold text-slate-900">{step.heading}</h4>
                          <p className="text-xs text-slate-600 leading-relaxed">{step.detail}</p>
                        </div>
                      ))}
                    </div>

                    {chapter.id === 'roles' && (
                      <div className="border border-slate-200 rounded-lg overflow-hidden">
                        <div className="overflow-x-auto">
                          <table className="w-full border-collapse text-left text-xs">
                            <thead>
                              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                                <th className="px-3.5 py-2 font-semibold">Module / Action</th>
                                <th className="px-3.5 py-2 font-semibold">Coordinator</th>
                                <th className="px-3.5 py-2 font-semibold">State Head</th>
                                <th className="px-3.5 py-2 font-semibold">Super User</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 text-slate-700">
                              <tr>
                                <td className="px-3.5 py-2 font-medium">State Scope</td>
                                <td className="px-3.5 py-2">Assigned State</td>
                                <td className="px-3.5 py-2">Assigned State (or All)</td>
                                <td className="px-3.5 py-2 text-teal-800 font-semibold">
                                  All 36 States &amp; UTs
                                </td>
                              </tr>
                              <tr>
                                <td className="px-3.5 py-2 font-medium">
                                  CAPI Input Sheet &amp; Extra Tabs
                                </td>
                                <td className="px-3.5 py-2">Selected only</td>
                                <td className="px-3.5 py-2">Default On (Super revocable)</td>
                                <td className="px-3.5 py-2 text-teal-800 font-semibold">Always</td>
                              </tr>
                              <tr>
                                <td className="px-3.5 py-2 font-medium">
                                  Planning Sheet &amp; Extra Tabs
                                </td>
                                <td className="px-3.5 py-2">View Only (Edit if granted)</td>
                                <td className="px-3.5 py-2">Default Edit (Super revocable)</td>
                                <td className="px-3.5 py-2 text-teal-800 font-semibold">Always</td>
                              </tr>
                              <tr>
                                <td className="px-3.5 py-2 font-medium">
                                  Manage State Head Permissions
                                </td>
                                <td className="px-3.5 py-2 text-slate-400">No</td>
                                <td className="px-3.5 py-2 text-slate-400">No (Read-Only)</td>
                                <td className="px-3.5 py-2 text-teal-800 font-semibold">
                                  Exclusive Control
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {chapter.notes && chapter.notes.length > 0 && (
                      <div className="pt-2 border-t border-slate-100 space-y-1">
                        {chapter.notes.map((note) => (
                          <p
                            key={note}
                            className="text-[11px] text-slate-500 flex items-start gap-2"
                          >
                            <ClipboardList className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
                            <span>{note}</span>
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                </article>
              );
            })
          )}

          {/* Compact Footer Reference */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <span className="inline-flex items-center gap-2">
              <Users className="w-3.5 h-3.5 text-teal-700" />
              Need elevated permissions for CAPI, Planning edits, or State Head access? Contact your
              State Head or Super User.
            </span>
            <button
              type="button"
              onClick={() => (onBackToMain ? onBackToMain() : onNavigateTab('main'))}
              className="inline-flex items-center gap-1.5 font-medium text-teal-800 hover:underline whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Return to Main Page (India Map)
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
