'use client';

/**
 * Local (FlyPic Desktop) motion-swap models for the Motion Transfer picker,
 * read from GET /api/models?type=video (provider 'local', ready while one of
 * the user's desktop workers is online advertising the model). Re-polled so
 * the entry lights up shortly after FlyPic Desktop comes online.
 *
 * `enabled` = false (e.g. the studio outside Motion mode) skips the fetch and
 * the poll; the last list is kept so switching back is instant.
 */

import { useEffect, useState } from 'react';
import { localMotionModelsFrom, type LocalMotionModel } from '@/lib/local-provider/motion-local';

const POLL_MS = 20_000;

export function useLocalMotionModels(enabled = true): LocalMotionModel[] {
    const [models, setModels] = useState<LocalMotionModel[]>([]);

    useEffect(() => {
        if (!enabled) return;
        let alive = true;
        const load = async () => {
            try {
                const res = await fetch('/api/models?type=video', { cache: 'no-store' });
                if (!res.ok) return;
                const data = await res.json();
                if (alive) setModels(localMotionModelsFrom(Array.isArray(data?.models) ? data.models : []));
            } catch {
                /* keep the last list — the cloud models still work */
            }
        };
        void load();
        const id = window.setInterval(() => {
            if (document.visibilityState === 'visible') void load();
        }, POLL_MS);
        return () => {
            alive = false;
            window.clearInterval(id);
        };
    }, [enabled]);

    return models;
}
