# Research Publication Portal

A multi-Excel research publication management system. Administrators upload many Excel/CSV workbooks at once. The system extracts every paper, combines them into one PostgreSQL database, detects duplicates across files, gives each unique paper a permanent landing page (`/papers/<slug>`), shows all papers on one public website, and exports updated copies of every uploaded workbook.

> The portal identifies itself as an **independent research publication portal**, not the official journal website. This notice appears in the header, the footer and the About page.

## Features

| Area | What you get |
|---|---|
| Bulk Excel upload | Drag and drop several `.xlsx` / `.xls` / `.csv` files at once, with per-file progress, validation and errors. Original files are stored unmodified. |
| Extraction | Detects header rows below title banners, reads hyperlink targets behind "View Paper" cells, fills merged cells, and handles any number of worksheets and authors. |
| Column mapping | Automatic alias matching (`Project_Name / Paper_Title / Research_Title → title`, `Author_N / Student N → authors`, …). Uncertain matches are flagged. Admins can override and remember mappings, and set per-file defaults (department, year, journal). |
| Import preview | Shows every row's outcome before anything is written: new, linked (same DOI), linked (identical), duplicate review, or failed. Import requires explicit confirmation. |
| Duplicate detection | Uses DOI first, then normalised title, PDF URL, author set and journal details. Records are **never** merged on title similarity alone. Review screen offers Merge / Keep separate / Ignore / Review later. |
| Permanent URLs | Article ID (`RP-2026-00001`) is assigned at import. A readable slug is assigned on approval and frozen by a database trigger. Published pages can't be deleted, and merged pages 301/308-redirect to the canonical article. |
| Public website | Home (hero, live statistics, search, filters), All Publications, by Department, by Academic Year, Archives (journal → volume → issue), article pages, About, Contact. |
| Paper display | Every listing card and article page shows a *Research Article* badge, the title, `Authors: …`, a `Journal \| Volume \| Issue \| Year` line, the abstract, the DOI, and two buttons: **View on Zenodo** (or **View DOI Record** for non-Zenodo DOIs) and **View Paper PDF**. Article pages add citations, keywords and details. Missing values show as not available, never invented. |
| Speed / refresh | Public data is cached in memory (pages respond in about 20–70 ms), and every admin change clears the cache, so edits, imports and approvals appear on the next page load. |
| Exports | **Option A:** `<name>_Updated.xlsx` (or `.csv`) per upload, in **exactly the uploaded file's format**: same sheets, columns, rows, formatting and untouched Paper_Link, plus one **New_Paper_Link** column with the new article page link. All files can also be downloaded as one zip. **Option B:** `All_Research_Publications.xlsx` / `.csv`, starting with Journal Name, Title, Author Names, Abstract, Paper Link, DOI Link. Import report CSV per file. | Upload history | Status and counts per file, download updated Excel or report, reprocess (reuses existing URLs), safe removal (type the file name; shared publications are untouched; published URLs are kept). |
| Privacy | Student ID/hall-ticket numbers and e-mails are kept in admin-only `private_data`. The public site reads only from the `public_publications` view. |
| SEO | Canonical URLs, meta descriptions, Open Graph, `ScholarlyArticle` JSON-LD, Google Scholar `citation_*` tags, `sitemap.xml`, `robots.txt`. |

## Architecture

```
Browser ──► Next.js 15 (App Router, React 19, TypeScript, Tailwind v4, shadcn-style UI, lucide icons)
             ├─ public pages (server-rendered, read public_publications view)
             ├─ /admin/* pages  ──►  /api/admin/* route handlers (JWT cookie session, re-checked against DB)
             │                         ├─ lib/importer.ts   mapping → preview → transactional import + dedupe
             │                         ├─ lib/exports.ts    updated / consolidated exports
             │                         └─ lib/excel.ts ──► python3 excel_engine/engine.py (pandas + openpyxl)
             └─ PostgreSQL (self-hosted or Supabase)
```

Main tables (see `migrations/001_init.sql`):

- `upload_batches`: one row per uploaded file. Holds the original bytes, detected sheets, mapping and counts.
- `publications`: canonical unique papers. Holds the permanent `article_id`, `article_slug` and `landing_page_path`.
- `source_records`: every original Excel row (file, sheet, row number, raw values, private data, original link) linked to its publication. This is the per-file *original link → new URL* mapping, and it survives merges.
- `duplicate_candidates`: the review queue.
- `column_aliases`: header names learned from admin corrections.
- `audit_log`: record of administrator actions.

## Local development

Requirements: Node 20+ (22 recommended), Python 3.10+, and PostgreSQL 13+ (or a Supabase project).

```bash
npm install
python3 -m pip install -r excel_engine/requirements.txt
cp .env.example .env            # set DATABASE_URL and AUTH_SECRET (openssl rand -base64 48)
npm run db:migrate
npm run admin:create -- you@example.org 'a-long-password' 'Your Name'
cp /path/to/journal-logo.png public/logo.png     # shown at its natural aspect ratio
npm run dev                      # http://localhost:3000 ; admin at /admin
```

To try the workflow with sample data, run `npm run fixtures`. It writes five synthetic workbooks to `tests/fixtures/`; upload them at `/admin/upload`.

## Admin workflow

