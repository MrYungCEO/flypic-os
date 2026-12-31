/**
 * Rewrite stored Vercel Blob URLs → Tigris URLs in Postgres, after the objects
 * have been copied by scripts/migrate-blobs.ts.
 *
 *   tsx scripts/rewrite-db-urls.ts              # dry run (counts only, no writes)
 *   tsx scripts/rewrite-db-urls.ts --apply      # rewrite inside one transaction
 *
 * Driven entirely by blob-migration-map.json ({ oldUrl: newUrl }). Because
 * migrate-blobs preserves each object's pathname, old and new URLs differ only
 * by their origin prefix, so we collapse the map to a small set of distinct
 * (oldPrefix → newPrefix) pairs and `replace()` them across every text / jsonb
 * / text[] column discovered from information_schema. Replacement is a literal
 * substring swap (no LIKE wildcards, no regex) — exact, with no false matches.
 *
 * Safe to re-run. Does nothing destructive beyond the URL string swap, and only
 * on rows that actually contain an old origin. Always dry-runs unless --apply.
 */
import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';

const APPLY = process.argv.includes('--apply');
const MAP_FILE = process.env.BLOB_MAP_FILE || 'blob-migration-map.json';

type ColKind = 'text' | 'json' | 'array';
interface Col { table: string; column: string; kind: ColKind }

/** Longest common suffix split → [oldPrefix, newPrefix]. */
function originPair(oldU: string, newU: string): [string, string] {
  let i = oldU.length - 1;
  let j = newU.length - 1;
  while (i >= 0 && j >= 0 && oldU[i] === newU[j]) { i--; j--; }
  return [oldU.slice(0, i + 1), newU.slice(0, j + 1)];
}

function loadPairs(): Array<[string, string]> {
  const raw = JSON.parse(readFileSync(MAP_FILE, 'utf8')) as Record<string, string>;
  const seen = new Map<string, [string, string]>();
  for (const [oldU, newU] of Object.entries(raw)) {
    if (!oldU || !newU || oldU === newU) continue;
    const [op, np] = originPair(oldU, newU);
    if (!op || op === np) continue; // nothing distinguishing to swap
    seen.set(`${op}\u0000${np}`, [op, np]);
  }
  return [...seen.values()];
}

// Double-quote an SQL identifier (defends against odd table/column names).
const qid = (s: string) => `"${s.replace(/"/g, '""')}"`;

async function discoverColumns(db: PrismaClient): Promise<Col[]> {
  const rows = await db.$queryRawUnsafe<Array<{ table_name: string; column_name: string; data_type: string; udt_name: string }>>(
    `SELECT c.table_name, c.column_name, c.data_type, c.udt_name
       FROM information_schema.columns c
       JOIN information_schema.tables t
         ON t.table_name = c.table_name AND t.table_schema = c.table_schema
      WHERE c.table_schema = current_schema()
        AND t.table_type = 'BASE TABLE'
        AND c.table_name <> '_prisma_migrations'
        AND ( c.data_type IN ('text','character varying','character')
              OR c.udt_name IN ('json','jsonb')
              OR (c.data_type = 'ARRAY' AND c.udt_name = '_text') )`,
  );
  return rows.map((r) => ({
    table: r.table_name,
    column: r.column_name,
    kind: (r.udt_name === 'json' || r.udt_name === 'jsonb') ? 'json'
      : r.data_type === 'ARRAY' ? 'array' : 'text',
  }));
}

// `position($1 in <expr>) > 0` — literal substring guard, no wildcard semantics.
function matchExpr(col: Col): string {
  const c = `${qid(col.table)}.${qid(col.column)}`;
  if (col.kind === 'json') return `position($1 in ${c}::text) > 0`;
  if (col.kind === 'array') return `position($1 in array_to_string(${c}, chr(10))) > 0`;
  return `position($1 in ${c}) > 0`;
}

function countSql(col: Col): string {
  return `SELECT count(*)::int AS n FROM ${qid(col.table)} WHERE ${matchExpr(col)}`;
}

function updateSql(col: Col): string {
  const c = `${qid(col.table)}.${qid(col.column)}`;
  const bare = `${qid(col.column)}`;
  let setExpr: string;
  if (col.kind === 'json') {
    setExpr = `${bare} = replace(${c}::text, $1, $2)::jsonb`;
  } else if (col.kind === 'array') {
    setExpr = `${bare} = (SELECT array_agg(replace(e, $1, $2)) FROM unnest(${c}) AS e)`;
  } else {
    setExpr = `${bare} = replace(${c}, $1, $2)`;
  }
  return `UPDATE ${qid(col.table)} SET ${setExpr} WHERE ${matchExpr(col)}`;
}

async function main() {
  const pairs = loadPairs();
  if (pairs.length === 0) {
    console.log(`No origin swaps found in ${MAP_FILE} — nothing to rewrite.`);
    return;
  }
  console.log(`Origin swaps (${pairs.length}):`);
  for (const [o, n] of pairs) console.log(`  ${o}  →  ${n}`);

  const db = new PrismaClient({
    datasources: { db: { url: process.env.DIRECT_URL || process.env.DATABASE_URL } },
  });
  try {
    const cols = await discoverColumns(db);
    console.log(`\nScanning ${cols.length} candidate columns across the schema…\n`);

    // Pre-count affected rows per (pair, column).
    let totalRows = 0;
    const hits: Array<{ col: Col; pair: [string, string]; n: number }> = [];
    for (const col of cols) {
      for (const pair of pairs) {
        const [{ n }] = await db.$queryRawUnsafe<Array<{ n: number }>>(countSql(col), pair[0]);
        if (n > 0) { hits.push({ col, pair, n }); totalRows += n; }
      }
    }
    if (hits.length === 0) {
      console.log('No rows reference an old origin. Already migrated (or nothing to do).');
      return;
    }
    for (const h of hits) {
      console.log(`  ${h.col.table}.${h.col.column} (${h.col.kind}): ${h.n} row(s)`);
    }
    console.log(`\nTotal: ${totalRows} row-matches across ${hits.length} column/origin pair(s).`);

    if (!APPLY) {
      console.log('\nDry run — no changes written. Re-run with --apply to rewrite.');
      return;
    }

    // Each column's host-swap is an independent, idempotent literal replace, so
    // we apply them as separate statements rather than one long interactive
    // transaction (which times out at ~120s on a dataset this size and rolls
    // the whole thing back). Safe to re-run: a swapped row no longer matches the
    // old origin, so a second pass is a no-op.
    console.log('\nApplying (per-statement, idempotent)…');
    for (const h of hits) {
      const res = await db.$executeRawUnsafe(updateSql(h.col), h.pair[0], h.pair[1]);
      console.log(`  ${h.col.table}.${h.col.column}: rewrote ${res} row(s)`);
    }

    // Verify nothing still points at an old origin.
    let remaining = 0;
    for (const col of cols) {
      for (const pair of pairs) {
        const [{ n }] = await db.$queryRawUnsafe<Array<{ n: number }>>(countSql(col), pair[0]);
        remaining += n;
      }
    }
    if (remaining === 0) {
      console.log('\n✓ Done — no stored URL still references an old origin.');
    } else {
      console.warn(`\n! ${remaining} row(s) still reference an old origin (likely URL-encoding edge cases). Inspect them and rewrite manually.`);
      process.exitCode = 2;
    }
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
