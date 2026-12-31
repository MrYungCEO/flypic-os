#!/usr/bin/env node
/**
 * Build the FlyPic desktop app:  pnpm desktop:build [flags]
 *
 *   1. next build        standalone server (FLYPIC_DESKTOP_BUILD=1)
 *   2. stage             standalone tree + .next/static + public → <out>/stage, no .env files
 *   3. esbuild           electron/main.ts + preload.ts → electron/dist/*.cjs
 *   4. electron-builder  installer for this OS (AppImage / nsis / dmg)
 *
 * Flags
 *   --linux | --win | --mac   target OS (default: this machine's)
 *   --dir                     unpacked app only, no installer (fast smoke test)
 *   --skip-next               reuse the existing .next/standalone
 *   --local-only              build with NO cloud sign-in baked in (pure offline app)
 *
 * Env
 *   FLYPIC_DESKTOP_OUT            output folder (default <repo>/dist-desktop)
 *   FLYPIC_SKIP_PRISMA_GENERATE=1 skip `prisma generate` (shared node_modules / worktrees)
 *
 * Nothing here signs, notarizes, publishes or uploads anything.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const electronDir = path.join(root, 'electron');
const args = new Set(process.argv.slice(2));
const outDir = path.resolve(process.env.FLYPIC_DESKTOP_OUT || path.join(root, 'dist-desktop'));
const stageDir = path.join(outDir, 'stage');
const bin = (dir, name) => path.join(dir, 'node_modules', '.bin', process.platform === 'win32' ? `${name}.cmd` : name);

function step(title) {
    console.log(`\n\x1b[35m▸ ${title}\x1b[0m`);
}

function run(cmd, cmdArgs, opts = {}) {
    const res = spawnSync(cmd, cmdArgs, { stdio: 'inherit', cwd: root, shell: process.platform === 'win32', ...opts, env: { ...process.env, ...opts.env } });
    if (res.status !== 0) {
        console.error(`\n✗ ${path.basename(cmd)} ${cmdArgs.join(' ')} failed (exit ${res.status ?? res.signal})`);
        process.exit(res.status || 1);
    }
}

function findServerDir(dir, depth = 0) {
    if (depth > 8) return null;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    if (entries.some(e => e.name === 'server.js') && entries.some(e => e.name === '.next')) return dir;
    for (const e of entries) {
        if (!e.isDirectory() || e.name === 'node_modules' || e.name === '.next') continue;
        const hit = findServerDir(path.join(dir, e.name), depth + 1);
        if (hit) return hit;
    }
    return null;
}

/** Secret values from the project's .env files — used to prove none of them ended up in the bundle. */
function secretValues() {
    const out = [];
    for (const name of fs.readdirSync(root)) {
        if (!/^\.env(\..+)?$/.test(name)) continue;
        for (const line of fs.readFileSync(path.join(root, name), 'utf8').split(/\r?\n/)) {
            const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
            // Credentials only: public ids / URLs (plan ids, APP_URL, a Sentry DSN) legitimately appear in code.
            if (!m || m[1].startsWith('NEXT_PUBLIC_') || !/SECRET|TOKEN|PASSWORD|PRIVATE|DATABASE_URL|(^|_)KEY$|API_KEY/.test(m[1])) continue;
            const value = m[2].replace(/^(['"])(.*)\1$/, '$2');
            if (value.length >= 16) out.push({ key: m[1], value });
        }
    }
    return out;
}

/** Live credentials by shape — catches keys hardcoded in source, which no .env value would match. */
const CREDENTIAL_SHAPES = [
    ['FlyPic API token', /fp_live_[A-Za-z0-9_-]{16,}/],
    ['OpenRouter key', /sk-or-v1-[A-Za-z0-9]{32,}/],
    ['Stripe/Clerk live secret', /\bsk_live_[A-Za-z0-9]{16,}/],
    ['Replicate token', /\br8_[A-Za-z0-9]{30,}/],
    ['Vercel Blob token', /vercel_blob_rw_[A-Za-z0-9]{16,}/],
    ['private key', /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/],
];

function scanForSecrets(dir, secrets, hits = []) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
            if (e.name !== 'node_modules') scanForSecrets(full, secrets, hits);
        } else if (/\.(js|mjs|cjs|json|html|txt|rsc|body|meta)$/.test(e.name) && fs.statSync(full).size < 20_000_000) {
            const text = fs.readFileSync(full, 'utf8');
            for (const s of secrets) if (text.includes(s.value)) hits.push(`${s.key} in ${path.relative(stageDir, full)}`);
            for (const [label, re] of CREDENTIAL_SHAPES) {
                const m = text.match(re);
                if (m && !/placeholder|paste|your|x{6}/i.test(m[0])) hits.push(`${label} (hardcoded) in ${path.relative(stageDir, full)}`);
            }
        }
    }
    return hits;
}

