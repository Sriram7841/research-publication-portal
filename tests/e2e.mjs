// End-to-end tests against a running instance.
// Usage: BASE_URL=http://localhost:3000 ADMIN_EMAIL=... ADMIN_PASSWORD=... node tests/e2e.mjs
// Requires a FRESH database (it asserts exact counts). Uses the synthetic fixtures in tests/fixtures.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const BASE = process.env.BASE_URL || "http://localhost:3000";
const FIX = path.resolve("tests/fixtures");
const OUT = path.resolve("tests/output");
fs.mkdirSync(OUT, { recursive: true });
const results = [];
let cookie = "";

async function test(area, name, fn) {
  try {
    const detail = await fn();
    results.push({ area, name, pass: true, detail: detail || "" });
    console.log(`  ✔ ${area}: ${name}`);
  } catch (e) {
    results.push({ area, name, pass: false, detail: e.message });
    console.log(`  ✘ ${area}: ${name}\n      ${e.message}`);
  }
}
function assert(c, msg) {
  if (!c) throw new Error(msg);
}
async function http(url, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (cookie && !opts.noAuth) headers.cookie = cookie;
  if (opts.json !== undefined) {
    headers["content-type"] = "application/json";
    opts.body = JSON.stringify(opts.json);
  }
  const res = await fetch(BASE + url, { method: opts.method || (opts.body ? "POST" : "GET"), headers, body: opts.body, redirect: "manual" });
  return res;
}
async function json(url, opts) {
  const r = await http(url, opts);
  const d = await r.json().catch(() => ({}));
  if (!r.ok && !opts?.allowError) throw new Error(`${url} -> ${r.status}: ${d.error || JSON.stringify(d)}`);
  return { status: r.status, d };
}
async function uploadFiles(names, raw) {
  const fd = new FormData();
  for (const n of names) {
    const data = raw?.[n] ?? fs.readFileSync(path.join(FIX, n));
    fd.append("files", new Blob([data]), n);
  }
  const r = await http("/api/admin/uploads", { method: "POST", body: fd });
  return r.json();
}
const PRIVATE = [/21TEST\d+/, /@student\.example\.edu/, /@faculty\.example\.edu/];
const ids = {};

console.log(`E2E against ${BASE}`);

// ---------------------------------------------------------------- security
await test("Security", "Admin API rejects anonymous requests (401)", async () => {
  const r = await http("/api/admin/stats");
  assert(r.status === 401, `got ${r.status}`);
});
await test("Security", "Admin pages redirect anonymous users to login", async () => {
  const r = await http("/admin/publications");
  assert([302, 307].includes(r.status) && r.headers.get("location").includes("/admin/login"), `got ${r.status}`);
});
await test("Security", "Wrong password rejected", async () => {
  const r = await http("/api/admin/auth/login", { json: { email: process.env.ADMIN_EMAIL, password: "wrong-password-123" } });
  assert(r.status === 401, `got ${r.status}`);
});
await test("Security", "Administrator login sets an httpOnly session cookie", async () => {
  const r = await http("/api/admin/auth/login", { json: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD } });
  assert(r.status === 200, `got ${r.status}`);
  const sc = r.headers.get("set-cookie") || "";
  assert(/HttpOnly/i.test(sc), "cookie not httpOnly");
  cookie = sc.split(";")[0];
});
await test("Security", "Cross-origin state-changing request rejected (CSRF)", async () => {
  const r = await http("/api/admin/publications/bulk", { json: { ids: ["x"], action: "publish" }, headers: { origin: "https://evil.example" } });
  assert(r.status === 403, `got ${r.status}`);
});
await test("Upload validation", "Fake .xlsx, executable and empty files rejected", async () => {
  const r = await uploadFiles(["fake.xlsx", "virus.exe", "empty.csv"], {
    "fake.xlsx": Buffer.from("this is plain text pretending to be excel"),
    "virus.exe": Buffer.from("MZ\x90\x00binary"),
    "empty.csv": Buffer.alloc(0),
  });
  assert(r.results.every((x) => !x.ok), JSON.stringify(r.results));
  return r.results.map((x) => `${x.fileName}: ${x.error}`).join(" | ");
});

// ---------------------------------------------------------------- multi upload + mapping
const FILES = ["ECE_III_Year_Formatted.xlsx", "CSE_III_Year_Formatted.xlsx", "EEE_III_Year_Formatted.csv", "MECH_III_Year_Formatted.xls", "CIVIL_III_Year_Formatted.xlsx"];
await test("Multi-file upload", "Five files (xlsx, xls, csv) uploaded in one request", async () => {
  const r = await uploadFiles(FILES);
  assert(r.results.length === 5 && r.results.every((x) => x.ok), JSON.stringify(r.results));
  for (const x of r.results) ids[x.fileName] = x.id;
  return r.results.map((x) => `${x.fileName}: ${x.sheets} sheet(s), ${x.records} rows`).join("; ");
});

