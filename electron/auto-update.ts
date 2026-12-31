/**
 * FlyPic Desktop auto-updater (backed by `electron-updater`).
 *
 * Uses GitHub Releases (`publish` in `electron/electron-builder.yml`) by
 * default, or a custom generic feed when `FLYPIC_UPDATE_FEED_URL` is set.
 * Loads `electron-updater` lazily so dev / local builds without the optional
 * package installed degrade cleanly instead of crashing at boot.
 */

export type AutoUpdatePhase =
    | 'disabled'
    | 'unavailable'
    | 'idle'
    | 'checking'
    | 'available'
    | 'not-available'
    | 'downloading'
    | 'downloaded'
    | 'error';

export interface UpdateReleaseInfo {
    version: string;
    releaseName?: string | null;
    releaseDate?: string | null;
    releaseNotes?: string | Array<{ version?: string; note?: string | null }> | null;
}

export interface UpdateDownloadProgress {
    percent: number;
    bytesPerSecond: number;
    transferred: number;
    total: number;
}

export interface AutoUpdateStatus {
    enabled: boolean;
    state: AutoUpdatePhase;
    currentVersion: string | null;
    availableVersion: string | null;
    releaseNotes: string | null;
    progress: UpdateDownloadProgress | null;
    feedUrl: string | null;
    reason?: string;
    error?: string;
}

/** Minimal runtime surface of `electron-updater`'s AppUpdater. */
export interface AutoUpdaterLike {
    autoDownload: boolean;
    autoInstallOnAppQuit: boolean;
    logger?: {
        info: (...args: unknown[]) => void;
        warn: (...args: unknown[]) => void;
        error: (...args: unknown[]) => void;
    } | null;
    on: (event: string, listener: (...args: unknown[]) => void) => this;
    removeAllListeners?: (event?: string) => this;
    setFeedURL?: (options: { provider: 'generic'; url: string }) => void;
    checkForUpdates: () => Promise<{ updateInfo?: UpdateReleaseInfo } | null>;
    downloadUpdate: () => Promise<unknown>;
    quitAndInstall: (isSilent?: boolean, isForceRunAfter?: boolean) => void;
}

export interface AutoUpdateController {
    readonly enabled: boolean;
    getStatus: () => AutoUpdateStatus;
    checkForUpdates: () => Promise<AutoUpdateStatus>;
    downloadUpdate: () => Promise<AutoUpdateStatus>;
    quitAndInstall: () => boolean;
    dispose: () => void;
}

export interface InitAutoUpdateOptions {
    isPackaged?: boolean;
    currentVersion?: string | null;
    feedUrl?: string | null;
    disabled?: boolean;
    autoDownload?: boolean;
    checkOnInit?: boolean;
    onStatusChange?: (status: AutoUpdateStatus) => void;
    /** Injectable module loader (defaults to dynamic `require('electron-updater')`). */
    loadUpdater?: () => AutoUpdaterLike | null;
}

function normalizeReleaseNotes(notes: UpdateReleaseInfo['releaseNotes']): string | null {
    if (!notes) return null;
    if (typeof notes === 'string') return notes;
    if (Array.isArray(notes)) {
        const joined = notes
            .map(entry => [entry.version ? `v${entry.version}` : null, entry.note].filter(Boolean).join(': '))
            .filter(Boolean)
            .join('\n\n');
        return joined || null;
    }
    return null;
}

function defaultLoadUpdater(): AutoUpdaterLike | null {
    try {
        // Resolved at runtime when `electron-updater` is installed (externalized in esbuild).
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const mod = require('electron-updater') as { autoUpdater?: AutoUpdaterLike };
        return mod?.autoUpdater ?? null;
    } catch {
        return null;
    }
}