// ── 1. Next standalone build ────────────────────────────────────────────────
const buildEnv = {
    FLYPIC_DESKTOP_BUILD: '1',
    NEXT_PUBLIC_FLYPIC_DESKTOP: '1',
    NEXT_TELEMETRY_DISABLED: '1',
    // An explicit empty value beats .env files: the app is built with no cloud sign-in at all.
    ...(args.has('--local-only') ? { NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: '' } : {}),
};
if (!args.has('--skip-next')) {
    if (process.env.FLYPIC_SKIP_PRISMA_GENERATE !== '1') {
        step('prisma generate');
        run(bin(root, 'prisma'), ['generate']);
    }
    step(`next build (standalone${args.has('--local-only') ? ', local-only' : ''})`);
    run(bin(root, 'next'), ['build'], { env: buildEnv });
}

// ── 2. Stage ────────────────────────────────────────────────────────────────
step('Staging the server');
const standalone = path.join(root, '.next', 'standalone');
if (!fs.existsSync(standalone)) {
    console.error(`✗ ${standalone} is missing — run without --skip-next.`);
    process.exit(1);
}
fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });
// pnpm hoist links (node_modules/.pnpm/node_modules/<pkg>) whose target the tracer didn't copy
// dangle — nothing can load them at runtime, but they make the dereferencing copy below throw.
const dangling = removeDanglingLinks(standalone);
if (dangling.length) console.log(`  dropped ${dangling.length} dangling link(s): ${dangling.slice(0, 5).map(p => path.relative(standalone, p)).join(', ')}${dangling.length > 5 ? ', …' : ''}`);
// A node_modules that mixes npm-installed top-level packages with pnpm's store (shared worktrees)
// confuses the tracer: it copies only package.json for some packages (@next/env, sharp, debug, …)
// and the packaged server dies at boot with MODULE_NOT_FOUND. Copy those packages in full.
const repaired = repairPartialPackages(standalone, fs.realpathSync(path.join(root, 'node_modules')));
if (repaired.length) console.log(`  completed ${repaired.length} partially traced package(s): ${repaired.slice(0, 8).join(', ')}${repaired.length > 8 ? ', …' : ''}`);
// dereference: symlinked node_modules (pnpm, shared worktrees) become real files in the package.
fs.cpSync(standalone, stageDir, { recursive: true, dereference: true });
const serverDir = findServerDir(stageDir);
if (!serverDir) {
    console.error(`✗ No server.js found under ${stageDir}`);
    process.exit(1);
}
// When the tracing root sits above several checkouts (worktrees sharing node_modules), the
// dereferenced copy above holds every checkout's node_modules. The server resolves only its own.
if (serverDir !== stageDir && fs.existsSync(path.join(serverDir, 'node_modules'))) {
    let keep = serverDir;
    while (path.dirname(keep) !== stageDir && keep !== stageDir) keep = path.dirname(keep);
    for (const name of fs.readdirSync(stageDir)) {
        if (path.join(stageDir, name) === keep) continue;
        fs.rmSync(path.join(stageDir, name), { recursive: true, force: true });
        console.log(`  dropped sibling ${name}/`);
    }
}
// Standalone leaves these out on purpose (a CDN serves them on the web); the desktop app has no CDN.
fs.cpSync(path.join(root, '.next', 'static'), path.join(serverDir, '.next', 'static'), { recursive: true });
fs.cpSync(path.join(root, 'public'), path.join(serverDir, 'public'), { recursive: true });
// Next 16 standalone can omit root instrumentation.js + its chunks; ensure it ships so
// instrumentation.ts (local-provider auto-start on boot) always executes in packaged builds.
const instSrc = path.join(root, '.next', 'server', 'instrumentation.js');
const instDst = path.join(serverDir, '.next', 'server', 'instrumentation.js');
if (fs.existsSync(instSrc) && !fs.existsSync(instDst)) {
    fs.cpSync(instSrc, instDst);
    const instDirSrc = path.join(root, '.next', 'server', 'instrumentation');
    if (fs.existsSync(instDirSrc)) fs.cpSync(instDirSrc, path.join(serverDir, '.next', 'server', 'instrumentation'), { recursive: true });
    const nftPath = `${instSrc}.nft.json`;
    let copiedChunks = 0;
    if (fs.existsSync(nftPath)) {
        const nft = JSON.parse(fs.readFileSync(nftPath, 'utf8'));
        for (const rel of nft.files ?? []) {
            if (typeof rel !== 'string' || !rel.startsWith('./chunks/')) continue;
            const src = path.join(root, '.next', 'server', rel);
            const dst = path.join(serverDir, '.next', 'server', rel);
            if (fs.existsSync(src) && !fs.existsSync(dst)) {
                fs.mkdirSync(path.dirname(dst), { recursive: true });
                fs.cpSync(src, dst);
                copiedChunks++;
            }
        }
    }
    console.log(`  copied instrumentation.js (+ ${copiedChunks} chunk(s)) into standalone server`);
}
// Ship only what the server runs on. If the tracer ever pulls in the whole project (it warns
// "traced unintentionally"), stray files — backups, exports, databases — are dropped here.
const KEEP = new Set(['server.js', 'package.json', '.next', 'node_modules', 'public']);
for (const name of fs.readdirSync(serverDir)) {
    if (KEEP.has(name)) continue;
    fs.rmSync(path.join(serverDir, name), { recursive: true, force: true });
    console.log(`  dropped ${name}`);
}
// Next copies .env files next to server.js. They must never ship.
for (const dir of new Set([serverDir, stageDir])) {
    for (const name of fs.readdirSync(dir)) {
        if (/^\.env(\..+)?$/.test(name)) {
            fs.rmSync(path.join(dir, name));
            console.log(`  removed ${path.relative(stageDir, path.join(dir, name)) || name}`);
        }
    }
}
const target = args.has('--win') ? '--win' : args.has('--mac') ? '--mac' : args.has('--linux') ? '--linux'
    : process.platform === 'win32' ? '--win' : process.platform === 'darwin' ? '--mac' : '--linux';

