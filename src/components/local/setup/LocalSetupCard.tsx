'use client';

/**
 * Settings entry for the local setup: "X installed · Y missing" with a Repair
 * action (the wizard in its compact mode). Renders nothing where setup isn't
 * available — the hosted site, or a server with local models switched off.
 */

import React, { useEffect, useState } from 'react';
import { ChevronDown, HardDrive } from 'lucide-react';
import { SetupWizard } from './SetupWizard';

interface Summary {
    present: number;
    missing: number;
    found: boolean;
}

export function LocalSetupCard({ defaultOpen = false }: { defaultOpen?: boolean }) {
    const [summary, setSummary] = useState<Summary | null>(null);
    const [open, setOpen] = useState(defaultOpen);

    useEffect(() => {
        let alive = true;
        fetch('/api/local/setup/status', { cache: 'no-store' })
            .then(res => (res.ok ? res.json() : null))
            .then((data) => {
                if (!alive || !data) return;
                setSummary({ present: data.plan?.totals.present ?? 0, missing: data.plan?.totals.missing ?? 0, found: !!data.detection?.path });
            })
            .catch(() => {});
        return () => { alive = false; };
    }, [open]);

    if (!summary) return null;

    return (
        <section className="rounded-3xl border border-white/[0.08] bg-white/[0.03] text-white" data-local-setup-card>
            <button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open} className="flex w-full items-center justify-between gap-4 p-5 text-left">
                <span className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-200"><HardDrive className="h-5 w-5" /></span>
                    <span>
                        <span className="block text-sm font-semibold">Local models (ComfyUI)</span>
                        <span className="block text-xs text-white/50" data-local-setup-summary>
                            {summary.found ? `${summary.present} installed · ${summary.missing} missing` : 'ComfyUI not found yet'}
                        </span>
                    </span>
                </span>
                <span className="flex items-center gap-2 text-xs text-white/60">
                    {summary.missing > 0 || !summary.found ? 'Repair' : 'Manage'}
                    <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
                </span>
            </button>
            {open && <div className="border-t border-white/[0.06] p-5"><SetupWizard mode="settings" /></div>}
        </section>
    );
}