export function initAutoUpdate(
    log: (message: string) => void,
    options: InitAutoUpdateOptions = {},
): AutoUpdateController {
    const currentVersion = options.currentVersion ?? null;
    const feedUrl = (options.feedUrl ?? process.env.FLYPIC_UPDATE_FEED_URL ?? '').trim() || null;
    const forceEnable = process.env.FLYPIC_FORCE_AUTO_UPDATE === '1';
    const disabledByEnv = options.disabled ?? process.env.FLYPIC_DISABLE_AUTO_UPDATE === '1';
    const isPackaged = options.isPackaged ?? false;

    let status: AutoUpdateStatus = {
        enabled: false,
        state: 'disabled',
        currentVersion,
        availableVersion: null,
        releaseNotes: null,
        progress: null,
        feedUrl,
    };

    const emit = (patch: Partial<AutoUpdateStatus>): AutoUpdateStatus => {
        status = { ...status, ...patch };
        options.onStatusChange?.({ ...status });
        return { ...status };
    };

    const disabledController = (state: 'disabled' | 'unavailable', reason: string): AutoUpdateController => {
        emit({ enabled: false, state, reason });
        log(`Auto-update ${state}: ${reason}`);
        return {
            enabled: false,
            getStatus: () => ({ ...status }),
            checkForUpdates: async () => ({ ...status }),
            downloadUpdate: async () => ({ ...status }),
            quitAndInstall: () => false,
            dispose: () => {},
        };
    };

    if (disabledByEnv) {
        return disabledController('disabled', 'Disabled via FLYPIC_DISABLE_AUTO_UPDATE');
    }
    if (!isPackaged && !forceEnable) {
        return disabledController('disabled', 'Running unpackaged development build');
    }

    const loader = options.loadUpdater ?? defaultLoadUpdater;
    let updater: AutoUpdaterLike | null = null;
    try {
        updater = loader();
    } catch {
        updater = null;
    }
    if (!updater) {
        return disabledController('unavailable', 'electron-updater package is not installed in this build');
    }

    updater.autoDownload = options.autoDownload ?? false;
    updater.autoInstallOnAppQuit = true;
    updater.logger = {
        info: (...args) => log(`Auto-update: ${args.map(String).join(' ')}`),
        warn: (...args) => log(`Auto-update warn: ${args.map(String).join(' ')}`),
        error: (...args) => log(`Auto-update error: ${args.map(String).join(' ')}`),
    };

    if (feedUrl && typeof updater.setFeedURL === 'function') {
        try {
            updater.setFeedURL({ provider: 'generic', url: feedUrl });
            log(`Auto-update feed overridden: ${feedUrl}`);
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            return disabledController('unavailable', `Invalid update feed URL: ${msg}`);
        }
    }

    emit({ enabled: true, state: 'idle', reason: undefined, error: undefined });

    updater.on('checking-for-update', () => {
        emit({ state: 'checking', error: undefined });
        log('Auto-update: checking for updates');
    });

    updater.on('update-available', (rawInfo: unknown) => {
        const info = rawInfo as UpdateReleaseInfo | undefined;
        const version = info?.version ?? null;
        emit({
            state: 'available',
            availableVersion: version,
            releaseNotes: normalizeReleaseNotes(info?.releaseNotes),
            progress: null,
            error: undefined,
        });
        log(`Auto-update: update available (${version ?? 'unknown'})`);
    });

    updater.on('update-not-available', () => {
        emit({ state: 'not-available', availableVersion: null, progress: null, error: undefined });
        log('Auto-update: already up to date');
    });

    updater.on('download-progress', (rawProgress: unknown) => {
        const p = rawProgress as Partial<UpdateDownloadProgress> | undefined;
        emit({
            state: 'downloading',
            progress: {
                percent: Number(p?.percent ?? 0),
                bytesPerSecond: Number(p?.bytesPerSecond ?? 0),
                transferred: Number(p?.transferred ?? 0),
                total: Number(p?.total ?? 0),
            },
        });
    });

    updater.on('update-downloaded', (rawInfo: unknown) => {
        const info = rawInfo as UpdateReleaseInfo | undefined;
        const version = info?.version ?? status.availableVersion;
        emit({
            state: 'downloaded',
            availableVersion: version,
            releaseNotes: normalizeReleaseNotes(info?.releaseNotes) ?? status.releaseNotes,
            progress: status.progress ? { ...status.progress, percent: 100 } : null,
            error: undefined,
        });
        log(`Auto-update: update downloaded (${version ?? 'unknown'}) — ready to install`);
    });

    updater.on('error', (err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        emit({ state: 'error', error: message });
        log(`Auto-update error: ${message}`);
    });

    const checkForUpdates = async (): Promise<AutoUpdateStatus> => {
        emit({ state: 'checking', error: undefined });
        try {
            await updater!.checkForUpdates();
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            emit({ state: 'error', error: message });
            log(`Auto-update check failed: ${message}`);
        }
        return { ...status };
    };

    const downloadUpdate = async (): Promise<AutoUpdateStatus> => {
        if (status.state !== 'available' && status.state !== 'error') {
            return { ...status };
        }
        emit({ state: 'downloading', error: undefined });
        try {
            await updater!.downloadUpdate();
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            emit({ state: 'error', error: message });
            log(`Auto-update download failed: ${message}`);
        }
        return { ...status };
    };

    const quitAndInstall = (): boolean => {
        if (status.state !== 'downloaded') return false;
        log('Auto-update: quitting to install update');
        updater!.quitAndInstall(false, true);
        return true;
    };

    const dispose = () => {
        for (const ev of ['checking-for-update', 'update-available', 'update-not-available', 'download-progress', 'update-downloaded', 'error']) {
            updater?.removeAllListeners?.(ev);
        }
    };

    log(`Auto-update enabled${feedUrl ? ` (feed: ${feedUrl})` : ' (GitHub Releases)'}`);
    if (options.checkOnInit !== false) {
        void checkForUpdates();
    }

    return {
        enabled: true,
        getStatus: () => ({ ...status }),
        checkForUpdates,
        downloadUpdate,
        quitAndInstall,
        dispose,
    };
}