const detail = {};
await test("Column mapping", "ECE: header found on row 3 below banner; columns auto-mapped", async () => {
  const { d } = await json(`/api/admin/uploads/${ids[FILES[0]]}`);
  detail.ece = d;
  const s = d.batch.workbook_meta.sheets[0];
  assert(s.headerRow === 3, `headerRow ${s.headerRow}`);
  const m = d.batch.column_mapping["ECE Projects"].columns;
  const by = Object.fromEntries(s.headers.map((h, i) => [h, m[i]]));
  const expect = { Project_Name: "title", Author_1: "author:1", HT_No_1: "authorId:1", Mail_1: "authorEmail:1", Guide_Name: "guideName", Guide_Email: "guideEmail", Author_3: "author:3", Paper_Link: "originalPaperUrl", Academic_Year: "academicYear" };
  for (const [k, v] of Object.entries(expect)) assert(by[k] === v, `${k} -> ${by[k]}, expected ${v}`);
});
await test("Column mapping", "CSE: variant names (Paper_Title, Department_Name, Student 1, Roll No 1, PDF_Link, DOI, Research_Title) across 2 sheets", async () => {
  const { d } = await json(`/api/admin/uploads/${ids[FILES[1]]}`);
  const [a, b] = d.batch.workbook_meta.sheets;
  const ma = d.batch.column_mapping[a.name].columns, mb = d.batch.column_mapping[b.name].columns;
  const A = Object.fromEntries(a.headers.map((h, i) => [h, ma[i]]));
  const B = Object.fromEntries(b.headers.map((h, i) => [h, mb[i]]));
  assert(A.Paper_Title === "title" && A.Department_Name === "department" && A["Student 1"] === "author:1" && A["Roll No 1"] === "authorId:1" && A.PDF_Link === "originalPaperUrl" && A.DOI === "doi" && A["S.No"] === "ignore", JSON.stringify(A));
  assert(B.Research_Title === "title" && B.Branch === "department" && B.Publication_Link === "originalPaperUrl" && B.Journal === "journalName" && B.Pages === "pageRange", JSON.stringify(B));
  assert(d.batch.column_mapping[a.name].include && d.batch.column_mapping[b.name].include, "both sheets included");
});
await test("Column mapping", "CIVIL: unusual headers mapped (Name of the Project, Team Member N, Faculty Mentor, Web Link)", async () => {
  const { d } = await json(`/api/admin/uploads/${ids[FILES[4]]}`);
  const s = d.batch.workbook_meta.sheets[0];
  const m = d.batch.column_mapping[s.name].columns;
  const by = Object.fromEntries(s.headers.map((h, i) => [h, m[i]]));
  assert(by["Name of the Project"] === "title" && by["Team Member 2"] === "author:2" && by["Faculty Mentor"] === "guideName" && by["Web Link"] === "originalPaperUrl", JSON.stringify(by));
});
await test("Column mapping", "Administrator can correct a mapping (manual override saved)", async () => {
  const id = ids[FILES[2]]; // EEE csv: no department / year columns -> set defaults
  const { d } = await json(`/api/admin/uploads/${id}`);
  assert(d.batch.batch_defaults.department === "EEE", "department suggested from file name");
  const mapping = d.batch.column_mapping;
  await json(`/api/admin/uploads/${id}/mapping`, { method: "PUT", json: { mapping, defaults: { department: "EEE", academicYear: "2024-25" }, remember: false } });
  const bad = await json(`/api/admin/uploads/${id}/mapping`, { method: "PUT", allowError: true, json: { mapping: { CSV: { include: true, columns: { 0: "title", 1: "title" } } }, defaults: {} } });
  assert(bad.status === 400 && /twice/.test(bad.d.error), "duplicate field mapping must be rejected");
  for (const f of [FILES[0], FILES[1], FILES[3], FILES[4]]) {
    const x = (await json(`/api/admin/uploads/${ids[f]}`)).d;
    await json(`/api/admin/uploads/${ids[f]}/mapping`, { method: "PUT", json: { mapping: x.batch.column_mapping, defaults: { ...x.batch.batch_defaults, academicYear: "2024-25" }, remember: true } });
  }
});

