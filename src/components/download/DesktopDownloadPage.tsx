'use client';

/**
 * FlyPic Desktop download page (Free & Open Source, Apache-2.0).
 *
 * The installer manifest comes from GET /api/desktop/downloads (available to
 * Free and guest users without requiring sign-in or Pro), and each click asks
 * /api/desktop/download/<file> for a fresh 10-minute presigned URL so no raw
 * storage URL ever reaches the page. Release metadata (version, platforms) is
 * from src/lib/desktop-release.ts. The visitor's OS is highlighted after mount.
 */

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, Cpu, Download, KeyRound, Laptop, Monitor, ShieldCheck, Sparkles, Terminal, Zap } from 'lucide-react';
import { FlyPicLogo } from '@/components/ui/FlyPicLogo';
import {
  DESKTOP_CHANNEL,
  DESKTOP_DOWNLOADS_API,
  DESKTOP_DOWNLOAD_PATH,
  DESKTOP_PLATFORMS,
  DESKTOP_VERSION,
  detectDesktopPlatform,
  type DesktopPlatform,
} from '@/lib/desktop-release';
import './download.css';

/** Shape of one entry from GET /api/desktop/downloads. */
interface DownloadEntry {
  id: string;
  platform: DesktopPlatform;
  label: string;
  url: string | null;
  sizeMb: number | null;
  note: string;
  recommended?: boolean;
}

type Access =
  | { state: 'loading' }
  | { state: 'error' }
  | { state: 'ready'; downloads: DownloadEntry[]; checksumsUrl: string };

const PLANS_URL = '/app?mode=billing';

const PLATFORM_ICON: Record<DesktopPlatform, React.ComponentType<{ className?: string }>> = {
  windows: Monitor,
  linux: Terminal,
  macos: Laptop,
};

const VALUE_POINTS = [
  { icon: Cpu, title: 'Runs on your GPU', body: 'MiniMax H3 Motion Swap, SDXL, Krea 2 and FLUX.2 Klein through a local ComfyUI the app sets up for you.' },
  { icon: Zap, title: 'Free & local-first', body: 'Apache-2.0 open core. Local jobs cost nothing per generation — no account, no credits and no FlyPic markup.' },
  { icon: KeyRound, title: 'BYOK optional', body: 'Local models need no provider key. Optionally add your own keys or connect your FlyPic account for cloud sync.' },
];

const noopSubscribe = () => () => {};

/** Dark like the rest of the marketing site; ?theme=light renders the light variant. */
function useTheme(): 'dark' | 'light' {
  return useSyncExternalStore<'dark' | 'light'>(
    noopSubscribe,
    () => (new URLSearchParams(window.location.search).get('theme') === 'light' ? 'light' : 'dark'),
    () => 'dark',
  );
}

function useDesktopAccess(): Access {
  const [access, setAccess] = useState<Access>({ state: 'loading' });
  useEffect(() => {
    let alive = true;
    fetch(DESKTOP_DOWNLOADS_API, { cache: 'no-store', credentials: 'same-origin' })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!alive) return;
        if (res.ok && Array.isArray(body?.downloads)) {
          return setAccess({ state: 'ready', downloads: body.downloads, checksumsUrl: String(body.checksumsUrl ?? '') });
        }
        setAccess({ state: 'error' });
      })
      .catch(() => alive && setAccess({ state: 'error' }));
    return () => {
      alive = false;
    };
  }, []);
  return access;
}

type ClickState = { id: string; state: 'busy' } | { id: string; state: 'error'; message: string } | null;

/** Click → GET <route>?format=json → navigate to the presigned URL it returns. */
function useFreshDownload() {
  const [click, setClick] = useState<ClickState>(null);
  const start = async (id: string, route: string) => {
    setClick({ id, state: 'busy' });
    try {
      const res = await fetch(`${route}?format=json`, { cache: 'no-store', credentials: 'same-origin' });
      const body = await res.json().catch(() => null);
      if (res.ok && typeof body?.url === 'string') {
        setClick(null);
        window.location.assign(body.url);
        return;
      }
      setClick({ id, state: 'error', message: typeof body?.error === 'string' ? body.error : 'Download link failed — try again.' });
    } catch {
      setClick({ id, state: 'error', message: 'Network error — try again.' });
    }
  };
  return { click, start };
}

