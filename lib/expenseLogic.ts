import {
  ALL_STATES_SCOPE,
  DEFAULT_STATE,
  hasNationalAccess,
  isStateLeadership,
  normalizeIndianState,
} from './indiaStates';
import type {
  AllowanceRecord,
  AllowanceType,
  ExpenseStatus,
  ExpenseTotals,
  ReimbursementCategory,
  ReimbursementRecord,
  UserRole,
} from './types';

export const REIMBURSEMENT_CATEGORIES: ReimbursementCategory[] = [
  'Travel / Fuel',
  'Lodging & Meals',
  'Mobile & Data',
  'Stationery & Print',
  'Other',
];

export const ALLOWANCE_TYPES: AllowanceType[] = [
  'Daily Field Allowance',
  'Team Leader Stipend',
  'Internet & Phone',
  'Travel Allowance',
  'Special Incentive',
];

export const EXPENSE_LIMITS = {
  maxAmount: 1000000,
  descriptionMax: 300,
  receiptRefMax: 100,
  notesMax: 300,
  reviewNoteMax: 300,
  proofUrlMax: 1000,
  proofNameMax: 160,
} as const;

const UPLOADED_PROOF_PATH_RE =
  /^\/api\/proofs\/[0-9a-fA-F-]{36}\.(jpg|png|webp|gif)$/;

export function validateProofUrl(rawUrl: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }
  if (trimmed.length > EXPENSE_LIMITS.proofUrlMax) {
    return {
      valid: false,
      normalized: '',
      error: `Image link cannot exceed ${EXPENSE_LIMITS.proofUrlMax} characters.`,
    };
  }
  if (/[\s<>"']/.test(trimmed)) {
    return {
      valid: false,
      normalized: '',
      error: 'Enter a valid image URL without spaces.',
    };
  }
  if (UPLOADED_PROOF_PATH_RE.test(trimmed)) {
    return { valid: true, normalized: trimmed };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        valid: false,
        normalized: '',
        error: 'Image link must start with https:// or http://.',
      };
    }
    return { valid: true, normalized: parsed.toString() };
  } catch {
    return {
      valid: false,
      normalized: '',
      error: 'Enter a valid image link starting with https:// or http://.',
    };
  }
}

