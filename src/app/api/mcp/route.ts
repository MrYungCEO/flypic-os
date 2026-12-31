/**
 * MCP HTTP endpoint.
 *
 * One handler serves the Streamable HTTP transport spec (with the
 * `enableJsonResponse: true` opt-in so each POST returns a JSON body instead
 * of an SSE stream — Vercel serverless plays much better with that than with
 * long-lived SSE connections).
 *
 * Auth: `Authorization: Bearer fp_live_<…>` (or `?token=` query for clients
 * that can't send headers). Every request gets a freshly-resolved
 * authenticated context so a single deployment can serve many tenants.
 */

import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { extractBearer, resolveApiToken } from '@/lib/mcp/auth';
import { createMcpServer } from '@/lib/mcp/server';
import { requireFeature } from '@/lib/plans/guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

function unauthorized(message: string) {
    return new Response(JSON.stringify({ error: message }), {
        status: 401,
        headers: { 'Content-Type': 'application/json', 'WWW-Authenticate': 'Bearer realm="flypic"' },
    });
}

async function handle(req: Request): Promise<Response> {
    const token = extractBearer(req);
    if (!token) return unauthorized('Missing bearer token. Send `Authorization: Bearer fp_live_…`.');

    const user = await resolveApiToken(token);
    if (!user) return unauthorized('Invalid or revoked API token.');

    // MCP is a plan feature (gates the surface, not how often it's used).
    const gate = await requireFeature('mcp', { userId: user.userId });
    if (!gate.ok) return gate.response;

    const baseUrl = new URL(req.url).origin;

    const server = createMcpServer({ user, baseUrl });
    const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined, // stateless
        enableJsonResponse: true,
    });

    await server.connect(transport);
    try {
        return await transport.handleRequest(req);
    } finally {
        // Cleanly release the server / transport after the response is composed.
        // The transport is per-request, so it's safe to close eagerly.
        Promise.resolve().then(() => server.close()).catch(() => {});
    }
}

export async function POST(req: Request) {
    return handle(req);
}

export async function GET(req: Request) {
    // Many MCP clients probe with GET first to test connectivity. The SDK
    // transport will respond with 405 for stateless GETs that aren't SSE
    // initiated — but a friendlier ping helps when users curl the URL.
    const url = new URL(req.url);
    if (url.searchParams.get('ping') === '1') {
        return new Response(
            JSON.stringify({
                name: 'flypic',
                version: '0.1.0',
                description: 'Flypic MCP server. POST JSON-RPC requests with Authorization: Bearer fp_live_<token>.',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
    }
    return handle(req);
}

export async function DELETE(req: Request) {
    return handle(req);
}

export async function OPTIONS() {
    return new Response(null, {
        status: 204,
        headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version',
            'Access-Control-Max-Age': '86400',
        },
    });
}
