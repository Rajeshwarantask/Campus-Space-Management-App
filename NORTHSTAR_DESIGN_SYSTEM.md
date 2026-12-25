# Northstar — Design System & Art Direction

This document is the reference for every Northstar surface. It describes the **Warm Academic** art
direction adopted in Phase 3, Stage 2, which replaces the earlier neutral "quiet institutional"
foundation. Tokens live in `frontend/src/styles/tokens.css`; the expressive layer lives in
`frontend/src/styles/art-direction.css`. If a value is not defined there, it does not belong in a
component.

---

## 1. The idea

**A sunlit paper atlas for campus operations.** Northstar is a warm sheet of paper resting on a
softly tinted canvas. The application frame floats inside the viewport instead of filling it, the
sidebar is a translucent panel of warm glass, and each workspace opens with an editorial band that
uses an original campus illustration. Information stays quiet and legible underneath: the imagery
and colour are concentrated in one band per workspace, never spread across the data.

It is deliberately **not**: a flat grey dashboard, a grid of identical white cards, a pastel card
soup, a dark admin sidebar, a marketing landing page, or a set of unrelated gradients.

What makes the identity recognisable:

- **Ink plum + violet on warm cream.** A deep aubergine interactive colour and one expressive violet
  accent, warmed by a paper canvas instead of cool grey.
- **Bricolage Grotesque headlines.** Tight, distinctive display type for workspace headlines and
  numerals, paired with Manrope for every line of UI text. Two families only.
- **One editorial band per workspace**, built from an original risograph-style illustration
  (courtyard, reading room, studio, coordination arcs, clocktower) rather than stock photography.
- **An inset shell** — rounded paper workspace inside a tinted frame, with a floating plum active
  destination and in-bar view tabs.
- **Controlled depth.** Soft ambient shadows and tinted stat tiles carry hierarchy; operational
  tables, timetables and forms stay flat, bordered and calm.

---

## 2. Principles

1. **Compose, don't decorate.** Each workspace has a deliberate composition: an opening band, a small
   number of weighted signals, then dense operational content. Nothing is wrapped in a card by default.
2. **Concentrate colour.** Expressive colour appears in the atmosphere, the opening band and a single
   stat strip. Everywhere else is paper, ink and hairlines.
3. **Illustration, never fake photography.** All imagery is original, clearly illustrative and
   labelled as such; it is never presented as a photograph of a real room or person.
4. **Evidence over atmosphere.** No fabricated metrics, trends or imagery. Unavailable data renders
   as `—` with an explanation, never as zero.
5. **Calm motion.** Short transforms on hover, tabs, panels and page entry; all motion collapses
   under `prefers-reduced-motion: reduce`.
6. **Readable at operating size.** 12px is the floor; body copy sits at 14.5px with 1.55 line height.

---

## 3. Colour

### 3.1 Canvas and surfaces

| Token | Value | Use |
| --- | --- | --- |
| `--canvas` | `#f2ece2` | Base canvas behind the application frame |
| `--canvas-warm` `--canvas-lavender` `--canvas-powder` `--canvas-butter` `--canvas-peach` | `#f7f0e3` `#e6dcf6` `#d8e7f3` `#f8e7c6` `#f6ded1` | Atmospheric washes composed in `--gradient-atmosphere` |
| `--gradient-atmosphere` | layered radial washes over a warm base | `body` background, fixed |
| `--surface` | `#fffdf8` | The paper workspace sheet, dialogs |
| `--surface-raised` | `#ffffff` | Inputs, cards inside the sheet |
| `--surface-sidebar` | `rgba(255,252,245,.78)` | Translucent sidebar panel |
| `--surface-sunken` `--surface-inset` | `#f4eee3` `#faf5ec` | Tracks, filter panels, inset blocks |
| `--surface-plum` | `#241b36` | Deep brand surface |

### 3.2 Ink and lines