function PlatformCard({ platform, detected, access, download }: { platform: (typeof DESKTOP_PLATFORMS)[number]; detected: boolean; access: Access; download: ReturnType<typeof useFreshDownload> }) {
  const Icon = PLATFORM_ICON[platform.id];
  const items = access.state === 'ready' ? access.downloads.filter((d) => d.platform === platform.id) : [];
  const available = access.state === 'ready' ? items.some((d) => d.url) : true;
  return (
    <article
      data-testid={`download-platform-${platform.id}`}
      data-detected={detected}
      data-disabled={!available}
      className="dl-card flex flex-col rounded-3xl p-5 sm:p-6"
    >
      <div className="mb-4 flex items-center gap-3">
        <span className="dl-chip flex h-11 w-11 items-center justify-center rounded-2xl">
          <Icon className="dl-accent h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 className="dl-text text-lg font-semibold leading-tight">{platform.name}</h2>
          <p className="dl-muted text-xs">{platform.requirement}</p>
        </div>
        {detected && <span className="dl-chip dl-accent ml-auto shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider">Your OS</span>}
      </div>

      {access.state === 'ready' ? (
        <ul className="flex flex-1 flex-col gap-4">
          {items.map((d) => (
            <li key={d.id} className="flex flex-col gap-1.5">
              {d.url ? (
                <button
                  type="button"
                  onClick={() => download.start(d.id, d.url!)}
                  disabled={download.click?.id === d.id && download.click.state === 'busy'}
                  aria-busy={download.click?.id === d.id && download.click.state === 'busy'}
                  data-testid={`download-${d.id}`}
                  className={`dl-btn w-full px-4 ${d.recommended ? 'dl-btn-primary' : 'dl-btn-secondary'}`}
                >
                  <Download className="h-4 w-4" />
                  {download.click?.id === d.id && download.click.state === 'busy' ? 'Preparing…' : d.label}
                  {d.sizeMb ? <span className="text-[11px] font-normal opacity-75">· {d.sizeMb} MB</span> : null}
                </button>
              ) : (
                <span role="button" aria-disabled="true" data-testid={`download-${d.id}`} className="dl-btn w-full px-4">
                  Unavailable
                </span>
              )}
              {download.click?.id === d.id && download.click.state === 'error' && (
                <p role="alert" className="text-xs text-rose-400">{download.click.message}</p>
              )}
              <p className="dl-text-2 text-xs leading-relaxed">{d.note}</p>
            </li>
          ))}
        </ul>
      ) : access.state === 'loading' ? (
        <div className="flex flex-1 flex-col gap-3" aria-hidden>
          <div className="dl-skeleton h-11 rounded-[0.85rem]" />
          <div className="dl-skeleton h-3 w-3/4 rounded" />
        </div>
      ) : (
        <span role="button" aria-disabled="true" className="dl-btn w-full px-4">
          Reload to view installers
        </span>
      )}
    </article>
  );
}

