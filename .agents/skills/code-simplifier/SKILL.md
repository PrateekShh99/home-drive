---
name: code-simplifier
description: Safe dead-code cleanup and redundancy elimination without altering UI layout, styling, or backend API/behavior.
---

# Code Simplifier & Safe Dead-Code Cleanup

## Golden Rules
1. **Zero behavior change:** Do not alter UI visuals, layout, spacing, animations, public API routes, JSON response schemas, or side effects.
2. **Prove before deleting:** Only remove code confirmed dead by static checks (`tsc --noUnusedLocals --noUnusedParameters`, `cargo check` / `clippy`, full-repo reference search).
3. **Skip dynamic/external contracts:** Keep serde-serialized fields, API endpoints, CSS utility/theme overrides, and exported types referenced by tooling or future plugins unless proven orphaned.
4. **Minimal surgical diffs:** Remove dead imports, unused locals, unreachable branches, duplicate helpers, and orphaned files/CSS rules — avoid speculative rewrites.
5. **Verify identically:** Run full frontend typecheck + production build, Rust release build/check, and visual sanity checks on key desktop & mobile views.

## Checklist
1. Checkpoint working state in git first.
2. Inventory files by size and find unreferenced modules.
3. Run strict compiler/lint checks (`tsc --noEmit --noUnusedLocals --noUnusedParameters`, `cargo check`).
4. Scan CSS for dead custom classes and keyframes.
5. Scan for unused exported functions, redundant wrappers, and duplicate imports/helpers.
6. Remove high-confidence dead code only.
7. Rebuild, deploy, and confirm zero regressions in console, layout, and API responses.