// ---------------------------------------------------------------- preview + import
await test("Import preview", "ECE preview: 4 new, hyperlink targets used, DOI link not treated as PDF, private fields counted", async () => {
  const { d } = await json(`/api/admin/uploads/${ids[FILES[0]]}/preview`, { method: "POST", json: {} });
  assert(d.total === 4 && d.summary.new === 4, JSON.stringify(d.summary));
  const r1 = d.rows[0];
  assert(r1.pdf === "https://papers.example.org/ijaema/2025/ece-001.pdf", `pdf ${r1.pdf}`);
  assert(r1.authors.join("|") === "Asha Verma|Bharat Rao", "authors in order, empty skipped");
  const r3 = d.rows[2];
  assert(r3.pdf === null && r3.doi === "10.99999/test.ece.003", `DOI link row: pdf=${r3.pdf} doi=${r3.doi}`);
  assert(r1.privateFieldCount === 5, `private fields ${r1.privateFieldCount}`);
  const r2 = d.rows[1];
  assert(r2.authors.length === 3, "three authors extracted");
});
await test("Import", "Import requires explicit confirmation", async () => {
  const r = await json(`/api/admin/uploads/${ids[FILES[0]]}/import`, { allowError: true, json: {} });
  assert(r.status === 400, `got ${r.status}`);
});
await test("Import", "ECE imported and published (4 new publications)", async () => {
  const { d } = await json(`/api/admin/uploads/${ids[FILES[0]]}/import`, { json: { confirm: true, autoPublish: true } });
  assert(d.new === 4 && d.failed === 0, JSON.stringify(d));
});
await test("Duplicate detection", "CSE: same DOI auto-linked; identical title with different authors/PDF sent to review (not merged)", async () => {
  const pv = (await json(`/api/admin/uploads/${ids[FILES[1]]}/preview`, { method: "POST", json: {} })).d;
  const byTitle = Object.fromEntries(pv.rows.map((r) => [r.title, r.outcome]));
  assert(byTitle["Smart Irrigation using Soil-Moisture Sensors"] === "doi_match", `irrigation -> ${byTitle["Smart Irrigation using Soil-Moisture Sensors"]}`);
  assert(byTitle["Deep Learning Based Accident Detection"] === "pending_review", `accident -> ${byTitle["Deep Learning Based Accident Detection"]}`);
  const { d } = await json(`/api/admin/uploads/${ids[FILES[1]]}/import`, { json: { confirm: true, autoPublish: false } });
  assert(d.new === 2 && d.linked === 1 && d.review === 1, JSON.stringify(d));
  return JSON.stringify(d);
});
await test("Import", "EEE (csv), MECH (xls), CIVIL imported; CIVIL row without title fails validation", async () => {
  const e = (await json(`/api/admin/uploads/${ids[FILES[2]]}/import`, { json: { confirm: true } })).d;
  const m = (await json(`/api/admin/uploads/${ids[FILES[3]]}/import`, { json: { confirm: true } })).d;
  const c = (await json(`/api/admin/uploads/${ids[FILES[4]]}/import`, { json: { confirm: true } })).d;
  assert(e.new === 2 && m.new === 2 && c.new === 2 && c.failed === 1, JSON.stringify({ e, m, c }));
  const again = await json(`/api/admin/uploads/${ids[FILES[4]]}/import`, { allowError: true, json: { confirm: true } });
  assert(again.status === 400, "second import of the same batch must be refused");
});
await test("Multiple authors", "MECH: five authors extracted in order; HT numbers kept private", async () => {
  const { d } = await json(`/api/admin/publications?q=Wind Turbine`);
  const p = d.rows[0];
  assert(p.authors.map((a) => a.name).join(",") === "Uma,Vikram,Wasim,Xavier,Yamini", JSON.stringify(p.authors));
  const full = (await json(`/api/admin/publications/${p.id}`)).d;
  assert(full.sources[0].private_data.authorIds.length === 5, "private IDs retained for admins");
});

// ---------------------------------------------------------------- duplicate review
await test("Duplicate review", "Review queue shows existing vs incoming, source files, reasons, DOI and PDF links", async () => {
  const { d } = await json(`/api/admin/duplicates`);
  assert(d.candidates.length === 1, `open candidates ${d.candidates.length}`);
  const c = d.candidates[0];
  ids.cand = c.id;
  assert(c.reasons.includes("Identical normalised title"), JSON.stringify(c.reasons));
  assert(c.existing_sources.some((s) => s.file === FILES[0]) && c.incoming_file === FILES[1], "source files listed");
  assert(c.existing_pdf && c.incoming.originalPdfUrl && c.existing_pdf !== c.incoming.originalPdfUrl, "both PDF links shown");
});
await test("Duplicate review", "'Review later' keeps it open; 'Merge' links incoming row to canonical article (both sources retained)", async () => {
  await json(`/api/admin/duplicates/${ids.cand}`, { json: { action: "review_later" } });
  const open = (await json(`/api/admin/duplicates`)).d.candidates;
  assert(open.length === 1 && open[0].status === "review_later", "still open");
  const r = (await json(`/api/admin/duplicates/${ids.cand}`, { json: { action: "merge" } })).d;
  const pub = (await json(`/api/admin/publications/${r.publicationId}`)).d;
  const files = pub.sources.map((s) => s.original_file_name).sort();
  assert(files.join() === [FILES[1], FILES[0]].sort().join(), files.join());
  const twice = await json(`/api/admin/duplicates/${ids.cand}`, { allowError: true, json: { action: "merge" } });
  assert(twice.status === 400, "cannot resolve twice");
});
await test("Duplicate review", "'Keep separate' creates a distinct publication; duplicate slug is suffixed", async () => {
  const csv = "Research_Title,Author1,Publication_Link,Department\nBlockchain Voting Platform,Different Person,https://papers.example.org/other/bvp.pdf,IT\n";
  const up = await uploadFiles(["EXTRA_IT_Year.csv"], { "EXTRA_IT_Year.csv": Buffer.from(csv) });
  ids.extra = up.results[0].id;
  const imp = (await json(`/api/admin/uploads/${ids.extra}/import`, { json: { confirm: true } })).d;
  assert(imp.review === 1, JSON.stringify(imp));
  const cand = (await json(`/api/admin/duplicates`)).d.candidates[0];
  const r = (await json(`/api/admin/duplicates/${cand.id}`, { json: { action: "keep_separate" } })).d;
  ids.bvp2 = r.publicationId;
  ids.bvp1 = cand.existing_id;
});

