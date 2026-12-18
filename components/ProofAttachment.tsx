'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, ImageIcon, ImagePlus, Link2, Trash2, X } from 'lucide-react';
import { getSafeProofHref, validateProofUrl } from '@/lib/expenseLogic';
import type { ProofType } from '@/lib/types';

interface ProofAttachmentInputProps {
  idPrefix: string;
  proofType: ProofType;
  proofUrl: string;
  proofName: string;
  error?: string;
  onChange: (next: { proofType: ProofType; proofUrl: string; proofName: string }) => void;
  onClearError: () => void;
}

export function ProofAttachmentInput({
  idPrefix,
  proofType,
  proofUrl,
  proofName,
  error,
  onChange,
  onClearError,
}: ProofAttachmentInputProps) {
  const [activeMode, setActiveMode] = useState<'upload' | 'link'>(
    proofType === 'link' ? 'link' : 'upload',
  );
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const effectiveMode =
    proofType === 'link' ? 'link' : proofType === 'upload' ? 'upload' : activeMode;
  const safePreviewUrl = getSafeProofHref(proofUrl);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    onClearError();
    setPreviewFailed(false);
    setUploading(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/proof-upload', {
        method: 'POST',
        body: formData,
      });
      const payload = (await res.json()) as {
        url?: string;
        fileName?: string;
        error?: string;
      };
      if (!res.ok || !payload.url) {
        setUploadError(payload.error || 'Unable to upload photo.');
        return;
      }
      onChange({
        proofType: 'upload',
        proofUrl: payload.url,
        proofName: payload.fileName || file.name,
      });
    } catch {
      setUploadError('Network error while uploading ticket photo.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleModeSwitch = (nextMode: 'upload' | 'link') => {
    setActiveMode(nextMode);
    setUploadError(null);
    setPreviewFailed(false);
    onClearError();
    if (proofUrl && proofType !== nextMode) {
      onChange({ proofType: '', proofUrl: '', proofName: '' });
    }
  };

  const handleClear = () => {
    setUploadError(null);
    setPreviewFailed(false);
    onClearError();
    onChange({ proofType: '', proofUrl: '', proofName: '' });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const displayError = error || uploadError;

  return (
    <div className="space-y-2">
      <div className="space-y-1.5">
        <span className="block text-xs font-medium text-slate-700">
          Ticket / Receipt Proof
        </span>
        <div
          className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg"
          role="group"
          aria-label="Proof attachment method"
        >
          <button
            type="button"
            onClick={() => handleModeSwitch('upload')}
            className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              effectiveMode === 'upload'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ImagePlus className="w-3.5 h-3.5 shrink-0" />
            <span>Upload Photo</span>
          </button>
          <button
            type="button"
            onClick={() => handleModeSwitch('link')}
            className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              effectiveMode === 'link'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Link2 className="w-3.5 h-3.5 shrink-0" />
            <span>Image Link</span>
          </button>
        </div>
      </div>

      {effectiveMode === 'upload' ? (
        <div className="space-y-2">
          <input
            ref={fileInputRef}
            id={`${idPrefix}-proof-file`}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={handleFileChange}
            className="sr-only"
          />

          {!safePreviewUrl ? (
            <label
              htmlFor={`${idPrefix}-proof-file`}
              className={`flex items-center justify-between gap-3 px-3 py-2.5 border border-dashed rounded-lg cursor-pointer transition-colors ${
                uploading
                  ? 'bg-slate-50 border-slate-300 text-slate-500'
                  : 'bg-slate-50/70 border-slate-300 hover:border-teal-600 hover:bg-teal-50/40 text-slate-700'
              }`}
            >
              <span className="inline-flex items-center gap-2 text-xs font-medium">
                <ImagePlus className="w-4 h-4 text-teal-700 shrink-0" />
                {uploading ? 'Uploading photo...' : 'Choose ticket or bill photo'}
              </span>
              <span className="text-[11px] text-slate-500 font-mono whitespace-nowrap">
                JPG / PNG · 5MB
              </span>
            </label>
          ) : (
            <div className="flex items-center justify-between gap-3 p-2 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="flex items-center gap-2.5 min-w-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={safePreviewUrl}
                  alt={proofName || 'Uploaded ticket proof'}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-md object-cover border border-slate-200 bg-white shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-800 truncate">
                    {proofName || 'Uploaded ticket photo'}
                  </div>
                  <label
                    htmlFor={`${idPrefix}-proof-file`}
                    className="text-[11px] text-teal-700 hover:underline cursor-pointer"
                  >
                    {uploading ? 'Replacing...' : 'Replace photo'}
                  </label>
                </div>
              </div>
              <button
                type="button"
                aria-label="Remove ticket proof"
                onClick={handleClear}
                className="p-1.5 text-slate-400 hover:text-red-700 rounded transition-colors shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <label htmlFor={`${idPrefix}-proof-link`} className="sr-only">
              Ticket or Receipt Image URL
            </label>
            <input
              id={`${idPrefix}-proof-link`}
              type="url"
              maxLength={1000}
              value={proofUrl}
              onChange={(e) => {
                const nextUrl = e.target.value;
                setPreviewFailed(false);
                setUploadError(null);
                onClearError();
                onChange({
                  proofType: nextUrl.trim() ? 'link' : '',
                  proofUrl: nextUrl,
                  proofName: nextUrl.trim() ? 'External image link' : '',
                });
              }}
              placeholder="https://... (ticket or receipt image URL)"
              className="flex-1 min-w-0 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
            {proofUrl.trim() && (
              <button
                type="button"
                aria-label="Clear image link"
                onClick={handleClear}
                className="p-2 text-slate-400 hover:text-red-700 border border-slate-200 rounded-lg transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {safePreviewUrl && validateProofUrl(proofUrl).valid && (
            <div className="flex items-center gap-2.5 p-2 bg-slate-50 border border-slate-200 rounded-lg">
              {!previewFailed ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={safePreviewUrl}
                  alt="Ticket proof link preview"
                  referrerPolicy="no-referrer"
                  onError={() => setPreviewFailed(true)}
                  className="w-11 h-11 rounded-md object-cover border border-slate-200 bg-white shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-md border border-slate-200 bg-white flex items-center justify-center text-slate-400 shrink-0">
                  <ImageIcon className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-slate-800">
                  {previewFailed ? 'Image link attached' : 'Link preview ready'}
                </div>
                <div className="text-[11px] text-slate-500 truncate font-mono">
                  {safePreviewUrl}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {displayError && (
        <p className="text-xs text-red-700" role="alert">
          {displayError}
        </p>
      )}
    </div>
  );
}

interface ProofPreviewModalProps {
  open: boolean;
  title: string;
  subtitle: string;
  proofUrl: string;
  proofType?: ProofType;
  proofName?: string;
  onClose: () => void;
}

export function ProofPreviewModal({
  open,
  title,
  subtitle,
  proofUrl,
  proofType,
  proofName,
  onClose,
}: ProofPreviewModalProps) {
  const [imageError, setImageError] = useState(false);
  const safeUrl = getSafeProofHref(proofUrl);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || !safeUrl) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="proof-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl overflow-hidden shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3
              id="proof-modal-title"
              className="text-sm font-semibold text-slate-900 truncate"
            >
              {title}
            </h3>
            <p className="text-xs text-slate-500 truncate">{subtitle}</p>
          </div>
          <button
            type="button"
            aria-label="Close proof preview"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 bg-slate-50 flex flex-col items-center justify-center min-h-[240px] max-h-[65vh] overflow-auto">
          {!imageError ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={safeUrl}
              alt={proofName || title}
              referrerPolicy="no-referrer"
              onError={() => setImageError(true)}
              className="max-h-[55vh] w-auto rounded-lg border border-slate-200 bg-white object-contain"
            />
          ) : (
            <div className="text-center space-y-2 py-8 px-4">
              <ImageIcon className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-medium text-slate-700">
                Inline preview unavailable for this external link
              </p>
              <p className="text-xs text-slate-500 max-w-md break-all font-mono">
                {safeUrl}
              </p>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 truncate">
            {proofType === 'upload' ? 'Uploaded photo' : 'Image link'}
            {proofName ? ` · ${proofName}` : ''}
          </div>
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open Original Image
          </a>
        </div>
      </div>
    </div>
  );
}
