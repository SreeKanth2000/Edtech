# UI review and motion system

This document covers four things:

1. **What was wrong** with the site, from screenshots, a design critique and an automated check.
2. **What we borrowed** from 8 award-winning sites.
3. **The one motion system** every page now uses.
4. **What changed** on each page, and what to build next.

**Where the screenshots are:**

| Folder | What's in it |
|---|---|
| `docs/ui-review/before/public/` | The site before this work |
| `docs/ui-review/after/public/` | The site after this work |
| `docs/ui-review/references/` | Reference sites: 6 frames each, plus `motion-dna.json` |

**How to re-take them** (dev server on port 3100):

- Run `node scripts/ui-shots.mjs <out-dir> [--only /,/login]`.
- In Git Bash, prefix the command with `MSYS_NO_PATHCONV=1`.

**Briefs:**

- `CLAUDE.md`, `docs/MILESTONE_2_BRIEF.md` and `docs/HOMEPAGE_SPEC.md` are not in the repository.
- Their agreed constraints were applied from earlier project notes:
  - Economics for IBDP, IGCSE and AS & A Level only.
  - Light marketing theme.
  - Animation libraries: GSAP, Lenis and three/R3F/drei only.
  - No invented facts.
- The brief's "K-12 academy" was read as *bright and playful*. The audience stays 14–18-year-old exam students, so the tone is playful but not babyish.

**Logged-in screenshots:** the student, teacher and admin pages were reviewed from code. No test logins were supplied (`.env.ui-review`). With logins, run `node scripts/ui-shots.mjs docs/ui-review/after --role student` (and `teacher`, `admin`).

---

## 1. The motion system

All the values below live in two places, and nothing else invents its own curve:

- `src/lib/motion.ts` holds the GSAP versions.
- `src/app/globals.css` holds the CSS custom properties.

Tailwind's default `transition` curve and duration are overridden with the house values. As a result, every plain `transition` in the app already moves the house way.

### Curves

| Name | Bezier | GSAP | CSS | Use |
|---|---|---|---|---|
| out | 0.23, 1, 0.32, 1 | `EASE.out` | `ease-out`, `--ease-out` | The default for UI: things arriving or reacting to the user |
| inOut | 0.77, 0, 0.175, 1 | `EASE.inOut` | `ease-in-out` | Things already on screen moving somewhere: camera, wipes |
| drawer | 0.32, 0.72, 0, 1 | `EASE.drawer` | `ease-drawer` | Sheets, drawers and covers |
| pop | 0.34, 1.56, 0.64, 1 | `EASE.pop` | `ease-pop` | Small overshoot: pills, badges, wings, the release of a press |
| story | 0.16, 1, 0.3, 1 | `EASE.story` | `ease-story` | Long cinematic reveals: headlines, chapter cards, rings |

**Rule:** UI never uses ease-in, because it makes a response feel late. Elastic easing is only used for things the user throws or releases (the cursor ring and magnetic buttons).

### Durations

| Token | Seconds | Use |
|---|---|---|
| press | 0.14 | Squashing on press (`active:` states) |
| micro | 0.18 | Colour, cursor dot, fast exits |
| fast / ui | 0.24 | Hovers, focus glow, toggles |
| panel | 0.40 | Pills, tabs, wings, button release |
| base / reveal | 0.70 | Scroll reveals, page rise-in |
| slow / cinematic | 1.1+ | Loader wipe, progress rings, camera |

**Timing is asymmetric:** exits run at roughly half the length of the matching entrance.

### Staggers

| Name | Seconds | Use |
|---|---|---|
| item | 0.04 | List rows |
| word | 0.06 | Headline words and journey lines |
| card | 0.08 | Card grids |

In CSS, stagger with `style="--i: n"` (50 ms steps).

### Springs

`springValue()` in `motion.ts` is a damped spring that runs on `gsap.ticker`. It keeps its velocity when the target changes mid-movement.

| Preset | Stiffness / damping | Use |
|---|---|---|
| snappy | 420 / 34 | Cursor ring, magnetic pull |
| soft | 170 / 22 | Tilt and parallax |
| wobbly | 220 / 11 | Release after a pull: it settles with a visible wobble |

### Shared CSS classes

