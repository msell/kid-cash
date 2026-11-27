# Use LiveStore for event sourcing

Both parents need to see who changed the household ledger and be able to reconstruct its balances. Use LiveStore to persist and sync domain events, with SQLite state derived by replaying those events through materializers. Opening balances, awards, spends, and adjustments are recorded through appended events attributed to the parent who recorded them, preserving the entries that led to the current balance.

The web MVP requires a connection to record ledger changes. The server verifies current household membership, derives the actor from the authenticated parent, and accepts the entry before the web app shows it as saved. Recording changes offline and syncing them after reconnecting is reserved for the mobile app.

Each household has its own event stream. Sync access requires current household membership. The share view uses a separate read-only endpoint that validates the share link and returns only the fields exposed for that kid.
