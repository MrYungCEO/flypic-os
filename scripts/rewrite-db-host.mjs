/**
 * Fast DB URL host-swap: Vercel Blob host -> Tigris public base, in Postgres.
 *
 *   node scripts/rewrite-db-host.mjs            # dry run (counts)
 *   node scripts/rewrite-db-host.mjs --apply    # apply (one regexp_replace per column)
 *
 * Why host-swap (not per-object): migrate-blobs stored each object at key =
 * blob.pathname, and Tigris percent-DECODES the request path to find the key,
 * so swapping only the origin (keeping Vercel's exact encoded path) resolves
 * correctly for every object — including names with spaces/emoji/! where the
 * encodings differ. One regexp_replace per column is O(columns), not
 * O(objects x columns), so it finishes in seconds instead of timing out.
 *
 * Matches ANY *.public.blob.vercel-storage.com store subdomain. Idempotent.
 */
import { PrismaClient } from '@prisma/client';

const APPLY = process.argv.includes('--apply');
const NEW_BASE = process.env.S3_PUBLIC_BASE_URL || 'https://fly.storage.tigris.dev/flypic-media';
// Postgres regex (escape dots). Matches scheme+host of any Vercel blob store.
const PG_RE = 'https://[a-z0-9]+\\.public\\.blob\\.vercel-storage\\.com';
const LIKE = '%public.blob.vercel-storage.com%';

const db = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL || process.env.DATABASE_URL } } });
const qid = (s) => `"${s.replace(/"/g, '""')}"`;

async function columns() {
  return db.$queryRawUnsafe(
    `SELECT c.table_name, c.column_name, c.data_type, c.udt_name
       FROM information_schema.columns c
       JOIN information_schema.tables t ON t.table_name=c.table_name AND t.table_schema=c.table_schema
      WHERE c.table_schema=current_schema() AND t.table_type='BASE TABLE'
        AND c.table_name <> '_prisma_migrations'
        AND ( c.data_type IN ('text','character varying','character')
              OR c.udt_name IN ('json','jsonb')
              OR (c.data_type='ARRAY' AND c.udt_name='_text') )`);
}
const kind = (r) => (r.udt_name === 'json' || r.udt_name === 'jsonb') ? 'json'
  : r.data_type === 'ARRAY' ? 'array' : 'text';

function countSql(r) {
  const c = `${qid(r.table_name)}.${qid(r.column_name)}`;
  const expr = kind(r) === 'array' ? `array_to_string(${c}, chr(10))` : `${c}::text`;
  return `SELECT count(*)::int n FROM ${qid(r.table_name)} WHERE ${expr} LIKE $1`;
}
function updateSql(r) {
  const col = qid(r.column_name), c = `${qid(r.table_name)}.${qid(r.column_name)}`;
  const k = kind(r);
  let set;
  if (k === 'json') set = `${col} = regexp_replace(${c}::text, $1, $2, 'g')::jsonb`;
  else if (k === 'array') set = `${col} = (SELECT array_agg(regexp_replace(e, $1, $2, 'g')) FROM unnest(${c}) e)`;
  else set = `${col} = regexp_replace(${c}, $1, $2, 'g')`;
  const expr = k === 'array' ? `array_to_string(${c}, chr(10))` : `${c}::text`;
  return `UPDATE ${qid(r.table_name)} SET ${set} WHERE ${expr} LIKE $3`;
}

const main = async () => {
  const cols = await columns();
  let total = 0; const hits = [];
  for (const r of cols) {
    const [{ n }] = await db.$queryRawUnsafe(countSql(r), LIKE);
    if (n > 0) { hits.push(r); total += n; console.log(`  ${r.table_name}.${r.column_name} (${kind(r)}): ${n}`); }
  }
  console.log(`\nTotal rows with old host: ${total} across ${hits.length} columns.`);
  if (!APPLY) { console.log('Dry run — use --apply.'); await db.$disconnect(); return; }
  console.log('\nApplying host-swap…');
  for (const r of hits) {
    const res = await db.$executeRawUnsafe(updateSql(r), PG_RE, NEW_BASE, LIKE);
    console.log(`  ${r.table_name}.${r.column_name}: ${res}`);
  }
  let remaining = 0;
  for (const r of cols) { const [{ n }] = await db.$queryRawUnsafe(countSql(r), LIKE); remaining += n; }
  console.log(remaining === 0 ? '\n✓ Done — no old Vercel host remains.' : `\n! ${remaining} rows still have the old host.`);
  if (remaining) process.exitCode = 2;
  await db.$disconnect();
};
main().catch((e) => { console.error(e); process.exit(1); });
