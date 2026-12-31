/**
 * FlyPic desktop shell (Electron main process).
 *
 * Launch:  pick a free localhost port → start the Next.js standalone server as a
 * child (this same binary in Node mode, so no separate Node runtime is shipped)
 * → wait until it answers → open the window on it. The server decides where the
 * user lands: the setup wizard on first launch, the Local Studio afterwards.
 *
 * The shell deliberately does very little. Detection, downloads and generation
 * all run in the Next server (one execution path, shared with the web build);
 * the renderer gets a four-function preload bridge and no Node access.
 */

import { app, BrowserWindow, dialog, ipcMain, Menu, shell, type MenuItemConstructorOptions } from 'electron';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { initAutoUpdate, type AutoUpdateController, type AutoUpdateStatus } from './auto-update';

const HOST = '127.0.0.1';
const READY_TIMEOUT_MS = 90_000;
const BG = '#08080c';

let mainWindow: BrowserWindow | null = null;
let server: ChildProcess | null = null;
let serverUrl = '';
let quitting = false;
let autoUpdaterController: AutoUpdateController | null = null;

// Dev / test runs can point the app at a separate data folder (never used by a packaged build's users).
if (process.env.FLYPIC_USER_DATA) app.setPath('userData', process.env.FLYPIC_USER_DATA);

// ── Paths + logging ─────────────────────────────────────────────────────────

const userData = () => app.getPath('userData');
const logsDir = () => path.join(userData(), 'logs');

/** One JSON object per line — same file and shape as the server's appLog(). */
function log(level: 'info' | 'warn' | 'error', msg: string, data?: Record<string, unknown>) {
    try {
        fs.mkdirSync(logsDir(), { recursive: true });
        const now = new Date();
        const line = JSON.stringify({ t: now.toISOString(), level, scope: 'shell', msg, ...(data ? { data } : {}) });
        fs.appendFileSync(path.join(logsDir(), `flypic-${now.toISOString().slice(0, 10)}.log`), `${line}\n`);
    } catch { /* logging must never crash the app */ }
    if (!app.isPackaged) console.log(`[shell] ${level}: ${msg}`, data ?? '');
}

/** Raw stdout/stderr of the Next server, kept apart from the structured log. */
function serverLogStream(): fs.WriteStream | null {
    try {
        fs.mkdirSync(logsDir(), { recursive: true });
        return fs.createWriteStream(path.join(logsDir(), `server-${new Date().toISOString().slice(0, 10)}.log`), { flags: 'a' });
    } catch {
        return null;
    }
}

/**
 * Optional `<userData>/flypic.env` (KEY=value lines) for runtime settings such
 * as COMFYUI_URL or cloud keys. Real environment variables win. Values are
 * never logged.
 */
function loadEnvFile(): string[] {
    const file = path.join(userData(), 'flypic.env');
    const loaded: string[] = [];
    try {
        for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
            const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(raw);
            if (!m || raw.trimStart().startsWith('#')) continue;
            if (process.env[m[1]] !== undefined) continue;
            process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
            loaded.push(m[1]);
        }
    } catch { /* no env file — the normal case */ }
    return loaded;
}

// ── The Next server ─────────────────────────────────────────────────────────

function freePort(): Promise<number> {
    return new Promise((resolve, reject) => {
        const probe = net.createServer();
        probe.unref();
        probe.on('error', reject);
        probe.listen(0, HOST, () => {
            const { port } = probe.address() as net.AddressInfo;
            probe.close(() => resolve(port));
        });
    });
}

/**
 * Next nests `server.js` under the app's path relative to its tracing root, so
 * its location inside the staged folder isn't fixed — walk for it.
 */
