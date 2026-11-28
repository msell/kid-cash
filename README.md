# Kid Cash

Kid Cash lets a parent sign in with an email code, create a household, and track the money they owe each kid.

## Local development

Install Node.js, pnpm, Docker, and the Supabase CLI. From the repository root, install dependencies and start Supabase.

```sh
pnpm install
supabase start
```

Copy `apps/server/.dev.vars.example` to `apps/server/.dev.vars` and `apps/web/.env.example` to `apps/web/.env.local`. Fill in the Supabase publishable key reported by `supabase status`. Older CLI versions call it the anon key. Then run both apps.

```sh
pnpm dev
```

Open [Kid Cash](http://localhost:5173). When you request a sign-in code, open the [local mail inbox](http://127.0.0.1:54324) and copy the six-digit code into the sign-in form. Codes expire after ten minutes.

`pnpm typecheck` checks both apps. `pnpm build` creates a web bundle and runs a Wrangler dry run.

The web app sends ledger requests to the Worker over the same origin. Wrangler runs the household LiveStore and its sync backend in separate SQLite-backed Durable Objects. The Worker verifies the Supabase session and current membership before forwarding a household request. The browser only shows Saved once LiveStore confirms the event from the sync backend.