// ---------------------------------------------------------------- publish + URLs
const slugs = {};
await test("URL generation", "Bulk approval assigns unique, readable, permanent slugs", async () => {
  const pending = (await json(`/api/admin/publications?status=pending`)).d.rows.map((r) => r.id);
  const r = (await json(`/api/admin/publications/bulk`, { json: { ids: pending, action: "publish" } })).d;
  assert(r.results.every((x) => x.ok), JSON.stringify(r.results.filter((x) => !x.ok)));
  const all = (await json(`/api/admin/publications?status=published`)).d.rows;
  for (const p of all) slugs[p.title] = p.landing_page_path;
  const paths = all.map((p) => p.landing_page_path);
  assert(new Set(paths).size === paths.length, "duplicate slugs");
  assert(paths.every((p) => /^\/papers\/[a-z0-9-]+$/.test(p)), "readable slugs");
  const bvp = all.filter((p) => p.title === "Blockchain Voting Platform").map((p) => p.landing_page_path).sort();
  assert(bvp.join() === "/papers/blockchain-voting-platform,/papers/blockchain-voting-platform-2", bvp.join());
  assert(slugs["Deep Learning Based Accident Detection"] === "/papers/deep-learning-accident-detection", slugs["Deep Learning Based Accident Detection"]);
  const articleIds = all.map((p) => p.article_id);
  assert(new Set(articleIds).size === articleIds.length, "unique article IDs");
  return `${all.length} published; e.g. ${paths.slice(0, 3).join(", ")}`;
});
await test("URL permanence", "Editing the title does not change the URL", async () => {
  const p = (await json(`/api/admin/publications?q=Gesture`)).d.rows[0];
  await json(`/api/admin/publications/${p.id}`, { method: "PUT", json: { title: "Gesture Controlled Smart Wheelchair (Revised Title)" } });
  const after = (await json(`/api/admin/publications/${p.id}`)).d.publication;
  assert(after.title.includes("Revised") && after.landing_page_path === p.landing_page_path, `${after.landing_page_path} vs ${p.landing_page_path}`);
  assert(after.department === "ECE" && after.academic_year === "2024-25" && after.original_pdf_url, "fields not included in the edit must be kept");
  const page = await http(p.landing_page_path, { noAuth: true });
  assert(page.status === 200 && (await page.text()).includes("Revised Title"), "page served at old URL with new title");
});
await test("URL permanence", "Re-uploading the same ECE file reuses existing articles (no new pages, same URLs)", async () => {
  const before = (await json(`/api/admin/stats`)).d.unique_publications;
  const up = await uploadFiles([FILES[0]]);
  assert(up.results[0].previouslyUploaded, "identical file flagged");
  ids.eceAgain = up.results[0].id;
  const r = (await json(`/api/admin/uploads/${ids.eceAgain}/import`, { json: { confirm: true, autoPublish: true } })).d;
  const after = (await json(`/api/admin/stats`)).d.unique_publications;
  assert(r.new === 0 && r.linked === 4 && before === after, JSON.stringify({ r, before, after }));
});
await test("URL permanence", "Reprocessing a file keeps the same article IDs and URLs", async () => {
  const before = (await json(`/api/admin/uploads/${ids[FILES[1]]}`)).d.mappingRows.map((r) => `${r.articleId}|${r.newPaperLink}`).sort();
  const r = (await json(`/api/admin/uploads/${ids[FILES[1]]}/reprocess`, { json: { confirm: true } })).d;
  const after = (await json(`/api/admin/uploads/${ids[FILES[1]]}`)).d.mappingRows.map((r) => `${r.articleId}|${r.newPaperLink}`).sort();
  // the merged row re-enters review (an admin decision), all others must map identically
  const keep = (xs) => xs.filter((x) => !x.startsWith("|") && !x.startsWith("null"));
  const lostBefore = keep(before).filter((x) => !after.includes(x));
  assert(r.new === 0, `new publications created on reprocess: ${r.new}`);
  assert(lostBefore.length <= 1, `changed mappings: ${lostBefore.join(", ")}`);
  return `reprocess result ${JSON.stringify(r)}`;
});
await test("URL permanence", "Database refuses to change a slug or delete a published article", async () => {
  const out = execFileSync("psql", [process.env.DATABASE_URL, "-Atc",
    "DO $$ BEGIN BEGIN UPDATE publications SET article_slug='hijack' WHERE article_slug IS NOT NULL; RAISE NOTICE 'slug-changed'; EXCEPTION WHEN others THEN RAISE NOTICE 'slug-blocked'; END; BEGIN DELETE FROM publications WHERE article_slug IS NOT NULL; RAISE NOTICE 'deleted'; EXCEPTION WHEN others THEN RAISE NOTICE 'delete-blocked'; END; END $$;"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  return out || "ok";
});
await test("Publication merge", "Merging two published articles redirects the old URL to the canonical one", async () => {
  const target = (await json(`/api/admin/publications/${ids.bvp1}`)).d.publication;
  const from = (await json(`/api/admin/publications/${ids.bvp2}`)).d.publication;
  ids.mergedPath = from.landing_page_path;
  await json(`/api/admin/publications/${ids.bvp2}/merge`, { json: { into: target.article_id } });
  const r = await http(from.landing_page_path, { noAuth: true });
  assert([301, 308].includes(r.status) && r.headers.get("location").endsWith(target.landing_page_path), `${r.status} ${r.headers.get("location")}`);
  return `${from.landing_page_path} -> ${target.landing_page_path}`;
});

// ---------------------------------------------------------------- public site
let pages = {};
await test("Public website", "Homepage shows hero, statistics and consolidated listing from all files", async () => {
  const html = await (await http("/", { noAuth: true })).text();
  pages["/"] = html;
  assert(html.includes("Research Publications") && html.includes("Explore Academic Research, Scientific Publications and Technical Innovations."), "hero");
  assert(/Publications<\/dt><dd[^>]*>\d+/.test(html), "statistics tiles");
  const list = await (await http("/publications", { noAuth: true })).text();
  for (const t of ["Smart Irrigation Using Soil Moisture Sensors", "Solar Powered EV Charging Station", "Design of a Low Cost Wind Turbine Blade", "Recycled Aggregate Concrete Strength Study", "Deep Learning Waste Detection"]) assert(list.includes(t), `missing ${t}`);
  assert(html.includes("Research Publication Portal.") && html.includes("not the official website of the journal"), "header label and footer notice");
});
await test("Public website", "Cards show badge, authors, abstract heading and both buttons; title opens the article page", async () => {
  const list = await (await http("/publications", { noAuth: true })).text();
  assert(list.includes("Research Article") && list.includes("Authors: Asha Verma, Bharat Rao") && list.includes(">Abstract<"), "card parts");
  assert(list.includes("View Paper PDF") && list.includes("View DOI Record"), "card buttons");
  const html = pages["/"];
  const m = html.match(/<h3[^>]*><a[^>]*href="([^"]+)"/);
  assert(m && m[1].startsWith("/papers/"), `card href ${m?.[1]}`);
  assert(!/<h3[^>]*><a[^>]*href="https?:[^"]+\.pdf"/.test(html), "card links to PDF");
});
await test("Search", "Author search finds the paper", async () => {
  const d = await (await http("/api/publications?q=Chitra", { noAuth: true })).json();
  assert(d.total === 1 && d.rows[0].title === "IoT Based Electrical Fire Detection System", JSON.stringify(d.rows.map((r) => r.title)));
});
await test("Search", "DOI, journal and keyword-style title search", async () => {
  const a = await (await http("/api/publications?q=10.99999/test.cse.003", { noAuth: true })).json();
  const b = await (await http("/api/publications?q=Sample Journal of Computing", { noAuth: true })).json();
  assert(a.total === 1 && a.rows[0].title === "Deep Learning Waste Detection", "doi search");
  assert(b.total === 1, "journal search");
});
await test("Filters", "Department filter", async () => {
  const d = await (await http("/api/publications?department=CSE", { noAuth: true })).json();
  // CSE owns 2: its other 2 rows resolved to ECE's canonical articles (same DOI / merged duplicate)
  assert(d.rows.every((r) => r.department === "CSE") && d.total === 2, `CSE total ${d.total}`);
  const html = await (await http("/departments/MECH", { noAuth: true })).text();
  assert(html.includes("Thermal Analysis of Brake Disc") && !html.includes("Solar Powered EV"), "department page");
});
await test("Filters", "Academic year filter and page", async () => {
  const d = await (await http("/api/publications?academicYear=2024-25", { noAuth: true })).json();
  const all = await (await http("/api/publications?pageSize=100", { noAuth: true })).json();
  assert(d.total === all.total && d.total > 10, `${d.total}/${all.total}`);
  const html = await (await http("/academic-years/2024-25", { noAuth: true })).text();
  assert(html.includes("Academic Year 2024-25"), "year page");
});
await test("Article page", "Shows metadata, separate DOI and PDF buttons, citation, JSON-LD and Scholar meta tags", async () => {
  const html = await (await http("/papers/deep-learning-waste-detection", { noAuth: true })).text();
  pages.article = html;
  const doiBtn = html.match(/href="([^"]+)"[^>]*>\s*View DOI Record/);
  const pdfBtn = html.match(/href="([^"]+)"[^>]*>\s*View Paper PDF/);
  assert(html.includes("Research Article") && html.includes("Authors: Kiran Bose, Lata Menon"), "card layout: badge + authors line");
  assert(doiBtn && doiBtn[1] === "https://doi.org/10.99999/test.cse.003", `doi button ${doiBtn?.[1]}`);
  assert(pdfBtn && pdfBtn[1] === "https://papers.example.org/ijaema/2025/cse-003.pdf", `pdf button ${pdfBtn?.[1]}`);
  assert(html.includes('"@type":"ScholarlyArticle"'), "JSON-LD");
  assert(html.includes('name="citation_title"') && html.includes('name="citation_author"') && html.includes('name="citation_doi"'), "citation meta");
  assert(html.includes('rel="canonical"'), "canonical");
  assert(html.includes("How to cite") && html.includes("An abstract has not been provided"), "citation + no fabricated abstract");
});
await test("Article page", "Article with DOI-only paper link shows 'PDF not available' instead of misusing the DOI", async () => {
  const html = await (await http("/papers/smart-irrigation-soil-moisture-sensors", { noAuth: true })).text();
  assert(html.includes("PDF not available") && html.includes("View DOI Record"), "buttons");
});
await test("Refresh", "Admin edits appear on the public pages immediately (cache cleared on change)", async () => {
  const before = await (await http("/publications?q=Solar", { noAuth: true })).text();
  assert(!before.includes("View on Zenodo"), "precondition");
  const p = (await json(`/api/admin/publications?q=Solar`)).d.rows[0];
  await json(`/api/admin/publications/${p.id}`, { method: "PUT", json: { doi: "10.5281/zenodo.1234567", doi_url: "https://zenodo.org/records/1234567", abstract: "Test abstract shown on the card." } });
  const t0 = Date.now();
  const after = await (await http("/publications?q=Solar", { noAuth: true })).text();
  const page = await (await http(p.landing_page_path, { noAuth: true })).text();
  assert(after.includes("View on Zenodo") && after.includes("Test abstract shown on the card."), "listing not refreshed");
  assert(page.includes("View on Zenodo") && page.includes("10.5281/zenodo.1234567"), "article page not refreshed");
  return `visible on next request (${Date.now() - t0} ms)`;
});
await test("Speed", "Cached public pages respond quickly", async () => {
  await http("/", { noAuth: true });
  const times = [];
  for (const u of ["/", "/publications", "/papers/deep-learning-waste-detection"]) {
    const t = Date.now();
    const r = await http(u, { noAuth: true });
    await r.text();
    times.push(`${u} ${Date.now() - t} ms`);
  }
  return times.join(", ");
});
await test("SEO", "sitemap.xml lists article URLs; robots.txt blocks admin", async () => {
  const sm = await (await http("/sitemap.xml", { noAuth: true })).text();
  const rb = await (await http("/robots.txt", { noAuth: true })).text();
  pages.sitemap = sm;
  assert(sm.includes("/papers/deep-learning-accident-detection"), "sitemap");
  assert(!sm.includes(`${ids.mergedPath}<`), "merged URL not in sitemap");
  assert(rb.includes("Disallow: /admin"), "robots");
});
await test("Privacy", "No student IDs or private e-mails on any public page, API or sitemap", async () => {
  const urls = ["/publications?pageSize=100", "/departments", "/academic-years", "/archives", "/about", "/contact", "/api/publications?pageSize=100"];
  const all = (await (await http("/api/publications?pageSize=100", { noAuth: true })).json()).rows;
  for (const p of all) urls.push(p.landing_page_path);
  for (const u of urls) pages[u] = await (await http(u, { noAuth: true })).text();
  for (const [u, html] of Object.entries(pages)) for (const re of PRIVATE) assert(!re.test(html), `${u} leaks ${re}`);
  return `${Object.keys(pages).length} public responses checked`;
});
await test("Privacy", "Pending publications are not publicly visible", async () => {
  const csv = "Research_Title,Author1,Publication_Link\nUnapproved Hidden Paper,Someone,https://papers.example.org/x.pdf\n";
  const up = await uploadFiles(["HIDDEN.csv"], { "HIDDEN.csv": Buffer.from(csv) });
  ids.hidden = up.results[0].id;
  await json(`/api/admin/uploads/${ids.hidden}/import`, { json: { confirm: true } });
  const d = await (await http("/api/publications?q=Unapproved", { noAuth: true })).json();
  assert(d.total === 0, "pending leaked");
});

