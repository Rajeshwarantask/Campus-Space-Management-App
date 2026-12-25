# Northstar — Design System

This document defines the visual and interaction foundation established in **Phase 3, Stage 1 — Product Design Transformation**. It is the reference for every Northstar screen, including the workspace redesigns that follow.

The tokens live in `frontend/src/styles/tokens.css`. If a value is not defined here, it should not be hard-coded in a component.

---

## 1. Visual identity

**Quiet institutional intelligence.** Northstar is a calm, light workspace that treats availability as evidence. The interface is built from a neutral canvas, white paper surfaces, soft rounded geometry and one dark interactive ink. Pastel colour is reserved for meaning — what is scheduled, reserved, available or blocked — never as decoration.

Characteristics:

- Predominantly light, with generous whitespace and hairline dividers instead of heavy borders or elevated cards.
- A single strong dark element per region: the active navigation destination, the primary action, the brand tile.
- Editorial hierarchy: a quiet page label, a confident page headline, then well-spaced operational content.
- Number and time metadata set in mono for scannability; prose set in Manrope.
- Depth is suggested by tone and hairline rules, not shadows. Elevation is reserved for overlays (drawer, dialog, toast).

It is intentionally **not**: a dark-sidebar admin template, a Bootstrap dashboard, a marketing site, or a set of unrelated cards.

---

## 2. Design principles

1. **Hierarchy before boxes.** Typography, spacing and alignment establish structure first; a card is added only when it groups something actionable.
2. **Colour carries meaning.** Pastel tints encode status and context. Text, icon and colour are combined so status never depends on colour alone.
3. **One bold gesture.** Each screen has one focal element (the active destination, the page headline, the primary action). Everything else stays quiet.
4. **Evidence over atmosphere.** No fabricated metrics, sample users, placeholder charts or decorative illustrations. Empty states explain what is missing.
5. **Calm motion.** Transitions are short and purposeful, and collapse under `prefers-reduced-motion`.
6. **Readable at operating size.** Operational text never drops below 12px; body copy sits at 14px with 1.5 line height.
7. **Accessible by construction.** Keyboard focus is always visible, every control has a name, dialogs trap focus and return it.

---

## 3. Colour tokens

### 3.1 Neutrals and ink

| Token | Value | Use |
| --- | --- | --- |
| `--canvas` | `#f5f6f8` | Application background and page canvas |
| `--surface` | `#ffffff` | Sidebar, cards, dialogs, inputs |
| `--surface-sunken` | `#eef0f3` | Tracks, segmented controls, subtle fills |
| `--surface-inset` | `#f7f8fa` | Inset blocks inside white surfaces |
| `--overlay` | `rgba(25,33,43,.42)` | Drawer and dialog scrim |
| `--ink` | `#19212b` | Primary text and numerals |
| `--ink-soft` | `#3d4755` | Secondary headings, control labels |
| `--ink-muted` | `#5e6875` | Supporting text, metadata (≥ 5.1:1 on canvas) |
| `--ink-subtle` | `#7a8391` | Placeholders and decorative glyphs only — never body copy |
| `--line` | `#e3e6eb` | Standard divider and border |
| `--line-soft` | `#eef0f3` | Inside-table dividers, ghost separators |
| `--line-strong` | `#cfd4dc` | Input borders and outlined buttons |

### 3.2 Interactive

| Token | Value | Use |
| --- | --- | --- |
| `--primary` | `#252b36` | Primary buttons, active navigation, brand tile |
| `--primary-hover` | `#333b48` | Hover |
| `--primary-active` | `#1a2029` | Pressed |
| `--primary-tint` | `#e9ebef` | Tinted interactive fill |
| `--on-primary` | `#ffffff` | Text and icons on primary |
| `--focus-ring` | `#3f5f8a` | Keyboard focus outline and input focus border |
| `--focus-halo` | `rgba(63,95,138,.22)` | Focus halo (`--ring`) |

### 3.3 Status tones

Every tone ships as a three-part set: `--<tone>-tint` (surface), `--<tone>-ink` (text and icon), `--<tone>-line` (border). Each ink clears 4.5:1 on its tint.

| Tone | Tint | Ink | Line | Meaning |
| --- | --- | --- | --- | --- |
| Sage | `#dde9d7` | `#2f5539` | `#c7dabf` | Available, confirmed, approved |
| Lavender | `#e7e0f4` | `#4a3b6b` | `#d5cae8` | Academically scheduled, planned |
| Powder | `#dcebf5` | `#28506b` | `#c2d9e9` | Reserved, checked in, contextual information |
| Sand | `#f4eada` | `#6a4e1e` | `#e5d3b6` | Pending, priority, warnings, incomplete data |
| Clay | `#f9e5e1` | `#8a362b` | `#eec6bd` | Error, rejected, destructive |
| Slate | `#ebedf0` | `#48515e` | `#d8dce2` | Unknown, cancelled, completed, neutral |

