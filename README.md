# UBL Product Knowledge Hub

A standalone Next.js product search application for call centre agents. It uses the separate Supabase project already created under Madestic.

## Current implementation

- Next.js App Router, TypeScript, React and Supabase JavaScript SDK
- Fast multi-keyword product search across SKU code, name, brand, DMS name, category, variant, and pack size
- All / Active / Inactive toggle; active records always sort above inactive records, including across pages
- Product details, MRP in BDT, description, highlights, status, pack size, category and source record
- Basic curated Bangla/Banglish search aliases
- Safe links to existing Drive product images or folders
- Temporary password-free read-only catalogue; RLS remains enabled
- Thirty results per page, debounced search, loading/error/empty states, mobile layout
- Password-free catalogue browsing; separate admin login for management; no guest write access or service-role secret in frontend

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

## Temporary no-login mode

The public catalogue opens directly with no account, password or login screen. Product management has separate administrator authentication. The accompanying Supabase migration has already been applied to the live project. It allows read-only catalogue queries from unauthenticated visitors. The catalogue contents are publicly readable via the API; do not use this mode if the data must remain private. Commercial-only columns remain excluded, and catalogue membership records and writes remain protected.

To restore the database's original member-only access, run the three commented rollback statements in the new migration and restore the authenticated frontend from v1.0.

## Run locally (Windows PowerShell)

Install Node.js 22+.

```powershell
cd ubl-product-hub
Copy-Item .env.example .env.local
npm ci
npm run dev
```

Open http://localhost:3000. The catalogue appears directly.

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
5. Deploy. Agents open the catalogue directly. Confirm that temporary public read access remains appropriate before deployment.

The frontend does not need a database password or server-side secret. Do not put this source package/seed file in a public repository: it contains the initial internal product dataset. The SQL seed is not imported by the frontend or exposed by the app's static bundle.

## Database migrations and seed

The original migration, seed, and temporary no-login migration have already been applied to the live project. Do not run them again unless rebuilding an empty database or intentionally refreshing the exact initial snapshot.

- supabase/migrations/20261221055000_catalogue.sql — schema/RLS/search RPC
- supabase/migrations/20261221081000_catalogue_no_login.sql — temporary read-only public access
- supabase/seed.sql — initial product catalogue (idempotent for the same source-row identities)
- scripts/generate_seed.py — generate a SQL seed from a workbook with the original sheet layout. Install openpyxl in a private Python environment and run:

```powershell
python scripts/generate_seed.py "C:\path\Unilever Master SKU Tracker (eCom).xlsx" --out supabase/seed.sql
```

**Important:** the first release uses source-sheet + source-row snapshot IDs, not globally unique SKU codes. Master updates with row insertions/reordering/removal need a reviewed replacement/reconciliation workflow; do not use the generator for incremental recurring updates until that workflow is implemented. MRP is the workbook's recorded MRP, not live retailer pricing; bare numeric shelf-life values are assumed to be days (the workbook does not expressly label the unit). Image links require existing Drive access.

## Verification performed

- Production Next.js build and TypeScript checks
- Four automated utility tests
- Live data import counts by status
- Exact-code sample lookup, keyword search and no-result behavior
- Active and inactive toggles; boundary page confirms active-first order
- Database anonymous read access enabled in temporary mode; writes remain denied
- Supabase security advisor: no findings at time of check

The frontend has not been published to Vercel.

## Scope for the next phase

Recurring master-data upload/reconciliation, controlled admin workflow, validated ingredient and usage records, full multilingual/fuzzy matching, query analytics and FAQs are not part of this first release.

## Product management update

Open **Manage products** from the catalogue header, or go to `/manage`. The public catalogue still requires no password. Only this management page uses Supabase Auth and the separate `catalogue_admins` allowlist.

### One-time admin setup

1. Open https://supabase.com/dashboard/project/sqdwzvtrxcovkkmjlfom/auth/users.
2. Create your administrator user with a company email and a strong password (or use an existing Supabase Auth user). Confirm the email as appropriate.
3. In the SQL Editor, authorize that exact user:

```sql
insert into public.catalogue_admins (user_id)
select id from auth.users
where lower(email)=lower('YOUR_ADMIN_EMAIL')
on conflict (user_id) do nothing;

select u.email, a.added_at
from public.catalogue_admins a
join auth.users u on u.id=a.user_id
where lower(u.email)=lower('YOUR_ADMIN_EMAIL');
```

The second query must return one row. Sign in at `/manage` with that account. To revoke management access, remove its row from `catalogue_admins`. Public catalogue reads continue without authentication. Disable public signups in Supabase Auth for defense in depth.

### Manual creation/edit

- Click **New product**, enter SKU code, product name, status, MRP and any other information, then save.
- Search an existing product and select it, or click **Edit product** from the public detail page.
- Existing records retain their record IDs and original source-sheet references.
- Duplicate new SKU codes are rejected. Blank optional manual fields are explicitly cleared on save.

### Bulk XLSX/CSV

1. Download the XLSX/CSV template for new products, or export the current catalogue as XLSX for edits.
2. Fill the columns. For existing duplicate SKU codes, preserve the exported `record_id`. New rows leave `record_id` blank.
3. Upload the file and review the create/update/error counts and incoming fields.
4. Fix errors, or explicitly choose to skip invalid rows. Confirm the preview and apply.
5. Valid submitted rows commit in one transaction. If a product changed since preview, refresh the preview and try again.

