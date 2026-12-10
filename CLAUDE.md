# Field Shift — CLAUDE.md

NASA Space Apps hackathon project. Agro-climate decision support: Leaflet map → parcel → NASA POWER/GIBS diagnosis → crop rotation advice, 3D digital twin (React Three Fiber), Kusi Kusi WhatsApp/voice simulator.

## Layout
- `backend/` — FastAPI (`app/main.py`), uv. Tests: `cd backend && uv run pytest -q`.
- `frontend/` — Vite + React 19 + TS + Tailwind v4. Build: `cd frontend && npm run build` (runs `tsc -b`; must pass).
  - `src/workspace/` — app shell; `useWorkspace.ts` is the single state hook passed to views.
  - `src/components/` — feature panels (map, diagnosis, rotation, Kusi, 3D view wrapper); `components/ui/` — shadcn-style primitives (cva + `cn`).
  - `src/three/` — R3F scene (`ParcelScene`, `FieldGround`, `CropInstances`, `WeatherFX`).
- Docker demo: `docker compose up -d --build field-shift` → http://127.0.0.1:8000.

## UI rules
- **Minimal, dark, one accent.** Colors come only from tokens in `frontend/src/index.css` `@theme`:
  `bg / surface / surface-2 / surface-3`, `border / border-strong`, `fg / fg-2 / muted / subtle`,
  `primary / primary-hover / primary-fg` (lime), `accent` (lime text), `*-soft` + `warn / danger / info`.
  Use `bg-surface`, `text-muted`, `bg-primary text-primary-fg`… Never raw hex (`bg-[#…]`) or `slate-*` classes. 3D materials may use hex.
- Prefer existing libraries over hand-rolled UI: Radix (dialog, popover, slider, tooltip), `sonner` (toasts), `motion` (animation), `@number-flow/react` (animated numbers), `driver.js` (guided tour), `@react-three/drei` + `@react-three/postprocessing` (3D), `lucide-react` (icons).
- All user-facing strings bilingual via `tr(language, es, en)` from `src/i18n.ts`. Spanish first.
- Keep NASA data provenance visible (source + date); never fabricate climate data — contingency snapshots must stay labeled.

## Working conventions
- Multiple people/agents edit in parallel: re-read a file right before editing it, touch only files in your scope, never revert changes you didn't make, no `git checkout/stash/reset`, don't commit unless asked.
- Install npm deps with exact versions; avoid parallel `npm install` runs (lockfile conflicts).
