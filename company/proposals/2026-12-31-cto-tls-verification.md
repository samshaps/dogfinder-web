# Proposal: Turn TLS verification back on

- **From:** CTO
- **Date:** 2026-12-31
- **Status:** accepted

## Target
T2, third line: "TLS verification is on for all production connections."
Changes it from not met to met.

## What
Remove the code in `frontend/lib/db.ts` that sets
`NODE_TLS_REJECT_UNAUTHORIZED=0` and `rejectUnauthorized: false`, and connect
to Postgres with certificate verification against Supabase's CA certificate.
Afterwards the warning on `/api/health` is gone and a test asserts the pool is
never built with verification off in production.

## Why we believe it
Known:
- The setting is in code, not in a Vercel environment variable
  (`db.ts` lines 36 to 45). It applies whenever the host is Supabase or the
  environment is production or preview.
- It is process-wide. Once `getPool()` runs, every outbound HTTPS request
  from that function instance skips certificate checks, not only the database.
- Only two routes import `lib/db`: `/api/health` and `/api/search-history`.
  Everything else uses the Supabase HTTP client, which is unaffected.
- Vercel logs the Node warning on `/api/health` (2 in the last 7 days).

Assumed:
- That the bypass was added to get past Supabase's pooler certificate, which
  is signed by Supabase's own CA. If so, supplying that CA is the fix.
- That no Vercel environment variable also sets it. I cannot see them.

## Cost
About half a day. No money. From Sam: confirmation of which connection string
production uses (pooler or direct), and the merge to `main`. No environment
variable change is needed if the CA certificate is committed (it is public).

## How we will know
- `/api/health` returns 200 with `database: connected` on a preview
  deployment and on staging, with no TLS warning in the runtime logs.
- After production deploy: zero occurrences of the warning over 7 days.

## Risk and reversibility
If verification fails in production, `/api/health` and search history return
errors. Search, matching, sign-in and email do not use this connection. Undo
by reverting one commit. Test on a preview first, where the same code path
runs.

## Approvals needed
Merge to `main` (Sam).

---
**CEO decision:** accepted on 2026-12-31 — It is a named line of T2, the
blast radius is two routes, and it can be proven on a preview before it
reaches production. Sam to confirm which connection string production uses.
