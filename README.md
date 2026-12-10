# NutriTrack — Personal Nutrition & Water Tracker

A complete, fully functional, responsive web application for tracking daily food intake, water consumption, nutritional analysis, and health metrics. Built with a premium dark-themed UI.

## Quick Start

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Run tests
npm test

# Type check
npm run typecheck

# Production build
npm run build
```

## Deploying the web app to Vercel

Vercel can build this Vite app with `npm run build` and serve the generated `dist` directory. The root `vercel.json` rewrites app routes such as `/analytics` and `/profile` to `index.html`, so they continue to work when opened directly.

The Vercel Hobby plan is intended for personal, non-commercial use. Keep the project on the free plan to avoid paid usage.

### Cloud database setup

The web app uses Supabase Auth and a per-account Postgres JSONB snapshot, while Dexie IndexedDB remains the local cache. Create the `user_app_data` table and row-level-security policies by running `supabase/schema.sql` in the Supabase SQL Editor. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for local development and in Vercel Project Settings → Environment Variables. The anon key is intended for browser use; never expose a Supabase service-role key in the frontend.

The Supabase Free plan has quotas and does not include automatic database backups. Do not upgrade the Supabase or Vercel plan if keeping costs at $0 is required; usage restrictions are preferable to paid usage.

### iPhone Home Screen notifications

NutriTrack can deliver reminders while the Home Screen web app is closed on iOS 16.4 and later. The native iOS build continues to use local notifications.

1. In the Supabase SQL Editor, run `supabase/schema.sql` if needed, then run `supabase/web-push.sql`.
2. Generate Web Push keys with `npx --yes web-push@3.6.7 generate-vapid-keys --json`. In Vercel, set `VITE_WEB_PUSH_PUBLIC_KEY` to the generated public key and redeploy the frontend.
3. In Supabase Edge Function Secrets, set `WEB_PUSH_PUBLIC_KEY` to the same public key, `WEB_PUSH_PRIVATE_KEY` to the generated private key, and `WEB_PUSH_SUBJECT` to a contact URI such as `mailto:you@example.com`. Generate a random scheduler secret with `openssl rand -hex 32` and save it as `WEB_PUSH_CRON_SECRET`. Keep the private key and scheduler secret out of Vercel’s frontend variables and Git.
4. Deploy the sender with `supabase functions deploy send-web-reminders --project-ref YOUR_PROJECT_REF`. The function checks the scheduler secret. In Supabase Vault, store the same secret as `web_push_cron_secret` and your project URL as `web_push_project_url`. Then run `supabase/web-push-cron.sql` in the SQL Editor.
5. Open NutriTrack from its iPhone Home Screen icon and go to **Profile → Reminders**. Turn on **Enable reminders**, tap **Enable device notifications**, and allow the iOS prompt. Set a reminder a few minutes ahead, let the change sync, then close the app to verify delivery on the Lock Screen.

Reminders use the time zone of each subscribed device. Web quarterly reminders run in January, April, July, and October, and six-month reminders run in January and July. A day that exceeds the length of a month uses its last day. Supabase Cron checks every minute and uses at most 44,640 scheduled Edge Function calls in a 31-day month. [Supabase Edge Function quota](https://supabase.com/docs/guides/platform/manage-your-usage/edge-function-invocations)

## Technology Stack

- **React 19** + **TypeScript** (strict mode)
- **Vite** — build tooling
- **Tailwind CSS v4** — styling with custom dark theme
- **Dexie.js** — IndexedDB persistence (no backend required)
- **Recharts** — analytics charts
- **Lucide React** — icon set
- **React Router** — client-side routing
- **Vitest** + **Testing Library** — 80 automated tests

## Features

### Dashboard
- Daily calorie tracking with configurable targets and color-coded status (green/yellow/orange/red)
- Date navigation — log food for any past or future date
- Water tracking with quick-add buttons (100ml, 250ml, 500ml, 1000ml, custom)
- Real-time nutritional summary (protein, carbs, fat, fibre, sugar, saturated fat)
- Edit and delete entries with instant total recalculation

### Food Library (max 300 items)
- Create custom food items with optional nutritional values
- Three measurement types: quantity (per piece), grams (per 100g), millilitres (per 100ml)
- Search, sort, and filter food items
- Soft-delete (deactivate/reactivate) preserves history
- Default Water item auto-created on first use

### Water Tracking
- Completely separate from food calorie tracking — water never contributes to calorie totals
- Quick-add preset amounts or custom millilitre entry
- Daily water target with progress visualization
- Edit and delete individual water entries

### History (6-month lookback)
- Daily summaries with calorie and water totals
- Expandable day view showing individual food and water entries
- Configurable range: 7, 30, 90, or 180 days
- Color-coded calorie status per day

### Analytics
- **Calorie charts** — daily bar chart with target reference line, stats (days logged, average, on-track count)
- **Nutrient trends** — line charts for protein, carbs, fat, fibre, sugar, saturated fat
- **Water analytics** — daily water intake chart with target line, average consumption
- **Weight & BMI** — weight trend chart, BMI calculation from height, category display

### Profile & Settings
- Personal information (age, sex, height, weight, target weight)
- Configurable calorie target (default 1500 kcal) and water target (default 2500 ml)
- Calorie status thresholds (green tolerance ±100 kcal, orange at 110%)
- Weight history with dated entries
- Reminder configuration (10:00 AM, 2:00 PM, 9:00 PM — each independently toggleable)
- Important-date reminders at 11:15 AM, from seven days before through the due date
- BMI calculation (estimate, not a diagnosis)

### Nutritional Calculation Engine
- Grams: `quantity × nutrientPer100g ÷ 100`
- Millilitres: `quantity × nutrientPer100ml ÷ 100`
- Quantity: `quantity × nutrientPerUnit`
- Null-safe: missing nutrients tracked as unknown, never fabricated as zero
- Partial data indicators when some entries lack nutrient values
- Historical snapshots preserved — editing a food item doesn't alter past logs

## Data Storage

NutriTrack writes records to **IndexedDB** via Dexie.js and syncs saved records to Supabase for the signed-in web account. Local preview saves only to the current browser. Clearing site data removes the local copy, including edits that have yet to sync.

Stored entities:
- Food items (library)
- Food log entries (with nutritional snapshots)
- Water log entries
- User profile, targets, important dates, and last tablet completion
- Weight history
- Reminder settings

## Notification Limitations

Reminders use the browser Notifications API and work while the app is open in your browser tab.

**Known limitations:**
- Notifications may not fire when the browser is closed or the tab is inactive
- Background notification delivery is not guaranteed without a native app or push notification service
- Some browsers require explicit permission — the app only requests permission when you enable reminders

For reliable background reminders, keep the app open or consider a native app in the future.

## Architecture

```
src/
├── types/           # Domain models (FoodItem, FoodLogEntry, WaterLogEntry, etc.)
├── db/              # Dexie.js database schema and seed data
├── repositories/    # Data access layer (CRUD operations)
├── utils/           # Pure business logic (calculations, validation, date helpers)
├── services/        # Notifications, export/import
├── hooks/           # React hooks for data access
├── components/      # Reusable UI components (Modal, Toast, FoodForm, etc.)
├── pages/           # Page components (Dashboard, FoodLibrary, History, Analytics, Profile)
└── test/            # Automated tests (80 tests across 6 suites)
```

Business logic is independent of React — calculation functions, validation, and types can be reused in a future React Native or native iOS app.

## Testing

```bash
npm test           # Run all 80 tests
npm run test:watch # Watch mode
```

Test coverage includes:
- Nutritional calculations (grams, ml, quantity, decimals, nulls, zeros, partial data)
- Water tracking (isolation from calories, aggregation, edit/delete)
- Daily tracking (multiple entries, edit, delete, date grouping, snapshots)
- Calorie status (all color boundaries, different targets, edge cases)
- Food library (add, edit, deactivate, search, 300-item limit)
- Persistence (data survival, export/import validation)
- Validation (names, nutrients, quantities, age, height, weight)

## License

Private project.
