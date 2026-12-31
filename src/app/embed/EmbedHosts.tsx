'use client';

/**
 * Embed versions of the provider-setup and upgrade modals. Adding a provider
 * key or changing plan needs the user's own flypic.ai session (a connected app
 * is never granted that), so both open flypic.ai in a new tab and then refresh.
 */
import { useEffect, useState } from 'react';
import { localHint } from '@/lib/local-provider/catalog';
import { onProviderSetup, type ProviderSetupRequest } from '@/components/byok/providerSetupBus';
import { onFeatureUpgrade, type FeatureUpgradeRequest } from '@/components/plans/featureUpgradeBus';
import { refreshProviderReadiness } from '@/hooks/useProviderReadiness';
import { PROVIDER_CATALOG } from '@/lib/byok/providers';
import { PLAN_LABELS } from '@/lib/plans/features';

function Card({ title, body, cta, href, onClose, onDone, doneLabel }: { title: string; body: string; cta: string; href: string; onClose: () => void; onDone?: () => void; doneLabel?: string }) {
    return (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" data-testid="embed-setup-card">
            <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#0d0b14] p-5 text-white shadow-2xl">
                <h2 className="text-base font-bold">{title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-neutral-400">{body}</p>
                <div className="mt-5 flex flex-col gap-2">
                    <a href={href} target="_blank" rel="noopener noreferrer" className="flex min-h-[44px] items-center justify-center rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-sm font-bold">
                        {cta}
                    </a>
                    {onDone && (
                        <button type="button" onClick={onDone} className="min-h-[44px] rounded-xl border border-white/10 bg-white/[0.04] text-sm font-semibold text-neutral-200">
                            {doneLabel ?? <>I&apos;ve added it — refresh</>}
                        </button>
                    )}
                    <button type="button" onClick={onClose} className="min-h-[40px] text-xs text-neutral-500">
                        Close
                    </button>
                </div>
            </div>
        </div>
    );
}

export function EmbedHosts({ siteOrigin }: { siteOrigin: string }) {
    const [setup, setSetup] = useState<ProviderSetupRequest | null>(null);
    const [upgrade, setUpgrade] = useState<FeatureUpgradeRequest | null>(null);
    useEffect(() => onProviderSetup((r) => setSetup(r)), []);
    useEffect(() => onFeatureUpgrade((r) => setUpgrade(r)), []);

    if (setup?.local) {
        // Local (FlyPic Desktop) model: needs the desktop app online, never a key.
        return (
            <Card
                title="Open FlyPic Desktop"
                body={localHint(setup.modelName, false)}
                cta="Open FlyPic"
                href={`${siteOrigin}/app`}
                doneLabel="FlyPic Desktop is open — check again"
                onClose={() => setSetup(null)}
                onDone={() => {
                    void refreshProviderReadiness();
                    setSetup(null);
                }}
            />
        );
    }
    if (setup) {
        const name = setup.provider ? PROVIDER_CATALOG[setup.provider]?.name ?? setup.provider : null;
        const body = setup.unavailable
            ? `${setup.modelName ?? 'This model'} can't run on your own key yet. Pick another model.`
            : name
              ? `${setup.modelName ? `${setup.modelName} runs` : 'This runs'} on your own ${name} key — unlimited, billed by ${name}. Add it on FlyPic, then come back.`
              : 'Connect an AI provider key on FlyPic to generate. Your keys stay on FlyPic.';
        return (
            <Card
                title={name ? `Connect your ${name} key` : 'Connect a provider key'}
                body={body}
                cta="Open FlyPic → Connect your AI"
                href={`${siteOrigin}/app/settings/keys`}
                onClose={() => setSetup(null)}
                onDone={() => {
                    void refreshProviderReadiness();
                    setSetup(null);
                }}
            />
        );
    }
    if (upgrade) {
        const plan = upgrade.upgradeTo ? PLAN_LABELS[upgrade.upgradeTo] : null;
        return (
            <Card
                title={plan ? `Needs the ${plan} plan` : 'Upgrade required'}
                body={upgrade.message ?? 'This feature is not on your current FlyPic plan.'}
                cta="See plans on FlyPic"
                href={`${siteOrigin}/pricing`}
                onClose={() => setUpgrade(null)}
            />
        );
    }
    return null;
}
