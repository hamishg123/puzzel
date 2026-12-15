# Puzzel

Puzzel is a static React + TypeScript app connected to the supplied Firebase Web App. It uses Firebase Authentication and Realtime Database directly from the browser; no private service-account key belongs in the site. The Firebase web config is public client configuration, while the database rules protect data.

## Firebase setup still required

The app is wired to project `puzzels-57c58`. In Firebase Console, confirm **Authentication → Sign-in method → Email/Password** is enabled and that the Realtime Database exists. Publish `database.rules.json` in **Realtime Database → Rules**. The rules deny access by default, keep answer keys readable only to admins, and only accept completion attempts that match the protected answer record.

For authentication to work on the preview or a deployed domain, add that site’s domain in **Authentication → Settings → Authorized domains** if it is not already listed. The app does not initialize Firebase Analytics; analytics is not needed for accounts, puzzles, or rankings.

For another Firebase project or an alternate build, copy `.env.example` to `.env.local` or set the listed `VITE_FIREBASE_*` variables at build time. For local development run `pnpm install` and `pnpm dev`. For a static host, run `pnpm build` and publish `dist/`.

## Make yourself an administrator

Create an account through Puzzel, then find its Firebase Authentication UID in the Firebase Console. In Realtime Database, add `/admins/YOUR_AUTH_UID` with the boolean value `true`. Reload the app and open **Admin**. Admin changes are checked by the database rules; changing the UI alone cannot grant access. Keep `/admins` unwriteable from the browser, as it is in the supplied rules.

## Data and puzzle publishing

Period keys use UTC: a daily key is `YYYY-MM-DD`, a weekly key is ISO `YYYY-Www`, and a monthly key is `YYYY-MM`. Admin drafts and answer keys are written to protected `/adminPuzzles/{period}/{periodKey}` and `/answers/{period}/{periodKey}`. Published player-facing HTML and metadata are written separately to `/puzzles/{period}/{periodKey}`. A player completion is held privately at `/submissions/{uid}/{period}/{periodKey}`; a corresponding public leaderboard entry contains only username, elapsed time, and completion timestamp.

The quiz renderer sanitizes submitted HTML and does not execute scripts, inline handlers, or embedded frames. Put puzzle interactions in the visible prompt and use the app's separate answer field.

## Static-app limitation

Realtime Database rules prevent a player from reading answer keys, and the rules validate a completion against the protected answer. The elapsed time is still supplied by the browser, so a determined user can manipulate their own completion time. A trusted, tamper-resistant competitive leaderboard requires a trusted server or Firebase Cloud Function to measure and validate attempts; this static-only project intentionally does not add one.
