import { auth } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { listApiTokens } from './actions';
import { McpInstallClient } from './McpInstallClient';

export const metadata = {
    title: 'Connect Flypic to your AI · MCP',
    description:
        'Generate images and run workflows from Claude, Cursor, ChatGPT, or any MCP-compatible AI client.',
};

export default async function McpPage() {
    const { userId } = await auth();
    if (!userId) redirect('/sign-in?redirect_url=/mcp');

    const tokens = await listApiTokens();

    // Derive the absolute MCP endpoint URL from the incoming request so the
    // install snippets are correct for every deployment (dev, preview, prod).
    const h = await headers();
    const host = h.get('x-forwarded-host') || h.get('host') || 'localhost:3000';
    const proto = h.get('x-forwarded-proto') || (host.startsWith('localhost') ? 'http' : 'https');
    const mcpUrl = `${proto}://${host}/api/mcp`;

    return <McpInstallClient initialTokens={tokens} mcpUrl={mcpUrl} />;
}
