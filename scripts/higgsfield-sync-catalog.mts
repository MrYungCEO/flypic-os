/**
 * Diff the Higgsfield catalog against the public OpenAPI spec.
 *
 *   npx tsx scripts/higgsfield-sync-catalog.mts          # report + stubs
 *   npx tsx scripts/higgsfield-sync-catalog.mts --json   # raw endpoint list
 *
 * Fetches https://docs.higgsfield.ai/docs/openapi.json (no key needed) and
 * prints: endpoints that are published but missing from
 * src/lib/higgsfield-catalog.ts (with a ready-to-paste stub), catalog entries
 * that are no longer published, and body-field drift for the ones in both.
 * It never edits files and is never run at request time — review the stub,
 * write the model's `buildInput`, and commit.
 *
 * The public spec only lists some models. The full console lineup (DoP,
 * Seedance, Wan, ...) is not enumerable without an account.
 */
import { HIGGSFIELD_MODELS } from '../src/lib/higgsfield-catalog';

const SPEC_URL = process.env.HIGGSFIELD_OPENAPI_URL || 'https://docs.higgsfield.ai/docs/openapi.json';

type Schema = Record<string, any>;

function deref(spec: Schema, node: Schema | undefined): Schema {
  let cur = node || {};
  while (cur.$ref) {
    cur = String(cur.$ref).replace(/^#\//, '').split('/').reduce((acc: any, k) => acc?.[k], spec) || {};
  }
  return cur;
}

function describe(field: Schema): string {
  const parts: string[] = [];
  if (field.enum) parts.push(field.enum.map((v: unknown) => JSON.stringify(v)).join('|'));
  else if (field.type) parts.push(field.type);
  if (field.minimum != null || field.maximum != null) parts.push(`${field.minimum ?? ''}..${field.maximum ?? ''}`);
  if (field.default !== undefined) parts.push(`default ${JSON.stringify(field.default)}`);
  return parts.join(', ');
}

async function main() {
  const res = await fetch(SPEC_URL, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Could not fetch ${SPEC_URL}: ${res.status}`);
  const spec: Schema = await res.json();

  const published = Object.entries<Schema>(spec.paths || {})
    .filter(([path, ops]) => ops.post?.requestBody && !path.startsWith('/requests/'))
    .map(([path, ops]) => {
      const body = deref(spec, ops.post.requestBody.content?.['application/json']?.schema);
      const fields = Object.fromEntries(
        Object.entries<Schema>(body.properties || {}).map(([k, v]) => [k, deref(spec, v)])
      );
      return { path, required: (body.required || []) as string[], fields };
    });

  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(published, null, 2));
    return;
  }

  const known = new Map(HIGGSFIELD_MODELS.map((m) => [m.endpoint, m]));
  const publishedPaths = new Set(published.map((p) => p.path));

  console.log(`Spec: ${SPEC_URL}`);
  console.log(`Published generation endpoints: ${published.length} · in catalog: ${HIGGSFIELD_MODELS.length}\n`);

  // The catalog's body builders are probed with every optional param set.
  const probe = {
    prompt: 'p', aspectRatio: '1:1', count: 1, quality: 'hd', imageUrl: 'https://example.com/a.png',
    duration: 5, negativePrompt: 'n', cfgScale: 0.5, promptOptimizer: true,
  };

  let drift = 0;
  for (const ep of published) {
    const model = known.get(ep.path);
    if (!model) {
      drift++;
      const slug = ep.path.split('/').filter(Boolean).join('-');
      const video = ep.path.includes('video');
      console.log(`+ NEW  ${ep.path}`);
      for (const [k, v] of Object.entries(ep.fields)) {
        console.log(`       ${k}${ep.required.includes(k) ? ' (required)' : ''}: ${describe(v)}`);
      }
      console.log(`       stub:
    {
        id: 'higgsfield/${slug}',
        endpoint: '${ep.path}',
        type: '${video ? 'video' : 'image'}',
        mode: '${ep.path.includes('image-to-video') ? 'image-to-video' : video ? 'text-to-video' : 'text-to-image'}',
        name: 'TODO',
        group: 'TODO',
        family: '${slug.replace(/-(text|image)-to-video$/, '')}',
        description: 'TODO',${video ? `\n        durations: ${JSON.stringify(ep.fields.duration?.enum || [5])},` : ''}
        creditCost: 0, // VERIFY
        apiCostUsd: 0, // VERIFY
        buildInput: (req) => ({ prompt: req.prompt /* TODO: ${Object.keys(ep.fields).filter((k) => k !== 'prompt').join(', ')} */ }),
    },\n`);
      continue;
    }
    const sent = Object.keys(model.buildInput(probe));
    const unknown = sent.filter((k) => !(k in ep.fields));
    const missingRequired = ep.required.filter((k) => !sent.includes(k));
    const unsent = Object.keys(ep.fields).filter((k) => !sent.includes(k));
    if (unknown.length || missingRequired.length) {
      drift++;
      console.log(`! DRIFT ${ep.path} (${model.id})`);
      if (unknown.length) console.log(`       sends fields not in the spec: ${unknown.join(', ')}`);
      if (missingRequired.length) console.log(`       does not send required: ${missingRequired.join(', ')}`);
    } else {
      console.log(`✓ OK    ${ep.path} (${model.id})${unsent.length ? ` — not mapped: ${unsent.join(', ')}` : ''}`);
    }
  }

  for (const m of HIGGSFIELD_MODELS) {
    if (!publishedPaths.has(m.endpoint)) {
      drift++;
      console.log(`- GONE  ${m.endpoint} (${m.id}) is no longer in the public spec`);
    }
  }

  console.log(drift ? `\n${drift} difference(s) — update src/lib/higgsfield-catalog.ts.` : '\nCatalog matches the public spec.');
  process.exitCode = drift ? 1 : 0;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