function findServerJs(root: string): string | null {
    const queue = [root];
    for (let depth = 0; queue.length && depth < 4000; depth++) {
        const dir = queue.shift()!;
        let entries: fs.Dirent[];
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
        if (entries.some(e => e.isFile() && e.name === 'server.js') && entries.some(e => e.isDirectory() && e.name === '.next')) {
            return path.join(dir, 'server.js');
        }
        for (const e of entries) {
            if (e.isDirectory() && e.name !== 'node_modules' && e.name !== '.next' && e.name !== 'public') queue.push(path.join(dir, e.name));
        }
    }
    return null;
}

function serverRoot(): string {
    if (process.env.FLYPIC_SERVER_DIR) return process.env.FLYPIC_SERVER_DIR;
    return app.isPackaged ? path.join(process.resourcesPath, 'app-server') : path.join(__dirname, '..', '..', '.next', 'standalone');
}

function ping(url: string): Promise<boolean> {
    return new Promise((resolve) => {
        const req = http.get(url, { timeout: 2_000 }, (res) => {
            res.resume();
            // Any HTTP answer means the server is up (a 404 still proves it is listening).
            resolve((res.statusCode ?? 500) < 500);
        });
        req.on('error', () => resolve(false));
        req.on('timeout', () => { req.destroy(); resolve(false); });
    });
}

async function waitUntilReady(url: string, child: ChildProcess | null): Promise<void> {
    const deadline = Date.now() + READY_TIMEOUT_MS;
    while (Date.now() < deadline) {
        if (child && child.exitCode !== null) throw new Error(`The app's engine stopped while starting (exit code ${child.exitCode}).`);
        if (await ping(`${url}/api/local/setup/state`)) return;
        await new Promise(r => setTimeout(r, 300));
    }
    throw new Error('The app took too long to start.');
}

async function startServer(): Promise<string> {
    // Dev: attach to an already-running `next dev` instead of spawning a second one.
    if (process.env.FLYPIC_DESKTOP_DEV_URL) {
        const url = process.env.FLYPIC_DESKTOP_DEV_URL.replace(/\/+$/, '');
        log('info', 'Attaching to dev server', { url });
        await waitUntilReady(url, null);
        return url;
    }

    const root = serverRoot();
    const serverJs = findServerJs(root);
    if (!serverJs) throw new Error(`FlyPic's files are incomplete (no server found under ${root}). Please reinstall FlyPic.`);

    const port = await freePort();
    const url = `http://${HOST}:${port}`;
    const out = serverLogStream();
    const child = spawn(process.execPath, [serverJs], {
        cwd: path.dirname(serverJs),
        env: {
            ...process.env,
            ELECTRON_RUN_AS_NODE: '1',
            NODE_ENV: 'production',
            PORT: String(port),
            HOSTNAME: HOST,
            FLYPIC_DESKTOP: '1',
            FLYPIC_APP_VERSION: app.getVersion(),
            FLYPIC_LOCAL_SETUP: 'on',
            FLYPIC_USER_DATA: userData(),
            // Renders stay on this computer unless the owner configured cloud storage.
            FLYPIC_LOCAL_STORAGE: process.env.FLYPIC_LOCAL_STORAGE || (process.env.BLOB_READ_WRITE_TOKEN ? 'auto' : 'disk'),
            NEXT_TELEMETRY_DISABLED: '1',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
    });
    server = child;
    child.stdout?.on('data', d => out?.write(d));
    child.stderr?.on('data', d => out?.write(d));
    child.on('exit', (code, signal) => {
        log(quitting ? 'info' : 'error', 'Server exited', { code, signal });
        out?.end();
        if (server === child) server = null;
        if (!quitting && mainWindow) void onServerCrash(code);
    });
    log('info', 'Server starting', { serverJs, port });
    await waitUntilReady(url, child);
    log('info', 'Server ready', { url });
    return url;
}

/**
 * Tell the local-provider worker to deregister from FlyPic cloud before the
 * server goes down, so the cloud stops routing jobs here at once (instead of
 * waiting for missed heartbeats). Best-effort, capped at 3 s.
 */
function stopLocalProvider(): Promise<void> {
    if (!serverUrl) return Promise.resolve();
    return new Promise((resolve) => {
        const req = http.request(`${serverUrl}/api/local/provider`, { method: 'POST', timeout: 3_000, headers: { 'Content-Type': 'application/json' } }, (res) => {
            res.resume();
            res.on('end', () => resolve());
        });
        req.on('timeout', () => { req.destroy(); resolve(); });
        req.on('error', () => resolve());
        req.end(JSON.stringify({ action: 'stop' }));
    });
}

function stopServer(): Promise<void> {
    const child = server;
    if (!child || child.exitCode !== null) return Promise.resolve();
    return new Promise((resolve) => {
        const force = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* already gone */ } }, 5_000);
        child.once('exit', () => { clearTimeout(force); resolve(); });
        try { child.kill(process.platform === 'win32' ? undefined : 'SIGTERM'); } catch { resolve(); }
    });
}