export default function DesktopDownloadPage() {
  const theme = useTheme();
  const access = useDesktopAccess();
  const download = useFreshDownload();
  const detected = useSyncExternalStore<DesktopPlatform | null>(
    noopSubscribe,
    () => detectDesktopPlatform(navigator.userAgent),
    () => null,
  );

  const platforms = detected
    ? [...DESKTOP_PLATFORMS].sort((a, b) => Number(b.id === detected) - Number(a.id === detected))
    : DESKTOP_PLATFORMS;

  return (
    <div className="fpdl relative overflow-x-hidden" data-theme-mode={theme} data-access={access.state} data-testid="download-page">
      <div className="dl-glow" aria-hidden />

      <header className="dl-header sticky top-0 z-20">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5 sm:px-8">
          <Link href="/" className="flex items-center gap-2">
            <FlyPicLogo size={30} gradient="from-violet-500 to-purple-600" />
            <span className="dl-text text-[15px] font-semibold tracking-tight">FlyPic</span>
            <span className="dl-chip dl-muted rounded px-1.5 py-px text-[9px] font-bold uppercase tracking-[0.12em]">Desktop</span>
          </Link>
          <Link href="/" className="dl-muted inline-flex min-h-[44px] items-center gap-1.5 text-xs transition-opacity hover:opacity-80">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to site
          </Link>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl px-5 pb-20 pt-12 sm:px-8 sm:pt-16">
        <section className="mx-auto max-w-3xl text-center">
          <div className="dl-chip mb-5 inline-flex items-center gap-1.5 rounded-full px-3 py-1">
            <Sparkles className="dl-accent h-3.5 w-3.5" />
            <span className="dl-text-2 text-[11px] font-semibold uppercase tracking-[0.14em]">FlyPic Desktop · v{DESKTOP_VERSION} · Free &amp; Open Source</span>
          </div>
          <h1 className="dl-text text-[2.4rem] font-light leading-[1.02] tracking-[-0.035em] sm:text-6xl">
            Run AI models on <span className="font-semibold">your own GPU</span>
          </h1>
          <p className="dl-text-2 mx-auto mt-5 max-w-2xl text-[15px] leading-relaxed sm:text-base">
            FlyPic Desktop runs local models — including MiniMax H3 Motion Swap, SDXL and FLUX.2 Klein — on your computer. Free, offline-first, and Apache-2.0 open source.
          </p>
        </section>

        <div role="note" data-testid="download-beta-banner" className="dl-beta mx-auto mt-8 flex max-w-3xl items-start gap-3 rounded-2xl px-4 py-3.5 text-[13px] leading-relaxed sm:text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            <strong className="font-semibold">Beta — local-first desktop builds.</strong> No sign-in required for local GPU generation or BYOK.
            Nothing is uploaded unless you optionally connect your FlyPic account.
          </p>
        </div>
        {access.state === 'error' && (
          <p role="alert" className="dl-muted mx-auto mt-4 max-w-3xl text-center text-sm">
            Couldn&apos;t load installer links right now. <a href={DESKTOP_DOWNLOAD_PATH} className="dl-accent underline">Try again</a>.
          </p>
        )}

        <section aria-label="Downloads" className="mt-10 grid items-start gap-4 md:grid-cols-3">
          {platforms.map((p) => (
            <PlatformCard key={p.id} platform={p} detected={detected === p.id} access={access} download={download} />
          ))}
        </section>

        <section aria-label="Why FlyPic Desktop" className="mt-12 grid gap-4 sm:grid-cols-3">
          {VALUE_POINTS.map(({ icon: Icon, title, body }) => (
            <div key={title} className="dl-card rounded-2xl p-5">
              <Icon className="dl-ok mb-3 h-5 w-5" />
              <h3 className="dl-text text-sm font-semibold">{title}</h3>
              <p className="dl-text-2 mt-1 text-[13px] leading-relaxed">{body}</p>
            </div>
          ))}
        </section>

        <section aria-label="Before you start" className="dl-card mt-12 rounded-3xl p-5 sm:p-7">
          <h2 className="dl-text text-lg font-semibold">Before you start</h2>
          <ol className="dl-text-2 mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed">
            <li>Install ComfyUI Desktop and open it once — FlyPic finds it and downloads the models it needs.</li>
            <li>NVIDIA GPU recommended: 8 GB+ VRAM for images, 20 GB+ for MiniMax H3 video.</li>
            <li>Optionally connect your FlyPic account in Settings → Connect FlyPic to run flypic.ai jobs on your machine.</li>
          </ol>
          {access.state === 'ready' && access.checksumsUrl && (
            <div className="dl-line mt-5 flex flex-col gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
              <span className="dl-muted inline-flex items-center gap-1.5 text-xs">
                <ShieldCheck className="dl-ok h-3.5 w-3.5" /> Verify your download against the published SHA-256 sums.
              </span>
              <button
                type="button"
                onClick={() => download.start('checksums', access.checksumsUrl)}
                data-testid="download-checksums"
                className="dl-accent inline-flex min-h-[44px] items-center text-xs font-medium hover:underline sm:min-h-0"
              >
                SHA256SUMS.txt
              </button>
            </div>
          )}
        </section>
      </main>

      <footer className="dl-line relative z-10 border-t px-5 py-6 sm:px-8">
        <div className="dl-muted mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 text-[11px] sm:flex-row">
          <span>&copy; {new Date().getFullYear()} Kingly Intelligence Systems, LLC · FlyPic Desktop v{DESKTOP_VERSION} ({DESKTOP_CHANNEL})</span>
          <span className="flex gap-4">
            <Link href="/legal/terms" className="hover:opacity-80">Terms</Link>
            <Link href="/legal/privacy" className="hover:opacity-80">Privacy</Link>
            <a href={PLANS_URL} className="hover:opacity-80">Plans</a>
          </span>
        </div>
      </footer>
    </div>
  );
}
