# RESTART AI

RESTART AI is a private personal workspace for tracking meaningful progress. The current foundation includes Supabase authentication, profile onboarding, productivity tracking, custom learning paths, and data-backed daily and weekly views.

## Requirements

- Node.js 20.19+ or 22.12+
- A Supabase project

## Local setup

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env.local` (PowerShell: `Copy-Item .env.example .env.local`).
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local`. Use the project URL and publishable/anon key from your Supabase project settings. Do not use a service-role key in the browser.
4. Apply the migrations in `supabase/migrations/` in filename order to your Supabase project. You can run them from the Supabase SQL Editor or with the Supabase CLI.
5. In Supabase Auth settings, configure the site URL and allowed redirect URLs for your local and deployed app. Set email confirmation according to your preference.
   - Local development: allow `http://127.0.0.1:5173`.
   - If signup reports `Failed to fetch` or `ERR_NAME_NOT_RESOLVED`, verify that the Supabase project is active and that the project URL in `.env.local` resolves. The app now checks the Auth endpoint before displaying sign-in.
   - If the app returns `PGRST205` for automatic activity, apply `supabase/migrations/202612030005_automatic_activity.sql` in the configured project's SQL Editor. Confirm `to_regclass('public.automatic_activity_events')` returns the table in the same project/branch configured by `VITE_SUPABASE_URL`; reload the PostgREST schema cache only if the table exists but the API still cannot find it.
6. Run `npm run dev`.

The app shows a setup screen until both Supabase environment variables are present. That screen is the expected local-only state when no project is configured. Authentication, profile persistence, and onboarding require a configured Supabase project and the migrations above. No credentials are included in this repository.

## Checks

- `npm run build` runs the TypeScript project build and Vite production build.
- `npm run lint` runs Oxlint.

The local build and lint can be checked without Supabase. In the current configured environment, sign-in, onboarding, and authenticated reads were verified; task, habit, routine, and learning writes have not yet been tested with user-entered records. A fresh environment needs its own Supabase configuration and migrations.

## Implemented

- Responsive application shell, email/password authentication, profile onboarding and settings.
- Tasks can be created, edited, and completed; habits can be created, edited, paused, and checked in by date.
- Routines can be created, edited, and paused.
- Learning paths can be created and customized, with individual learning items and completion status.
- Projects support editable status, descriptions, dated milestones, and explicit milestone completion.
- Financial Intelligence supports manually entered expenses and per-category monthly budgets; totals remain grouped by currency.
- Health & Fitness supports manual, user-defined metric entries; it does not collect device activity or sync with health services.
- Public GitHub lookup reads only a username's public profile and repositories through GitHub's unauthenticated API; it does not save that data or access private repositories.
- AI Mentor sends the current question and only individually selected saved records to a Supabase Edge Function after a per-request confirmation. The function keeps the Gemini key server-side and does not persist conversations in RESTART AI.
- Digital Activity includes a consented Tauri companion scaffold that can sample only the foreground app name and Windows idle/active time. Browser sessions cannot collect desktop activity.
- Daily overview and seven-day analytics are calculated from saved task, habit, and learning records. No estimates or fabricated activity are included.
- Privacy Center explains current data boundaries and supports an explicit JSON export of the signed-in user's records.
- User-owned data is protected by RLS. Routines are added by the second migration.

## AI Mentor setup

The AI Mentor requires a Gemini API project with billing enabled. Do not use the Gemini free tier with personal records. The API key must be stored only as a Supabase Edge Function secret; never add it to `.env.local`, a `VITE_` variable, source control, or chat.

1. Enable billing for the Google AI project and create a Gemini API key.
2. In the Supabase Dashboard, open **Edge Functions → Secrets** and add `GEMINI_API_KEY`. Optionally add `GEMINI_MODEL`; the function defaults to `gemini-3.5-flash-lite`.
3. Install and authenticate the Supabase CLI, link this project, then deploy `supabase/functions/ai-mentor` with `supabase functions deploy ai-mentor`.
4. Keep JWT verification enabled for the function. The web app invokes it with the signed-in user's session.

