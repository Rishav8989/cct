'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, ImageIcon, Plus, Search, Trash2, XCircle } from 'lucide-react';
import {
  computeExpenseTotals,
  filterExpenses,
  formatInr,
  getSafeProofHref,
  REIMBURSEMENT_CATEGORIES,
  validateReimbursementInput,
} from '@/lib/expenseLogic';
import { isStateLeadership } from '@/lib/indiaStates';
import type {
  AgentRecord,
  ExpenseStatus,
  ProofType,
  ReimbursementCategory,
  ReimbursementRecord,
  UserRole,
} from '@/lib/types';
import { ProofAttachmentInput, ProofPreviewModal } from './ProofAttachment';

interface ReimbursementsViewProps {
  reimbursements: ReimbursementRecord[];
  scopedAgents: AgentRecord[];
  role: UserRole;
  assignedState: string;
  activeState: string;
  sessionCoordinatorName: string;
  knownCoordinators: string[];
  onCreate: (record: ReimbursementRecord) => Promise<void> | void;
  onReview: (id: string, status: ExpenseStatus, reviewNote: string) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
}

export function ReimbursementsView({
  reimbursements,
  scopedAgents,
  role,
  assignedState,
  activeState,
  sessionCoordinatorName,
  knownCoordinators,
  onCreate,
  onReview,
  onDelete,
}: ReimbursementsViewProps) {
  const [coordinatorName, setCoordinatorName] = useState(
    role === 'coordinator' ? sessionCoordinatorName : knownCoordinators[0] || '',
  );
  const [selectedAgentId, setSelectedAgentId] = useState<string>('__TEAM__');
  const [category, setCategory] = useState<ReimbursementCategory>('Travel / Fuel');
  const [expenseDate, setExpenseDate] = useState('2026-12-14');
  const [amount, setAmount] = useState('');
  const [receiptRef, setReceiptRef] = useState('');
  const [description, setDescription] = useState('');
  const [proofType, setProofType] = useState<ProofType>('');
  const [proofUrl, setProofUrl] = useState('');
  const [proofName, setProofName] = useState('');
  const [previewItem, setPreviewItem] = useState<ReimbursementRecord | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ExpenseStatus>('ALL');
  const [coordinatorFilter, setCoordinatorFilter] = useState('ALL');

  const activeCoordinatorForForm =
    role === 'coordinator' ? sessionCoordinatorName : coordinatorName;

  const formAgents = useMemo(() => {
    const target = activeCoordinatorForForm.trim().toLowerCase();
    if (!target) return scopedAgents;
    return scopedAgents.filter(
      (a) => a.coordinatorName.trim().toLowerCase() === target,
    );
  }, [scopedAgents, activeCoordinatorForForm]);

  const filtered = useMemo(
    () =>
      filterExpenses(
        reimbursements,
        role,
        sessionCoordinatorName,
        {
          search,
          status: statusFilter,
          coordinator: coordinatorFilter,
        },
        assignedState,
        activeState,
      ),
    [
      reimbursements,
      role,
      sessionCoordinatorName,
      search,
      statusFilter,
      coordinatorFilter,
      assignedState,
      activeState,
    ],
  );

  const totals = useMemo(() => computeExpenseTotals(filtered), [filtered]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateReimbursementInput({
      coordinatorName: activeCoordinatorForForm,
      expenseDate,
      amount,
      description,
      proofUrl,
    });
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    const matchedAgent =
      selectedAgentId === '__TEAM__'
        ? null
        : scopedAgents.find((a) => a.id === selectedAgentId) ?? null;

    const safeProofUrl = getSafeProofHref(proofUrl);

    setSubmitting(true);
    try {
      const record: ReimbursementRecord = {
        id: `reimb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        state: activeState,
        coordinatorName: activeCoordinatorForForm.trim(),
        agentCode: matchedAgent?.employeeCode ?? 'TEAM',
        agentName: matchedAgent?.agentName || 'Coordinator Team Expense',
        teamCode: matchedAgent?.teamCode ?? '',
        category,
        expenseDate: expenseDate.trim(),
        amount: Math.round(Number.parseFloat(amount) * 100) / 100,
        description: description.trim(),
        receiptRef: receiptRef.trim(),
        proofUrl: safeProofUrl,
        proofType: safeProofUrl ? proofType || 'link' : '',
        proofName: safeProofUrl ? proofName.trim() : '',
        status: 'Pending',
        reviewNote: '',
        submittedByUid: '',
      };
      await onCreate(record);
      setAmount('');
      setReceiptRef('');
      setDescription('');
      setProofType('');
      setProofUrl('');
      setProofName('');
      setErrors({});
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <section
        aria-label="Reimbursement summary"
        className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 overflow-hidden"
      >
        <div className="p-4 sm:px-5 space-y-1 border-b lg:border-b-0 border-r border-slate-200">
          <p className="text-xs font-medium text-slate-500">Total Claims ({activeState})</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {totals.totalCount}
          </p>
        </div>
        <div className="p-4 sm:px-5 space-y-1 border-b lg:border-b-0 lg:border-r border-slate-200">
          <p className="text-xs font-medium text-slate-500">Total Claimed</p>
          <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatInr(totals.totalAmount)}
          </p>
        </div>
        <div className="p-4 sm:px-5 space-y-1 border-r border-slate-200">
          <p className="text-xs font-medium text-slate-500">Pending Review</p>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-amber-700 font-mono tabular-nums">
              {formatInr(totals.pendingAmount)}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {totals.pendingCount} claims
            </span>
          </div>
        </div>
        <div className="p-4 sm:px-5 space-y-1">
          <p className="text-xs font-medium text-slate-500">Approved Amount</p>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
              {formatInr(totals.approvedAmount)}
            </span>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {totals.approvedCount} approved
            </span>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <section className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2
              className="text-base font-semibold text-slate-900"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Add Reimbursement ({activeState})
            </h2>
            <p className="text-xs text-slate-500">
              {role === 'coordinator'
                ? `Log travel, lodging, or field expenses under ${sessionCoordinatorName} in ${activeState}.`
                : `Log or review field expense claims across ${activeState}.`}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            {isStateLeadership(role) ? (
              <div>
                <label
                  htmlFor="reimb-coordinator"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Coordinator *
                </label>
                {knownCoordinators.length > 0 ? (
                  <select
                    id="reimb-coordinator"
                    value={coordinatorName}
                    onChange={(e) => {
                      setCoordinatorName(e.target.value);
                      setSelectedAgentId('__TEAM__');
                      setErrors((prev) => ({ ...prev, coordinatorName: '' }));
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    {knownCoordinators.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="reimb-coordinator"
                    type="text"
                    value={coordinatorName}
                    onChange={(e) => {
                      setCoordinatorName(e.target.value);
                      setErrors((prev) => ({ ...prev, coordinatorName: '' }));
                    }}
                    placeholder={`Enter coordinator in ${activeState}`}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                )}
                {errors.coordinatorName && (
                  <p className="mt-1 text-xs text-red-700">{errors.coordinatorName}</p>
                )}
              </div>
            ) : (
              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  Reporting Coordinator
                </span>
                <div className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-700">
                  {sessionCoordinatorName || 'Unassigned'} · {activeState}
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="reimb-agent"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Agent / Scope
              </label>
              <select
                id="reimb-agent"
                value={selectedAgentId}
                onChange={(e) => setSelectedAgentId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="__TEAM__">Coordinator / Team Expense</option>
                {formAgents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.employeeCode} · {a.agentName || 'Unnamed'} ({a.teamCode || 'No Team'})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="reimb-category"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Category
                </label>
                <select
                  id="reimb-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ReimbursementCategory)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  {REIMBURSEMENT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="reimb-date"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Expense Date *
                </label>
                <input
                  id="reimb-date"
                  type="date"
                  value={expenseDate}
                  onChange={(e) => {
                    setExpenseDate(e.target.value);
                    setErrors((prev) => ({ ...prev, expenseDate: '' }));
                  }}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                {errors.expenseDate && (
                  <p className="mt-1 text-xs text-red-700">{errors.expenseDate}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="reimb-amount"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Amount (INR) *
                </label>
                <input
                  id="reimb-amount"
                  type="number"
                  min={1}
                  step="1"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setErrors((prev) => ({ ...prev, amount: '' }));
                  }}
                  placeholder="e.g. 850"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                {errors.amount && (
                  <p className="mt-1 text-xs text-red-700">{errors.amount}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="reimb-receipt"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Bill / UPI Ref
                </label>
                <input
                  id="reimb-receipt"
                  type="text"
                  maxLength={100}
                  value={receiptRef}
                  onChange={(e) => setReceiptRef(e.target.value)}
                  placeholder="Optional ref #"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="reimb-description"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Description *
              </label>
              <textarea
                id="reimb-description"
                rows={2}
                maxLength={300}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setErrors((prev) => ({ ...prev, description: '' }));
                }}
                placeholder="Purpose of travel or expense..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              {errors.description && (
                <p className="mt-1 text-xs text-red-700">{errors.description}</p>
              )}
            </div>

            <ProofAttachmentInput
              idPrefix="reimb"
              proofType={proofType}
              proofUrl={proofUrl}
              proofName={proofName}
              error={errors.proofUrl}
              onChange={(next) => {
                setProofType(next.proofType);
                setProofUrl(next.proofUrl);
                setProofName(next.proofName);
              }}
              onClearError={() =>
                setErrors((prev) => ({ ...prev, proofUrl: '' }))
              }
            />

            <button
              type="submit"
              disabled={submitting || !activeCoordinatorForForm.trim()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 transition-colors"
            >
              <Plus className="w-4 h-4" />
              {submitting ? 'Submitting Claim...' : 'Submit Reimbursement'}
            </button>
          </form>
        </section>

        <section className="xl:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search reimbursements"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search agent, code, or coordinator..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(['ALL', 'Pending', 'Approved', 'Rejected'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      statusFilter === st
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st === 'ALL' ? 'All' : st}
                  </button>
                ))}
              </div>

              {isStateLeadership(role) && (
                <select
                  aria-label="Filter reimbursements by Coordinator"
                  value={coordinatorFilter}
                  onChange={(e) => setCoordinatorFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="ALL">All Coordinators</option>
                  {knownCoordinators.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs" data-testid="reimbursements-table">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-2.5 font-semibold">Date</th>
                  <th className="px-4 py-2.5 font-semibold">Coordinator &amp; Agent</th>
                  <th className="px-4 py-2.5 font-semibold">Category &amp; Details</th>
                  <th className="px-4 py-2.5 font-semibold text-right font-mono">Amount</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      No reimbursement entries in {activeState} match the current filters.
                    </td>
                  </tr>
                ) : (
                  filtered.map((item) => {
                    const canDelete =
                      isStateLeadership(role) ||
                      (item.status === 'Pending' &&
                        item.coordinatorName.trim().toLowerCase() ===
                          sessionCoordinatorName.trim().toLowerCase());
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono whitespace-nowrap text-slate-600">
                          <div>{item.expenseDate}</div>
                          <div className="text-[11px] text-slate-400">{item.state}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">
                            {item.coordinatorName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {item.agentCode} · {item.agentName}
                            {item.teamCode ? ` · ${item.teamCode}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 max-w-[260px]">
                          <div className="font-medium text-slate-800">{item.category}</div>
                          <div className="text-[11px] text-slate-600">{item.description}</div>
                          {item.receiptRef && (
                            <div className="text-[11px] font-mono text-slate-400">
                              Ref: {item.receiptRef}
                            </div>
                          )}
                          {getSafeProofHref(item.proofUrl) && (
                            <button
                              type="button"
                              onClick={() => setPreviewItem(item)}
                              className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-md hover:bg-teal-100 transition-colors"
                            >
                              <ImageIcon className="w-3 h-3" />
                              View Proof
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatInr(item.amount)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`font-medium ${
                              item.status === 'Approved'
                                ? 'text-emerald-700'
                                : item.status === 'Rejected'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                            }`}
                          >
                            {item.status}
                          </span>
                          {item.reviewNote && (
                            <div className="text-[11px] text-slate-500 max-w-[140px] truncate">
                              {item.reviewNote}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            {isStateLeadership(role) && item.status !== 'Approved' && (
                              <button
                                type="button"
                                aria-label={`Approve claim for ${item.agentName}`}
                                onClick={() =>
                                  onReview(
                                    item.id,
                                    'Approved',
                                    role === 'super_admin'
                                      ? 'Approved by Super User'
                                      : 'Approved by State Head',
                                  )
                                }
                                className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded transition-colors"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                              </button>
                            )}
                            {isStateLeadership(role) && item.status !== 'Rejected' && (
                              <button
                                type="button"
                                aria-label={`Reject claim for ${item.agentName}`}
                                onClick={() =>
                                  onReview(
                                    item.id,
                                    'Rejected',
                                    role === 'super_admin'
                                      ? 'Rejected by Super User'
                                      : 'Rejected by State Head',
                                  )
                                }
                                className="p-1.5 text-red-700 hover:bg-red-50 rounded transition-colors"
                              >
                                <XCircle className="w-4 h-4" />
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                aria-label={`Delete claim ${item.id}`}
                                onClick={() => onDelete(item.id)}
                                className="p-1.5 text-slate-400 hover:text-red-700 rounded transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <ProofPreviewModal
        key={previewItem?.id ?? 'none'}
        open={Boolean(previewItem)}
        title={
          previewItem
            ? `${previewItem.category} · ${formatInr(previewItem.amount)}`
            : ''
        }
        subtitle={
          previewItem
            ? `${previewItem.coordinatorName} · ${previewItem.agentName} · ${previewItem.expenseDate}`
            : ''
        }
        proofUrl={previewItem?.proofUrl ?? ''}
        proofType={previewItem?.proofType}
        proofName={previewItem?.proofName}
        onClose={() => setPreviewItem(null)}
      />
    </div>
  );
}