| Token | Value | Use |
| --- | --- | --- |
| `--ink` | `#221a2e` | Primary text and numerals |
| `--ink-soft` | `#453a55` | Secondary headings and control labels |
| `--ink-muted` | `#62586f` | Supporting text (≥ 4.9:1 on paper) |
| `--ink-subtle` | `#8b8197` | Decorative glyphs only |
| `--ink-inverse` | `#fdf9ff` | Text on plum |
| `--line` `--line-soft` `--line-strong` | `#e8dfd1` `#f1eadf` `#d6c9b6` | Dividers, ghost separators, control borders |
| `--line-violet` | `rgba(107,75,214,.22)` | Hover borders on interactive surfaces |

### 3.3 Brand and interaction

| Token | Value | Use |
| --- | --- | --- |
| `--violet` `--violet-deep` `--violet-soft` | `#6b4bd6` `#4a2f9e` `#efe8fd` | Brand accent, headline italics, links |
| `--violet-mist` | `rgba(107,75,214,.08)` | Hover wash on navigation and controls |
| `--primary` `--primary-hover` `--primary-active` | `#2a2140` `#3a2e57` `#1d1630` | Active destination, primary buttons |
| `--gradient-plum` | `140deg, #2c2143 → #241b36 → #3a2b5e` | Active nav pill, primary buttons, toast |
| `--focus-ring` `--focus-halo` | `#5b3fc4` `rgba(91,63,196,.22)` | Keyboard focus contract |

### 3.4 Status tones

Each tone ships as `--<tone>-tint` (surface), `--<tone>-ink` (text/icon) and `--<tone>-line` (border).

| Tone | Tint | Ink | Meaning |
| --- | --- | --- | --- |
| Sage | `#e0ead3` | `#2f5237` | Available, confirmed, approved |
| Lavender | `#ece3fb` | `#4b3a78` | Academically scheduled, planned |
| Powder | `#dbe9f5` | `#284f6b` | Reserved, checked in, informational |
| Sand | `#f6ead0` | `#6b4d1a` | Pending, priority, restricted, incomplete |
| Clay | `#f9e2d6` | `#8a3a2a` | Error, rejected, destructive |
| Slate | `#ece7e0` | `#4c4558` | Unknown, cancelled, completed |

Legacy aliases (`--paper`, `--muted`, `--deep`, `--green`, `--blue`, `--orange`) still resolve so
older workspace stylesheets inherit the new palette. New styles use canonical names.

**Usage budget:** one atmosphere (canvas), one paper (workspace), plum for the single active
destination and primary action per region, violet for accents and links, and tinted stat tiles only
in the workspace opening. Never colour alternate cards for variety.

---

## 4. Typography

| Role | Family | Size / weight |
| --- | --- | --- |
| Auth headline | Bricolage Grotesque | `clamp(2.5rem, 4.1vw, 4.125rem)`, 600, `-0.045em`; italic accent in 500 violet |
| Hero band title | Bricolage Grotesque | `clamp(2rem, 3.1vw, 2.9rem)`, 600, `-0.045em`, line-height 1.03 |
| Page intro headline | Bricolage Grotesque | `clamp(2rem, 3.1vw, 2.5rem)`, 600 |
| Top-bar destination title | Bricolage Grotesque | `1.5rem`, 600 |
| Stat value | Bricolage Grotesque | `clamp(1.9rem, 2.6vw, 2.5rem)`, 600, tabular |
| Section heading | Bricolage Grotesque | `1.0625rem`, 600 |
| Body | Manrope | `0.9063rem`, 400, 1.55 |
| Dense UI | Manrope | `0.8125rem`, 500–600 |
| Labels and metadata | Manrope | `0.75rem` |
| Eyebrow | Manrope | `0.6875rem`, 700, `0.1–0.16em`, uppercase |