// ── 2b. Cross-building for Windows: swap the host's native binaries ─────────
// The staged node_modules carry this machine's natives (sharp, Prisma engine). A Windows
// package built on Linux needs the win32-x64 builds instead, or the server dies on first use.
if (target === '--win' && process.platform !== 'win32') {
    step('Swapping native modules for win32-x64');
    retargetNativesForWindows(serverDir);
}

const leaked = scanForSecrets(stageDir, secretValues());
if (leaked.length) {
    console.error(`✗ Secrets (.env values or hardcoded credentials) were found in the staged app:\n  ${[...new Set(leaked)].slice(0, 20).join('\n  ')}`);
    process.exit(1);
}
console.log(`  server: ${path.relative(stageDir, path.join(serverDir, 'server.js'))}  (no .env files, no secret values)`);

// ── 3. Electron main + preload ──────────────────────────────────────────────
step('Bundling the Electron shell');
if (!fs.existsSync(bin(electronDir, 'electron-builder'))) {
    console.error('✗ Electron tooling is not installed. Run: pnpm desktop:install');
    process.exit(1);
}
for (const entry of ['main', 'preload']) {
    run(bin(root, 'esbuild'), [
        path.join(electronDir, `${entry}.ts`), '--bundle', '--platform=node', '--target=node20', '--format=cjs',
        '--external:electron', '--external:electron-updater', `--outfile=${path.join(electronDir, 'dist', `${entry}.cjs`)}`, '--log-level=warning',
    ]);
}

// ── 4. Package ──────────────────────────────────────────────────────────────
step(`electron-builder ${target}${args.has('--dir') ? ' --dir' : ''}`);
run(bin(electronDir, 'electron-builder'), [
    '--config', 'electron-builder.yml', target, ...(args.has('--dir') ? ['--dir'] : []), '--publish', 'never',
], {
    cwd: electronDir,
    env: {
        // electron-builder resolves `from` against the project dir, even for absolute paths.
        FLYPIC_STAGE_DIR: path.relative(electronDir, stageDir),
        FLYPIC_DESKTOP_OUT: outDir,
        // No certificate configured → build unsigned instead of searching the keychain.
        ...(process.env.CSC_LINK ? {} : { CSC_IDENTITY_AUTO_DISCOVERY: 'false' }),
    },
});

