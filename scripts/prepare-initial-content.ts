import { readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Pool } from "pg";
import {
  ContentPreparationError, planContentPreparation, prepareFandomImport, validateContentPreparation, type PublishedPreparationCatalog,
} from "../src/modules/fandoms/content-preparation";
import { ContentImportError } from "../src/modules/fandoms/content-import";
import { databaseUrl, runtimeRole } from "../src/modules/platform/auth/config";

const sections = ["taxonomy", "resources", "fandoms", "creators", "archive", "packs"] as const;
const folder = "docs/content/initial";

async function readPublished(): Promise<PublishedPreparationCatalog> {
  const connectionString = databaseUrl(process.env.DATABASE_URL, runtimeRole);
  const url = new URL(connectionString);
  if (!["127.0.0.1", "localhost"].includes(url.hostname) || url.search || url.hash) {
    throw new Error("Published comparison requires an explicit local runtime database URL.");
  }
  const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 3000, statement_timeout: 5000 });
  try {
    const client = await pool.connect();
    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const resources = await client.query<PublishedPreparationCatalog["resources"][number]>(
        "SELECT slug, canonical_url AS url FROM public.directory_resource ORDER BY slug LIMIT 10001",
      );
      const fandoms = await client.query<{ slug: string }>("SELECT slug FROM public.fandom_catalog ORDER BY slug LIMIT 10001");
      const creators = await client.query<{ slug: string }>("SELECT slug FROM public.creator_catalog ORDER BY slug LIMIT 10001");
      const archive = await client.query<{ slug: string }>("SELECT slug FROM public.archive_catalog ORDER BY slug LIMIT 10001");
      const packs = await client.query<{ slug: string }>("SELECT slug FROM public.starter_pack_catalog ORDER BY slug LIMIT 10001");
      if ([resources, fandoms, creators, archive, packs].some((result) => result.rows.length > 10000)) {
        throw new Error("The published catalog exceeds the bounded comparison size.");
      }
      return { resources: resources.rows, fandoms: fandoms.rows, creators: creators.rows, archive: archive.rows, packs: packs.rows };
    } finally {
      await client.query("ROLLBACK").finally(() => client.release());
    }
  } finally {
    await pool.end();
  }
}

async function main() {
  const [mode, first, second, ...extra] = process.argv.slice(2);
  const validate = mode === "validate" && !first;
  const plan = mode === "plan" && (!first || first === "local") && !second;
  const emit = mode === "emit-fandom" && first && second && !extra.length;
  if (!validate && !plan && !emit) throw new Error("Usage: content:prepare -- validate | plan [local] | emit-fandom <slug> <file>");
  const files = await Promise.all(sections.map(async (name) => {
    const file = join(folder, name + ".json");
    if ((await stat(file)).size > 256 * 1024) throw new Error("Draft section exceeds 256 KiB: " + name);
    return [name, JSON.parse(await readFile(file, "utf8")) as unknown] as const;
  }));
  const batch = validateContentPreparation(Object.fromEntries(files));
  if (emit) {
    await writeFile(second, JSON.stringify(prepareFandomImport(batch, first), null, 2) + "\n", { flag: "wx" });
    console.log("Prepared a draft-only fandom importer file.");
    return;
  }
  const report = planContentPreparation(batch, plan && first === "local" ? await readPublished() : undefined);
  if (validate) {
    for (const row of batch.fandoms) {
      if (row.mode === "draft" && row.evidence.status === "verified") prepareFandomImport(batch, row.slug);
    }
    console.log(JSON.stringify({ counts: report.counts, packs: report.packs.length }, null, 2));
  } else console.log(JSON.stringify(report, null, 2));
}

void main().catch((error: unknown) => {
  const publicError = error instanceof ContentPreparationError || error instanceof ContentImportError ||
    (error instanceof Error && /^(Usage:|Draft section |The published catalog |Published comparison )/.test(error.message));
  console.error(publicError ? (error as Error).message : "Content preparation failed. Check draft files, references, output path and local database configuration.");
  process.exitCode = 1;
});
