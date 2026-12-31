/**
 * DEV/TEST ONLY — preload into a LOCAL `next dev` to replace OpenRouter's
 * chat-completions endpoint with a canned image, so the OAuth/embed flow can
 * be exercised end to end (real FlyPic routes, queue, library) without a
 * real provider key or spend:
 *
 *   FLYPIC_MOCK_OPENROUTER=1 NODE_OPTIONS="--import ./scripts/dev/mock-openrouter.mjs" npx next dev -p 3100
 *
 * Inert unless FLYPIC_MOCK_OPENROUTER=1, and never on a production server
 * (`next start` / Fly). Never used by the app itself.
 */
const enabled = process.env.FLYPIC_MOCK_OPENROUTER === '1' && !process.env.FLY_APP_NAME;

const svg = (prompt) => {
    const safe = String(prompt || 'FlyPic').replace(/[<&>"]/g, '').slice(0, 48);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs><radialGradient id="g" cx="35%" cy="30%" r="85%"><stop offset="0" stop-color="#f7d774"/><stop offset=".5" stop-color="#8a5a12"/><stop offset="1" stop-color="#0b0906"/></radialGradient></defs>
<rect width="1024" height="1024" fill="url(#g)"/><circle cx="512" cy="470" r="230" fill="none" stroke="#fff4cf" stroke-width="6" opacity=".7"/>
<text x="512" y="860" fill="#fff8e5" font-family="sans-serif" font-size="40" text-anchor="middle">${safe}</text>
<text x="512" y="930" fill="#fff8e5" font-family="monospace" font-size="22" text-anchor="middle" opacity=".6">mock provider · local test</text></svg>`;
};

const realFetch = globalThis.fetch;
if (enabled) globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input?.url;
    if (url === 'https://openrouter.ai/api/v1/chat/completions' && process.env.NODE_ENV !== 'production') {
        let prompt = '';
        try {
            const body = JSON.parse(String(init?.body ?? '{}'));
            const last = body.messages?.[body.messages.length - 1];
            prompt = typeof last?.content === 'string' ? last.content : (last?.content ?? []).find((c) => c.type === 'text')?.text ?? '';
        } catch { /* ignore */ }
        const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg(prompt)).toString('base64')}`;
        console.log('[mock-openrouter] served a canned image for:', prompt.slice(0, 60));
        return new Response(
            JSON.stringify({ id: 'mock', choices: [{ finish_reason: 'stop', message: { role: 'assistant', content: '', images: [{ type: 'image_url', image_url: { url: dataUrl } }] } }] }),
            { status: 200, headers: { 'content-type': 'application/json' } },
        );
    }
    return realFetch(input, init);
};
if (enabled) console.log('[mock-openrouter] OpenRouter chat completions are mocked (dev only)');
