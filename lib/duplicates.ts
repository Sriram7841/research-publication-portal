// Duplicate review: list candidates and apply administrator decisions.
import { audit, q, q1, tx } from "./db";
import { createPublication, fillMissing, publishPublication } from "./publications";
import { refreshBatchCounts } from "./importer";
import type { MappedRecord } from "./mapping";

export async function listCandidates(status: "open" | "resolved" | "all" = "open") {
  const filter =
    status === "open" ? "dc.status IN ('pending','review_later')" : status === "resolved" ? "dc.status NOT IN ('pending','review_later')" : "TRUE";
  return q(
    `SELECT dc.id, dc.status, dc.score, dc.reasons, dc.created_at, dc.resolved_at,
       sr.id AS source_record_id, sr.sheet_name, sr.row_number, sr.mapped_data AS incoming, sr.match_type,
       ub.id AS batch_id, ub.original_file_name AS incoming_file,
       p.id AS existing_id, p.article_id AS existing_article_id, p.title AS existing_title, p.authors AS existing_authors,
       p.department AS existing_department, p.academic_year AS existing_academic_year, p.doi AS existing_doi,
       p.doi_url AS existing_doi_url, p.original_pdf_url AS existing_pdf, p.publication_status AS existing_status,
       p.landing_page_path AS existing_path,
       (SELECT coalesce(json_agg(DISTINCT jsonb_build_object('file', b2.original_file_name, 'sheet', s2.sheet_name, 'row', s2.row_number)), '[]')
          FROM source_records s2 JOIN upload_batches b2 ON b2.id=s2.upload_batch_id WHERE s2.publication_id=p.id) AS existing_sources
     FROM duplicate_candidates dc
     JOIN source_records sr ON sr.id = dc.source_record_id
     JOIN upload_batches ub ON ub.id = sr.upload_batch_id
     JOIN publications p ON p.id = dc.existing_publication_id
     WHERE ${filter}
     ORDER BY dc.status = 'review_later', dc.created_at DESC, dc.score DESC
     LIMIT 500`
  );
}

export type DuplicateAction = "merge" | "keep_separate" | "ignore" | "review_later";

export async function resolveCandidate(candidateId: string, action: DuplicateAction, adminId: number, opts: { publish?: boolean } = {}) {
  return tx(async (c) => {
    const cand = await q1(
      `SELECT dc.*, sr.mapped_data, sr.upload_batch_id, sr.match_type
       FROM duplicate_candidates dc JOIN source_records sr ON sr.id = dc.source_record_id
       WHERE dc.id=$1 FOR UPDATE OF dc, sr`,
      [candidateId],
      c
    );
    if (!cand) throw new Error("Duplicate candidate not found");
    if (!["pending", "review_later"].includes(cand.status)) throw new Error("This duplicate has already been resolved");
    const rec = cand.mapped_data as MappedRecord;
    let result: Record<string, unknown> = { action };

    if (action === "review_later") {
      await c.query("UPDATE duplicate_candidates SET status='review_later' WHERE id=$1", [candidateId]);
    } else if (action === "merge") {
      const target = await q1("SELECT id, publication_status, merged_into_id FROM publications WHERE id=$1", [cand.existing_publication_id], c);
      const targetId = target.publication_status === "merged" && target.merged_into_id ? target.merged_into_id : target.id;
      await c.query("UPDATE source_records SET publication_id=$2, match_type='merged' WHERE id=$1", [cand.source_record_id, targetId]);
      await fillMissing(c, targetId, rec);
      await closeOthers(c, cand.source_record_id, candidateId, "merged", adminId);
      result.publicationId = targetId;
    } else if (action === "keep_separate") {
      // Guard: an identical DOI cannot exist twice
      if (rec.doi) {
        const clash = await q1("SELECT article_id FROM publications WHERE lower(doi)=lower($1) AND publication_status<>'merged'", [rec.doi], c);
        if (clash) throw new Error(`DOI ${rec.doi} already belongs to ${clash.article_id}; merge instead`);
      }
      const created = await createPublication(c, rec, "pending");
      if (opts.publish) await publishPublication(c, created.id);
      await c.query("UPDATE source_records SET publication_id=$2, match_type='kept_separate' WHERE id=$1", [cand.source_record_id, created.id]);
      await closeOthers(c, cand.source_record_id, candidateId, "kept_separate", adminId);
      result = { ...result, publicationId: created.id, articleId: created.articleId };
    } else if (action === "ignore") {
      await c.query("UPDATE source_records SET publication_id=NULL, match_type='ignored' WHERE id=$1", [cand.source_record_id]);
      await closeOthers(c, cand.source_record_id, candidateId, "ignored", adminId);
    } else {
      throw new Error("Unknown action");
    }
    await refreshBatchCounts(c, cand.upload_batch_id);
    await audit(adminId, `duplicate_${action}`, "duplicate_candidate", candidateId, result, c);
    return result;
  });
}

async function closeOthers(c: any, sourceRecordId: string, candidateId: string, status: string, adminId: number) {
  await c.query("UPDATE duplicate_candidates SET status=$2, resolved_by=$3, resolved_at=now() WHERE id=$1", [candidateId, status, adminId]);
  await c.query(
    `UPDATE duplicate_candidates SET status='superseded', resolved_by=$3, resolved_at=now()
     WHERE source_record_id=$1 AND id<>$2 AND status IN ('pending','review_later')`,
    [sourceRecordId, candidateId, adminId]
  );
}