1. **Bulk Excel Upload:** drop all department files at once.
2. For each file, **Map & import**: check the column mapping (fix anything marked *uncertain*), confirm defaults, then **Preview import**, then **Confirm import**. Tick *Publish immediately* to give new papers their URLs right away.
3. **Duplicate Review:** decide on any flagged pairs.
4. **Publications:** approve pending papers (this assigns permanent URLs), and fill in missing DOI, PDF, abstract, volume or issue.
5. **Excel Exports:** download updated workbooks or the consolidated database.

Later uploads follow the same path. Papers already registered are linked to their existing article (same DOI, or identical title plus same PDF/author set) and keep their URL. Only genuinely new papers get new pages.

## Configuration (`.env`)

| Variable | Purpose |
|---|---|
| `DATABASE_URL`, `DATABASE_SSL` | PostgreSQL connection. Use `DATABASE_SSL=require` for Supabase or other managed hosts. |
| `AUTH_SECRET` | Session signing key, 32+ characters. Required. |
| `SITE_URL` | Production URL with no trailing slash. **Leave empty before deployment.** Exports then contain relative `/papers/...` links. Set it after deployment and export again to get absolute URLs. |
| `SITE_NAME`, `JOURNAL_NAME`, `JOURNAL_SHORT_NAME`, `JOURNAL_ISSN`, `LOGO_PATH`, `INSTITUTION_NAME`, `CONTACT_EMAIL` | Branding |
| `ARTICLE_ID_PREFIX` | Prefix for permanent article IDs (default `RP`) |
| `PYTHON_BIN`, `MAX_UPLOAD_MB` | Excel engine interpreter and upload size limit |

No secrets are hard-coded. `.env` is git-ignored.

## Production deployment

### Docker / Docker Compose (recommended)

```bash
cp /path/to/logo.png branding/logo.png
export POSTGRES_PASSWORD='…' AUTH_SECRET="$(openssl rand -base64 48)" \
       ADMIN_EMAIL='you@example.org' ADMIN_PASSWORD='…' SITE_URL='https://papers.example.org'
docker compose up -d --build
```

The container runs migrations on every start and creates or updates the admin from `ADMIN_EMAIL` / `ADMIN_PASSWORD` when they are set. Remove `ADMIN_PASSWORD` from the environment after the first start. Put a TLS-terminating reverse proxy (Caddy, Traefik, nginx) in front, because session cookies are `Secure` in production.

### Coolify

Create a **Docker Compose** resource from this GitHub repository and set the environment variables above in Coolify. Attach your domain to the `app` service on port 3000. Coolify handles TLS. For the logo, either commit `branding/logo.png` or upload it to the mounted `branding` volume.

### Supabase as the database

Create a project and copy the **connection string** (session pooler, port 5432) into `DATABASE_URL` with `DATABASE_SSL=require`. Then run `npm run db:migrate` once (or let the container do it). The migration enables row-level security on all tables and revokes access for Supabase's `anon` / `authenticated` API roles, so the data can't be read through Supabase's public REST API. The app connects with the database role in `DATABASE_URL`.

### Cloudflare

Excel processing runs Python (pandas / openpyxl) in a child process, which Cloudflare Workers/Pages cannot run. Host the app with Docker (a VPS, Coolify, Fly.io, Railway, Render, etc.) and use Cloudflare in front of it as DNS/CDN/proxy. Cache public pages, and **bypass the cache for `/admin/*` and `/api/admin/*`**.

### GitHub

```bash
git init && git add . && git commit -m "Research publication portal"
git remote add origin git@github.com:<you>/<repo>.git && git push -u origin main
```

## Backups

Everything, including the original uploaded workbooks, lives in PostgreSQL.

```bash
DATABASE_URL=… ./scripts/backup.sh backups/          # pg_dump custom format
pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" backups/portal-YYYYMMDD-HHMMSS.dump
```

With Docker: `docker compose exec db pg_dump -U portal -Fc portal > portal.dump`. Schedule it daily (cron/Coolify backups) and keep copies off-server. Supabase projects also have their own automatic backups.

## Testing

```bash
npm run fixtures && npm run test:python                      # Excel engine unit tests
# against a running instance with a FRESH database:
BASE_URL=http://localhost:3000 ADMIN_EMAIL=… ADMIN_PASSWORD=… DATABASE_URL=… npm run test:e2e
python3 tests/responsive_check.py http://localhost:3000 <admin-email> <password>   # needs Playwright
```

See `TEST_REPORT.md` for the latest results.

## Security notes

- bcrypt password hashes (cost 12). HS256 JWT session in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` in production). The session is re-checked against the database on every admin API call. Login is rate-limited.
- Admin mutations are protected by a same-origin `Origin` check. Admin pages are sent with `noindex` and `no-store` headers.
- Uploads are checked by extension, size and magic bytes, and screened for zip bombs before parsing. openpyxl parses through `defusedxml`. The engine runs in a separate Python process with a timeout.
- Data that looks like a formula is written as text in all exports, and CSV cells are guarded against formula injection.
- All SQL is parameterised. Public queries read only the privacy-safe `public_publications` view.

## Data rules enforced

Original values and links are stored exactly as found, and the original `Paper_Link` column is never altered in exports. Empty author fields are skipped and author order is kept. Abstracts, DOIs and journal names are never invented: DOIs are only taken from a DOI value or doi.org link, and papers are not assumed to belong to IJAEMA. Missing data is flagged for administrators.
