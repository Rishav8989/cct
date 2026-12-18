export type UserRole = 'super_admin' | 'state_head' | 'coordinator';

export type AttendanceStatus =
  | 'Present'
  | 'Present but not Working'
  | 'Absent'
  | 'Left Job'
  | 'NA'
  | '';

export type AgentStatus = 'Active' | 'Inactive' | '';

export type AgentLevel = 'Team Leader' | 'Field Associate' | '';

export interface DecemberDay {
  day: number; // 1..31
  dateLabel: string; // e.g. '1-Dec-26'
  weekdayLabel: string; // e.g. 'Tuesday'
  shortWeekday: string; // e.g. 'Tue'
}

export interface AgentRecord {
  id: string; // Firestore document ID (e.g. 'KAF-740')
  state: string; // Canonical Indian State/UT name (e.g. 'Uttarakhand', 'Uttar Pradesh')
  srNo: number;
  employeeCode: string;
  teamCode: string;
  agentName: string;
  status: AgentStatus;
  projectArea: string;
  levels: AgentLevel;
  reJoiningDate: string;
  exitDate: string;
  coordinatorName: string;
  attendance: Record<string, AttendanceStatus>; // keys '1'..'31'
  additionalRemark: string;
  pendingContract: number; // 0 or 1
  updatedByUid?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface RoleAssignment {
  id: string;
  email: string;
  role: UserRole;
  state: string; // 'ALL' (National Head only) or specific State/UT name
  coordinatorName: string;
  active: boolean;
  canAccessCapiSheet?: boolean;
  canEditPlanningSheet?: boolean;
  assignedByUid?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  state: string; // 'ALL' (National Head) or specific State/UT name
  coordinatorName: string;
  canAccessCapiSheet?: boolean;
  canEditPlanningSheet?: boolean;
}

export interface FilterState {
  search: string;
  status: 'ALL' | 'Active' | 'Inactive' | 'UnassignedStatus';
  teamCode: string;
  coordinator: string;
  level: string;
  pendingContractOnly: boolean;
  blankTodayOnly: boolean;
}

export interface CoordinatorSummary {
  coordinatorName: string;
  state: string;
  totalAgents: number;
  activeAgents: number;
  inactiveAgents: number;
  teamCodes: string[];
  totalPresentDays: number;
  presentToday: number;
  blankToday: number;
  pendingContracts: number;
}

export interface KpiMetrics {
  totalAgents: number;
  activeAgents: number;
  inactiveAgents: number;
  presentToday: number;
  presentButNotWorkingToday: number;
  absentToday: number;
  blankToday: number;
  pendingContracts: number;
  duplicateCodes: number;
}

export interface StateSummary {
  stateName: string;
  code: string;
  regionType: 'State' | 'UT';
  totalAgents: number;
  activeAgents: number;
  presentToday: number;
  blankToday: number;
  coordinatorCount: number;
  coordinators: string[];
  pendingClaims: number;
  pendingClaimAmount: number;
}

export type ExpenseStatus = 'Pending' | 'Approved' | 'Rejected';

export type ReimbursementCategory =
  | 'Travel / Fuel'
  | 'Lodging & Meals'
  | 'Mobile & Data'
  | 'Stationery & Print'
  | 'Other';

export type AllowanceType =
  | 'Daily Field Allowance'
  | 'Team Leader Stipend'
  | 'Internet & Phone'
  | 'Travel Allowance'
  | 'Special Incentive';

export type ProofType = '' | 'upload' | 'link';

export interface ReimbursementRecord {
  id: string;
  state: string;
  coordinatorName: string;
  agentCode: string;
  agentName: string;
  teamCode: string;
  category: ReimbursementCategory;
  expenseDate: string;
  amount: number;
  description: string;
  receiptRef: string;
  proofUrl?: string;
  proofType?: ProofType;
  proofName?: string;
  status: ExpenseStatus;
  reviewNote: string;
  submittedByUid: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AllowanceRecord {
  id: string;
  state: string;
  coordinatorName: string;
  agentCode: string;
  agentName: string;
  teamCode: string;
  allowanceType: AllowanceType;
  effectiveDate: string;
  amount: number;
  notes: string;
  proofUrl?: string;
  proofType?: ProofType;
  proofName?: string;
  status: ExpenseStatus;
  reviewNote: string;
  submittedByUid: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExpenseTotals {
  totalCount: number;
  pendingCount: number;
  approvedCount: number;
  rejectedCount: number;
  totalAmount: number;
  pendingAmount: number;
  approvedAmount: number;
}

export type MorningSurveyStatus = 'Ongoing' | 'Deploying';

export interface TeamFieldMeta {
  zone: string;
  pcName: string;
  district: string;
  acNo: string;
  acName: string;
  acStartDate?: string;
  defaultRemark?: string;
}

export interface MorningUpdateRow {
  srNo: number;
  state: string;
  zone: string;
  pcName: string;
  district: string;
  acNo: string;
  acName: string;
  teamCode: string;
  teamCoordinator: string;
  teamStrength: number;
  presentOnDate: number;
  surveyStatus: MorningSurveyStatus;
  acStartDate: string;
  operationalRemarks: string;
  fieldKey: string;
  fieldLabel: string;
}

export interface MorningUpdateRemarkRecord {
  id: string;
  state: string;
  updateDate: string;
  teamCode: string;
  coordinatorName: string;
  operationalRemarks: string;
  updatedByUid?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type CapiCategory = 'GEN' | 'SC' | 'ST' | 'OBC' | 'MIN' | '';

export interface CapiInputEntry {
  id: string;
  state: string;
  acNo: number;
  acName: string;
  caste: string;
  category: CapiCategory;
  castePercentage: number;
  totalVoterByCaste: number;
  totalVotersPerAc: number;
  updatedByUid?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CapiFilterState {
  search: string;
  acNo: string; // 'ALL' or stringified acNo
  category: 'ALL' | 'UNASSIGNED' | Exclude<CapiCategory, ''>;
}

export interface CapiAcSummary {
  acNo: number;
  acName: string;
  entryCount: number;
  totalPercentage: number;
  totalMappedVoters: number;
  totalVotersPerAc: number;
  topCaste: string;
  topCastePercentage: number;
}

export interface CapiCategoryBreakdown {
  category: CapiCategory;
  label: string;
  voters: number;
  rowCount: number;
  sharePercent: number;
}

export interface CapiKpiMetrics {
  acCount: number;
  entryCount: number;
  uniqueCasteCount: number;
  totalElectorate: number;
  mappedVotersTotal: number;
  categoryBreakdown: CapiCategoryBreakdown[];
}

export interface CapiMasterCasteSeed {
  caste: string;
  category: CapiCategory;
}

export interface CapiMasterCasteEntry {
  caste: string;
  category: CapiCategory;
  acCount: number;
  totalVoters: number;
  avgPercentage: number;
  inMasterSheet: boolean;
}

export type PlanningPriority = 'P1' | 'P2' | 'P3' | '';

export type PlanningSurveyStatus = 'Completed' | 'Ongoing' | 'Pending' | 'On Hold';

export type PlanningQuestionnaireStatus =
  | 'Pending'
  | 'In Progress'
  | 'Approved'
  | 'Completed'
  | '';

export type PlanningQuestionnaireQc = 'Pending' | 'Pass' | 'Rework' | '';

export interface PlanningSheetEntry {
  id: string;
  state: string;
  srNo: number;
  zone: string;
  district: string;
  pcNo: number;
  pcName: string;
  acNo: number;
  acName: string;
  priority: PlanningPriority;
  sequence: number;
  teamCode: string;
  coordinator: string;
  teamStrength: number;
  surveyStatus: PlanningSurveyStatus;
  acStartDate: string;
  acClosureDate: string;
  noOfDays: number;
  dailyRemarks: string;
  teamType: string;
  acType: string;
  questionnaireStatus: PlanningQuestionnaireStatus;
  questionnaireLink: string;
  questionnaireQc: PlanningQuestionnaireQc;
  updatedByUid?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PlanningFilterState {
  search: string;
  zone: string;
  district: string;
  priority: 'ALL' | 'P1' | 'P2' | 'P3';
  surveyStatus: 'ALL' | PlanningSurveyStatus;
  coordinator: string;
}

export interface PlanningZoneSummary {
  zone: string;
  total: number;
  completed: number;
  ongoing: number;
  pending: number;
}

export interface PlanningKpiMetrics {
  totalAcs: number;
  completedAcs: number;
  ongoingAcs: number;
  pendingAcs: number;
  onHoldAcs: number;
  completionPercent: number;
  p1Count: number;
  p2Count: number;
  p3Count: number;
  totalTeamStrength: number;
  avgDays: number;
  zoneBreakdown: PlanningZoneSummary[];
}

export interface PlanningDistrictSummary {
  zone: string;
  district: string;
  totalAcs: number;
  completedAcs: number;
  ongoingAcs: number;
  pendingAcs: number;
  onHoldAcs: number;
  p1Count: number;
  p2Count: number;
  p3Count: number;
  totalStrength: number;
  avgDays: number;
  completionPercent: number;
}

export interface PlanningCoordinatorWorkload {
  coordinator: string;
  zones: string[];
  teamCodes: string[];
  totalAcs: number;
  completedAcs: number;
  ongoingAcs: number;
  pendingAcs: number;
  totalStrength: number;
}

export type SheetWorkbookType = 'capi' | 'planning';

export interface CustomSheetTab {
  id: string;
  workbook: SheetWorkbookType;
  state: string;
  tabName: string;
  headers: string[];
  rows: Record<string, string>[];
  sourceFileName?: string;
  updatedByUid?: string;
  createdAt?: string;
  updatedAt?: string;
}

