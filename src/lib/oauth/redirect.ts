/**
 * Redirect URI policy for dynamically registered clients.
 *
 * InfiniBot gateways are self-hosted, so their callback lives on whatever
 * origin the owner runs: localhost, a LAN IP, a Tailscale name or a public
 * https domain. Each install registers its own exact redirect URIs (RFC 7591)
 * and /oauth/authorize only accepts an exact string match.
 *
 *   https://<any host>/…           allowed
 *   http://<loopback|private>/…    allowed: localhost, 127/8, ::1, 10/8,
 *                                  172.16/12, 192.168/16, 100.64/10
 *                                  (Tailscale), *.local, *.lan, *.internal,
 *                                  *.home.arpa, *.ts.net, single-label hosts
 *   anything else                  rejected (custom schemes, public http,
 *                                  fragments, userinfo, wildcards)
 *
 * Why this is safe enough: authorization codes are bound to the client's PKCE
 * verifier (S256 only), single use and valid for 60 s, so a code seen by
 * someone on the path or in a log cannot be redeemed. The consent screen
 * always shows the redirect host and an "unverified app" warning for
 * self-registered clients, which is the defence against a look-alike client.
 * InfiniBot clients (software_id "infinibot") must also use the plugin's
 * callback path.
 */

export const INFINIBOT_CALLBACK_PATH = '/plugins/flypic/oauth/callback';

function ipv4(host: string): number[] | null {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
    if (!m) return null;
    const parts = m.slice(1).map(Number);
    return parts.every((n) => n >= 0 && n <= 255) ? parts : null;
}

/** Hosts where plain http is acceptable (never routable on the public internet). */
export function isPrivateHost(hostname: string): boolean {
    const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (host === 'localhost' || host.endsWith('.localhost')) return true;
    if (host === '::1') return true;
    const v4 = ipv4(host);
    if (v4) {
        const [a, b] = v4;
        if (a === 127 || a === 10) return true;
        if (a === 172 && b >= 16 && b <= 31) return true;
        if (a === 192 && b === 168) return true;
        if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT / Tailscale
        return false;
    }
    if (host.includes(':')) {
        // IPv6: unique-local fc00::/7 and link-local fe80::/10
        return /^f[cd][0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host);
    }
    if (!host.includes('.')) return true; // single-label LAN name
    return ['.local', '.lan', '.internal', '.home.arpa', '.ts.net'].some((s) => host.endsWith(s));
}

export type RedirectCheck = { ok: true; uri: string } | { ok: false; reason: string };

export function checkRedirectUri(raw: unknown, opts: { softwareId?: string | null } = {}): RedirectCheck {
    if (typeof raw !== 'string' || !raw.trim()) return { ok: false, reason: 'redirect_uri must be a non-empty string' };
    const value = raw.trim();
    if (value.length > 2000) return { ok: false, reason: 'redirect_uri is too long' };
    if (value.includes('*')) return { ok: false, reason: 'wildcards are not allowed in redirect_uri' };
    let url: URL;
    try {
        url = new URL(value);
    } catch {
        return { ok: false, reason: 'redirect_uri is not a valid absolute URL' };
    }
    if (url.hash || value.includes('#')) return { ok: false, reason: 'redirect_uri must not contain a fragment' };
    if (url.username || url.password) return { ok: false, reason: 'redirect_uri must not contain credentials' };
    if (url.protocol === 'http:') {
        if (!isPrivateHost(url.hostname)) {
            return { ok: false, reason: 'http redirect_uri is only allowed for localhost, private-network and Tailscale hosts; use https' };
        }
    } else if (url.protocol !== 'https:') {
        return { ok: false, reason: 'redirect_uri must use https (or http on a private network)' };
    }
    if (opts.softwareId === 'infinibot' && url.pathname !== INFINIBOT_CALLBACK_PATH) {
        return { ok: false, reason: `InfiniBot redirect_uri must end in ${INFINIBOT_CALLBACK_PATH}` };
    }
    return { ok: true, uri: value };
}

/** Origins a client's redirect URIs live on — the only parents allowed to frame /embed for it. */
export function redirectOrigins(uris: readonly string[]): string[] {
    const out = new Set<string>();
    for (const uri of uris) {
        try {
            out.add(new URL(uri).origin);
        } catch {
            // ignore malformed rows
        }
    }
    return [...out];
}
