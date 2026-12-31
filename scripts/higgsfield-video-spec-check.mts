/**
 * Check every video-input endpoint's buildInput output against the LIVE
 * Higgsfield doc schema (each model page's "Complete JSON schema": required,
 * unknown fields, enum, min/max, minItems/maxItems, type). No key needed.
 *
 *   npx tsx scripts/higgsfield-video-spec-check.mts
 */
import { HIGGSFIELD_VIDEO_ENDPOINTS } from '../src/lib/higgsfield-catalog';

const V = 'https://cdn.example.com/src.mp4';
const I = (n: number) => `https://cdn.example.com/ref-${n}.png`;
const inputs = [
  { prompt: 'p', videoUrl: V, imageUrl: I(1) },
  { prompt: 'make it cinematic', videoUrl: V, imageUrl: I(1), referenceImages: [I(2), I(3), I(4), I(5), I(6), I(7), I(8), I(9), I(10)], duration: 99, resolution: '1080p', aspectRatio: '9:16' },
  { prompt: 'p', videoUrl: V, imageUrl: I(1), duration: 1, resolution: '8K', aspectRatio: '7:5' },
];

let fail = 0;
for (const ep of HIGGSFIELD_VIDEO_ENDPOINTS) {
  const page = ep.videoInput.evidence;
  const md = await (await fetch(page, { signal: AbortSignal.timeout(30_000) })).text();
  const id = md.match(/\*\*Endpoint ID:\*\* `([^`]+)`/)?.[1];
  if (`/${id}` !== ep.endpoint) { console.log('ENDPOINT MISMATCH', ep.endpoint, 'doc says', id); fail++; }
  const json = md.match(/Complete JSON schema">\s*```json[^\n]*\n([\s\S]*?)```/)?.[1];
  if (!json) { console.log('NO SCHEMA ON PAGE', page); fail++; continue; }
  const schema = JSON.parse(json);
  for (const inp of inputs) {
    let body: Record<string, unknown>;
    try { body = ep.buildInput(inp as any); } catch (e) { console.log('THROW', ep.endpoint, (e as Error).message); fail++; continue; }
    const errs: string[] = [];
    for (const r of schema.required || []) if (!(r in body)) errs.push(`missing required ${r}`);
    for (const [k, v] of Object.entries(body)) {
      const p = schema.properties?.[k];
      if (!p) { errs.push(`unknown field ${k}`); continue; }
      if (p.enum && !p.enum.includes(v)) errs.push(`${k}=${v} not in enum`);
      if (p.minimum != null && (v as number) < p.minimum) errs.push(`${k} < min`);
      if (p.maximum != null && (v as number) > p.maximum) errs.push(`${k} > max`);
      if (p.type === 'integer' && !Number.isInteger(v)) errs.push(`${k} not int`);
      if (p.type === 'string' && typeof v !== 'string') errs.push(`${k} not string`);
      if (p.type === 'array') {
        if (!Array.isArray(v)) errs.push(`${k} not array`);
        else {
          if (p.minItems != null && v.length < p.minItems) errs.push(`${k} < minItems`);
          if (p.maxItems != null && v.length > p.maxItems) errs.push(`${k} > maxItems`);
        }
      }
    }
    if (errs.length) fail++;
    console.log(errs.length ? 'FAIL' : 'OK  ', ep.endpoint, JSON.stringify(body).slice(0, 160), errs.join('; '));
  }
}
console.log(fail ? `${fail} FAILURES` : `ALL ${HIGGSFIELD_VIDEO_ENDPOINTS.length} VIDEO ENDPOINT BODIES CONFORM TO THE LIVE DOC SCHEMAS`);
process.exit(fail ? 1 : 0);
