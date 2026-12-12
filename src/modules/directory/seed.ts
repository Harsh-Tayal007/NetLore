import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { directoryUrl } from "./input";
import { SeedError, type DirectorySeed } from "./seed-input";

export async function publishDirectorySeed(pool: Pool, ownerHandle: string, seed: DirectorySeed) {
  const client = await pool.connect();
  let broken = false;
  try {
    await client.query("BEGIN");
    const { rows: [identity] } = await client.query<{ allowed: boolean }>(`
      SELECT current_user = 'netlore_migrator' AND host(inet_server_addr()) = '127.0.0.1' AS allowed`);
    if (!identity?.allowed) throw new SeedError("Seed publication requires the loopback migration role.");
    await client.query("SELECT pg_advisory_xact_lock(1432678297, 243908)");
    const { rows: [owner] } = await client.query<{ id: string }>(`
      SELECT u.id FROM public.app_user u JOIN public.role_assignment a ON a.user_id = u.id
      WHERE lower(u.handle) = lower($1) AND a.role = 'owner' FOR KEY SHARE OF a`, [ownerHandle]);
    if (!owner) throw new SeedError("The specified profile must already have the owner role.");

    const categories = new Map<string, string>();
    for (const row of seed.categories) {
      const parent = row.parent ? categories.get(row.parent)! : null;
      const { rows: [stored] } = await client.query<{ id: string; name: string; parent_id: string | null }>(`
        SELECT id, name, parent_id FROM public.category WHERE slug = $1 FOR UPDATE`, [row.slug]);
      if (stored) {
        if (stored.name !== row.name || stored.parent_id !== parent) throw new SeedError(`Category ${row.slug} already exists with different data.`);
        categories.set(row.slug, stored.id);
      } else {
        const id = randomUUID();
        await client.query("INSERT INTO public.category(id, parent_id, slug, name) VALUES ($1, $2, $3, $4)", [id, parent, row.slug, row.name]);
        categories.set(row.slug, id);
      }
    }

    const resources = new Map<string, string>();
    const created = new Set<string>();
    for (const row of seed.resources) {
      const snapshot = JSON.stringify({ schemaVersion: 1, ...row });
      const { rows: [stored] } = await client.query<{ id: string; exact: boolean | null }>(`
        SELECT r.id, (r.state = 'published' AND r.current_revision_no = 1 AND r.canonical_url = $2
          AND r.title = $3 AND r.description = $4 AND v.editorial_snapshot = $5::jsonb
          AND EXISTS (SELECT 1 FROM public.audit_event a WHERE a.action = 'resource.seed' AND a.target_id = r.slug)) AS exact
        FROM public.resource r LEFT JOIN public.resource_revision v ON v.resource_id = r.id AND v.revision_no = 1
        WHERE r.slug = $1 FOR UPDATE OF r`, [row.slug, row.canonicalUrl, row.title, row.description, snapshot]);
      if (stored) {
        if (!stored.exact) throw new SeedError(`Resource ${row.slug} already exists. Seed publication only creates new entries.`);
        resources.set(row.slug, stored.id);
        continue;
      }

      const id = randomUUID();
      await client.query(`INSERT INTO public.resource(id, slug, canonical_url, host, state, current_revision_no, title, description, created_by)
        VALUES ($1, $2, $3, $4, 'published', 1, $5, $6, $7)`,
      [id, row.slug, row.canonicalUrl, directoryUrl(row.canonicalUrl)!.host, row.title, row.description, owner.id]);
      await client.query(`INSERT INTO public.resource_revision(resource_id, revision_no, author_id, editorial_snapshot, summary, published_at)
        VALUES ($1, 1, $2, $3::jsonb, 'Initial local editorial seed', now())`, [id, owner.id, snapshot]);
      resources.set(row.slug, id);
      created.add(row.slug);
    }

    const request = randomUUID();
    for (const row of seed.resources) {
      if (!created.has(row.slug)) continue;
      const id = resources.get(row.slug)!;
      for (const slug of row.categories) await client.query(
        "INSERT INTO public.resource_category(resource_id, category_id) VALUES ($1, $2)", [id, categories.get(slug)]);
      for (const claim of row.claims) await client.query(`INSERT INTO public.resource_claim
        (resource_id, revision_no, claim_type, value, evidence_url, observed_at, verification_state) VALUES ($1, 1, $2, $3, $4, $5, $6)`,
      [id, claim.type, claim.value, claim.evidenceUrl, claim.observedAt, claim.status]);
      for (const alternative of row.alternatives) await client.query(`INSERT INTO public.resource_alternative
        (resource_id, revision_no, alternative_id, reason) VALUES ($1, 1, $2, $3)`, [id, resources.get(alternative.slug), alternative.reason]);
      await client.query(`INSERT INTO public.audit_event(actor_id, action, target_type, target_id, value, request_id, reason_code)
        VALUES ($1, 'resource.seed', 'resource', $2, 'local_seed', $3, 'local_operator')`, [owner.id, row.slug, request]);
    }
    await client.query("COMMIT");
    return { published: created.size, existing: seed.resources.length - created.size };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => { broken = true; });
    throw error;
  } finally {
    client.release(broken);
  }
}
