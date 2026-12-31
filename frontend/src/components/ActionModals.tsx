import { CaretRight, Lock, X } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { sdIcons } from '../lib/sdIcons';
import { useIsDarkTheme } from '../lib/theme';
import type { DriveInfo, EntryInfo } from '../lib/types';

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
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <form
        onSubmit={handle}
        className="glass-panel relative z-10 w-full max-w-sm space-y-4 rounded-[22px] p-5"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-ink text-[15px] font-semibold">{title}</h3>
          <button type="button" onClick={onClose} className="text-ink-dull hover:text-ink flex size-7 items-center justify-center rounded-full">
            <X size={16} weight="bold" />
          </button>
        </div>
        <div className="space-y-1.5">
          <label className="text-ink-dull text-xs">{label}</label>
          <input
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="border-app-line bg-app text-ink focus:border-accent w-full rounded-lg border px-3 py-2 text-sm outline-none"
          />
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="text-ink-dull hover:bg-app-hover rounded-full px-3 py-1.5 text-xs font-medium">
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !value.trim()}
            className="bg-accent hover:bg-accent-deep rounded-full px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50"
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
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="bg-app-box relative z-10 w-full max-w-sm space-y-4 rounded-2xl border border-rose-500/30 p-5 shadow-2xl">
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
          <button onClick={onClose} className="text-ink-dull hover:bg-app-hover rounded-full px-3 py-1.5 text-xs font-medium">
            Cancel
          </button>
          <button
            onClick={confirm}
            disabled={busy}
            className="rounded-full bg-rose-500 px-4 py-1.5 text-xs font-medium text-white hover:bg-rose-400 disabled:opacity-50"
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
  sources,
  onClose,
  onConfirm,
}: {
  mode: 'move' | 'copy' | null;
  drives: DriveInfo[];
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
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="glass-panel relative z-10 flex w-full max-w-md max-h-[80vh] flex-col overflow-hidden rounded-[22px]">
        <div className="border-app-line flex items-center justify-between border-b px-5 py-3.5">
          <h3 className="text-ink text-[15px] font-semibold capitalize">
            {mode} {sources.length} {sources.length === 1 ? 'item' : 'items'}
          </h3>
          <button onClick={onClose} className="text-ink-dull hover:text-ink flex size-7 items-center justify-center rounded-full">
            <X size={16} weight="bold" />
          </button>
        </div>

        <div className="border-app-line bg-app-darkBox text-ink-dull truncate border-b px-4 py-2 font-mono text-[11.5px]">
          {browsePath || 'Select destination drive…'}
        </div>

        <div className="min-h-[220px] flex-1 space-y-0.5 overflow-y-auto p-2">
          {!browsePath ? (
            drives.map((d) => (
              <button
                key={d.id}
                onClick={() => setBrowsePath(d.mountPoint)}
                className="text-ink hover:bg-app-hover flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm"
              >
                <img src={sdIcons.hdd(dark)} alt="" className="size-5 object-contain" />
                <span className="flex-1 truncate">{d.label}</span>
                <CaretRight size={13} weight="bold" className="text-ink-faint" />
              </button>
            ))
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
                className="text-accent hover:bg-app-hover flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium"
              >
                ← Back
              </button>
              {folders.map((f) => (
                <button
                  key={f.path}
                  onClick={() => setBrowsePath(f.path)}
                  className="text-ink hover:bg-app-hover flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm"
                >
                  <img src={sdIcons.folder(dark)} alt="" className="size-5 object-contain" />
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

        <div className="border-app-line flex justify-end gap-2 border-t px-4 py-3">
          <button onClick={onClose} className="text-ink-dull hover:bg-app-hover rounded-full px-3 py-1.5 text-xs font-medium">
            Cancel
          </button>
          <button
            onClick={submit}
            disabled={!browsePath || busy}
            className="bg-accent hover:bg-accent-deep rounded-full px-4 py-1.5 text-xs font-medium capitalize text-white disabled:opacity-50"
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
    <div className="bg-app/95 fixed inset-0 z-[60] flex items-center justify-center px-4 backdrop-blur-xl">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (token.trim()) onSubmit(token.trim());
        }}
        className="bg-app-box border-app-line w-full max-w-sm space-y-4 rounded-2xl border p-6 shadow-2xl"
      >
        <div className="flex items-center gap-3">
          <div className="bg-accent/20 text-accent flex size-10 items-center justify-center rounded-xl">
            <Lock size={18} weight="bold" />
          </div>
          <div>
            <h2 className="text-ink text-base font-semibold">Locked</h2>
            <p className="text-ink-dull text-xs">Enter your HOMEDRIVE_TOKEN to unlock.</p>
          </div>
        </div>
        <input
          autoFocus
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="Server access token"
          className="border-app-line bg-app text-ink focus:border-accent w-full rounded-lg border px-3 py-2.5 text-sm outline-none"
        />
        <button
          type="submit"
          className="bg-accent hover:bg-accent-deep w-full rounded-full py-2.5 text-sm font-medium text-white"
        >
          Unlock Server
        </button>
      </form>
    </div>
  );
}
