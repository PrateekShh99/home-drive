import {
  ArrowClockwise,
  ArrowElbowDownLeft,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CaretRight,
  House,
  List,
  MagnifyingGlass,
  PencilSimple,
} from '@phosphor-icons/react';
import clsx from 'clsx';
import { useEffect, useRef, useState } from 'react';
import { sdIcons } from '../lib/sdIcons';
import { useIsDarkTheme } from '../lib/theme';
import type { Breadcrumb, TabRoute } from '../lib/types';

interface AddressBarProps {
  route: TabRoute;
  currentPath: string;
  breadcrumbs: Breadcrumb[];
  canBack: boolean;
  canForward: boolean;
  canUp: boolean;
  loading: boolean;
  pageTitle?: string;
  hasSubToolbar?: boolean;
  driveAliasForMount?: (mountPath: string, fallback: string) => string;
  driveIconForMount?: (mountPath: string, dark: boolean) => string;
  onBack: () => void;
  onForward: () => void;
  onUp: () => void;
  onRefresh: () => void;
  onHome: () => void;
  onNavigatePath: (path: string) => void;
  onOpenMobileMenu: () => void;
  onOpenSearch: () => void;
}

export function AddressBar({
  route,
  currentPath,
  breadcrumbs,
  canBack,
  canForward,
  canUp,
  loading,
  pageTitle,
  hasSubToolbar = false,
  driveAliasForMount,
  driveIconForMount,
  onBack,
  onForward,
  onUp,
  onRefresh,
  onHome,
  onNavigatePath,
  onOpenMobileMenu,
  onOpenSearch,
}: AddressBarProps) {
  const dark = useIsDarkTheme();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(currentPath);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraft(currentPath);
  }, [currentPath]);

  useEffect(() => {
    if (!editing && scrollRef.current) {
      scrollRef.current.scrollLeft = scrollRef.current.scrollWidth;
    }
  }, [breadcrumbs, editing]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setDraft(currentPath);
        setEditing(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [currentPath]);

  useEffect(() => {
    if (editing) {
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    }
  }, [editing]);

  const submitPath = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (cleaned) onNavigatePath(cleaned);
    setEditing(false);
  };

  const iconBtn = (enabled = true) =>
    clsx(
      'flex size-10 sm:size-9 shrink-0 items-center justify-center rounded-full transition-colors duration-150',
      enabled
        ? 'text-ink-dull hover:bg-white/[0.08] light:hover:bg-black/[0.05] hover:text-ink active:scale-95'
        : 'text-ink-faint/35 cursor-not-allowed',
    );

  const labelForCrumb = (c: Breadcrumb) =>
    c.isDrive && driveAliasForMount ? driveAliasForMount(c.path, c.label) : c.label;

  const mobileTitle =
    route.type === 'home'
      ? 'Home'
      : route.type === 'browse' && breadcrumbs.length > 0
        ? labelForCrumb(breadcrumbs[breadcrumbs.length - 1])
        : pageTitle || 'Files';

  return (
    <header
      className={clsx(
        'relative z-20 flex shrink-0 items-center justify-between gap-1 sm:gap-2 bg-transparent h-[calc(3.25rem+env(safe-area-inset-top)+0.75rem)] pt-[calc(env(safe-area-inset-top)+0.75rem)] md:h-14 md:pt-0',
        hasSubToolbar ? 'md:glass-divider-b' : 'glass-divider-b',
      )}
      style={{
        paddingLeft: 'max(0.5rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.5rem, env(safe-area-inset-right))',
      }}
    >
      {/* Mobile true-centered title when not editing */}
      {!editing && (
        <button
          type="button"
          onClick={() => {
            if (route.type === 'browse') setEditing(true);
            else onHome();
          }}
          className="sm:hidden absolute left-1/2 -translate-x-1/2 flex h-9 max-w-[48%] items-center justify-center gap-1.5 rounded-full px-3 text-[15.5px] font-semibold tracking-[-0.015em] text-ink active:opacity-70"
          style={{ top: 'calc(env(safe-area-inset-top) + 1.25rem)' }}
          aria-label={route.type === 'browse' ? `Edit path ${mobileTitle}` : mobileTitle}
        >
          <span className="truncate">{mobileTitle}</span>
          {route.type === 'browse' && (
            <PencilSimple size={11} weight="bold" className="text-ink-faint shrink-0 opacity-75" />
          )}
        </button>
      )}

      {/* Left controls */}
      <div className={clsx('flex shrink-0 items-center gap-2', editing && 'sm:flex hidden')}>
        <button onClick={onOpenMobileMenu} className={clsx(iconBtn(), 'md:hidden')} aria-label="Open menu">
          <List size={20} weight="bold" />
        </button>
        <button onClick={onBack} disabled={!canBack} className={iconBtn(canBack)} title="Back (Alt+←)" aria-label="Back">
          <ArrowLeft size={17} weight="bold" />
        </button>
        <button
          onClick={onForward}
          disabled={!canForward}
          className={clsx(iconBtn(canForward), 'hidden sm:flex')}
          title="Forward (Alt+→)"
          aria-label="Forward"
        >
          <ArrowRight size={16} weight="bold" />
        </button>
        <button
          onClick={onUp}
          disabled={!canUp}
          className={clsx(iconBtn(canUp), 'hidden sm:flex')}
          title="Up one level"
          aria-label="Up"
        >
          <ArrowUp size={16} weight="bold" />
        </button>
      </div>

      {/* Desktop breadcrumb bar / editing input */}
      <div className={clsx('relative min-w-0 flex-1 mx-0.5', !editing && 'hidden sm:block')}>
        {editing ? (
          <form onSubmit={submitPath} className="flex items-center">
            <input
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => setEditing(false)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setEditing(false);
              }}
              placeholder="Enter path…"
              className="border-accent text-ink h-10 sm:h-9 w-full rounded-full border bg-black/35 light:bg-white/95 px-4 pr-10 font-mono text-base sm:text-xs outline-none ring-2 ring-accent/20"
            />
            <button
              type="submit"
              onMouseDown={(e) => e.preventDefault()}
              className="text-accent hover:bg-accent/15 absolute right-1.5 flex size-7 items-center justify-center rounded-full"
              aria-label="Go"
            >
              <ArrowElbowDownLeft size={14} weight="bold" />
            </button>
          </form>
        ) : (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget && route.type === 'browse') setEditing(true);
            }}
            className="flex h-9 w-full cursor-text items-center rounded-full border border-white/[0.075] light:border-black/[0.07] bg-white/[0.04] light:bg-black/[0.03] px-1 transition-colors hover:border-white/[0.14]"
          >
            <div ref={scrollRef} className="no-scrollbar flex flex-1 min-w-0 items-center overflow-x-auto">
              <button
                onClick={onHome}
                className="text-ink-dull hover:bg-white/[0.08] light:hover:bg-black/[0.05] hover:text-ink flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors"
                title="Home"
              >
                <House size={13} weight="bold" />
                <span>Home</span>
              </button>

              {route.type === 'browse' &&
                breadcrumbs.map((crumb, idx) => {
                  const isLast = idx === breadcrumbs.length - 1;
                  return (
                    <div key={crumb.path} className="flex shrink-0 items-center">
                      <CaretRight size={10} weight="bold" className="text-ink-faint mx-1 opacity-70" />
                      <button
                        onClick={() => onNavigatePath(crumb.path)}
                        className={clsx(
                          'flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs transition-colors',
                          isLast
                            ? 'bg-accent/16 text-ink font-semibold shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-accent)_28%,transparent)]'
                            : 'text-ink-dull hover:bg-white/[0.07] light:hover:bg-black/[0.04] hover:text-ink font-medium',
                        )}
                      >
                        {crumb.isDrive && (
                          <img
                            src={driveIconForMount ? driveIconForMount(crumb.path, dark) : sdIcons.hdd(dark)}
                            alt=""
                            className="size-3.5 shrink-0 object-contain"
                          />
                        )}
                        <span className="max-w-[180px] truncate">{labelForCrumb(crumb)}</span>
                      </button>
                    </div>
                  );
                })}

              {route.type !== 'browse' && route.type !== 'home' && pageTitle && (
                <div className="flex shrink-0 items-center">
                  <CaretRight size={10} weight="bold" className="text-ink-faint mx-1 opacity-70" />
                  <span className="bg-accent/16 text-ink flex h-7 items-center rounded-full px-2.5 text-xs font-semibold shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-accent)_28%,transparent)]">
                    {pageTitle}
                  </span>
                </div>
              )}
            </div>

            {route.type === 'browse' && (
              <button
                onClick={() => setEditing(true)}
                className="text-ink-faint hover:bg-white/[0.08] light:hover:bg-black/[0.05] hover:text-ink ml-1 flex size-7 shrink-0 items-center justify-center rounded-full transition-colors"
                title="Edit path (Ctrl+L)"
                aria-label="Edit path"
              >
                <PencilSimple size={12} weight="bold" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Right controls */}
      <div className={clsx('flex shrink-0 items-center gap-0.5', editing && 'sm:flex hidden')}>
        <button
          onClick={onRefresh}
          className={clsx(iconBtn(), 'hidden sm:flex', loading && '[&>svg]:animate-spin')}
          title="Refresh"
          aria-label="Refresh"
        >
          <ArrowClockwise size={15} weight="bold" />
        </button>
        <button onClick={onOpenSearch} className={iconBtn()} title="Search (Ctrl+K)" aria-label="Search">
          <MagnifyingGlass size={18} weight="bold" />
        </button>
      </div>
    </header>
  );
}
