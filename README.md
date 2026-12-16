# Puzzel

Puzzel is a static React + TypeScript app connected to the supplied Firebase Web App. It uses Firebase Authentication and Realtime Database directly from the browser; no private service-account key belongs in the site. The Firebase web config is public client configuration, while the database rules protect data.

## Firebase setup still required

The app is wired to project `puzzels-57c58`. In Firebase Console, confirm **Authentication → Sign-in method → Email/Password** is enabled and that the Realtime Database exists. Publish `database.rules.json` in **Realtime Database → Rules**. The rules deny access by default, keep answer keys readable only to admins, and only accept completion attempts that match the protected answer record.

For authentication to work on the preview or a deployed domain, add that site’s domain in **Authentication → Settings → Authorized domains** if it is not already listed. The app does not initialize Firebase Analytics; analytics is not needed for accounts, puzzles, or rankings.

For another Firebase project or an alternate build, copy `.env.example` to `.env.local` or set the listed `VITE_FIREBASE_*` variables at build time. For local development run `pnpm install` and `pnpm dev`. For a static host, run `pnpm build` and publish `dist/`.

## Make yourself an administrator

Create an account through Puzzel, then find its Firebase Authentication UID in the Firebase Console. In Realtime Database, add `/admins/YOUR_AUTH_UID` with the boolean value `true`. Reload the app and open **Admin**. Admin changes are checked by the database rules; changing the UI alone cannot grant access. Keep `/admins` unwriteable from the browser, as it is in the supplied rules.

## Data and puzzle publishing

Period keys use UTC: a daily key is `YYYY-MM-DD`, a weekly key is ISO `YYYY-Www`, and a monthly key is `YYYY-MM`. Admin drafts and answer keys are written to protected `/adminPuzzles/{period}/{periodKey}` and `/answers/{period}/{periodKey}`. Published player-facing HTML and metadata are written separately to `/puzzles/{period}/{periodKey}`. A player completion is held privately at `/submissions/{uid}/{period}/{periodKey}`; a corresponding public leaderboard entry contains only username, elapsed time, and completion timestamp. Public profiles display the username, join date, and counts by puzzle cadence and campaign difficulty. `/publicCompletions/{uid}` stores only boolean solve markers, with rules that permit a marker only when its matching private completion exists.
Usernames, profile creation dates, public leaderboard names/times, and public completion-marker paths are readable by all visitors. Email addresses and full private completion records remain private; marker records store booleans only and are allowed only when a matching private completion exists. Username claims reserve a lowercase key for case-insensitive uniqueness and an exact-case alias so the supplied profile rule can validate the capitalization players chose.

If a private solve was saved but its public leaderboard row could not be written, the app retries publication from the saved completion when the account loads again. A denied or unavailable leaderboard write does not undo a successfully saved solve, and the app reports that the time is not yet on the board.

## Campaign mode

Campaign mode has three independent paths: Easy, Medium, and Hard. In **Admin → Campaign levels**, choose a difficulty and select **+ Add next level**. The app assigns the next level number for that difficulty automatically. Add the title, safe HTML prompt, separate answer, and publish it. Publish the levels in order; each level after the first remains locked until the signed-in player correctly completes its predecessor. Campaign content is public at `/campaigns/{difficulty}/{levelId}`, drafts and answer keys are admin-only at `/adminCampaigns/...` and `/campaignAnswers/...`, and player progress is private at `/campaignSubmissions/{uid}/{difficulty}/{levelId}`. Per-level public rankings are stored at `/campaignLeaderboards/{difficulty}/{levelId}/{uid}` and validated against private solves. Publish the updated `database.rules.json` before relying on campaign saves, public profile counts, or campaign rankings; those rules validate the answer and the previous-level requirement.

The quiz renderer sanitizes submitted HTML and does not execute scripts, inline handlers, or embedded frames. Put puzzle interactions in the visible prompt and use the app's separate answer field.

## Static-app limitation

Realtime Database rules prevent a player from reading answer keys, and the rules validate a completion against the protected answer. The elapsed time is still supplied by the browser, so a determined user can manipulate their own completion time. A trusted, tamper-resistant competitive leaderboard requires a trusted server or Firebase Cloud Function to measure and validate attempts; this static-only project intentionally does not add one.

## GitHub Pages deployment

The workflow in `.github/workflows/deploy-pages.yml` builds the Vite app and deploys `dist/` to GitHub Pages whenever `main` changes. In the repository's **Settings → Pages**, the build and deployment source must be **GitHub Actions**. The relative Vite asset base supports the `/puzzel/` project-site path.