### 3.4 Legacy aliases

Existing component styles read `--paper`, `--muted`, `--deep`, `--green`, `--blue` and `--orange`. These now resolve to the tokens above (`--deep` → `--primary`, `--muted` → `--ink-muted`, and so on). New styles must use the canonical token names.

**Rule:** component stylesheets contain no hex literals. All nine live workspace stylesheets are token-only; keep them that way.

---

## 4. Typography

| Role | Family | Size / weight | Notes |
| --- | --- | --- | --- |
| Auth display | Manrope | `clamp(2.25rem, 3.4vw, var(--text-display))`, 600, `-0.04em` | `--text-display` = 3.25rem |
| Page intro headline (`.page-intro h2`) | Manrope | `--text-3xl` (2rem), 600, `-0.035em`, line-height 1.12 | The editorial statement of a page |
| Page title (top bar `h1`) | Manrope | `--text-page` (1.5rem), 600, `-0.035em` | Subordinate to the intro headline |
| Section heading | Manrope | `--text-md` (1rem), 600 | Card and panel titles |
| Body | Manrope | `--text-base` (0.875rem), 400, line-height 1.5 | Prose |
| Dense UI text | Manrope | `--text-sm` (0.8125rem) | Rows, controls, helper copy |
| Labels and metadata | Manrope | `--text-xs` (0.75rem) | Badges, captions, field labels — the floor |
| Eyebrow | DM Mono | `--text-xs`, 500, `0.07em`, uppercase | Used sparingly, one per region |
| Times, codes, numerals | DM Mono | `--text-xs` / `--text-sm`, tabular where aligned | `var(--font-mono)` |

Fonts are loaded from Google Fonts in `public/index.html` with `display=swap` and preconnect hints, and every stack ends in system fallbacks (`--font-sans`, `--font-mono`). Manrope is the only sans family; DM Mono is the only mono family. The legacy `Georgia`, `Dancing Script` and `Segoe UI` stacks have been removed from live styles.

---

## 5. Spacing, radius and elevation

**Spacing** (`--space-1` … `--space-16` = 4, 8, 12, 16, 20, 24, 32, 40, 48, 64px) plus layout tokens:

- `--page-gutter: clamp(1rem, 2.6vw, 2.5rem)` — horizontal page padding.
- `--content-max: 82rem` — maximum content width.
- `--sidebar-width: 17rem`.
- `--measure: 42rem` — maximum prose width.

Section rhythm: page intro → 32px → summary → 20–24px → operational content. Component padding: 16–22px for cards, 12–14px for inputs and rows.

**Radius**

| Token | Value | Applies to |
| --- | --- | --- |
| `--radius-xs` | 6px | Tiny chips, text links, small icon buttons |
| `--radius-sm` | 8px | Inputs in dense toolbars, navigation items, icon buttons |
| `--radius-md` | 10px | Buttons, inputs, badges inside panels, alerts |
| `--radius-lg` | 14px | List containers, cards |
| `--radius-xl` | 18px | Dialogs and large panels |
| `--radius-2xl` | 24px | Feature surfaces (auth legend) |
| `--radius-pill` | 999px | Badges, filter chips, counts, date chips |

**Elevation**

| Token | Use |
| --- | --- |
| `--shadow-xs` | Active navigation pill, segmented thumb |
| `--shadow-sm` | Subtle surface lift |
| `--shadow-md` | Toast |
| `--shadow-lg` | Mobile drawer, dialog |
| `--ring` | Input focus halo (`0 0 0 3px var(--focus-halo)`) |

**Motion:** `--dur-fast` 120ms, `--dur` 180ms, `--dur-slow` 280ms, `--ease` `cubic-bezier(.22,.61,.36,1)`. Only hover, focus, selected, drawer, dialog and toast transitions animate.

---

## 6. Shared primitives

Source: `frontend/src/components/ui/` (barrel: `components/ui/index.js`). Styles: `frontend/src/styles/components.css`.