Two families only: **Bricolage Grotesque** (display) and **Manrope** (everything else), loaded from
Google Fonts in `public/index.html` with `display=swap` and preconnect. The DM Mono utility stack and
the legacy Georgia stack have been removed; `--font-mono` now resolves to Manrope so time metadata
uses tabular numerals instead of a third family.

Italic accents (`<em>`) inside hero titles are set in violet-deep at weight 500 — used once per
headline, never in body copy.

---

## 5. Space, geometry, elevation, motion

- **Spacing:** 4–64px scale (`--space-1` … `--space-16`). Page gutter `clamp(1.125rem, 2.8vw, 2.75rem)`;
  content max `84rem`; sidebar `16.25rem`; shell gap `clamp(.5rem, 1.1vw, .875rem)`.
- **Radius:** `8 / 12 / 16 / 20 / 26 / 34 / 44px` and pill. Buttons, chips, tabs and badges are pills;
  inputs 12px; cards 20px; hero bands and the auth frame 34px; shell and auth 26–44px.
- **Elevation:** `--shadow-sm` for panels, `--shadow-float` for the active nav pill and dark actions,
  `--shadow-frame` for the workspace sheet and auth frame, `--shadow-lg` for dialogs and drawers.
  Operational rows use borders, not shadow, until hovered.
- **Motion:** `--ease` `cubic-bezier(.22,.61,.36,1)`, `130/200/320ms`. Hover lifts of 1px on primary
  actions, width/opacity transitions on tabs and disclosure chevrons, a 320ms page-in rise. Every
  duration collapses under `prefers-reduced-motion`.

---

## 6. Application shell

`components/shell/AppShell.js`, styles `styles/shell.css`.

- **Frame.** `.app-shell` is a padded flex layout over the atmospheric canvas. The sidebar and the
  workspace sheet are separate rounded panels separated by a visible gap, so the app reads as a
  composed object on a tinted surface rather than a full-bleed admin page.
- **Sidebar.** Translucent warm-glass panel (`backdrop-filter: blur(18px)`), brand mark in gradient
  plum with a violet dot after the wordmark, a tinted "Campus operations" context card, grouped
  navigation and a pinned footer (help link + account block with labelled Sign out).
- **Active destination.** Exactly one pill per sidebar: gradient plum fill, white label, lavender
  icon, floating shadow, `aria-current="page"`. Hover is a violet mist wash.
- **Top bar.** Sticky, with a paper-to-translucent fade, the destination title (Bricolage), the view
  tabs, and a "today" date chip. Below 1180px the tabs drop to their own full-width row; below 640px
  the date chip hides.
- **View tabs.** `buildNavigation()` exports `VIEW_TABS` per destination; `tabsForPage(page)` feeds
  `AppShell`. Tabs are pill buttons in a sunken track with `aria-pressed` and call
  `onTabChange(pageId)`. They are the only switch for sub-views — pages no longer duplicate them.
- **Drawer.** Below 1100px the sidebar becomes a focus-trapped `role="dialog"` drawer with scrim,
  Escape and focus restore.

### Information architecture

| Destination | View tabs |
| --- | --- |
| **Overview** | Campus overview · Analytics |
| **Book** | Classrooms · Laboratories · My reservations |
| **Search** | Explore · Classrooms · Laboratories · Faculty · Sections |
| **Plan** | — |
| **Timetable** | — |
| **Manage** (administrators only) | Academics · Resources · People · Permissions |
| **Role workspaces** (only when verified) | Teacher Workspace · Student Workspace · HOD Workspace |

`navItemForPage()` maps every former top-level page (`bookings`, `rooms`, `labs`, `users`, `admin`,
…) to its destination so permission checks and deep links keep working unchanged. Manage is never
built for non-administrators; HOD still requires an authoritative assignment.

---

## 7. Imagery

Original risograph-style architectural illustrations created for Northstar, stored as ~150 KB WebP in
`frontend/public/images/`:

| File | Placement | Alt text intent |
| --- | --- | --- |
| `courtyard.webp` | Overview / Analytics hero band | Illustrated campus courtyard, arcades, stairs, shade trees |
| `library.webp` | Search discovery band | Illustrated sunlit reading room with arched windows |
| `studio.webp` | Book hero band | Illustrated flexible learning studio |
| `plan-arcs.webp` | Plan hero band (blend mode, masked edge) | Abstract arcs and time blocks symbolising coordination |
| `auth-tower.webp` | Sign-in editorial panel | Illustrated clocktower framed by an arch at dusk |

Rules: imagery is integrated into a band or panel edge, never dropped into a generic image card;
each carries a descriptive `alt` and an on-image "illustration" caption where it could be mistaken
for a photograph; imagery is never used in tables, timetables or filter panels; no stock photography
and no generated portraits are used. Loading is lazy except on the sign-in screen.

---

## 8. Component layer

`styles/components.css` (base), `styles/art-direction.css` (expressive overrides), `components/ui/*`.

| Primitive | Art-direction treatment |
| --- | --- |
| `Button` | Pill radius. Primary: gradient plum, inset highlight, soft floating shadow, 1px hover lift. Secondary: translucent white, hairline border, shadow-xs. Quiet: violet text with violet-soft wash. |
| `IconButton` | 12px radius, violet mist hover. |
| `Badge` | Pill with tinted surface and 600 weight. |
| `Field` / inputs | Paper-white inputs, 12px radius, violet focus border plus halo ring. |
| `SegmentedControl` | Pill track on sunken surface, white active thumb with shadow. |
| `Alert` | Tinted surface per tone, pill action button. |
| `Dialog` | 26px radius, frame shadow, focus-trapped. |
| `ToastRegion` | Plum pill, inverse text, floating. |
| `EmptyState` / `ErrorState` | Dashed border on a warm gradient inset. |
| Hero band (page-level) | `.hero-band` (+ `--dawn`, `--dusk`, `--butter`) with `.hero-band-copy`, `.hero-band-title`, `.hero-band-lead`, `.hero-band-actions`, `.hero-band-link`, `.hero-band-visual`, `.hero-band-caption`. |
| Stat strip | `.stat-strip` > `.stat-tile` with `--lavender / --powder / --sage / --butter` tints, `.stat-icon`, `.stat-kicker`, `.stat-value`, `.stat-label`, `.stat-note`. |
| Discovery band | `.discovery-band` used by Search's opening with its illustration right. |
| Filter disclosure | `.filter-disclosure` (`<details>`) for the dense Overview filter set. |

The workhorse rule: **operational areas do not animate on load**; only page entry and hover.

---

## 9. Workspace compositions

- **Overview / Analytics** — hero band with courtyard illustration, four tinted stat tiles drawn from
  `monitorSnapshot` (values fall back to `—` when a source fails), the date/term/room filters folded
  into a disclosure, then the four-panel bento, coverage notes and room drill-down. The hero carries a
  quiet "Explore analytics →" link for embedded contexts (HOD institution view) where the shell tabs
  are absent.
- **Book** — butter hero band with studio illustration, booking-window pill and Normal/Priority
  segmented control, then the filter panel with pill date shortcuts, then eligibility results.
- **Search** — discovery band per view (Explore, Classrooms, Laboratories, Faculty, Sections) with
  library illustration, lookup/discovery mode pills, then the filter panel and evidence-based
  results.
- **Plan** — dusk hero band with the masked coordination illustration and an advisory card, then the
  requirement form and evaluation results.
- **Timetable** — typographic intro, no imagery. The grid, period column and occupied cells are the
  composition.
- **Manage** — administrative density: page intro, count chips, internal tab strip and tables/forms.
- **My reservations** — reservation log list with tinted date blocks, status pills and row hover.
- **Teacher / Student / HOD workspaces** — inherit tokens, shell, typography and pill controls;
  their internal layouts are unchanged in this stage.