Opening the Mentor does not send records. The user explicitly loads records, checks individual items, and confirms the message and selection before each request. The function accepts at most 20 selected records, limits each account to five requests per 15 minutes, and does not save request content. Its database limiter stores only an account ID and rolling request count. Google processes submitted content under its API terms; review current provider terms and billing before enabling the function.

## Windows companion setup

The companion source is in `src-tauri/`. It is not installed or built because Rust, MSVC build tools, and Tauri CLI prerequisites are absent. After installing Rust and Visual Studio C++ Build Tools:

1. Run `rustup default stable-msvc`.
2. Run `cargo install tauri-cli --version "^2"` if the npm Tauri CLI is not sufficient.
3. Run `npm run desktop:dev` to test locally.
4. Run `npm run desktop:build` to produce the Windows installer.

Apply `202612030004_desktop_activity.sql` before testing persisted activity. The companion stores only an app executable name, active/idle sample durations, and sample time. It does not collect window titles, URLs, clipboard content, keystrokes, screenshots, or file names.

## Remaining work

The Google Health API connection for Fitbit/Pixel is not implemented. It needs a Google OAuth client, the correct Google Health API access and narrowly selected health scopes; old Fitbit OAuth tokens cannot be transferred, so users must authorize the new Google OAuth integration. See the [Google Health API documentation](https://developers.google.com/health). Manual health tracking remains available.

The Windows companion source is scaffolded but not built or installed. Before building it, install:

1. [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) with the **Desktop development with C++** workload.
2. Rust via [rustup](https://rustup.rs/), selecting the stable MSVC toolchain that matches this PC (normally `x86_64-pc-windows-msvc`).
3. Confirm `rustc --version` and `cargo --version` in PowerShell; confirm `cl` from a Visual Studio Developer PowerShell.
4. Ensure Microsoft Edge WebView2 Runtime is available (typically included on current Windows 10/11).

No toolchains have been installed automatically. The planned tracker scope remains app names plus idle/active time, with visible pause and quit controls. Supabase function deployment also requires the CLI and project linking described above. No integration is considered active until its external setup is completed and tested. Tauri's current Windows prerequisites are documented at [tauri.app](https://v2.tauri.app/start/prerequisites/).

## Android companion setup

The Android native source is scaffolded in `android/`. It is not installed or built because Android SDK/Gradle tooling was not detected in this environment.

1. Open `android/` in Android Studio.
2. Add `SUPABASE_URL=https://your-project.supabase.co` and `SUPABASE_ANON_KEY=...` to the Android Gradle project properties. Do not add a service-role key.
3. Apply `202612030005_automatic_activity.sql`.
4. Build and install on Android. Sign in, grant **Usage Access**, then choose **Start automatic sync**. **Pause and stop syncing** cancels future sync; **Sign out and stop tracking** clears the local session.

The Android companion reads package usage durations from Android UsageStats for 15-minute windows. It does not collect notification content, screen text, screenshots, clipboard data, or keystrokes. The app sends only the package name, category, active duration, device model, and sample time to the signed-in owner's records.

## Privacy and security

- Supabase browser access uses only the project's publishable/anon key. Row-level security policies restrict records to the authenticated owner.
- The migration creates an onboarding profile row using a narrowly-scoped database trigger.
- Detailed device activity and external health connections are not collected or enabled.
- AI requests are sent only after per-request confirmation, and only the message plus individually selected records are sent to Gemini. RESTART AI does not store the conversation; the provider's handling and billing terms apply.
- Financial records are manually entered; no banking or financial account integration is connected.
- The Privacy Center export is user-triggered and uses owner-scoped reads for user-owned application records. AI rate protection stores only a rolling account request count, not prompt content.
- Keep `.env.local` private; it is excluded from version control.