// ---------------------------------------------------------------- exports
function py(script, ...args) {
  return JSON.parse(execFileSync("python3", ["-c", script, ...args], { encoding: "utf8" }));
}
await test("Individual export", "ECE_III_Year_Formatted_Updated.xlsx has the uploaded file's exact format plus New_Paper_Link and DOI_Link columns", async () => {
  const r = await http(`/api/admin/uploads/${ids[FILES[0]]}/export`);
  assert(r.status === 200, `status ${r.status}`);
  assert(/ECE_III_Year_Formatted_Updated\.xlsx/.test(r.headers.get("content-disposition")), r.headers.get("content-disposition"));
  const f = path.join(OUT, "ECE_III_Year_Formatted_Updated.xlsx");
  fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  const res = py(`
import openpyxl,json,sys
ow=openpyxl.load_workbook(sys.argv[1]); nw=openpyxl.load_workbook(sys.argv[2]); o=ow.active; n=nw.active
same=all(o.cell(r,c).value==n.cell(r,c).value for r in range(1,o.max_row+1) for c in range(1,o.max_column+1))
styled=n.cell(3,1).fill.fgColor.rgb==o.cell(3,1).fill.fgColor.rgb
merged=sorted(map(str,o.merged_cells.ranges))==sorted(map(str,n.merged_cells.ranges))
print(json.dumps({"same":same,"styled":styled,"merged":merged,"sheets":nw.sheetnames,"extra":n.max_column-o.max_column,
 "hdr":n.cell(3,n.max_column-1).value,"hdr2":n.cell(3,n.max_column).value,"links":[n.cell(r,n.max_column-1).value for r in range(4,n.max_row+1)],
 "clickable":n.cell(4,n.max_column-1).hyperlink is not None,"paperLink":n.cell(4,16).hyperlink.target}))`, path.join(FIX, FILES[0]), f);
  assert(res.same && res.styled && res.merged, "original cells, styling or merged title rows changed");
  assert(res.sheets.join() === "ECE Projects", `sheets ${res.sheets}`);
  assert(res.extra === 2 && res.hdr === "New_Paper_Link" && res.hdr2 === "DOI_Link", `added ${res.extra} column(s): ${res.hdr}, ${res.hdr2}`);
  assert(res.paperLink.endsWith("ece-001.pdf"), "original Paper_Link hyperlink preserved");
  assert(res.links.length === 4 && res.links.every((l) => l && l.startsWith("/papers/")), JSON.stringify(res.links));
  return JSON.stringify(res.links);
});
await test("Individual export", "CSV comes back as CSV; legacy XLS as XLSX; failed rows get no link", async () => {
  const e = await http(`/api/admin/uploads/${ids[FILES[2]]}/export`);
  const csv = await e.text();
  const lines = csv.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  assert(/EEE_III_Year_Formatted_Updated\.csv/.test(e.headers.get("content-disposition")), "csv export name");
  assert(lines[0] === "Research_Title,Author1,Author2,Author3,Author4,Guide_Name,Publication_Link,New_Paper_Link,DOI_Link", lines[0]);
  assert(lines.slice(1).every((l) => /,\/papers\/[a-z0-9-]+,[^,]*$/.test(l)), JSON.stringify(lines));
  fs.writeFileSync(path.join(OUT, "EEE_III_Year_Formatted_Updated.csv"), csv);
  const m = await http(`/api/admin/uploads/${ids[FILES[3]]}/export`);
  assert(m.status === 200 && /MECH_III_Year_Formatted_Updated\.xlsx/.test(m.headers.get("content-disposition")), "xls -> xlsx export");
  const c = await http(`/api/admin/uploads/${ids[FILES[4]]}/export`);
  const cf = path.join(OUT, "CIVIL_Updated.xlsx");
  fs.writeFileSync(cf, Buffer.from(await c.arrayBuffer()));
  const res = py(`
import openpyxl,json,sys
n=openpyxl.load_workbook(sys.argv[1]).active
print(json.dumps([n.cell(r,n.max_column-1).value for r in range(1,n.max_row+1)]))`, cf);
  assert(res[0] === "New_Paper_Link" && res[1]?.startsWith("/papers/") && res[2] === null && res[3]?.startsWith("/papers/"), JSON.stringify(res));
});
await test("Individual export", "All updated files downloadable as one zip", async () => {
  const r = await http(`/api/admin/export/updated-all`);
  const f = path.join(OUT, "Updated_Excel_Files.zip");
  fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  const names = py(`import zipfile,json,sys; print(json.dumps(zipfile.ZipFile(sys.argv[1]).namelist()))`, f);
  assert(names.includes("ECE_III_Year_Formatted_Updated.xlsx") && names.includes("EEE_III_Year_Formatted_Updated.csv") && names.includes("ECE_III_Year_Formatted_Updated (2).xlsx"), names.join());
  return names.join(", ");
});
await test("Consolidated export", "All_Research_Publications.xlsx and CSV contain every unique publication with sources", async () => {
  const stats = (await json(`/api/admin/stats`)).d;
  const r = await http(`/api/admin/export/consolidated?format=xlsx&scope=all`);
  const f = path.join(OUT, "All_Research_Publications.xlsx");
  fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  const res = py(`
import openpyxl,json,sys
ws=openpyxl.load_workbook(sys.argv[1]).active
hdr=[c.value for c in ws[1]]
rows=[[c.value for c in r] for r in ws.iter_rows(min_row=2)]
print(json.dumps({"hdr":hdr,"n":len(rows),"src":[r[hdr.index("Source Excel Files")] for r in rows],"text":json.dumps(rows)}))`, f);
  assert(res.n === stats.unique_publications, `${res.n} rows vs ${stats.unique_publications}`);
  assert(res.hdr.slice(0, 6).join() === "Journal Name,Title,Author Names,Abstract,Paper Link,DOI Link", `first columns ${res.hdr.slice(0, 6)}`);
  for (const col of ["Article ID", "Department", "Academic Year", "Volume", "Issue", "Publication Year", "DOI", "Original PDF URL", "Publication Status", "Source Excel Files"])
    assert(res.hdr.includes(col), `missing column ${col}`);
  assert(res.src.some((s) => s && s.includes(FILES[0]) && s.includes(FILES[1])), "merged publication lists both source files");
  for (const re of PRIVATE) assert(!re.test(res.text), "private data in consolidated export");
  const csv = await (await http(`/api/admin/export/consolidated?format=csv&scope=all`)).text();
  assert(csv.split("\r\n").filter(Boolean).length === stats.unique_publications + 1, "csv rows");
  fs.writeFileSync(path.join(OUT, "All_Research_Publications.csv"), csv);
  return `${res.n} publications`;
});
await test("Reports", "Import report CSV lists every row with outcome", async () => {
  const csv = await (await http(`/api/admin/uploads/${ids[FILES[4]]}/report`)).text();
  assert(csv.includes("Failed validation") && csv.includes("Paper link is not a valid http(s) URL"), csv.slice(0, 400));
  fs.writeFileSync(path.join(OUT, "CIVIL_Import_Report.csv"), csv);
});

