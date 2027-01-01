import { CaretRight, Lock, X } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { getDriveIconSrc, sdIcons } from '../lib/sdIcons';
import { getDriveAlias } from '../lib/settings';
import { useIsDarkTheme } from '../lib/theme';
import type { AppSettings, DriveInfo, EntryInfo } from '../lib/types';

export function TextPromptModal({
  open,
  title,
  label,
  initialValue,
  submitLabel,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  label: string;
  initialValue: string;
  submitLabel: string;
  onClose: () => void;
  onSubmit: (value: string) => Promise<void>;
}) {
  const [value, setValue] = useState(initialValue);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setValue(initialValue);
  }, [open, initialValue]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    setBusy(true);
    try {
      await onSubmit(value.trim());
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="animate-sd-fade fixed inset-0 z-50 flex items-center justify-center px-4 bg-black/62" onClick={onClose}>
      <form
        onSubmit={handle}
        onClick={(e) => e.stopPropagation()}
        className="glass-panel relative z-10 w-full max-w-sm space-y-4 rounded-[24px] p-5 animate-sd-sheet"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-ink text-[15px] font-semibold">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="text-ink-dull hover:text-ink flex size-8 items-center justify-center rounded-full">
            <X size={16} weight="bold" />
          </button>
        </div>
        <div className="space-y-1.5">
          <label className="text-ink-dull text-xs">{label}</label>
          <input
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="border-white/[0.1] light:border-black/[0.1] bg-white/[0.05] light:bg-black/[0.03] text-ink focus:border-accent h-11 sm:h-10 w-full rounded-xl border px-3.5 text-base sm:text-sm outline-none"
          />
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="text-ink-dull hover:bg-white/[0.08] h-9 rounded-full px-3.5 text-xs font-medium">
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !value.trim()}
            className="bg-accent hover:bg-accent-deep h-9 rounded-full px-4 text-xs font-medium text-white disabled:opacity-50"
          >
            {submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
}