| Class | What it does |
|---|---|
| `.rise-in` | Arrive on mount (10 px rise and fade, story curve) |
| `.pop-in` | Messages and errors (small springy drop) |
| `.nudge` | Rejected form shake |
| `.lift` | Hover lift. The shadow sits on a pseudo-element and only its opacity animates. |
| `.skeleton` | Shimmering loading block |
| `.ring-draw` | Progress ring draws in |
| `.owl` | The auth owl's states |

### Rules every component follows

- Animate transform and opacity only. The exceptions are measured accordion height, focus box-shadow and the small nav pill size.
- Hover effects only apply on devices with a real pointer: `(hover: hover) and (pointer: fine)`.
- Keyboard-triggered changes are never animated.
- Reduced motion: animations jump to their end state, loops stop, and the 3D scene, cursor and magnetic effects turn off.

---

## 2. References studied (Awwwards MCP plus a motion-capture script)

| Site | Why it was chosen | What we took |
|---|---|---|
| pedagogiaparma.it | Education, notebook and paper metaphor | Italic serif accent word inside a sans headline; expo-out reveals (1.2–1.4 s) at a 0.08 stagger. This became the `story` curve and our accent letters. |
| artis.onform.studio | Playful 3D story with audio | A single dominant UI curve (0.33, 1, 0.68, 1 at 0.45 s); a cursor with contextual states |
| orabcs.com | Kids' English school, hand-drawn | Characters with personality; small back-out pops for stickers (our `pop` curve) |
| frankelstner.de | Speech bubbles, sound | Speech bubbles as a voice (the owl's lines); overshoot kept to small elements |
| jalovectadeas.cz | Voxel character, custom cursor | A cursor that reacts to what is under it |
| lab.dbit.one/atlas | Scroll-flight storytelling | Chapter pacing: shorter pauses between worlds |
| 440.riseof.digital | Sound made in the browser | (Our sound toggle already does this; no change) |
| chord.instinctor.com | Crisp tool UI | Dashboard timing: 0.12–0.2 s, colour-only feedback, no bounce on data |

---

## 3. Findings and what was done, page by page

### Homepage (Persuade)

**Weak before:**

- No statement of what the site is on the first screen (only a book).
- Journey text overlapping mid-crossfade.
- About seven screens of empty sky between chapters.
- Chapter titles scrubbing `filter: blur` on huge text (jank).
- The cursor animating width and height.
- Night headings with their glow clipped by SplitText masks.
- The story position reading layout every frame.
- A minimum 1.4 s loader.

**Done:**

- The cover now states the offer: "Online Economics courses for IBDP, IGCSE and AS & A Level". It fades as the book opens.
- Chapter breaks are about 20% shorter.
- **Signature moment: chapter titles unfold toward you like pages turned up from a desk** (rotateX with perspective). They fold away upward as the camera flies on.
- Journey stops *hand over* instead of crossfading: the old panel leaves in 0.18 s, then the new lines arrive one after another.
- **Cursor:**
  - The ring follows on a snappy spring.
  - States change by scale only.
  - Over the planet it becomes a filled "Spin" bubble, and only over open sky in Chapter I.
  - Pressing squashes it and releasing springs it back.
- **Buttons:**
  - The magnetic pull and release now run on springs; letting go wobbles back.
  - Marketing buttons squash on press (wider and flatter) and spring back on release.
- Headings drop their masks once landed, which fixes the clipped halos.
- Story offsets are measured on refresh instead of every frame.
- The loader exits after 0.9–1.6 s.

### Auth: login, signup, reset, new password, consent (Operate)

**Weak before:**

- Generic flat blue half-panel, with 3.1:1 text on blue.
- `text-brand` links at 3.5:1 contrast.
- No password reveal.
- Buttons that only swapped their label.
- No feedback personality.
- Signup success was a single green line.

**Done:**

- **Signature moment: the paper owl.**
  - It looks toward your caret as you type.
  - It covers its eyes with its wings on a hidden password, and peeks when you reveal it.
  - It shakes its head at an error and hops with happy eyes on success.
  - A speech bubble narrates ("I'm not looking!").
  - On phones it perches next to the logo.
- Paper-sky panel with drifting clouds, the Fredoka logo and AA-contrast text.
- Fields:
  - The label turns blue and a soft glow fades in on focus.
  - Fields go red only after the user has typed.
  - Errors pop in.
- `PasswordInput`:
  - A show/hide toggle; its eye icon's line draws across.
  - On signup and new-password forms, a 4-segment strength meter whose segments fill with a staggered pop.
- `SubmitButton`: the label turns into a spinner, then into a drawn tick. The width is locked so nothing jumps.
- Login tabs: one white pill slides between Email and Mobile OTP. Proper tab and tabpanel ARIA was added.
- Signup success: paper confetti (canvas, 1.75 s, none for reduced motion) and a "You're in!" card. A rejected signup shakes the form.
- Every `text-brand` link in the app is now `text-brand-strong` (AA).

### Student dashboard (Operate)

**Weak before:**

- Static numbers.
- Flat cards with only a border-colour hover.
- No sense of progress.
- A plain dashed empty state.
- No loading state.
- Pages appearing with no transition.

**Done:**

- **Signature moment: progress rings.**
  - Every enrolled course shows "x of y lessons" with a ring that draws itself in.
  - The "Lessons completed" stat carries an overall ring.
- Stat numbers count up as their cards rise in, staggered.
- Course and explore cards lift on hover (shadow fades in), and their arrows slide.
- Empty states feature the owl.
- A shimmering skeleton (`loading.tsx`) shows while data loads.
- Every page rises in on navigation (`template.tsx`).
- The nav highlight is one pill that slides to the active item.
- The Logo and Fredoka headings match the marketing site.

### Teacher and admin (Operate)

Changes here are crisp, not playful:

- Staggered stat cards with count-up.
- Rows in divided lists and tables warm slightly under the pointer.
- Course cards lift.
- Skeleton loading screens, page rise-in and the sliding nav pill.
- Buttons squash to 97% on press.
- Form messages pop in.

### Catalogue, course and pricing pages

`/courses`, `/pricing` and the other marketing sub-pages are still "Coming soon" placeholders. The user asked to build the courses and pricing page later, so they were left alone. When they are built, they get the planned signature moment: a filter that reflows the cards and a card that expands into the course page.

---

## 4. Build order (as done)

1. Motion system and homepage (commit "UI: one motion system + homepage paper-unfold chapters, spring cursor, squishy CTAs").
2. Auth pages and shared form controls.
3. Dashboards (student, then teacher and admin shared pieces).
4. Consistency pass and this document.

## 5. Ideas for next time

- The courses and pricing page: filter chips that reflow results (GSAP Flip) and a shared-element transition from card to course page.
- Toasts for teacher and admin actions, stacked and swipe-to-dismiss.
- Animated charts on the admin overview once there is time-series data (revenue by week, enrolments).
- A streaks and achievements moment for students, once lesson completion dates are stored per day.
- The owl on the 404 page, plus an Easter egg: click the logo mark seven times and the triangles fold into a paper crane.
- Sound for the owl, tied to the existing sound toggle (off by default).

## Courses menu, subject pages and page transitions (Dec 2026)

**Signature moments**
- Courses menu: the card unfolds from its top edge (rotateX −88° → 0°, springy settle, growing shadow), programmes stagger in at 70 ms, a programme expands its subjects with board/code chips; on phones it is a bottom sheet. Picking a subject morphs its name into the subject page title.
- Subject pages: board tabs with a sliding underline, a level switch with a sliding pill, a syllabus that unfolds like paper.
- Page transitions everywhere: forward slides on, back slides back, sideways crossfades; header and app sidebar never move; login ↔ signup ↔ reset share one resizing card; student course cards fly into the course page title.

**Fallbacks**
- No View Transitions API (older Safari/Firefox): new page crossfades and rises (`.page-in`).
- Browser Back/Forward: React runs these without a view transition, so the incoming page slides in from the left (`.page-in-back`) and keeps its restored scroll position.
- Reduced motion: 160 ms crossfade only; the menu fades.

**Recordings:** `docs/ui-review/menu/` (menu closed/open/expanded, 1440 and 360) and `docs/ui-review/transitions/` (forward, related, browser back, breadcrumb back, login ↔ signup, 1440 and 360). Re-record with `node scripts/menu-shots.mjs` and `node scripts/transition-shots.mjs` while `npm run dev -- --port 3100` runs.
