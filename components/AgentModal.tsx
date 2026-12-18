'use client';

import React, { useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { validateNewAgentInput } from '@/lib/cctLogic';
import {
  ALL_INDIA_STATES,
  DEFAULT_STATE,
  getStateShape,
  isNationalScope,
  normalizeIndianState,
} from '@/lib/indiaStates';
import type { AgentLevel, AgentRecord, AgentStatus } from '@/lib/types';

interface AgentModalProps {
  mode: 'create' | 'edit';
  initialAgent: AgentRecord | null;
  activeState: string;
  assignedState: string;
  nextSrNo: number;
  knownCoordinators: string[];
  existingIds: Set<string>;
  onClose: () => void;
  onSave: (agent: AgentRecord, isNew: boolean) => Promise<void> | void;
  onDelete?: (agentId: string) => Promise<void> | void;
}

export function AgentModal({
  mode,
  initialAgent,
  activeState,
  assignedState,
  nextSrNo,
  knownCoordinators,
  existingIds,
  onClose,
  onSave,
  onDelete,
}: AgentModalProps) {
  const defaultState = normalizeIndianState(
    initialAgent?.state ?? (!isNationalScope(assignedState) ? assignedState : activeState),
    DEFAULT_STATE,
  );
  const canChangeState = isNationalScope(assignedState) && mode === 'create';

  const [state, setState] = useState<string>(defaultState);
  const [srNo, setSrNo] = useState<number>(initialAgent?.srNo ?? nextSrNo);
  const [employeeCode, setEmployeeCode] = useState(initialAgent?.employeeCode ?? '');
  const [teamCode, setTeamCode] = useState(initialAgent?.teamCode ?? '');
  const [agentName, setAgentName] = useState(initialAgent?.agentName ?? '');
  const [status, setStatus] = useState<AgentStatus>(initialAgent?.status ?? 'Active');
  const [projectArea, setProjectArea] = useState(
    initialAgent?.projectArea ?? defaultState,
  );
  const [levels, setLevels] = useState<AgentLevel>(initialAgent?.levels ?? 'Field Associate');
  const [reJoiningDate, setReJoiningDate] = useState(initialAgent?.reJoiningDate ?? '');
  const [exitDate, setExitDate] = useState(initialAgent?.exitDate ?? '');
  const [coordinatorName, setCoordinatorName] = useState(
    initialAgent?.coordinatorName ?? knownCoordinators[0] ?? '',
  );
  const [pendingContract, setPendingContract] = useState<number>(
    initialAgent?.pendingContract ?? 0,
  );
  const [additionalRemark, setAdditionalRemark] = useState(
    initialAgent?.additionalRemark ?? '',
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const validation = validateNewAgentInput({
      state,
      employeeCode,
      agentName,
      teamCode,
      projectArea,
      coordinatorName,
      additionalRemark,
    });
    if (!validation.valid) {
      setErrors(validation.errors);
      return;
    }

    setSaving(true);
    try {
      const cleanCode = employeeCode.trim();
      const baseCode = cleanCode.replace(/[^A-Za-z0-9_\-]/g, '_');
      const stateCode = getStateShape(state)?.code ?? 'IN';
      let resolvedId = initialAgent?.id ?? baseCode;
      if (mode === 'create' && existingIds.has(resolvedId)) {
        resolvedId = `${stateCode}_${baseCode}`;
        let suffix = 2;
        while (existingIds.has(resolvedId)) {
          resolvedId = `${stateCode}_${baseCode}_${suffix}`;
          suffix++;
        }
      }

      const record: AgentRecord = {
        id: resolvedId,
        state: normalizeIndianState(state, DEFAULT_STATE),
        srNo: Number.isFinite(srNo) && srNo > 0 ? srNo : nextSrNo,
        employeeCode: cleanCode,
        teamCode: teamCode.trim(),
        agentName: agentName.trim(),
        status,
        projectArea: projectArea.trim() || state,
        levels,
        reJoiningDate: reJoiningDate.trim(),
        exitDate: exitDate.trim(),
        coordinatorName: coordinatorName.trim(),
        attendance: initialAgent?.attendance ?? {},
        additionalRemark: additionalRemark.trim(),
        pendingContract: pendingContract === 1 ? 1 : 0,
      };
      await onSave(record, mode === 'create');
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to save agent record.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="agent-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl overflow-hidden shadow-xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2
            id="agent-modal-title"
            className="text-base font-semibold text-slate-900"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {mode === 'create'
              ? `Add Agent Record (${state})`
              : `Edit ${initialAgent?.employeeCode} (${initialAgent?.agentName || 'Agent'})`}
          </h2>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {submitError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700"
            >
              {submitError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="agent-state"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                State / Union Territory *
              </label>
              <select
                id="agent-state"
                value={state}
                disabled={!canChangeState}
                onChange={(e) => {
                  const nextState = e.target.value;
                  setState(nextState);
                  if (mode === 'create' && (!projectArea || projectArea === state)) {
                    setProjectArea(nextState);
                  }
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600 disabled:bg-slate-100"
              >
                {ALL_INDIA_STATES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              {errors.state && <p className="mt-1 text-xs text-red-700">{errors.state}</p>}
            </div>

            <div>
              <label
                htmlFor="agent-project-area"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Project Area / District
              </label>
              <input
                id="agent-project-area"
                type="text"
                value={projectArea}
                onChange={(e) => setProjectArea(e.target.value)}
                placeholder="e.g. Dehradun, Lucknow, Pune"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="agent-sr-no"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Sr No.
              </label>
              <input
                id="agent-sr-no"
                type="number"
                min={1}
                value={srNo}
                onChange={(e) => setSrNo(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="agent-emp-code"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Employee Code *
              </label>
              <input
                id="agent-emp-code"
                type="text"
                value={employeeCode}
                disabled={mode === 'edit'}
                onChange={(e) => {
                  setEmployeeCode(e.target.value);
                  setErrors((prev) => ({ ...prev, employeeCode: '' }));
                }}
                placeholder="e.g. KAF-10099"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 disabled:bg-slate-100"
              />
              {errors.employeeCode && (
                <p className="mt-1 text-xs text-red-700">{errors.employeeCode}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="agent-team-code"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Team Code
              </label>
              <input
                id="agent-team-code"
                type="text"
                value={teamCode}
                onChange={(e) => setTeamCode(e.target.value)}
                placeholder="e.g. UPF011"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="agent-name"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Agent Name as per MIS *
              </label>
              <input
                id="agent-name"
                type="text"
                value={agentName}
                onChange={(e) => {
                  setAgentName(e.target.value);
                  setErrors((prev) => ({ ...prev, agentName: '' }));
                }}
                placeholder="Full name"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              {errors.agentName && (
                <p className="mt-1 text-xs text-red-700">{errors.agentName}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="agent-coordinator"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Current Reporting Coordinator
              </label>
              <input
                id="agent-coordinator"
                list="coordinator-suggestions"
                type="text"
                value={coordinatorName}
                onChange={(e) => setCoordinatorName(e.target.value)}
                placeholder="Select or type coordinator name"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              <datalist id="coordinator-suggestions">
                {knownCoordinators.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="agent-status"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Status
              </label>
              <select
                id="agent-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as AgentStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
                <option value="">Unset</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="agent-levels"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Levels
              </label>
              <select
                id="agent-levels"
                value={levels}
                onChange={(e) => setLevels(e.target.value as AgentLevel)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="Field Associate">Field Associate</option>
                <option value="Team Leader">Team Leader</option>
                <option value="">Unset</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="agent-contract"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Pending Contract
              </label>
              <select
                id="agent-contract"
                value={pendingContract}
                onChange={(e) => setPendingContract(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value={0}>0 (Complete)</option>
                <option value={1}>1 (Pending)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="agent-rejoin"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Re-Joining Date
              </label>
              <input
                id="agent-rejoin"
                type="text"
                value={reJoiningDate}
                onChange={(e) => setReJoiningDate(e.target.value)}
                placeholder="e.g. 14-Dec-2026"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="agent-exit"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Exit Date
              </label>
              <input
                id="agent-exit"
                type="text"
                value={exitDate}
                onChange={(e) => setExitDate(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="agent-remark"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Additional Remark
            </label>
            <input
              id="agent-remark"
              type="text"
              maxLength={500}
              value={additionalRemark}
              onChange={(e) => setAdditionalRemark(e.target.value)}
              placeholder="Optional operational note..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              {mode === 'edit' && onDelete && initialAgent && (
                confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-red-700 font-medium">
                      Confirm delete?
                    </span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={async () => {
                        setSaving(true);
                        setSubmitError(null);
                        try {
                          await onDelete(initialAgent.id);
                          onClose();
                        } catch (err) {
                          setSubmitError(
                            err instanceof Error ? err.message : 'Unable to delete agent record.',
                          );
                        } finally {
                          setSaving(false);
                        }
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
                    >
                      Yes, Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Record
                  </button>
                )
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 transition-colors"
              >
                {saving
                  ? 'Saving...'
                  : mode === 'create'
                    ? 'Create Agent'
                    : 'Save Changes'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