export function ConfirmDeleteModal({
  paths,
  onClose,
  onConfirm,
}: {
  paths: string[];
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (paths.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paths.length, onClose]);

  if (paths.length === 0) return null;

  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="animate-sd-fade fixed inset-0 z-50 flex items-center justify-center px-4 bg-black/62" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-panel relative z-10 w-full max-w-sm space-y-4 rounded-[24px] border border-rose-500/30 p-5 animate-sd-sheet"
      >
        <h3 className="text-ink text-[15px] font-semibold">
          Delete {paths.length === 1 ? 'item' : `${paths.length} items`}?
        </h3>
        <p className="text-ink-dull text-[13px] leading-relaxed">
          This permanently removes{' '}
          <span className="text-ink font-mono text-xs break-all">
            {paths.length === 1 ? paths[0] : `${paths.length} selected items`}
          </span>{' '}
          from disk.
        </p>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="text-ink-dull hover:bg-white/[0.08] h-9 rounded-full px-3.5 text-xs font-medium">
            Cancel
          </button>
          <button
            onClick={confirm}
            disabled={busy}
            className="h-9 rounded-full bg-rose-500 px-4 text-xs font-medium text-white hover:bg-rose-400 disabled:opacity-50"
          >
            {busy ? 'Deleting…' : 'Delete Permanently'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function TransferModal({
  mode,
  drives,
  settings,
  sources,
  onClose,
  onConfirm,
}: {
  mode: 'move' | 'copy' | null;
  drives: DriveInfo[];
  settings?: AppSettings;
  sources: string[];
  onClose: () => void;
  onConfirm: (destination: string) => Promise<void>;
}) {
  const dark = useIsDarkTheme();
  const [browsePath, setBrowsePath] = useState<string>('');
  const [folders, setFolders] = useState<EntryInfo[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!mode) return;
    setBrowsePath('');
    setFolders([]);
  }, [mode]);

  useEffect(() => {
    if (!mode || !browsePath) return;
    let active = true;
    api
      .listDir(browsePath, 'name', 'asc', false)
      .then((res) => {
        if (active) setFolders(res.entries.filter((e) => e.isDir));
      })
      .catch(() => {
        if (active) setFolders([]);
      });
    return () => {
      active = false;
    };
  }, [mode, browsePath]);

  useEffect(() => {
    if (!mode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, onClose]);

  if (!mode) return null;

  const submit = async () => {
    if (!browsePath) return;
    setBusy(true);
    try {
      await onConfirm(browsePath);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="animate-sd-fade fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:px-4 bg-black/62" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-panel relative z-10 flex w-full sm:max-w-md max-h-[82dvh] flex-col overflow-hidden rounded-t-[26px] sm:rounded-[24px] animate-sd-sheet safe-pb"
      >
        <div className="glass-divider-b flex items-center justify-between px-5 py-3.5">
          <h3 className="text-ink text-[15px] font-semibold capitalize">
            {mode} {sources.length} {sources.length === 1 ? 'item' : 'items'}
          </h3>
          <button onClick={onClose} aria-label="Close" className="text-ink-dull hover:text-ink flex size-8 items-center justify-center rounded-full">
            <X size={16} weight="bold" />
          </button>
        </div>

        <div className="glass-divider-b bg-white/[0.03] text-ink-dull truncate px-4 py-2 font-mono text-[11.5px]">
          {browsePath || 'Select destination drive…'}
        </div>

        <div className="no-scrollbar scroll-smooth-touch min-h-[220px] flex-1 space-y-0.5 overflow-y-auto p-2">
          {!browsePath ? (
            drives.map((d) => {
              const disabled = d.isCloud && d.isMounted === false;
              return (
                <button
                  key={d.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => setBrowsePath(d.mountPoint)}
                  className={
                    disabled
                      ? 'text-ink-faint flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm opacity-50 cursor-not-allowed'
                      : 'text-ink hover:bg-white/[0.06] light:hover:bg-black/[0.04] flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm'
                  }
                >
                  <img src={getDriveIconSrc(d, dark)} alt="" className="size-5 shrink-0 object-contain" />
                  <span className="flex-1 truncate">{settings ? getDriveAlias(d, settings) : d.label}</span>
                  {disabled ? (
                    <span className="text-[10.5px]">Unlinked</span>
                  ) : (
                    <CaretRight size={13} weight="bold" className="text-ink-faint" />
                  )}
                </button>
              );
            })
          ) : (
            <>
              <button
                onClick={() => {
                  const parent = browsePath.replace(/[\\/][^\\/]+$/, '');
                  if (parent && parent !== browsePath) {
                    setBrowsePath(parent.endsWith(':') ? `${parent}\\` : parent);
                  } else {
                    setBrowsePath('');
                  }
                }}
                className="text-accent hover:bg-white/[0.06] flex min-h-10 w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium"
              >
                ← Back
              </button>
              {folders.map((f) => (
                <button
                  key={f.path}
                  onClick={() => setBrowsePath(f.path)}
                  className="text-ink hover:bg-white/[0.06] light:hover:bg-black/[0.04] flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm"
                >
                  <img src={sdIcons.folder(dark)} alt="" className="size-5 shrink-0 object-contain" />
                  <span className="flex-1 truncate">{f.name}</span>
                  <CaretRight size={13} weight="bold" className="text-ink-faint" />
                </button>
              ))}
              {folders.length === 0 && (
                <div className="text-ink-faint py-8 text-center text-xs">No subfolders</div>
              )}
            </>
          )}
        </div>

        <div className="glass-divider-t flex justify-end gap-2 px-4 py-3">
          <button onClick={onClose} className="text-ink-dull hover:bg-white/[0.08] h-9 rounded-full px-3.5 text-xs font-medium">
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={!browsePath || busy}
            className="bg-accent hover:bg-accent-deep h-9 rounded-full px-4 text-xs font-medium capitalize text-white disabled:opacity-50"
          >
            {busy ? `${mode}ing…` : `${mode} Here`}
          </button>
        </div>
      </div>
    </div>
  );
}

export function AuthModal({ open, onSubmit }: { open: boolean; onSubmit: (token: string) => void }) {
  const [token, setToken] = useState('');
  if (!open) return null;
  return (
    <div className="glass-canvas fixed inset-0 z-[60] flex items-center justify-center px-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (token.trim()) onSubmit(token.trim());
        }}
        className="glass-panel w-full max-w-sm space-y-4 rounded-[26px] p-6"
      >
        <div className="flex items-center gap-3">
          <div className="bg-accent/20 text-accent flex size-10 items-center justify-center rounded-xl">
            <Lock size={18} weight="bold" />
          </div>
          <div>
            <h2 className="text-ink text-base font-semibold">Locked</h2>
            <p className="text-ink-dull text-xs">Enter your server access token.</p>
          </div>
        </div>
        <input
          autoFocus
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="Server access token"
          className="border-white/[0.1] light:border-black/[0.1] bg-white/[0.05] light:bg-black/[0.03] text-ink focus:border-accent h-11 w-full rounded-xl border px-3.5 text-base sm:text-sm outline-none"
        />
        <button
          type="submit"
          className="bg-accent hover:bg-accent-deep h-11 w-full rounded-full text-sm font-medium text-white"
        >
          Unlock Server
        </button>
      </form>
    </div>
  );
}
