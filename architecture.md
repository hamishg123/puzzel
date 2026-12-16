# Architecture and design

## Product architecture
Puzzel is a Vite + React + TypeScript static single-page application. Firebase's browser SDK connects directly to Firebase Authentication and Realtime Database; no Manus backend or database is used. Firebase project values are injected at build time with `VITE_FIREBASE_*` variables. The project can also run in explicit local demo mode while those values are absent.

Realtime Database separates public daily/weekly/monthly content (`/puzzles/{period}/{periodKey}`), protected answer keys (`/answers/{period}/{periodKey}`), owner-only drafts (`/adminPuzzles/...`), and private player records (`/submissions/{uid}/...`, `/profiles/{uid}`). Campaign content is public at `/campaigns/{difficulty}/{levelId}`; admin drafts and answer keys are protected at `/adminCampaigns/...` and `/campaignAnswers/...`; private campaign solves are at `/campaignSubmissions/{uid}/{difficulty}/{levelId}`. Campaign rules validate both the hidden answer and the published prior level's completion. Public campaign level rankings live at `/campaignLeaderboards/{difficulty}/{levelId}/{uid}` and are validated against the private solve. Minimal boolean completion markers at `/publicCompletions/{uid}` support public aggregate profile counts without revealing answer strings or emails. Profile usernames and join dates are public; account emails, answer data, and full private completion records remain protected. `/admins/{uid}` is provisioned manually by the owner and is immutable from the browser. `database.rules.json` is the actual security boundary; UI role checks only control navigation. Static client timing remains vulnerable to falsification, a limitation made clear in setup documentation.

Puzzle HTML is stored as authored and sanitized with DOMPurify whenever rendered. Script/style/iframe execution is not supported. A Firebase-free demo data adapter preserves demo edits and completions only in the current browser's local storage.

## Structure
- `src/App.tsx`: main app shell, authentication, daily puzzle play, classic leaderboard, public player profiles, account and admin views.
- `src/CampaignPage.tsx` and `src/CampaignAdminPanel.tsx`: player campaign progression and per-level campaign leaderboard, plus the admin campaign-level editor.
- `src/lib/firebase.ts`: Firebase initialization and data-access functions.
- `src/lib/puzzle-utils.ts` and `src/lib/campaign-utils.ts`: period identifiers, campaign ordering/unlock logic, and answer normalization.
- `src/styles.css`: responsive Electric Grid theme.
- `database.rules.json`: deployable Realtime Database access controls.
- `README.md`, `.env.example`: setup, admin bootstrap, and deployment notes.

## Design — Electric Grid
- **Design movement:** expressive neo-brutalist digital editorial, tuned for a focused daily ritual.
- **Core principles:** bold type; purposeful contrast; clear progress; quick, tactile interactions.
- **Color philosophy:** deep electric violet grounds the experience while acid-lime marks the active challenge, progress, and competitive highlights; warm near-white keeps puzzle text readable.
- **Layout paradigm:** a compact fixed-feeling navigation rail beside a spacious, asymmetrical challenge canvas, collapsing into a bottom navigation bar on narrow screens.
- **Signature elements:** oversized numbered puzzle index; lime marker bars; sharply ruled score rows and mono-spaced period labels.
- **Interaction philosophy:** every answer, tab, and publish action provides immediate, concise feedback without obscuring the task.
- **Animation:** brief 140–220 ms ease-out transitions for panels, buttons and score states; no continuous motion; respect reduced-motion preference.
- **Typography:** Space Grotesk for headings and UI labels, DM Mono for dates, puzzle numbers, times and metadata, system sans-serif for long reading text.
- **Brand essence:** the quick-thinking daily puzzle club for people who like a small challenge with a real score; curious, crisp, competitive.
- **Brand voice:** short and direct. Example: “One puzzle. One clean solve.” / “Your next streak starts here.”
- **Wordmark and mark:** lowercase “puzzel” in a heavy geometric wordmark with a three-cell lime/violet puzzle glyph.
- **Signature brand color:** electric lime `#A8F04A`, paired with deep violet `#241B4B`.