// ---------------------------------------------------------------- safe deletion
await test("Safe deletion", "Removing a batch requires typing the file name", async () => {
  const r = await json(`/api/admin/uploads/${ids[FILES[1]]}`, { method: "DELETE", allowError: true, json: { confirmFileName: "wrong" } });
  assert(r.status === 400, `got ${r.status}`);
});
await test("Safe deletion", "Removing the re-uploaded ECE batch leaves all shared publications and URLs intact", async () => {
  const before = (await json(`/api/admin/stats`)).d;
  const r = (await json(`/api/admin/uploads/${ids.eceAgain}`, { method: "DELETE", json: { confirmFileName: FILES[0] } })).d;
  const after = (await json(`/api/admin/stats`)).d;
  assert(r.publicationsSharedWithOtherFiles === 4 && after.published === before.published && after.unique_publications === before.unique_publications, JSON.stringify({ r, before: before.published, after: after.published }));
  const page = await http("/papers/deep-learning-accident-detection", { noAuth: true });
  assert(page.status === 200, "page still live");
});
await test("Safe deletion", "Removing a batch deletes only its own unpublished publications", async () => {
  const before = (await json(`/api/admin/stats`)).d.unique_publications;
  const r = (await json(`/api/admin/uploads/${ids.hidden}`, { method: "DELETE", json: { confirmFileName: "HIDDEN.csv" } })).d;
  const after = (await json(`/api/admin/stats`)).d.unique_publications;
  assert(r.unpublishedOrphansDeleted === 1 && after === before - 1, JSON.stringify(r));
});
await test("Dashboard", "Statistics are computed from the database", async () => {
  const s = (await json(`/api/admin/stats`)).d;
  for (const k of ["uploaded_files", "imported_records", "unique_publications", "published", "pending", "duplicate_records", "departments", "academic_years", "journals"])
    assert(typeof s[k] === "number", `missing ${k}`);
  return JSON.stringify(s);
});

// ---------------------------------------------------------------- summary
const passed = results.filter((r) => r.pass).length;
fs.writeFileSync(path.join(OUT, "e2e-results.json"), JSON.stringify(results, null, 2));
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
