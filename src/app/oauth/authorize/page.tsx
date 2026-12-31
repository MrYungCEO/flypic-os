/**
 * GET /oauth/authorize — FlyPic's consent screen for connected apps (InfiniBot).
 *
 * Validates the request first (unknown client / unregistered redirect_uri are
 * shown here and never redirected), sends signed-out users through Clerk
 * sign-in and back, then asks the user to allow the listed scopes. The form
 * posts a signed, user-bound, 10-minute consent payload to
 * /api/oauth/authorize. Framing is denied by middleware (clickjacking).
 */
import { redirect } from 'next/navigation';
import { FlyPicLogo } from '@/components/ui/FlyPicLogo';
import { signPayload } from '@/lib/oauth/crypto';
import { consentUser } from '@/lib/oauth/session-user';
import { SCOPE_INFO } from '@/lib/oauth/scopes';
import { denyRedirect, validateAuthorizeRequest } from '@/lib/oauth/store';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Connect an app — FlyPic', robots: { index: false } };

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

function Shell({ children }: { children: React.ReactNode }) {
    return (
        <div className="flex min-h-screen w-full items-center justify-center bg-[#08080c] relative overflow-hidden px-4 py-10 text-white">
            <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] bg-violet-600/10 rounded-full blur-[150px]" />
            <div className="absolute bottom-[-15%] right-[-10%] w-[40%] h-[40%] bg-purple-600/8 rounded-full blur-[120px]" />
            <div className="relative z-10 w-full max-w-[440px] flex flex-col items-center">
                <div className="mb-6">
                    <FlyPicLogo size={48} gradient="from-violet-500 to-purple-600" />
                </div>
                <div
                    className="relative w-full rounded-3xl overflow-hidden border border-white/[0.08] shadow-[0_0_60px_-15px_rgba(139,92,246,0.25)] p-6 sm:p-7"
                    style={{ background: 'linear-gradient(165deg, rgba(15,12,25,0.97), rgba(8,6,14,0.98))' }}
                >
                    <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/30 to-transparent" />
                    {children}
                </div>
            </div>
        </div>
    );
}

export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Search> }) {
    const sp = await searchParams;
    const params = {
        response_type: one(sp.response_type),
        client_id: one(sp.client_id),
        redirect_uri: one(sp.redirect_uri),
        scope: one(sp.scope),
        state: one(sp.state),
        code_challenge: one(sp.code_challenge),
        code_challenge_method: one(sp.code_challenge_method),
    };
    const check = await validateAuthorizeRequest(params);
    if (!check.ok && check.fatal) {
        return (
            <Shell>
                <h1 className="text-lg font-bold">This connection link isn&apos;t valid</h1>
                <p className="mt-2 text-sm text-neutral-400">{check.description}</p>
                <p className="mt-4 text-xs text-neutral-500 font-mono">{check.error}</p>
            </Shell>
        );
    }
    if (!check.ok) redirect(denyRedirect(check.redirectUri, check.state, check.error, check.description));

    const user = await consentUser();
    if (!user) {
        const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]);
        redirect(`/sign-in?redirect_url=${encodeURIComponent(`/oauth/authorize?${qs.toString()}`)}`);
    }

    const { client, redirectUri, scopes, state, codeChallenge } = check.value;
    const host = new URL(redirectUri).host;
    const consent = signPayload({
        u: user.id,
        c: client.clientId,
        r: redirectUri,
        s: scopes,
        st: state,
        cc: codeChallenge,
        exp: Math.floor(Date.now() / 1000) + 600,
    });

    return (
        <Shell>
            <div data-testid="oauth-consent">
                <p className="text-[11px] uppercase tracking-[0.18em] text-violet-300/80 font-semibold">Connect to FlyPic</p>
                <h1 className="mt-2 text-xl font-bold leading-snug">
                    <span className="text-violet-300">{client.clientName}</span> wants to use your FlyPic account
                </h1>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-neutral-300" title={redirectUri}>
                        {host}
                    </span>
                    {client.verified ? (
                        <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-emerald-300">Verified app</span>
                    ) : (
                        <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-amber-200" data-testid="oauth-unverified">
                            Self-registered app — only continue if you started this from your own {client.softwareId === 'infinibot' ? 'InfiniBot' : 'app'}
                        </span>
                    )}
                </div>

                <p className="mt-5 text-sm text-neutral-300">It will be able to:</p>
                <ul className="mt-2 space-y-2" data-testid="oauth-scopes">
                    {scopes.map((scope) => (
                        <li key={scope} className="rounded-2xl border border-white/[0.07] bg-white/[0.03] px-4 py-3">
                            <div className="text-sm font-semibold text-white">{SCOPE_INFO[scope].title}</div>
                            <div className="mt-0.5 text-xs text-neutral-400 leading-relaxed">{SCOPE_INFO[scope].description}</div>
                        </li>
                    ))}
                </ul>
                <p className="mt-4 text-xs text-neutral-500 leading-relaxed">
                    Generations still run on <span className="text-neutral-300">your own AI provider keys</span> — FlyPic never shares them. You can disconnect any time in
                    FlyPic Settings → Connected apps or from {client.clientName}.
                </p>

                <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-black/20 px-4 py-3 text-xs">
                    <span className="text-neutral-400">
                        Signed in as <span className="text-neutral-200">{user.email ?? user.id}</span>
                    </span>
                </div>

                <form method="POST" action="/api/oauth/authorize" className="mt-5 grid grid-cols-2 gap-3">
                    <input type="hidden" name="consent" value={consent} />
                    <button
                        type="submit"
                        name="decision"
                        value="deny"
                        className="min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] text-sm font-semibold text-neutral-200 hover:bg-white/[0.08] transition"
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        name="decision"
                        value="allow"
                        data-testid="oauth-allow"
                        className="min-h-[44px] rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-sm font-bold shadow-lg shadow-violet-600/20 hover:from-violet-500 hover:to-purple-500 transition"
                    >
                        Allow
                    </button>
                </form>
            </div>
        </Shell>
    );
}
