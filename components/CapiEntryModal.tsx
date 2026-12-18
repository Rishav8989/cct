'use client';

import React, { useMemo, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import {
  buildCapiEntryId,
  CAPI_LIMITS,
  computeVotersFromPercentage,
  normalizeCapiCategory,
  validateCapiEntryInput,
} from '@/lib/capiLogic';
import type { CapiAcSummary, CapiCategory, CapiInputEntry } from '@/lib/types';

interface CapiEntryModalProps {
  mode: 'create' | 'edit';
  activeState: string;
  initialEntry: CapiInputEntry | null;
  defaultAc?: CapiAcSummary | null;
  acSummaries: CapiAcSummary[];
  knownCastes: string[];
  existingIds: Set<string>;
  onClose: () => void;
  onSave: (
    entry: CapiInputEntry,
    isNew: boolean,
    syncAcTotals?: { acNo: number; acName: string; totalVotersPerAc: number },
  ) => Promise<void> | void;
  onDelete?: (entryId: string) => Promise<void> | void;
}

export function CapiEntryModal({
  mode,
  activeState,
  initialEntry,
  defaultAc,
  acSummaries,
  knownCastes,
  existingIds,
  onClose,
  onSave,
  onDelete,
}: CapiEntryModalProps) {
  const [acNo, setAcNo] = useState<string>(
    initialEntry ? String(initialEntry.acNo) : defaultAc ? String(defaultAc.acNo) : '',
  );
  const [acName, setAcName] = useState<string>(
    initialEntry ? initialEntry.acName : defaultAc ? defaultAc.acName : '',
  );
  const [caste, setCaste] = useState<string>(initialEntry?.caste ?? '');
  const [category, setCategory] = useState<CapiCategory>(initialEntry?.category ?? 'GEN');
  const [castePercentage, setCastePercentage] = useState<string>(
    initialEntry ? String(initialEntry.castePercentage) : '',
  );
  const [totalVotersPerAc, setTotalVotersPerAc] = useState<string>(
    initialEntry
      ? String(initialEntry.totalVotersPerAc)
      : defaultAc
        ? String(defaultAc.totalVotersPerAc)
        : '',
  );
  const [autoComputeVoters, setAutoComputeVoters] = useState<boolean>(mode === 'create');
  const [manualVoterByCaste, setManualVoterByCaste] = useState<string>(
    initialEntry ? String(initialEntry.totalVoterByCaste) : '',
  );
  const [syncAcTotals, setSyncAcTotals] = useState<boolean>(false);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const computedVoters = useMemo(() => {
    const voters = Number(totalVotersPerAc);
    const pct = Number(castePercentage);
    return computeVotersFromPercentage(voters, pct);
  }, [totalVotersPerAc, castePercentage]);

  const effectiveVoterByCaste = autoComputeVoters
    ? computedVoters
    : Math.max(0, Math.round(Number(manualVoterByCaste) || 0));

  const acMetaChanged =
    mode === 'edit' &&
    initialEntry != null &&
    (acName.trim() !== initialEntry.acName ||
      Number(totalVotersPerAc) !== initialEntry.totalVotersPerAc);

  const handleQuickSelectAc = (selectedAcNo: string) => {
    if (!selectedAcNo) return;
    const found = acSummaries.find((item) => String(item.acNo) === selectedAcNo);
    if (found) {
      setAcNo(String(found.acNo));
      setAcName(found.acName);
      setTotalVotersPerAc(String(found.totalVotersPerAc));
      setError(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateCapiEntryInput({
      acNo,
      acName,
      caste,
      category,
      castePercentage,
      totalVoterByCaste: effectiveVoterByCaste,
      totalVotersPerAc,
    });
    if (validationError) {
      setError(validationError);
      return;
    }

    const parsedAcNo = Number.parseInt(acNo, 10);
    const cleanAcName = acName.trim().slice(0, CAPI_LIMITS.acNameMax);
    const cleanCaste = caste.trim().slice(0, CAPI_LIMITS.casteMax);
    const cleanCategory = normalizeCapiCategory(category);
    const parsedPct = Math.round(Number(castePercentage) * 100) / 100;
    const parsedAcVoters = Math.round(Number(totalVotersPerAc));

    let entryId = initialEntry?.id ?? '';
    if (mode === 'create') {
      let suffix = 1;
      let candidate = buildCapiEntryId(activeState, parsedAcNo, cleanCaste, cleanCategory);
      while (existingIds.has(candidate)) {
        suffix += 1;
        candidate = buildCapiEntryId(activeState, parsedAcNo, cleanCaste, cleanCategory, suffix);
      }
      entryId = candidate;
    }

    const record: CapiInputEntry = {
      id: entryId,
      state: initialEntry?.state || activeState,
      acNo: parsedAcNo,
      acName: cleanAcName,
      caste: cleanCaste,
      category: cleanCategory,
      castePercentage: parsedPct,
      totalVoterByCaste: effectiveVoterByCaste,
      totalVotersPerAc: parsedAcVoters,
    };

    setSaving(true);
    setError(null);
    try {
      await onSave(
        record,
        mode === 'create',
        acMetaChanged && syncAcTotals
          ? { acNo: parsedAcNo, acName: cleanAcName, totalVotersPerAc: parsedAcVoters }
          : undefined,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save CAPI entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialEntry || !onDelete) return;
    setSaving(true);
    setError(null);
    try {
      await onDelete(initialEntry.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete entry.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="capi-entry-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-lg">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2
              id="capi-entry-modal-title"
              className="text-base font-semibold text-slate-900"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {mode === 'create' ? 'Add CAPI Demographic Entry' : 'Edit CAPI Demographic Entry'}
            </h2>
            <p className="text-xs text-slate-500">
              {activeState} Assembly Constituency caste share &amp; electorate sheet
            </p>
          </div>
          <button
            type="button"
            aria-label="Close entry dialog"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {mode === 'create' && acSummaries.length > 0 && (
            <div>
              <label
                htmlFor="capi-quick-ac-select"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Quick-Fill Existing AC (Optional)
              </label>
              <select
                id="capi-quick-ac-select"
                value={acSummaries.some((a) => String(a.acNo) === acNo) ? acNo : ''}
                onChange={(e) => handleQuickSelectAc(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="">Choose an existing AC to auto-fill AC Name &amp; Total Voters...</option>
                {acSummaries.map((ac) => (
                  <option key={ac.acNo} value={String(ac.acNo)}>
                    AC {ac.acNo} · {ac.acName} ({ac.totalVotersPerAc.toLocaleString('en-IN')} voters)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="capi-ac-no"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                AC No *
              </label>
              <input
                id="capi-ac-no"
                type="number"
                min={CAPI_LIMITS.acNoMin}
                max={CAPI_LIMITS.acNoMax}
                required
                value={acNo}
                onChange={(e) => {
                  setAcNo(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. 1"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="capi-ac-name"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Assembly Constituency Name *
              </label>
              <input
                id="capi-ac-name"
                type="text"
                maxLength={CAPI_LIMITS.acNameMax}
                required
                value={acName}
                onChange={(e) => {
                  setAcName(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. Purola (SC)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="capi-caste"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Caste *
              </label>
              <input
                id="capi-caste"
                type="text"
                list="capi-known-castes"
                maxLength={CAPI_LIMITS.casteMax}
                required
                value={caste}
                onChange={(e) => {
                  setCaste(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. Rajput, Brahmin, Shilpkar, Tharu"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              <datalist id="capi-known-castes">
                {knownCastes.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>

            <div>
              <label
                htmlFor="capi-category"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Category
              </label>
              <select
                id="capi-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as CapiCategory)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="GEN">GEN</option>
                <option value="SC">SC</option>
                <option value="ST">ST</option>
                <option value="OBC">OBC</option>
                <option value="MIN">MIN</option>
                <option value="">Unassigned</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="capi-percentage"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Caste Percentage (%) *
              </label>
              <input
                id="capi-percentage"
                type="number"
                step="0.01"
                min={0}
                max={100}
                required
                value={castePercentage}
                onChange={(e) => {
                  setCastePercentage(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. 12.5"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="capi-ac-voters"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Total Voters per AC *
              </label>
              <input
                id="capi-ac-voters"
                type="number"
                min={0}
                max={CAPI_LIMITS.votersMax}
                required
                value={totalVotersPerAc}
                onChange={(e) => {
                  setTotalVotersPerAc(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. 73247"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="capi-auto-voters"
                className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer"
              >
                <input
                  id="capi-auto-voters"
                  type="checkbox"
                  checked={autoComputeVoters}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setAutoComputeVoters(checked);
                    if (!checked) {
                      setManualVoterByCaste(String(computedVoters));
                    }
                  }}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                />
                Auto-calculate Total Voter by Caste from AC %
              </label>
              <span className="text-xs font-mono tabular-nums font-semibold text-slate-900">
                {effectiveVoterByCaste.toLocaleString('en-IN')} voters
              </span>
            </div>

            {!autoComputeVoters && (
              <div>
                <label
                  htmlFor="capi-manual-voters"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Total Voter by Caste (Manual Override)
                </label>
                <input
                  id="capi-manual-voters"
                  type="number"
                  min={0}
                  max={CAPI_LIMITS.votersMax}
                  value={manualVoterByCaste}
                  onChange={(e) => {
                    setManualVoterByCaste(e.target.value);
                    setError(null);
                  }}
                  className="w-full px-3 py-1.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            )}
          </div>

          {acMetaChanged && (
            <label
              htmlFor="capi-sync-ac-totals"
              className="flex items-start gap-2 text-xs text-slate-700 bg-teal-50/70 border border-teal-200 rounded-lg p-3 cursor-pointer"
            >
              <input
                id="capi-sync-ac-totals"
                type="checkbox"
                checked={syncAcTotals}
                onChange={(e) => setSyncAcTotals(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              <span>
                Also update <strong>AC Name</strong> &amp; <strong>Total Voters per AC</strong> (and recalculate caste voter counts) across all rows in AC #{acNo}.
              </span>
            </label>
          )}

          {error && (
            <p role="alert" className="text-xs text-red-700 font-medium">
              {error}
            </p>
          )}

          <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              {mode === 'edit' && onDelete && (
                confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-red-700 font-medium">Delete this row?</span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleDelete}
                      className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setConfirmDelete(false)}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Entry
                  </button>
                )
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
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
                    ? 'Add Entry'
                    : 'Save Changes'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