| Primitive | API | Notes |
| --- | --- | --- |
| `Button` | `variant`: `primary` \| `secondary` \| `quiet` \| `danger` \| `success`; `size`: `sm` \| `lg`; `loading`; `icon`; `iconAfter` | Renders the shared `.primary-button` / `.secondary-button` / `.text-button` / `.cancel-button` / `.checkin-button` classes, so legacy callers inherit the same states. `loading` sets `disabled` and `aria-busy`. |
| `IconButton` | `label` (required), `icon`, `size` | `aria-label` and `title` from `label`; icon forced `aria-hidden`. |
| `Badge` | `tone`: `neutral` \| `sage` \| `lavender` \| `powder` \| `sand` \| `clay` \| `quiet`; `dot` | Dot is decorative; the label always states the status. |
| `Field` | `id`, `label`, `hint`, `error`, child control | Clones `id`, `aria-describedby`, `aria-invalid` onto the control. |
| `SegmentedControl` | `label`, `options[{value,label}]`, `value`, `onChange` | `role="group"` with `aria-pressed` buttons. |
| `PageHeader` | `eyebrow`, `title`, `date`, `actions` | Renders the single `h1` for a screen. |
| `Avatar` | `name` | Initials only, `aria-hidden`, always paired with the visible name. |
| `Alert` | `tone`: `sand` \| `clay` \| `powder` \| `sage`; `icon`; `action`; `role` | Inline messages. Use `role="alert"` for errors, `status` for confirmations. |
| `ToastRegion` | `message` | One persistent `role="status" aria-live="polite"` region. |
| `Dialog` | `title`, `description`, `eyebrow`, `onClose`, `onSubmit`, `footer` | `role="dialog" aria-modal="true"`, labelled by title, Escape/backdrop close, focus trap, scroll lock, focus restore. |
| `LoadingScreen`, `EmptyState`, `ErrorState` | see `AppStates.js` | Screen-level states with icon, title and explanation. |
| `useFocusTrap(ref, { active, onEscape })` | hook | Shared by `Dialog` and the mobile navigation drawer. |

Interaction states covered by the CSS for every primitive: default, hover, active, `:focus-visible`, disabled, loading, error, selected.

Legacy shared classes still used by workspaces (`.eyebrow`, `.muted`, `.pill`, `.status`, `.filter`, `.card-heading`, `.schedule-row`, `.booking-list` …) are defined once in `styles/pages.css` and `styles/components.css` and resolve to the same tokens.

---

## 7. Status semantics

| State | Tone | Presentation |
| --- | --- | --- |
| Available / free | Sage | Label + dot |
| Confirmed / approved | Sage | Badge text |
| Academically scheduled | Lavender | Timetable cell fill + label |
| Reserved / checked in | Powder | Badge text |
| Pending / priority / incomplete data | Sand | Badge, alert, banner |
| Rejected / error / destructive | Clay | Badge, alert, inline error |
| Closed / operationally restricted | Sand (warning) or Slate (neutral) | Label + icon |
| Unknown / cancelled / completed | Slate | Badge with quiet styling |

- Unknown data is never rendered as zero or as available.
- Physical occupancy is never inferred from schedules, reservations or check-in.
- Status colour is always paired with text; dots are `aria-hidden`.

---

## 8. Navigation principles

Navigation is generated by `buildNavigation()` in `components/shell/navigation.js` from the same authorisation inputs the app already uses (`isAdmin`, verified faculty identity, Student access, HOD access).

- **Campus:** Overview, Search resources, Plan, Book a room.
- **My records:** My bookings (active count badge), Timetable, Analytics.
- **Workspaces:** Teacher / Student / HOD Workspace — only when the corresponding resolver grants access. HOD stays hidden without an authoritative department assignment.
- **Administration:** Academic management, Admin console, Room management, Users & permissions — administrators only.

Rules:

- One destination per job. Availability sub-views (classrooms, laboratories, faculty, sections) live inside Search resources and share its `aria-current`.
- Logical grouping replaces one flat list of equally weighted links.
- The current destination is the only dark pill in the sidebar and carries `aria-current="page"`.
- Icons come from Lucide only, 18px, stroke 1.75, always `aria-hidden`. No Unicode glyph icons.
- The sidebar footer holds workspace identity (role label), a quiet help link and the account block with a labelled Sign out control.
- Titles come from `pageMeta(page)`; unknown pages fall back to Overview.
- Adding a destination means adding it to `buildNavigation()` and `PAGE_META`, never to inline JSX.

---

## 9. Responsive behaviour

| Width | Shell | Content |
| --- | --- | --- |
| ≥ 1101px | Sticky 272px sidebar, scrollable nav list, pinned footer | Content max 82rem, page gutter up to 40px |
| ≤ 1100px | Sidebar becomes an off-canvas drawer opened by the top-bar menu button; scrim, focus trap, Escape and focus restore | Same content column |
| ≤ 900px | — | Page intros stack; booking search 2 columns; admin grid and metric grid reflow; timetable scrolls horizontally |
| ≤ 640px | Top-bar padding compresses, date chip hidden, dialog footer stacks | Intro headline steps down, booking search single column, booking rows wrap, toasts span the width |