// AppImage: static runtime (no libfuse2) + sandbox-probing AppRun, so it starts on stock Ubuntu 24.04.
if (target === '--linux' && !args.has('--dir')) {
    step('Finalizing the AppImage (static runtime + sandbox probe)');
    for (const name of fs.readdirSync(outDir)) {
        if (name.endsWith('.AppImage')) run(process.execPath, [path.join(electronDir, 'scripts', 'appimage-finalize.mjs'), path.join(outDir, name)]);
    }
}

// A package without the server would open to an error dialog — catch that here, not on a user's machine.
for (const name of fs.readdirSync(outDir)) {
    const resources = name.endsWith('.app') ? path.join(outDir, name, 'Contents', 'Resources') : path.join(outDir, name, 'resources');
    if (!/unpacked$|\.app$|^mac/.test(name) || !fs.existsSync(resources)) continue;
    if (!fs.existsSync(path.join(resources, 'app-server')) || !findServerDir(path.join(resources, 'app-server'))) {
        console.error(`✗ ${path.join(resources, 'app-server')} has no server.js — the package is broken.`);
        process.exit(1);
    }
    console.log(`  verified: ${path.relative(outDir, path.join(resources, 'app-server'))} contains the server`);
}

step('Done');
for (const name of fs.readdirSync(outDir)) {
    if (/\.(AppImage|deb|tar\.gz|exe|dmg|zip)$/.test(name)) console.log(`  ${path.join(outDir, name)}  (${(fs.statSync(path.join(outDir, name)).size / 1024 ** 2).toFixed(0)} MB)`);
}
if (!process.env.CSC_LINK) console.log('  Unsigned build (no CSC_LINK) — fine for testing, not for release.');

/** Delete symlinks whose target doesn't exist (walks real directories only). Returns their paths. */
function removeDanglingLinks(dir) {
    const removed = [];
    const walk = (d) => {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
            const p = path.join(d, e.name);
            if (e.isSymbolicLink()) {
                if (!fs.existsSync(p)) { fs.unlinkSync(p); removed.push(p); }
            } else if (e.isDirectory()) walk(p);
        }
    };
    walk(dir);
    return removed;
}

