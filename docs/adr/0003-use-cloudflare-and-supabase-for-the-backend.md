# Use Cloudflare and Supabase for the backend

Run the Kid Cash API and LiveStore sync on Cloudflare Workers and Durable Objects, with one event stream per household. Use Supabase Auth for email-code sign-in and Supabase Postgres for household membership, invitations, and share-link metadata. LiveStore is the source of truth for ledger entries and balances.

The first implementation milestone must verify that the server checks current household membership, derives the actor from the authenticated session, and confirms durable persistence before the web app shows an entry as saved. The choice of production email delivery provider is deferred until deployment.
