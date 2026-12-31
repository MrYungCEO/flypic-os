/**
 * Preload — the ONLY bridge between the app's pages and the desktop shell.
 * The renderer has no Node access (contextIsolation on, nodeIntegration off,
 * sandboxed); it gets these functions and nothing else. Everything else
 * (detection, downloads, generation) happens in the Next server over HTTP.
 */

import { contextBridge, ipcRenderer } from 'electron';
import type { AutoUpdateStatus } from './auto-update';

contextBridge.exposeInMainWorld('flypic', {
    isDesktop: true as const,
    version: ipcRenderer.sendSync('flypic:version') as string,
    /** Open an http(s) link in the system browser. */
    openExternal: (url: string): Promise<void> => ipcRenderer.invoke('flypic:open-external', url),
    /** Reveal the logs folder in the file manager. */
    openLogs: (): Promise<void> => ipcRenderer.invoke('flypic:open-logs'),
    /** Native folder picker; resolves with the chosen path or null. */
    chooseFolder: (): Promise<string | null> => ipcRenderer.invoke('flypic:choose-folder'),
    /** Auto-updater controls backed by electron-updater in the main process. */
    updates: {
        status: (): Promise<AutoUpdateStatus | null> => ipcRenderer.invoke('flypic:update-status'),
        check: (): Promise<AutoUpdateStatus | null> => ipcRenderer.invoke('flypic:update-check'),
        download: (): Promise<AutoUpdateStatus | null> => ipcRenderer.invoke('flypic:update-download'),
        install: (): Promise<boolean> => ipcRenderer.invoke('flypic:update-install'),
        onStatus: (cb: (status: AutoUpdateStatus) => void): (() => void) => {
            const listener = (_event: Electron.IpcRendererEvent, status: AutoUpdateStatus) => cb(status);
            ipcRenderer.on('flypic:update-status', listener);
            return () => ipcRenderer.removeListener('flypic:update-status', listener);
        },
    },
});