The drawer is exposed to assistive technology only while open (`visibility: hidden` → visible, `role="dialog"`, `aria-modal`). The page behind it does not scroll. No screen produces horizontal page overflow.

---

## 10. Accessibility requirements

- **Skip link** to `#main-content`; `<main>` receives focus on jump.
- **Focus contract** (`styles/focus.css`, loaded last): 2px `--focus-ring` outline with 2px offset on all interactive elements; inputs use the focus border plus `--ring` halo.
- **Dialogs and drawer:** `role="dialog"`, `aria-modal="true"`, accessible name, Escape to close, Tab contained, focus returned to the trigger.
- **Menus:** the navigation toggle exposes `aria-expanded` and `aria-controls`.
- **Forms:** every control has a `<label for>`; hints and errors are wired through `aria-describedby`; invalid fields set `aria-invalid`.
- **Live regions:** toasts use a single polite `role="status"`; data-loading warnings use `role="alert"` with a keyboard-reachable retry.
- **Contrast:** muted text is ≥ 5:1 on canvas and white; every status ink is ≥ 6:1 on its tint. `--ink-subtle` is limited to placeholders.
- **Type floor:** 12px for labels, metadata and table content; the live component styles were raised to this floor.
- **Targets:** 36px minimum for icon buttons, 40–46px for primary actions.
- **Reduced motion:** all animation and transition durations collapse to 0.001ms under `prefers-reduced-motion: reduce`.
- **Semantics:** one `h1` per screen, labelled landmarks (`aside[aria-label]`, `nav[aria-label]`, grouped navigation with `role="group"` + `aria-labelledby`), lists for navigation.

---

## 11. Guidelines for subsequent workspace redesigns

1. **Use tokens, not values.** Colours, spacing, radii, shadows, type sizes and durations come from `tokens.css`. No hex literals or raw pixel font sizes in component CSS.
2. **Reuse primitives first.** `Button`, `IconButton`, `Badge`, `Field`, `SegmentedControl`, `Alert`, `Dialog`, `PageHeader` already provide the states, focus behaviour and semantics. Extend the primitive instead of restyling a button in a component stylesheet.
3. **Keep the page composition.** Every page is a `<section className="page-content">` with at most one `.page-intro` (eyebrow → headline → one supporting sentence → optional primary action), then summary, then operational content, then supporting detail.
4. **Do not add a card for every block.** Use whitespace and `.schedule-row` / `.booking-row` / table rows inside a single surface. Add a panel only when it is the unit of interaction.
5. **Apply pastel by meaning.** Lavender for scheduled, powder for reserved, sage for available, sand for pending or restricted, clay for errors. Do not colour alternate cards for variety.
6. **Respect the hierarchy inside workspaces.** Workspace mastheads step down from the page title; tabs use the segmented pattern (`surface-sunken` track, white active thumb, dark text), not solid dark active pills above the content.
7. **Keep density honest.** Do not shrink type below 12px to fit more; reflow or scroll instead (timetables scroll horizontally).
8. **Preserve behaviour.** Redesigns must keep the domain services, RPC calls, booking windows, academic completeness rules, ownership filters and role checks untouched. Presentation changes never relax authorisation.
9. **Test what you change.** Shell and navigation changes belong in `components/shell/AppShell.test.js` / `navigation.test.js`; dialogs and fields in `components/ui/Dialog.test.js`. Keep functional assertions from existing suites.
10. **Document decisions.** If a token is added, add it here with its purpose; if a status is added, add it to section 7.

---

## 12. File map

| Path | Responsibility |
| --- | --- |
| `frontend/src/styles/tokens.css` | All design tokens and legacy aliases |
| `frontend/src/styles/base.css` | Reset, document typography, utilities (`.eyebrow`, `.muted`, `.sr-only`), reduced motion |
| `frontend/src/styles/shell.css` | Application shell, sidebar, navigation, top bar, drawer |
| `frontend/src/styles/components.css` | Buttons, badges, fields, segmented control, alerts, dialog, toast, states, page header |
| `frontend/src/styles/pages.css` | Shared page patterns: intros, booking and reservation rows, schedules, timetable, metrics, admin tables |
| `frontend/src/styles/auth.css` | Sign-in composition and status legend |
| `frontend/src/styles/focus.css` | Keyboard focus contract, loaded after component styles |
| `frontend/src/components/shell/AppShell.js` | Shell component (skip link, sidebar, drawer, top bar, alert, toast) |
| `frontend/src/components/shell/navigation.js` | Navigation model, page metadata, role labels |
| `frontend/src/components/AuthScreen.js` | Sign-in / account creation screen |
| `frontend/src/components/ui/*` | Shared primitives, focus-trap hook, state screens, tests |
| `frontend/public/index.html` | Font loading, theme colour, metadata |
