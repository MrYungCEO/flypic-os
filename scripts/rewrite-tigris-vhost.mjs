/**
 * Fix Tigris public URL form in the DB: path-style (private S3 API host) ->
 * virtual-host (public). Tigris serves public objects at
 *   https://<bucket>.fly.storage.tigris.dev/<key>
 * NOT at the path-style S3 endpoint
 *   https://fly.storage.tigris.dev/<bucket>/<key>   (403 for anonymous)
 *
 *   node scripts/rewrite-tigris-vhost.mjs            # dry run
 *   node scripts/rewrite-tigris-vhost.mjs --apply    # apply
 *
 * One regexp_replace per column, idempotent (a swapped row no longer matches).
 */
import { PrismaClient } from '@prisma/client';

const APPLY = process.argv.includes('--apply');
const BUCKET = process.env.TIGRIS_BUCKET || 'flypic-media';
// path-style -> virtual-host
const PG_RE = `https://fly\\.storage\\.tigris\\.dev/${BUCKET}/`;
const NEW = `https://${BUCKET}.fly.storage.tigris.dev/`;
const LIKE = `%fly.storage.tigris.dev/${BUCKET}/%`;

const db = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL || process.env.DATABASE_URL } } });
const qid = (s) => `"${s.replace(/"/g, '""')}"`;
const kind = (r) => (r.udt_name === 'json' || r.udt_name === 'jsonb') ? 'json' : r.data_type === 'ARRAY' ? 'array' : 'text';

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
const expr = (r) => kind(r) === 'array' ? `array_to_string(${qid(r.table_name)}.${qid(r.column_name)}, chr(10))` : `${qid(r.table_name)}.${qid(r.column_name)}::text`;
const countSql = (r) => `SELECT count(*)::int n FROM ${qid(r.table_name)} WHERE ${expr(r)} LIKE $1`;
function updateSql(r) {
  const col = qid(r.column_name), c = `${qid(r.table_name)}.${qid(r.column_name)}`, k = kind(r);
  const set = k === 'json' ? `${col} = regexp_replace(${c}::text, $1, $2, 'g')::jsonb`
    : k === 'array' ? `${col} = (SELECT array_agg(regexp_replace(e, $1, $2, 'g')) FROM unnest(${c}) e)`
    : `${col} = regexp_replace(${c}, $1, $2, 'g')`;
  return `UPDATE ${qid(r.table_name)} SET ${set} WHERE ${expr(r)} LIKE $3`;
}

const main = async () => {
  const cols = await columns();
  let total = 0; const hits = [];
  for (const r of cols) { const [{ n }] = await db.$queryRawUnsafe(countSql(r), LIKE); if (n > 0) { hits.push(r); total += n; console.log(`  ${r.table_name}.${r.column_name} (${kind(r)}): ${n}`); } }
  console.log(`\nTotal rows path-style: ${total} across ${hits.length} columns.`);
  if (!APPLY) { console.log('Dry run — use --apply.'); await db.$disconnect(); return; }
  console.log('\nApplying vhost swap…');
  for (const r of hits) { const res = await db.$executeRawUnsafe(updateSql(r), PG_RE, NEW, LIKE); console.log(`  ${r.table_name}.${r.column_name}: ${res}`); }
  let remaining = 0; for (const r of cols) { const [{ n }] = await db.$queryRawUnsafe(countSql(r), LIKE); remaining += n; }
  console.log(remaining === 0 ? '\n✓ Done — no path-style Tigris URL remains.' : `\n! ${remaining} rows still path-style.`);
  if (remaining) process.exitCode = 2;
  await db.$disconnect();
};
main().catch((e) => { console.error(e); process.exit(1); });
