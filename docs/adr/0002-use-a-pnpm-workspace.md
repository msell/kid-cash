# Use a pnpm workspace

Kid Cash launches as a web app and will later add an Expo app with offline entry. Use a pnpm workspace with `apps/web` for Foldkit, `apps/server` for sign-in, authorized ledger writes, sync, and share views, and `packages/ledger` for the LiveStore event schemas and materializers. Add `apps/mobile` when Expo development starts so it can reuse the ledger package while keeping its own UI and runtime.