The original master workbook layout is also supported, including the Master SKU Tracker, Pureit, Artisan and Bundle & CPP sheets. The previous tracker is excluded. Existing original workbook records are matched by unique SKU code, or by original sheet and row when duplicate SKU codes require that exact source match and the SKU still agrees. The provided workbook has 34 uncoded bundle rows; these require a code before creation, or may be explicitly skipped. Do not use row-position matching on rearranged duplicate records; use the current catalogue export with record IDs.

Blank upload fields do not erase existing values; manual edits can clear them. New rows require SKU code, product name and status. MRP is nonnegative and rounded to two decimals. Files are limited to 10 MB and 3,000 rows. Preserve SKU codes as text in Excel, especially leading zeros.

### Installation after the patch

Extract the update over the existing project directory, then run:

```powershell
npm ci
npm run dev
```

The management database migration has already been applied to the existing live Supabase project. Do not rerun it. No catalogue records were modified during implementation/testing.

### Management verification

- Original master workbook preview: 1,404 updates and 34 rows lacking SKU codes flagged.
- CSV and XLSX parsing/round-trip, duplicate identity, missing fields, status and MRP validation tested.
- Live transactional create and update tested using rolled-back test data; failed multi-record batch leaves no partial records.
- Unauthorized writes blocked; existing public catalogue reads remain available.
- Production Next.js build passed. Actual browser sign-in still requires the owner to create and authorize a real admin account.

## v1.2 — Product image previews

The product catalogue now shows a thumbnail in each search result, an image gallery in the product detail view and a larger image viewer with next/previous controls. Real product packaging is loaded from the image URL in the master. Public Drive file links are converted to image thumbnails; public Drive folder links are resolved into actual image file references (up to 30 per folder, with hero/front images preferred). Direct HTTPS image URLs are also supported. The existing active-first ordering, pricing, product details, public read-only access and separate admin sign-in remain unchanged.

### Apply this update

Extract this ZIP into the existing project root, overwriting the included files. No new npm dependencies are required. Run `npm run dev` locally or push these changed files to the deployed repository and redeploy. The cache migration and initial image reference data are **already applied** to the existing live Supabase project; do not rerun this migration against that database.

For adding or changing products, set the existing Image URL field manually or in the upload file to a valid public Google Drive image file/folder URL or direct HTTPS image URL. Newly registered folders without a cache row can be resolved on demand. If an image cannot be opened publicly, the gallery shows an honest unavailable state and retains the source link. It does not access private folders or manufacture product photos.

### Initial image reference coverage

- 611 distinct Drive folder links inspected; 607 returned image lists, comprising 3,037 image references.
- 872 products have resolved folder images and 526 have direct Drive file links: 1,398 of 1,404 product records have image references available/configured, including all 243 active products.
- Four inactive product records have unavailable/inaccessible source folders; two have no URL.
- Actual image responses were spot-checked for a public folder image and the active direct-file image. All individual files and browser rendering have not been exhaustively checked. Drive thumbnails depend on public sharing and service availability.

### Refresh the folder cache (optional)

The resolver uses Drive's public embedded folder view (HTML, not an official stable API). It caches references, not image binaries, and never uses Google credentials. To refresh existing folders in bulk, run this SQL in the Supabase SQL Editor and export its JSON result as `drive-folders.json`:

```sql
select distinct on (substring(image_url from '^https://drive[.]google[.]com/drive/(?:u/[0-9]+/)?folders/([A-Za-z0-9_-]+)'))
  image_url as source_url, is_active as active
from public.catalogue_products
where image_url ~ '^https://drive[.]google[.]com/drive/(?:u/[0-9]+/)?folders/[A-Za-z0-9_-]+'
order by substring(image_url from '^https://drive[.]google[.]com/drive/(?:u/[0-9]+/)?folders/([A-Za-z0-9_-]+)'), is_active desc;
```

Use a fresh output filename to refresh existing entries (the resolver resumes automatically if the output already exists).

```bash
python scripts/resolve_drive_images.py drive-folders.json --out refreshed-image-references.jsonl
python scripts/generate_image_cache_sql.py refreshed-image-references.jsonl --out refreshed-image-cache.sql
```

Run the generated SQL in the Supabase SQL Editor as project owner. The cache is read-only to anonymous and authenticated app users. No service credentials are needed in the frontend.

## v1.3 — Shelf-life display

Product details and copied customer-support information now show shelf life in years and total months, retaining the original value. The master column is not explicitly unit-labelled, but values such as 365, 730 and 1095 strongly indicate days. Numeric-only values are therefore displayed as assumed days; the conversion uses 365 days per year, rounding to the nearest whole month and marking inexact conversions as approximate. For example, 730 becomes 2 years (24 months) · 730 days, assumed; 910 becomes Approx. 2 years 6 months (30 months) · 910 days, assumed. Explicit units such as `18 months`, `2 years` or `365 days` are supported by the display formatter. Missing records remain Not recorded; ambiguous text is retained with a verify-unit warning. This is a display-only change; the database and imports retain their existing shelf-life values. Confirm the unit and actual packaging expiry date before giving definitive shelf-life advice.

Extract this patch to the existing project root and redeploy. No additional dependencies or Supabase migrations are required.
