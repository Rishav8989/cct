'use client';

import React, { useMemo, useState } from 'react';
import { Check, Download, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type { CustomSheetTab } from '@/lib/types';
import { exportCustomTabToCsv, WORKBOOK_TAB_LIMITS } from '@/lib/workbookLogic';

interface CustomWorkbookTabPanelProps {
  tab: CustomSheetTab;
  canEdit: boolean;
  onSaveTab: (updatedTab: CustomSheetTab) => Promise<void> | void;
  onDeleteTab: (tabId: string) => Promise<void> | void;
}

export function CustomWorkbookTabPanel({
  tab,
  canEdit,
  onSaveTab,
  onDeleteTab,
}: CustomWorkbookTabPanelProps) {
  const [search, setSearch] = useState('');
  const [editingRowIdx, setEditingRowIdx] = useState<number | null>(null);
  const [draftRow, setDraftRow] = useState<Record<string, string>>({});
  const [confirmDeleteRowIdx, setConfirmDeleteRowIdx] = useState<number | null>(null);
  const [confirmDeleteTab, setConfirmDeleteTab] = useState(false);
  const [addingColumn, setAddingColumn] = useState(false);
  const [newColumnName, setNewColumnName] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const indexedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tab.rows
      .map((row, originalIdx) => ({ row, originalIdx }))
      .filter(({ row }) => {
        if (!q) return true;
        return tab.headers.some((h) => (row[h] ?? '').toLowerCase().includes(q));
      });
  }, [tab.rows, tab.headers, search]);

  const handleExportCsv = () => {
    const csv = exportCustomTabToCsv(tab);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const slug = tab.tabName.replace(/[^a-zA-Z0-9]+/g, '_');
    link.href = url;
    link.download = `${tab.state.replace(/\s+/g, '_')}_${slug}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const startEditRow = (originalIdx: number) => {
    if (!canEdit) return;
    setEditingRowIdx(originalIdx);
    setDraftRow({ ...(tab.rows[originalIdx] ?? {}) });
    setConfirmDeleteRowIdx(null);
    setErrorMsg(null);
  };

  const handleSaveRow = async () => {
    if (!canEdit || editingRowIdx === null) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const nextRows = [...tab.rows];
      const cleaned: Record<string, string> = {};
      for (const h of tab.headers) {
        cleaned[h] = (draftRow[h] ?? '').trim().slice(0, WORKBOOK_TAB_LIMITS.maxCellChars);
      }
      nextRows[editingRowIdx] = cleaned;
      await onSaveTab({ ...tab, rows: nextRows });
      setEditingRowIdx(null);
      setDraftRow({});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save row.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddRow = async () => {
    if (!canEdit) return;
    if (tab.rows.length >= WORKBOOK_TAB_LIMITS.maxRows) {
      setErrorMsg(`Maximum ${WORKBOOK_TAB_LIMITS.maxRows} rows reached for this tab.`);
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const blank: Record<string, string> = {};
      for (const h of tab.headers) blank[h] = '';
      const nextRows = [...tab.rows, blank];
      await onSaveTab({ ...tab, rows: nextRows });
      setEditingRowIdx(nextRows.length - 1);
      setDraftRow(blank);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add row.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRow = async (originalIdx: number) => {
    if (!canEdit) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const nextRows = tab.rows.filter((_, idx) => idx !== originalIdx);
      await onSaveTab({ ...tab, rows: nextRows });
      setConfirmDeleteRowIdx(null);
      if (editingRowIdx === originalIdx) {
        setEditingRowIdx(null);
        setDraftRow({});
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete row.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddColumn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    const cleanName = newColumnName.trim().slice(0, WORKBOOK_TAB_LIMITS.headerMax);
    if (!cleanName) {
      setErrorMsg('Enter a column name.');
      return;
    }
    if (tab.headers.length >= WORKBOOK_TAB_LIMITS.maxCols) {
      setErrorMsg(`Maximum ${WORKBOOK_TAB_LIMITS.maxCols} columns allowed.`);
      return;
    }
    if (tab.headers.some((h) => h.toLowerCase() === cleanName.toLowerCase())) {
      setErrorMsg(`Column "${cleanName}" already exists.`);
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const nextHeaders = [...tab.headers, cleanName];
      const nextRows = tab.rows.map((r) => ({ ...r, [cleanName]: '' }));
      await onSaveTab({ ...tab, headers: nextHeaders, rows: nextRows });
      setNewColumnName('');
      setAddingColumn(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add column.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900 truncate">{tab.tabName}</h3>
          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
            {tab.rows.length} rows · {tab.headers.length} columns
            {tab.sourceFileName ? ` · Source: ${tab.sourceFileName}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-48 sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label={`Search ${tab.tabName}`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search this tab..."
              className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => setAddingColumn((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Column</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleAddRow()}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Row</span>
              </button>

              {confirmDeleteTab ? (
                <div className="inline-flex items-center gap-1.5 pl-1">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteTab(false);
                      void onDeleteTab(tab.id);
                    }}
                    className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 rounded hover:bg-red-700 transition-colors"
                  >
                    Confirm Delete Tab
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteTab(false)}
                    className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteTab(true)}
                  aria-label={`Delete tab ${tab.tabName}`}
                  className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {addingColumn && canEdit && (
        <form
          onSubmit={handleAddColumn}
          className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            value={newColumnName}
            onChange={(e) => setNewColumnName(e.target.value)}
            placeholder="New column header name..."
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600 w-56"
          />
          <button
            type="submit"
            disabled={saving}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 disabled:opacity-50"
          >
            Save Column
          </button>
          <button
            type="button"
            onClick={() => {
              setAddingColumn(false);
              setNewColumnName('');
            }}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            Cancel
          </button>
        </form>
      )}

      {errorMsg && (
        <p role="alert" className="px-4 py-2 text-xs text-red-700 bg-red-50 border-b border-red-200">
          {errorMsg}
        </p>
      )}

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <th className="px-3 py-2.5 font-semibold whitespace-nowrap w-12 font-mono">#</th>
              {tab.headers.map((header) => (
                <th key={header} className="px-3 py-2.5 font-semibold whitespace-nowrap">
                  {header}
                </th>
              ))}
              {canEdit && (
                <th className="px-3 py-2.5 font-semibold text-right whitespace-nowrap">
                  Actions
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {indexedRows.length === 0 ? (
              <tr>
                <td
                  colSpan={tab.headers.length + (canEdit ? 2 : 1)}
                  className="px-4 py-10 text-center text-slate-500"
                >
                  {tab.rows.length === 0
                    ? 'This tab has no rows yet. Click Add Row to start entering records.'
                    : 'No rows match your search filter.'}
                </td>
              </tr>
            ) : (
              indexedRows.map(({ row, originalIdx }) => {
                const isEditing = editingRowIdx === originalIdx;
                const isDeleting = confirmDeleteRowIdx === originalIdx;

                return (
                  <tr key={originalIdx} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-3 py-2 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {originalIdx + 1}
                    </td>
                    {tab.headers.map((header) => (
                      <td key={header} className="px-3 py-2 text-slate-800 max-w-[260px]">
                        {isEditing ? (
                          <input
                            type="text"
                            aria-label={`${header} row ${originalIdx + 1}`}
                            value={draftRow[header] ?? ''}
                            onChange={(e) =>
                              setDraftRow((prev) => ({ ...prev, [header]: e.target.value }))
                            }
                            className="w-full min-w-[110px] px-2 py-1 text-xs bg-white border border-teal-500 rounded focus:outline-none focus:ring-1 focus:ring-teal-600"
                          />
                        ) : (
                          <span className="block break-words">
                            {row[header] || <span className="text-slate-300">—</span>}
                          </span>
                        )}
                      </td>
                    ))}
                    {canEdit && (
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={saving}
                              aria-label={`Save row ${originalIdx + 1}`}
                              onClick={() => void handleSaveRow()}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-teal-700 rounded hover:bg-teal-800 disabled:opacity-50"
                            >
                              <Check className="w-3 h-3" />
                              Save
                            </button>
                            <button
                              type="button"
                              aria-label="Cancel row edit"
                              onClick={() => {
                                setEditingRowIdx(null);
                                setDraftRow({});
                              }}
                              className="p-1 text-slate-500 hover:text-slate-900 rounded"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : isDeleting ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleDeleteRow(originalIdx)}
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 rounded hover:bg-red-700"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteRowIdx(null)}
                              className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Edit row ${originalIdx + 1}`}
                              onClick={() => startEditRow(originalIdx)}
                              className="p-1.5 text-slate-500 hover:text-teal-800 hover:bg-teal-50 rounded transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete row ${originalIdx + 1}`}
                              onClick={() => setConfirmDeleteRowIdx(originalIdx)}
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