// ── Dialogs ─────────────────────────────────────────────────────────────────

/** Friendly error with an "Open logs" way out; resolves with the button the user picked. */
async function errorDialog(title: string, message: string, buttons: string[]): Promise<string> {
    const all = [...buttons, 'Open logs'];
    for (;;) {
        const opts = { type: 'error' as const, title: 'FlyPic', message: title, detail: message, buttons: all, defaultId: 0, cancelId: buttons.length - 1, noLink: true };
        const { response } = mainWindow ? await dialog.showMessageBox(mainWindow, opts) : await dialog.showMessageBox(opts);
        if (all[response] !== 'Open logs') return all[response];
        await shell.openPath(logsDir());
    }
}

async function onServerCrash(code: number | null) {
    const choice = await errorDialog(
        'FlyPic stopped unexpectedly',
        `The part of FlyPic that does the work closed by itself${code === null ? '' : ` (code ${code})`}. Your downloads and pictures are safe.`,
        ['Restart FlyPic', 'Quit'],
    );
    if (choice === 'Restart FlyPic') {
        app.relaunch();
    }
    app.quit();
}

// ── Window ──────────────────────────────────────────────────────────────────

const SPLASH = `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><meta charset="utf-8"><title>FlyPic</title>
<body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:${BG};color:#fff;font:15px system-ui,sans-serif">
<div style="text-align:center"><div style="font-size:22px;font-weight:600;margin-bottom:8px">FlyPic</div><div style="opacity:.55">Starting up…</div></div>`)}`;

function isAppUrl(url: string): boolean {
    return !!serverUrl && url.startsWith(`${serverUrl}/`);
}

function openExternalSafe(url: string) {
    // http(s) only: a page must never be able to launch arbitrary URI handlers.
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    else log('warn', 'Blocked non-http external link', { url: url.slice(0, 80) });
}

function createWindow(): BrowserWindow {
    const win = new BrowserWindow({
        width: 1280,
        height: 860,
        minWidth: 760,
        minHeight: 560,
        backgroundColor: BG,
        title: 'FlyPic',
        show: false,
        autoHideMenuBar: true,
        icon: process.platform === 'linux' ? path.join(__dirname, '..', 'build', 'icon.png') : undefined,
        webPreferences: {
            preload: path.join(__dirname, 'preload.cjs'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true,
        },
    });
    win.once('ready-to-show', () => win.show());
    win.webContents.setWindowOpenHandler(({ url }) => {
        if (isAppUrl(url)) return { action: 'allow' };
        openExternalSafe(url);
        return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (event, url) => {
        if (isAppUrl(url) || url.startsWith('data:text/html')) return;
        event.preventDefault();
        openExternalSafe(url);
    });
    win.webContents.on('render-process-gone', (_e, details) => log('error', 'Renderer gone', { reason: details.reason }));
    win.on('closed', () => { if (mainWindow === win) mainWindow = null; });
    return win;
}

function buildMenu() {
    const go = (p: string) => () => { if (serverUrl) void mainWindow?.loadURL(`${serverUrl}${p}`); };
    const template: MenuItemConstructorOptions[] = [
        ...(process.platform === 'darwin' ? [{ role: 'appMenu' as const }] : []),
        { role: 'editMenu' },
        {
            label: 'View',
            submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }, { type: 'separator' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { type: 'separator' }, { role: 'toggleDevTools' }],
        },
        {
            label: 'Help',
            submenu: [
                { label: 'Local Studio', click: go('/desktop') },
                { label: 'Run setup again…', click: go('/setup') },
                { type: 'separator' },
                { label: 'Check for updates…', click: () => void autoUpdaterController?.checkForUpdates() },
                { label: 'Open logs', click: () => void shell.openPath(logsDir()) },
            ],
        },
    ];
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function registerIpc() {
    ipcMain.on('flypic:version', (event) => { event.returnValue = app.getVersion(); });
    ipcMain.handle('flypic:open-external', (_e, url: unknown) => { if (typeof url === 'string') openExternalSafe(url); });
    ipcMain.handle('flypic:open-logs', async () => {
        fs.mkdirSync(logsDir(), { recursive: true });
        await shell.openPath(logsDir());
    });
    ipcMain.handle('flypic:choose-folder', async () => {
        if (!mainWindow) return null;
        const res = await dialog.showOpenDialog(mainWindow, { title: 'Choose your ComfyUI folder', properties: ['openDirectory'] });
        return res.canceled ? null : res.filePaths[0] ?? null;
    });
    ipcMain.handle('flypic:update-status', (): AutoUpdateStatus | null => autoUpdaterController?.getStatus() ?? null);
    ipcMain.handle('flypic:update-check', async (): Promise<AutoUpdateStatus | null> => {
        return autoUpdaterController ? autoUpdaterController.checkForUpdates() : null;
    });
    ipcMain.handle('flypic:update-download', async (): Promise<AutoUpdateStatus | null> => {
        return autoUpdaterController ? autoUpdaterController.downloadUpdate() : null;
    });
    ipcMain.handle('flypic:update-install', (): boolean => {
        return autoUpdaterController ? autoUpdaterController.quitAndInstall() : false;
    });
}

// ── Lifecycle ───────────────────────────────────────────────────────────────

async function boot() {
    log('info', 'FlyPic starting', { version: app.getVersion(), platform: process.platform, arch: process.arch, packaged: app.isPackaged, envFileKeys: loadEnvFile() });
    registerIpc();
    buildMenu();
    autoUpdaterController = initAutoUpdate(message => log('info', message), {
        isPackaged: app.isPackaged,
        currentVersion: app.getVersion(),
        onStatusChange: (status) => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('flypic:update-status', status);
            }
        },
    });

    mainWindow = createWindow();
    void mainWindow.loadURL(SPLASH);
    for (;;) {
        try {
            serverUrl = await startServer();
            break;
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            log('error', 'Server failed to start', { message });
            await stopServer();
            const choice = await errorDialog('FlyPic couldn’t start', message, ['Try again', 'Quit']);
            if (choice !== 'Try again') { app.quit(); return; }
        }
    }
    // /desktop sends first-time users to the setup wizard by itself.
    await mainWindow?.loadURL(`${serverUrl}/desktop`).catch(err => log('error', 'Could not load the app page', { message: String(err) }));
}

if (!app.requestSingleInstanceLock()) {
    app.quit();
} else {
    app.on('second-instance', () => {
        if (!mainWindow) return;
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
    });
    app.whenReady().then(boot).catch((err) => {
        log('error', 'Boot failed', { message: String(err) });
        app.quit();
    });
    app.on('window-all-closed', () => app.quit());
    app.on('before-quit', (event) => {
        if (quitting) return;
        quitting = true;
        if (!server) return;
        // Hold the quit until the Next server has shut down, so no orphan keeps the port (or a download) alive.
        event.preventDefault();
        void stopLocalProvider().then(stopServer).finally(() => app.quit());
    });
    process.on('uncaughtException', (err) => log('error', 'Uncaught exception', { message: err.message, stack: err.stack }));
}