/** Replace linux sharp + Prisma engine binaries with win32-x64 ones; fail on any unknown native. */
function retargetNativesForWindows(dir) {
    const cache = path.join(outDir, '.cache');
    fs.mkdirSync(cache, { recursive: true });
    const nodeModules = path.join(dir, 'node_modules');
    const all = [];
    const walk = (d) => {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
            const p = path.join(d, e.name);
            if (e.isDirectory()) walk(p);
            else all.push(p);
        }
    };
    walk(nodeModules);

    // sharp: drop every @img/sharp-{linux,linuxmusl}-* package, add @img/sharp-win32-x64 next to sharp's own @img.
    const imgDirs = new Set(all.filter(f => /[\\/]@img[\\/]sharp-(libvips-)?linux(musl)?-x64[\\/]/.test(f)).map(f => f.replace(/([\\/]@img)[\\/].*$/, '$1')));
    if (imgDirs.size) {
        const sharpPkg = all.find(f => /[\\/]node_modules[\\/]sharp[\\/]package\.json$/.test(f));
        const version = JSON.parse(fs.readFileSync(sharpPkg, 'utf8')).optionalDependencies['@img/sharp-win32-x64'];
        const tgz = path.join(cache, `img-sharp-win32-x64-${version}.tgz`);
        if (!fs.existsSync(tgz)) run('npm', ['pack', `@img/sharp-win32-x64@${version}`, '--pack-destination', cache, '--silent']);
        if (!fs.existsSync(tgz)) { console.error(`✗ npm pack did not produce ${tgz}`); process.exit(1); }
        for (const img of imgDirs) {
            for (const name of fs.readdirSync(img)) if (/^sharp-(libvips-)?linux(musl)?-x64$/.test(name)) fs.rmSync(path.join(img, name), { recursive: true, force: true });
            const dest = path.join(img, 'sharp-win32-x64');
            fs.mkdirSync(dest, { recursive: true });
            run('tar', ['-xzf', tgz, '-C', dest, '--strip-components=1']);
        }
        console.log(`  sharp → @img/sharp-win32-x64@${version} in ${imgDirs.size} place(s)`);
    }

    // Prisma: the library engine sits next to the generated client.
    const engines = all.filter(f => /libquery_engine-.*\.so\.node$/.test(f));
    if (engines.length) {
        const versionPkg = all.find(f => /[\\/]@prisma[\\/]engines-version[\\/]package\.json$/.test(f))
            ?? path.join(root, 'node_modules', '@prisma', 'engines-version', 'package.json');
        const hash = JSON.parse(fs.readFileSync(versionPkg, 'utf8')).prisma.enginesVersion;
        const dll = path.join(cache, `query_engine-windows-${hash}.dll.node`);
        if (!fs.existsSync(dll)) {
            run('sh', ['-c', `curl -fsSL "https://binaries.prisma.sh/all_commits/${hash}/windows/query_engine.dll.node.gz" | gunzip > "${dll}.tmp" && mv "${dll}.tmp" "${dll}"`]);
        }
        for (const so of engines) {
            fs.copyFileSync(dll, path.join(path.dirname(so), 'query_engine-windows.dll.node'));
            fs.rmSync(so);
        }
        console.log(`  prisma → query_engine-windows.dll.node (${hash.slice(0, 8)}) in ${engines.length} place(s)`);
    }

    const leftovers = [];
    walk2(nodeModules, leftovers);
    if (leftovers.length) {
        console.error(`✗ Native files with no Windows replacement:\n  ${leftovers.slice(0, 20).join('\n  ')}`);
        process.exit(1);
    }
    function walk2(d, out) {
        for (const e of fs.readdirSync(d, { withFileTypes: true })) {
            const p = path.join(d, e.name);
            if (e.isDirectory()) walk2(p, out);
            else if (/\.so(\.\d+)*$|\.so\.node$|\.dylib$/.test(e.name) || (e.name.endsWith('.node') && !/win32|windows/.test(p))) out.push(path.relative(dir, p));
        }
    }
}

/**
 * For every real (non-symlink) node_modules in the standalone tree, find packages the tracer left
 * as a bare package.json and copy them whole from the project's real node_modules. Returns names.
 */
function repairPartialPackages(standaloneDir, realModules) {
    const fixed = new Set();
    const packagesIn = (modules) => fs.readdirSync(modules, { withFileTypes: true }).flatMap((e) => {
        if (e.name === '.pnpm' || e.name.startsWith('.')) return [];
        if (e.name.startsWith('@') && e.isDirectory()) return fs.readdirSync(path.join(modules, e.name)).map(n => `${e.name}/${n}`);
        return [e.name];
    });
    const visit = (dir, depth) => {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            if (!e.isDirectory() || e.isSymbolicLink()) continue;
            const p = path.join(dir, e.name);
            if (e.name === 'node_modules') {
                for (const name of packagesIn(p)) {
                    const staged = path.join(p, name);
                    const st = fs.lstatSync(staged);
                    if (st.isSymbolicLink() || !st.isDirectory()) continue;
                    const entries = fs.readdirSync(staged);
                    if (entries.length !== 1 || entries[0] !== 'package.json') continue;
                    const source = path.join(realModules, name);
                    if (!fs.existsSync(source) || fs.readdirSync(source).length <= 1) continue;
                    fs.cpSync(source, staged, { recursive: true, dereference: true });
                    fixed.add(name);
                }
                // @prisma/client loads the generated client from node_modules/.prisma, which the tracer skips.
                const generated = path.join(realModules, '.prisma', 'client');
                if (fs.existsSync(path.join(p, '@prisma', 'client')) && !fs.existsSync(path.join(p, '.prisma', 'client')) && fs.existsSync(generated)) {
                    fs.cpSync(generated, path.join(p, '.prisma', 'client'), { recursive: true, dereference: true });
                    fixed.add('.prisma/client');
                }
            } else if (depth < 2 && e.name !== '.next') {
                visit(p, depth + 1);
            }
        }
    };
    visit(standaloneDir, 0);
    return [...fixed];
}
