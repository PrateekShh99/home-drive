---
name: apple-minimal-ui
description: >-
  Apple HIG (iOS 26 Liquid Glass), Linear, Raycast, Vercel Geist, Craft, and
  Things 3 minimalist UI craft paired with 120fps iOS Safari WebKit performance,
  full-screen PWA safe areas, and responsive mobile media patterns. Use whenever
  designing, auditing, or modifying frontend UI, CSS, navigation, sheets,
  modals, or media players in home-drive.
---

# Apple Minimalist & 120fps Web UI Guidelines

Synthesized from **Apple HIG (iOS 26 Liquid Glass)**, **Linear**, **Raycast**, **Vercel Geist**, **Craft**, **Things 3**, and **iOS Safari WebKit performance engineering**.

## 1. Material Layering (The Golden Performance Rule)
- **Floating chrome ONLY gets glass (`backdrop-filter`):** floating tab bars/docks, sheets, popovers, command palettes, floating sidebars, and quick-look pills.
- **Content layer NEVER gets `backdrop-filter`:** drive cards, list rows, grid tiles, per-tile badges (`...`, play icons), sticky table headers, modal section cards, and inline text containers. Use crisp translucent solid fills (`rgba(...)`) + `1px` low-opacity hairline borders (`rgba(255,255,255,0.075)` dark / `rgba(15,23,42,0.07)` light) + subtle inner top highlight.
- **Never nest `backdrop-filter` inside `backdrop-filter`:** recursive GPU blur passes destroy scroll fps on iPhone Safari. Flatten the layer stack.
- **Keep mobile blur light:** `blur(12px) saturate(140%)` on `< 768px`, `blur(18px) saturate(150%)` on desktop. Always include `-webkit-backdrop-filter` **before** `backdrop-filter` (LightningCSS requirement).
- **Respect accessibility:** provide `@media (prefers-reduced-transparency: reduce)` solid fallbacks.

## 2. Color & Visual Restraint (Linear / Vercel / Things 3)
- **No pure `#000` or `#fff` foundations:** use tinted slate/indigo darks and cool off-whites.
- **Single accent as punctuation:** reserve `--color-accent` strictly for primary actions, active states, and focus rings — never decorate idle borders or filenames with accent pills.
- **Opacity-driven text hierarchy:** primary `100%`, secondary/metadata `60–70%`, tertiary/hints `40–50%`. Avoid inventing extra hues.
- **1px hairline dividers, never heavy borders:** keep borders subtle (`6–9%` alpha). Never stack two adjacent borders or enclose bare logos/thumbnails in an extra box.

## 3. Spacing, Concentric Geometry & Symmetry
- **Strict 4px/8px rhythm & equal top/bottom padding:** NEVER put `env(safe-area-inset-*)` *inside* a fixed-height (`h-12`/`h-14`) flex bar — it pushes labels toward the opposite divider line and makes spacing lopsided. Always expand bar height with `calc(...)` or apply safe-area padding on the outer edge wrapper.
- **Concentric corners:** nested rounded containers step down radii naturally (`24px` sheet → `16px` card → `12px` input → pill button). Use `corner-shape: superellipse(1.5)` only on non-pill surfaces.
- **Remove decorative noise:** no fake status dots, redundant theme-indicator labels inside Settings buttons, or duplicate controls (e.g., never show both a toolbar Upload and a dock Upload on phone).
- **Touch targets:** `40–44px` minimum height/width on `< 768px`; `16px` (`text-base sm:text-sm`) inputs on mobile so iOS Safari never auto-zooms.

## 4. True Full-Screen iPhone WebApp / PWA
- `index.html`: `viewport-fit=cover`, `mobile-web-app-capable="yes"`, `apple-mobile-web-app-capable="yes"`, `apple-mobile-web-app-status-bar-style="black-translucent"`, **PNG** `apple-touch-icon` (`180×180` — iOS ignores SVG!).
- `manifest.webmanifest`: `"display": "standalone"`, matching `theme_color` and `background_color`, PNG icons (`192`/`512`).
- Dynamic `<meta name="theme-color">` updated whenever the user switches Light/Dark theme.
- Full-bleed fixed ambient backdrop (`body::before`) extending behind the Dynamic Island and home indicator bar so zero mismatched bars appear at top/bottom.
- Use `100dvh` for viewport-locked shells, and pad *scrollable* areas at the bottom (`pb-32`) so content flows smoothly underneath the floating glass capsule dock.

## 5. Snappy Motion & 120fps Scrolling
- **Never use `transition-all`:** transition only `colors`, `opacity`, `transform`, `translate`, or `scale`.
- **Fast, purposeful curves:** `120–160ms` micro-interactions, `200–220ms` sheets/modals using `cubic-bezier(0.22, 1, 0.36, 1)`.
- **GPU-promote only floating overlays** (`transform: translateZ(0)` on fixed dock/pills), never on scroll lists or grid parents.
- **Large lists/grids:** use `content-visibility: auto` with `contain-intrinsic-size` and `React.memo` on item cards so selecting one item never re-renders 200 siblings.

## 6. Mobile Media & Cloud UX
- **Single control bar:** never duplicate custom Play/Pause/Scrub controls alongside native iOS `<video controls>` on Direct Play. Keep secondary options (`Quality`, `Audio`, `Subs`, `Speed`, `Open in VLC/Infuse`) in a compact single-row strip; open menus as centered frosted bottom sheets on `< 640px` so nothing clips off-screen.
- **Friendly names everywhere:** apply drive aliases across Home, Sidebar, Breadcrumbs, Recents, Inspector, and Preview modals — never leak raw mount IDs.
- **Actionable empty states:** unmounted cloud drives explain *why* they're empty with one-tap Refresh, Open Web Link, and rclone/Cloud Connections setup.
