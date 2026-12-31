/**
 * /embed — flypic.ai's own studio and library, framed inside a connected app
 * (InfiniBot). Middleware only lets the parent origin named in the signed
 * `ctx` frame this page; the session comes from a one-time ticket in the URL
 * fragment (see EmbedClient). Same components as /app, so it stays 1:1.
 */
import { verifyEmbedContext } from '@/lib/oauth/embed-context';
import { EmbedClient } from './EmbedClient';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'FlyPic Studio', robots: { index: false, follow: false } };

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

export default async function EmbedPage({ searchParams }: { searchParams: Promise<Search> }) {
    const sp = await searchParams;
    const ctx = await verifyEmbedContext(one(sp.ctx));
    if (!ctx) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-[#050505] p-6 text-center text-sm text-neutral-400">
                This FlyPic embed link is invalid or expired. Reopen FlyPic from your app.
            </div>
        );
    }
    const view = one(sp.view);
    return (
        <EmbedClient
            clientId={ctx.c}
            parentOrigin={ctx.o}
            initialView={view === 'feed' ? 'feed' : view === 'video' ? 'video' : 'studio'}
        />
    );
}