export function getSafeProofHref(rawUrl?: string): string {
  if (!rawUrl) return '';
  const check = validateProofUrl(rawUrl);
  return check.valid ? check.normalized : '';
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function scopeExpensesByRole<T extends { coordinatorName: string; state?: string }>(
  items: T[],
  role: UserRole,
  coordinatorName: string,
  assignedState: string = ALL_STATES_SCOPE,
  activeState?: string,
): T[] {
  const national = hasNationalAccess(role, assignedState);
  const targetStateFilter = national
    ? activeState && activeState.trim().toUpperCase() !== ALL_STATES_SCOPE
      ? normalizeIndianState(activeState)
      : null
    : normalizeIndianState(assignedState, '');

  const stateMatched = targetStateFilter
    ? items.filter((item) => normalizeIndianState(item.state, DEFAULT_STATE) === targetStateFilter)
    : national
      ? items
      : [];

  if (isStateLeadership(role)) return stateMatched;

  const target = coordinatorName.trim().toLowerCase();
  if (!target) return [];
  return stateMatched.filter((item) => item.coordinatorName.trim().toLowerCase() === target);
}

export function filterExpenses<
  T extends {
    state?: string;
    coordinatorName: string;
    agentCode: string;
    agentName: string;
    teamCode: string;
    status: ExpenseStatus;
    description?: string;
    notes?: string;
    category?: string;
    allowanceType?: string;
    receiptRef?: string;
  },
>(
  items: T[],
  role: UserRole,
  sessionCoordinatorName: string,
  opts: {
    search: string;
    status: 'ALL' | ExpenseStatus;
    coordinator: string;
  },
  assignedState: string = ALL_STATES_SCOPE,
  activeState?: string,
): T[] {
  const scoped = scopeExpensesByRole(
    items,
    role,
    sessionCoordinatorName,
    assignedState,
    activeState,
  );
  const q = opts.search.trim().toLowerCase();
  return scoped.filter((item) => {
    if (opts.status !== 'ALL' && item.status !== opts.status) return false;
    if (isStateLeadership(role) && opts.coordinator !== 'ALL') {
      if (item.coordinatorName !== opts.coordinator) return false;
    }
    if (q) {
      const hay = `${item.state ?? ''} ${item.coordinatorName} ${item.agentCode} ${item.agentName} ${item.teamCode} ${item.description ?? ''} ${item.notes ?? ''} ${item.category ?? ''} ${item.allowanceType ?? ''} ${item.receiptRef ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function computeExpenseTotals<T extends { amount: number; status: ExpenseStatus }>(
  items: T[],
): ExpenseTotals {
  let pendingCount = 0;
  let approvedCount = 0;
  let rejectedCount = 0;
  let totalAmount = 0;
  let pendingAmount = 0;
  let approvedAmount = 0;

  for (const item of items) {
    const amt = Number.isFinite(item.amount) ? item.amount : 0;
    totalAmount += amt;
    if (item.status === 'Pending') {
      pendingCount++;
      pendingAmount += amt;
    } else if (item.status === 'Approved') {
      approvedCount++;
      approvedAmount += amt;
    } else if (item.status === 'Rejected') {
      rejectedCount++;
    }
  }

  return {
    totalCount: items.length,
    pendingCount,
    approvedCount,
    rejectedCount,
    totalAmount,
    pendingAmount,
    approvedAmount,
  };
}

export function validateReimbursementInput(input: {
  coordinatorName: string;
  expenseDate: string;
  amount: string | number;
  description: string;
  proofUrl?: string;
}): { valid: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const numericAmount =
    typeof input.amount === 'number' ? input.amount : Number.parseFloat(input.amount);

  if (!input.coordinatorName.trim()) {
    errors.coordinatorName = 'Reporting coordinator is required.';
  }
  if (!input.expenseDate.trim()) {
    errors.expenseDate = 'Expense date is required.';
  }
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    errors.amount = 'Enter an amount greater than 0.';
  } else if (numericAmount > EXPENSE_LIMITS.maxAmount) {
    errors.amount = `Amount cannot exceed ${formatInr(EXPENSE_LIMITS.maxAmount)}.`;
  }
  if (!input.description.trim()) {
    errors.description = 'Description is required.';
  } else if (input.description.trim().length > EXPENSE_LIMITS.descriptionMax) {
    errors.description = `Description cannot exceed ${EXPENSE_LIMITS.descriptionMax} characters.`;
  }
  if (input.proofUrl) {
    const proofCheck = validateProofUrl(input.proofUrl);
    if (!proofCheck.valid && proofCheck.error) {
      errors.proofUrl = proofCheck.error;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateAllowanceInput(input: {
  coordinatorName: string;
  effectiveDate: string;
  amount: string | number;
  notes?: string;
  proofUrl?: string;
}): { valid: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const numericAmount =
    typeof input.amount === 'number' ? input.amount : Number.parseFloat(input.amount);

  if (!input.coordinatorName.trim()) {
    errors.coordinatorName = 'Reporting coordinator is required.';
  }
  if (!input.effectiveDate.trim()) {
    errors.effectiveDate = 'Date is required.';
  }
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    errors.amount = 'Enter an amount greater than 0.';
  } else if (numericAmount > EXPENSE_LIMITS.maxAmount) {
    errors.amount = `Amount cannot exceed ${formatInr(EXPENSE_LIMITS.maxAmount)}.`;
  }
  if ((input.notes ?? '').trim().length > EXPENSE_LIMITS.notesMax) {
    errors.notes = `Notes cannot exceed ${EXPENSE_LIMITS.notesMax} characters.`;
  }
  if (input.proofUrl) {
    const proofCheck = validateProofUrl(input.proofUrl);
    if (!proofCheck.valid && proofCheck.error) {
      errors.proofUrl = proofCheck.error;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export const SEED_REIMBURSEMENTS: ReimbursementRecord[] = [
  {
    id: 'reimb_sony_1',
    state: 'Uttarakhand',
    coordinatorName: 'Sony Amar',
    agentCode: 'KAF-740',
    agentName: 'Abhishek Kumar Suman',
    teamCode: 'UTF062',
    category: 'Travel / Fuel',
    expenseDate: '2026-12-12',
    amount: 1250,
    description: 'Field cluster travel across Haridwar & Roorkee route',
    receiptRef: 'UPI-88412',
    status: 'Approved',
    reviewNote: 'Verified against field visit log',
    submittedByUid: 'sandbox_sony',
  },
  {
    id: 'reimb_manish_1',
    state: 'Uttarakhand',
    coordinatorName: 'Manish Awasthi',
    agentCode: 'KAF-4681',
    agentName: 'Devesh kashyap',
    teamCode: 'UTF061',
    category: 'Stationery & Print',
    expenseDate: '2026-12-13',
    amount: 640,
    description: 'Onboarding consent forms and ID printouts for UTF061',
    receiptRef: 'INV-3029',
    status: 'Pending',
    reviewNote: '',
    submittedByUid: 'sandbox_manish',
  },
  {
    id: 'reimb_rishav_1',
    state: 'Uttarakhand',
    coordinatorName: 'Rishav',
    agentCode: 'KAF-9053',
    agentName: 'Shivangi Kapoor',
    teamCode: 'UTF038',
    category: 'Lodging & Meals',
    expenseDate: '2026-12-11',
    amount: 2100,
    description: 'Overnight field audit stay in Haldwani',
    receiptRef: 'HTL-419',
    status: 'Approved',
    reviewNote: 'Approved for December audit cycle',
    submittedByUid: 'sandbox_rishav',
  },
  {
    id: 'reimb_aakriti_1',
    state: 'Uttarakhand',
    coordinatorName: 'Aakriti Aggarwal',
    agentCode: 'KAF-9315',
    agentName: 'Varsha Verma',
    teamCode: 'UTF083',
    category: 'Mobile & Data',
    expenseDate: '2026-12-14',
    amount: 499,
    description: 'Monthly field reporting data pack recharge',
    receiptRef: 'JIO-7712',
    status: 'Pending',
    reviewNote: '',
    submittedByUid: 'sandbox_aakriti',
  },
  {
    id: 'reimb_up_priya_1',
    state: 'Uttar Pradesh',
    coordinatorName: 'Priya Tiwari',
    agentCode: 'UPF-101',
    agentName: 'Ankit Sharma',
    teamCode: 'UPF011',
    category: 'Travel / Fuel',
    expenseDate: '2026-12-13',
    amount: 1420,
    description: 'Lucknow to Kanpur district route inspection fuel',
    receiptRef: 'HPCL-5510',
    status: 'Pending',
    reviewNote: '',
    submittedByUid: 'sandbox_priya_up',
  },
  {
    id: 'reimb_mh_sneha_1',
    state: 'Maharashtra',
    coordinatorName: 'Sneha Kulkarni',
    agentCode: 'MHF-201',
    agentName: 'Omkar Patil',
    teamCode: 'MHF004',
    category: 'Lodging & Meals',
    expenseDate: '2026-12-12',
    amount: 1850,
    description: 'Pune field team onboarding workshop logistics',
    receiptRef: 'INV-9921',
    status: 'Approved',
    reviewNote: 'Approved by Maharashtra State Head',
    submittedByUid: 'sandbox_sneha_mh',
  },
];

export const SEED_ALLOWANCES: AllowanceRecord[] = [
  {
    id: 'allow_sony_1',
    state: 'Uttarakhand',
    coordinatorName: 'Sony Amar',
    agentCode: 'KAF-740',
    agentName: 'Abhishek Kumar Suman',
    teamCode: 'UTF062',
    allowanceType: 'Team Leader Stipend',
    effectiveDate: '2026-12-14',
    amount: 1500,
    notes: 'Bi-weekly Team Leader supervision allowance',
    status: 'Approved',
    reviewNote: 'Approved for December first half',
    submittedByUid: 'sandbox_sony',
  },
  {
    id: 'allow_manish_1',
    state: 'Uttarakhand',
    coordinatorName: 'Manish Awasthi',
    agentCode: 'KAF-9036',
    agentName: 'Suraj Ram',
    teamCode: 'UTF036',
    allowanceType: 'Daily Field Allowance',
    effectiveDate: '2026-12-14',
    amount: 450,
    notes: '3-day remote deployment field allowance',
    status: 'Pending',
    reviewNote: '',
    submittedByUid: 'sandbox_manish',
  },
  {
    id: 'allow_rishav_1',
    state: 'Uttarakhand',
    coordinatorName: 'Rishav',
    agentCode: 'KAF-9923',
    agentName: 'Anuj',
    teamCode: 'UTF105',
    allowanceType: 'Travel Allowance',
    effectiveDate: '2026-12-13',
    amount: 900,
    notes: 'New team UTF105 onboarding conveyance',
    status: 'Pending',
    reviewNote: '',
    submittedByUid: 'sandbox_rishav',
  },
  {
    id: 'allow_up_arjun_1',
    state: 'Uttar Pradesh',
    coordinatorName: 'Arjun Verma',
    agentCode: 'UPF-104',
    agentName: 'Deepak Mishra',
    teamCode: 'UPF024',
    allowanceType: 'Team Leader Stipend',
    effectiveDate: '2026-12-14',
    amount: 1600,
    notes: 'Varanasi cluster December stipend',
    status: 'Pending',
    reviewNote: '',
    submittedByUid: 'sandbox_arjun_up',
  },
  {
    id: 'allow_rj_meera_1',
    state: 'Rajasthan',
    coordinatorName: 'Meera Rathore',
    agentCode: 'RJF-401',
    agentName: 'Devendra Shekhawat',
    teamCode: 'RJF005',
    allowanceType: 'Daily Field Allowance',
    effectiveDate: '2026-12-14',
    amount: 750,
    notes: 'Jaipur North cluster daily field allowance',
    status: 'Approved',
    reviewNote: 'Verified by Rajasthan State Head',
    submittedByUid: 'sandbox_meera_rj',
  },
];

export function buildAllIndiaSeedReimbursements(
  agents: Array<{
    state: string;
    coordinatorName: string;
    employeeCode: string;
    agentName: string;
    teamCode: string;
    projectArea: string;
  }>,
): ReimbursementRecord[] {
  const existingStates = new Set(SEED_REIMBURSEMENTS.map((r) => normalizeIndianState(r.state)));
  const extra: ReimbursementRecord[] = [];

  for (const agent of agents) {
    const state = normalizeIndianState(agent.state, DEFAULT_STATE);
    const coord = agent.coordinatorName.trim();
    if (!coord || existingStates.has(state)) continue;
    existingStates.add(state);

    const slug = state.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    extra.push({
      id: `reimb_seed_${slug}`,
      state,
      coordinatorName: coord,
      agentCode: agent.employeeCode,
      agentName: agent.agentName || 'Field Lead',
      teamCode: agent.teamCode || 'TEAM',
      category: 'Travel / Fuel',
      expenseDate: '2026-12-13',
      amount: 980,
      description: `${agent.projectArea || state} local field travel & cluster verification`,
      receiptRef: `TRV-${agent.employeeCode}`,
      status: 'Pending',
      reviewNote: '',
      submittedByUid: `sandbox_${slug}`,
    });
  }

  return [...SEED_REIMBURSEMENTS, ...extra];
}

export function buildAllIndiaSeedAllowances(
  agents: Array<{
    state: string;
    coordinatorName: string;
    employeeCode: string;
    agentName: string;
    teamCode: string;
    projectArea: string;
  }>,
): AllowanceRecord[] {
  const existingStates = new Set(SEED_ALLOWANCES.map((r) => normalizeIndianState(r.state)));
  const extra: AllowanceRecord[] = [];

  for (const agent of agents) {
    const state = normalizeIndianState(agent.state, DEFAULT_STATE);
    const coord = agent.coordinatorName.trim();
    if (!coord || existingStates.has(state)) continue;
    existingStates.add(state);

    const slug = state.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    extra.push({
      id: `allow_seed_${slug}`,
      state,
      coordinatorName: coord,
      agentCode: agent.employeeCode,
      agentName: agent.agentName || 'Field Lead',
      teamCode: agent.teamCode || 'TEAM',
      allowanceType: 'Daily Field Allowance',
      effectiveDate: '2026-12-14',
      amount: 650,
      notes: `${agent.projectArea || state} field reporting & daily conveyance allowance`,
      status: 'Pending',
      reviewNote: '',
      submittedByUid: `sandbox_${slug}`,
    });
  }

  return [...SEED_ALLOWANCES, ...extra];
}