- **Sign-in** — framed split composition: editorial panel (brand, Bricolage headline, three-signal
  legend, clocktower illustration bleeding to the frame edge) beside a quiet access card.

---

## 10. Accessibility

- Skip link to `#main-content`; one `h1` per screen (top-bar destination title).
- Focus contract (`styles/focus.css`): 2px `--focus-ring` outline with offset; inputs add the violet
  border and `--ring` halo; `:focus-visible` honours keyboard only.
- Dialog and drawer: `role="dialog"`, `aria-modal`, labelled, Escape to close, focus trap, focus
  restored. View tabs use `aria-pressed` inside a labelled `<nav>`.
- Live regions: toasts in one polite `role="status"`; data warnings in `role="alert"` with retry.
- Contrast: ink on paper 13:1; muted text ≥ 4.9:1; every status ink ≥ 6:1 on its tint; white on
  `--primary`/violet-deep ≥ 7:1. Never violet-on-lavender body text.
- Type floor 12px (11px only for uppercase eyebrow/kicker labels with weight 700).
- Targets: 36px icon buttons, 40–46px primary controls, 44px date shortcuts.
- Reduced motion collapses transitions, animations and hover lifts; imagery carries descriptive alt
  text; decorative icons are `aria-hidden`.

---

## 11. Responsive behaviour

| Width | Behaviour |
| --- | --- |
| ≥ 1180px | Inset shell, 260px sidebar panel, tabs inline in the top bar, hero bands two-column |
| ≤ 1180px | View tabs move to a full-width scrollable row in the top bar |
| ≤ 1100px | Sidebar becomes a focus-trapped drawer; workspace sheet fills the viewport without frame margins |
| ≤ 900px | Hero/discovery bands stack with the illustration first; bento becomes one column; stat strip reflows |
| ≤ 640px | Auth frame goes edge-to-edge, date chip hides, stat strip uses two columns, hero padding compresses |

Verified with `documentElement.scrollWidth - clientWidth === 0` at 1440, 1180, 820 and 390px.

---

## 12. File map

| Path | Responsibility |
| --- | --- |
| `frontend/src/styles/tokens.css` | Palette, atmosphere gradients, fonts, sizes, radii, shadows, motion, layers |
| `frontend/src/styles/base.css` | Reset, canvas atmosphere, display typography, utilities, reduced motion |
| `frontend/src/styles/shell.css` | Floating sidebar, top bar, view tabs track, drawer |
| `frontend/src/styles/components.css` | Primitives: buttons, fields, badges, segmented, alerts, dialog, toast, states |
| `frontend/src/styles/pages.css` | Shared operational patterns (booking rows, schedules, tables…) |
| `frontend/src/styles/auth.css` | Sign-in composition and legend |
| `frontend/src/styles/art-direction.css` | Expressive layer: hero/discovery bands, stat strip, pills, refinements |
| `frontend/src/styles/focus.css` | Keyboard focus contract, loaded last |
| `frontend/src/components/shell/AppShell.js` | Frame, navigation, view tabs, drawer, alerts, toast |
| `frontend/src/components/shell/navigation.js` | Destinations, view tabs, page metadata, role labels |
| `frontend/src/components/AuthScreen.js` | Sign-in / account creation |
| `frontend/src/components/Monitor.js` | Overview hero, stat strip, disclosure, bento |
| `frontend/src/components/CampusAvailability.js` | Search discovery header and evidence views |
| `frontend/src/components/BookingWorkspace.js` | Book hero band, window badge, injectable search |
| `frontend/src/components/PlanningWorkspace.js` | Plan hero band and advisory |
| `frontend/src/components/ui/*` | Shared primitives and focus-trap hook |
| `frontend/public/images/*.webp` | Original editorial illustrations |
| `frontend/src/preview/*` | Development-only visual review harness (fixtures + shell), excluded from production builds |
| `frontend/public/index.html` | Font loading, theme colour, metadata |
