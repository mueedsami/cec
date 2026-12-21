# UBL Product Knowledge Hub

A private, standalone Next.js product search application for call centre agents. It uses the separate Supabase project already created under Madestic.

## Current implementation

- Next.js App Router, TypeScript, React and Supabase JavaScript SDK
- Fast multi-keyword product search across SKU code, name, brand, DMS name, category, variant, and pack size
- All / Active / Inactive toggle; active records always sort above inactive records, including across pages
- Product details, MRP in BDT, description, highlights, status, pack size, category and source record
- Basic curated Bangla/Banglish search aliases
- Safe links to existing Drive product images or folders
- Read-only agent accounts, gated by a Supabase Auth membership allowlist and row-level security
- Thirty results per page, debounced search, loading/error/empty states, mobile layout
- No public signup UI, no public catalogue access, no service-role secret in frontend

## Live Supabase project (already provisioned)

- Project: UBL Product Knowledge Hub
- Organization: Madestic
- Region: Mumbai (ap-south-1)
- Project ref: sqdwzvtrxcovkkmjlfom
- Dashboard: https://supabase.com/dashboard/project/sqdwzvtrxcovkkmjlfom
- API URL: https://sqdwzvtrxcovkkmjlfom.supabase.co
- Tables: public.catalogue_products, public.catalogue_members
- Function: public.search_catalogue

Initial import verified: **1,404 records = 243 active + 1,161 inactive**.
Source: the supplied Unilever Master SKU Tracker (eCom) workbook. Main tracker: 1,141; Pureit: 12; Artisan & ARC: 165; Bundle & CPP: 86. The superseded Previous Master SKU Tracker sheet was not included. Distinct source rows and duplicate SKU codes are retained because separate price, bundle and historical records can be meaningful.

Commercial-only columns such as TP, partner shares, discount structure, and ecommerce account identifiers were omitted.

## First agent account (required before using the live app)

The new Supabase project is deliberately private; no accounts or passwords were created automatically.

1. In Supabase, open Authentication > Users > Add user.
2. Create the agent with their company email and a strong password; confirm their email as appropriate for your internal account process.
3. Open SQL Editor and run the following with that exact email:

```sql
insert into public.catalogue_members (user_id)
select id from auth.users
where lower(email) = lower('AGENT_EMAIL_HERE')
on conflict (user_id) do nothing;

select u.email, m.added_at
from public.catalogue_members m
join auth.users u on u.id=m.user_id
where lower(u.email)=lower('AGENT_EMAIL_HERE');
```

Confirm the second query returns one row. Repeat for each authorized agent. Remove the membership row to revoke catalogue access; the auth user may remain for account administration. Disable public signups in the Supabase Authentication settings for defense in depth. Authentication alone does not grant access to the catalogue.

## Run locally (Windows PowerShell)

Install Node.js 22+.

```powershell
cd ubl-product-hub
Copy-Item .env.example .env.local
npm ci
npm run dev
```

Open http://localhost:3000 and sign in with the authorized agent account.

The .env.example has the existing project URL and publishable API key. A publishable key is intentionally safe to expose when RLS is enforced; **never add a service-role or secret key to NEXT_PUBLIC variables**.

```powershell
npm run typecheck
npm test
npm run build
npm run start
```

## Deploy the frontend to Vercel

1. Create a **private** Git repository, add the files in this directory, and push.
2. In Vercel, import the repository as a Next.js project.
3. Use Node.js 22 or later. Build command: npm run build.
4. Copy both variables from .env.example into Vercel's environment variables (Production and Preview).
5. Deploy. Agents sign in using the account created above.

The frontend does not need a database password or server-side secret. Do not put this source package/seed file in a public repository: it contains the initial internal product dataset. The SQL seed is not imported by the frontend or exposed by the app's static bundle.

## Database migrations and seed

The migration and seed have already been applied to the live project. Do not run them again unless rebuilding an empty database or intentionally refreshing the exact initial snapshot.

- supabase/migrations/20261221055000_catalogue.sql — schema/RLS/search RPC
- supabase/seed.sql — initial product catalogue (idempotent for the same source-row identities)
- scripts/generate_seed.py — generate a SQL seed from a workbook with the original sheet layout. Install openpyxl in a private Python environment and run:

```powershell
python scripts/generate_seed.py "C:\path\Unilever Master SKU Tracker (eCom).xlsx" --out supabase/seed.sql
```

**Important:** the first release uses source-sheet + source-row snapshot IDs, not globally unique SKU codes. Master updates with row insertions/reordering/removal need a reviewed replacement/reconciliation workflow; do not use the generator for incremental recurring updates until that workflow is implemented. MRP is the workbook's recorded MRP, not live retailer pricing; shelf-life units are unconfirmed. Image links require existing Drive access.

## Verification performed

- Production Next.js build and TypeScript checks
- Four automated utility tests
- Live data import counts by status
- Exact-code sample lookup, keyword search and no-result behavior
- Active and inactive toggles; boundary page confirms active-first order
- Database anonymous access denied; authenticated non-member search returns no data
- Supabase security advisor: no findings at time of check

The frontend has not been published to Vercel. End-to-end sign-in requires a real authorized agent account. No browser-rendered authenticated session has been verified yet.

## Scope for the next phase

Recurring master-data upload/reconciliation, controlled admin workflow, validated ingredient and usage records, full multilingual/fuzzy matching, query analytics and FAQs are not part of this first release.
