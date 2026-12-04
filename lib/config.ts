// Central runtime configuration (server-side). Never put secrets in NEXT_PUBLIC_ vars.
function env(name: string, fallback = "") {
  const v = process.env[name];
  return v === undefined || v === "" ? fallback : v;
}

export const config = {
  siteUrl: env("SITE_URL").replace(/\/+$/, ""),
  siteName: env("SITE_NAME", "Research Publications Portal"),
  journalName: env("JOURNAL_NAME", "THE INTERNATIONAL JOURNAL OF ANALYTICAL AND EXPERIMENTAL MODAL ANALYSIS"),
  journalShortName: env("JOURNAL_SHORT_NAME", "IJAEMA"),
  journalIssn: env("JOURNAL_ISSN", "0886-9367"),
  logoPath: env("LOGO_PATH", "/logo.png"),
  institutionName: env("INSTITUTION_NAME"),
  contactEmail: env("CONTACT_EMAIL"),
  articleIdPrefix: env("ARTICLE_ID_PREFIX", "RP").replace(/[^A-Za-z0-9]/g, "") || "RP",
  pythonBin: env("PYTHON_BIN", "python3"),
  maxUploadBytes: Number(env("MAX_UPLOAD_MB", "20")) * 1024 * 1024,
  sessionHours: Number(env("SESSION_HOURS", "8")),
};

/** Absolute URL when SITE_URL is configured, otherwise the relative path (pre-deployment). */
export function absoluteUrl(path: string | null | undefined) {
  if (!path) return null;
  return config.siteUrl ? `${config.siteUrl}${path}` : path;
}
