/**
 * Check every catalog model's buildInput output against the LIVE Higgsfield
 * OpenAPI request schema (required, unknown fields, enum, min/max,
 * multipleOf, type). No key needed.  npx tsx scripts/higgsfield-spec-check.mts
 */
import { HIGGSFIELD_MODELS } from '../src/lib/higgsfield-catalog';
const spec = await (await fetch(process.env.HIGGSFIELD_OPENAPI_URL || 'https://docs.higgsfield.ai/docs/openapi.json')).json();
let fail = 0;
const inputs = [
  { prompt: 'p' , imageUrl: 'https://cdn.example.com/a.png' },
  { prompt: 'p', imageUrl: 'https://cdn.example.com/a.png', aspectRatio: '7:5', duration: 7, cfgScale: 0.3333, negativePrompt: 'n', promptOptimizer: false, quality: 'ultra', count: 9, resolution: '8K' },
];
for (const m of HIGGSFIELD_MODELS) {
  const schema = spec.paths[m.endpoint]?.post?.requestBody?.content?.['application/json']?.schema;
  if (!schema) { console.log('MISSING IN SPEC', m.endpoint); fail++; continue; }
  for (const inp of inputs) {
    const body = m.buildInput(inp as any);
    const errs: string[] = [];
    for (const r of schema.required || []) if (!(r in body)) errs.push(`missing required ${r}`);
    for (const [k, v] of Object.entries(body)) {
      const p = schema.properties[k];
      if (!p) { errs.push(`unknown field ${k}`); continue; }
      if (p.enum && !p.enum.includes(v)) errs.push(`${k}=${v} not in enum`);
      if (p.minimum != null && (v as number) < p.minimum) errs.push(`${k} < min`);
      if (p.maximum != null && (v as number) > p.maximum) errs.push(`${k} > max`);
      if (p.multipleOf && Math.abs(Math.round((v as number) / p.multipleOf) * p.multipleOf - (v as number)) > 1e-9) errs.push(`${k} not multipleOf`);
      if (p.type === 'integer' && !Number.isInteger(v)) errs.push(`${k} not int`);
      if (p.type === 'string' && typeof v !== 'string') errs.push(`${k} not string`);
      if (p.type === 'boolean' && typeof v !== 'boolean') errs.push(`${k} not bool`);
    }
    if (errs.length) fail++;
    console.log(errs.length ? 'FAIL' : 'OK  ', m.endpoint, JSON.stringify(body), errs.join('; '));
  }
}
console.log(fail ? `${fail} FAILURES` : 'ALL BODIES CONFORM TO LIVE SPEC');
process.exit(fail ? 1 : 0);
