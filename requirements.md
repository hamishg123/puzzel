# Product requirements

## Goal
A static, browser-delivered puzzle app backed directly by the owner's Firebase Authentication and Realtime Database project.

## User experience
- Players can create an account, sign in, and sign out with Firebase email/password authentication.
- Public marketing pages expose useful, crawlable initial HTML with distinct page metadata, canonical and social URLs, structured site data, internal links, and an XML sitemap; authenticated account data stays out of indexable page content.
- The username entered at signup is the player's profile and leaderboard name, preserving its capitalization; usernames are compared case-insensitively only for uniqueness.
- The app presents daily, weekly, and monthly puzzles, supports answer submission, and records completed puzzles.
- At phone widths, every primary area remains reachable through touch-friendly navigation, and content and form controls reflow without horizontal scrolling or forced browser zoom.
- For an unsolved puzzle, elapsed solving time is saved per puzzle in the current browser and resumes after a refresh, switching cadence/level, or leaving and returning; an incorrect answer keeps the timer, and a successful solve clears its draft timer.
- Answer matching is case-insensitive and ignores all whitespace, consistently across classic puzzles and campaign levels.
- Each period has its own leaderboard showing username and completion time, and each account has completion statistics/history.
- Public player profiles are openable from scoreboards and show username, total solved count, and completion totals by classic cadence and campaign difficulty; private answers, emails, and full account records are never exposed.
- The Play tab links to Campaign, and each selected campaign level has a public fastest-solve leaderboard with player-profile links.
- The admin panel supports creating and editing puzzle content as HTML, setting its answer, selecting a daily/weekly/monthly period key, and publishing or unpublishing it.
- Campaign mode has separate Easy, Medium, and Hard paths. Admins can add and publish ordered levels for each path; players must complete the previous level before the next level can be submitted.
- A clear Firebase setup guide and deployable Realtime Database rules are included.

## Security and operational constraints
- Firebase credentials are browser-safe project configuration, not service-account credentials. No Firebase private key or admin SDK credential may be put in the static app.
- Puzzle answers must be stored separately from publicly readable puzzle content. Only an admin may read/write answer records; daily/weekly/monthly and campaign submissions are checked against protected answers by database rules, and campaign rules also require the prior level's completion.
- Admin authorization is granted by an owner-set Firebase Realtime Database `/admins/{uid}: true` entry. UI checks are not a substitute for rules.
- Puzzle HTML is sanitized before display; embedded scripts and event handlers are never executed.
- Public profile statistics use minimal completion markers whose writes are authorized only when the matching private completion exists; profile-visible records never contain answer text or email addresses.
- Public profile reads require the owner to publish the updated Realtime Database rules; the app does not deploy rules or change live Firebase data.
- When Firebase configuration is absent, the app must clearly identify itself as a local demo and keep demo data in local browser storage rather than implying that it is connected to Firebase.
- Firebase completion-time values are client-reported in a static-only deployment and are not cheat-proof. Documentation must state this limitation.

## Confirmed visual direction
Electric Grid: a vivid high-contrast interface with deep violet, acid-lime accents, geometric dividers, and a playful digital edge; Space Grotesk is the display face.
