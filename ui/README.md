# Atlas — Résumé Optimizer (Next.js)

A **Next.js (App Router)** port of the “Atlas” résumé-optimizer prototype: a chat-style
screen that surfaces matched job cards with a circular **fit score**, lets you **tailor your
résumé** to a role (with optional instructions), runs a **live tailoring progress**, and
**previews the tailored résumé** as a paper document (US Letter / A4 / Legal · PDF / Word)
with a *“want another pass?”* re-optimize loop. Includes a full **Settings** overlay.

> ⚠️ **These files are a design reference implemented in React** — a faithful, runnable
> prototype of the intended look and behavior, **not production-hardened code**. All data is
> local mock data and the tailoring is a simulated timer. Recreate / extend this inside your
> app using your real data, auth, API, and styling conventions.

---

## Run it

```bash
npm install
npm run dev
# open http://localhost:3000
```

Requires Node 18+.

## Stack

- **Next.js 14** (App Router) · **React 18** · plain JavaScript (no TypeScript).
- **No UI libraries.** Styling is inline via a tiny `sx()` helper (see below).
- Fonts loaded with `<link>` in `app/layout.js` (Newsreader for display + Material Symbols for icons).

## Project structure

```
resume-optimizer-nextjs/
├─ app/
│  ├─ layout.js      # root layout; font <link>s; imports globals.css
│  ├─ page.js        # renders <ResumeOptimizer />
│  └─ globals.css    # resets, scrollbars, keyframes, .msym icon helper
├─ components/
│  ├─ ResumeOptimizer.jsx   # MAIN client component: all state + three-pane UI,
│  │                        # presentational sub-views, and both overlays
│  └─ FitRing.jsx           # circular fit-score SVG (reused 3×)
├─ lib/
│  ├─ data.js        # JOBS, CAND, STEPS, PAGES, presets, buildResume(), buildChanges()
│  └─ css.js         # sx(): turn a CSS string into a React style object
├─ package.json
├─ next.config.mjs
└─ jsconfig.json     # enables the "@/..." import alias
```

## Architecture & data flow

`ResumeOptimizer` is a single `"use client"` component that owns all state with `useState`:

| Concern | State |
| --- | --- |
| Flow | `selectedId`, `panel` (`profile` \| `job` \| `instructions` \| `queue`), `instr`, `queue` |
| Preview | `viewing` (queue uid), `viewFmt` (`pdf`/`docx`), `viewSize` (`letter`/`a4`/`legal`), `viewInstr` |
| Settings | `settingsOpen`, `settingsTab`, `settingsTheme`, `toggles`, `keepInMind` |

- A `useEffect` interval (430 ms) advances **active** tailoring jobs through `STEPS` until done.
  This stands in for a real backend job — replace it with polling / websockets.
- Everything shown is **derived in render** from that state plus the helpers in `lib/data.js`
  (decorated job list, selected role, queue display objects, the preview `view`, and the
  settings `pane`).
- The presentational sub-views — `ProfilePanel`, `JobPanel`, `InstructionsPanel`,
  `QueuePanel`, `ResumePreview`, `SettingsModal`, `SettingsRow` — take **props only**, so they
  are easy to split into their own files later.

## Key user flows

1. **Match → detail.** Click a job card body → **Role detail** panel (fit ring, why-you-fit,
   what-they-want). Click **Tailor Resume** → **Add instructions** step (optional, with
   quick-add chips).
2. **Tailor.** **Start tailoring** (or **Skip**) pushes a job into the right-hand queue and its
   progress bar animates through the steps live. Multiple jobs can run.
3. **Preview.** When a job is done → **View resume** opens the document modal: switch paper
   size (**US Letter** default · A4 · Legal — true proportions), toggle **PDF / Word**, read
   *What we tailored*, and use **Want another pass?** → **Re-optimize** to re-run with your
   appended notes.
4. **Settings.** The sidebar profile card (bottom-left) opens the **Settings** overlay:
   General/Profile, Account, Privacy, Notifications, Appearance, Saved roles, Shortlist, Help.
   Tabs, toggles, and the theme picker are interactive.

## Styling: the `sx()` helper

This port keeps the original design’s **inline CSS strings** via:

```jsx
<div style={sx("display:flex;gap:10px;background:#fff")} />
```

`sx()` (in `lib/css.js`) parses that string into a React style object. This made the port
1:1 with the source design. **For production, migrate to your own system** (CSS Modules /
Tailwind / styled-components) — every value is already in the markup, so it lifts directly.

Design tokens that repeat throughout:

- **Surfaces** — canvas `#E8E5DE`, app bg `#F3F0E8`, panels `#FBF9F3`, cards `#FFFFFF`, sidebar `#17150F`
- **Ink** — text `#1c1a14`, muted `#7c7563`, faint `#a8a294`
- **Accent (forest green)** — primary `#1F4D3F`, ring `#2F6B54`, chip bg `#E9EFE9` / text `#2F5A48`
- **Borders** — `#E6E1D4` / `#E2DDCF`; **radii** 9–17px
- **Type** — Newsreader (serif) for display/headings; system sans for body; tabular-nums for figures

## Wiring it to real data

- `lib/data.js` — swap `JOBS` and `CAND` for your API / props. `buildResume()` and
  `buildChanges()` are placeholders for whatever your tailoring service returns.
- The 430 ms progress timer in `ResumeOptimizer.jsx` (`useEffect`) → replace with real job
  status from your backend.
- The **Download PDF / Word** buttons and the résumé **Change avatar** / field inputs in
  Settings are stubs — wire them to your generator / forms.

## Notes & known simplifications

- The app fills the browser window and is **responsive**: at ≤900px wide it switches to a
  mobile layout — the sidebar becomes an off-canvas drawer (hamburger in the top bar), the
  right-hand workspace slides in as a full-screen panel with a Back button, and the résumé
  preview / settings modals go full-bleed with a collapsed icon rail. The breakpoint lives in
  `ResumeOptimizer.jsx` (`narrow = window.innerWidth <= 900`).
- Settings text **fields are display-only** boxes (not editable inputs) except the
  “What should Atlas keep in mind?” textarea — make them controlled inputs as needed.
- Icons use the **Material Symbols** web font (ligature names like `settings`, `person`).
  Swap for your icon set if you prefer.
- No tests, error boundaries, or loading/empty/error states beyond what the prototype shows —
  add per your codebase conventions.
