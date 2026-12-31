import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { initAutoUpdate, type AutoUpdaterLike, type AutoUpdateStatus } from '../../../electron/auto-update';

class FakeUpdater extends EventEmitter implements AutoUpdaterLike {
    autoDownload = true;
    autoInstallOnAppQuit = false;
    logger: AutoUpdaterLike['logger'] = null;
    feedSet: { provider: 'generic'; url: string } | null = null;
    checks = 0;
    downloads = 0;
    installed = false;

    setFeedURL(options: { provider: 'generic'; url: string }) {
        this.feedSet = options;
    }

    async checkForUpdates() {
        this.checks++;
        this.emit('checking-for-update');
        this.emit('update-available', { version: '0.2.0', releaseNotes: 'Free Apache-2.0 release' });
        return { updateInfo: { version: '0.2.0', releaseNotes: 'Free Apache-2.0 release' } };
    }

    async downloadUpdate() {
        this.downloads++;
        this.emit('download-progress', { percent: 50, bytesPerSecond: 1024, transferred: 500, total: 1000 });
        this.emit('update-downloaded', { version: '0.2.0' });
        return [];
    }

    quitAndInstall() {
        this.installed = true;
    }
}

test('auto-update disables cleanly when unpackaged or explicitly disabled', async () => {
    const logs: string[] = [];
    const dev = initAutoUpdate((m) => logs.push(m), { isPackaged: false, currentVersion: '0.1.0-beta.2' });
    assert.equal(dev.enabled, false);
    assert.equal(dev.getStatus().state, 'disabled');
    assert.equal(dev.quitAndInstall(), false);

    const envDisabled = initAutoUpdate((m) => logs.push(m), { isPackaged: true, disabled: true });
    assert.equal(envDisabled.enabled, false);
    assert.equal(envDisabled.getStatus().state, 'disabled');
});

test('auto-update degrades cleanly when electron-updater is unavailable', async () => {
    const logs: string[] = [];
    const ctrl = initAutoUpdate((m) => logs.push(m), {
        isPackaged: true,
        currentVersion: '0.1.0-beta.2',
        loadUpdater: () => null,
    });
    assert.equal(ctrl.enabled, false);
    assert.equal(ctrl.getStatus().state, 'unavailable');
    assert.match(ctrl.getStatus().reason ?? '', /not installed/i);
});

test('auto-update runs full check -> available -> download -> downloaded -> quitAndInstall lifecycle', async () => {
    const fake = new FakeUpdater();
    const events: AutoUpdateStatus[] = [];
    const logs: string[] = [];
    const ctrl = initAutoUpdate((m) => logs.push(m), {
        isPackaged: true,
        currentVersion: '0.1.0-beta.2',
        feedUrl: 'https://downloads.flypic.ai/desktop',
        checkOnInit: false,
        loadUpdater: () => fake,
        onStatusChange: (s) => events.push(s),
    });

    assert.equal(ctrl.enabled, true);
    assert.equal(fake.autoDownload, false);
    assert.equal(fake.autoInstallOnAppQuit, true);
    assert.deepEqual(fake.feedSet, { provider: 'generic', url: 'https://downloads.flypic.ai/desktop' });
    assert.equal(ctrl.quitAndInstall(), false, 'cannot install before download finishes');

    const checked = await ctrl.checkForUpdates();
    assert.equal(fake.checks, 1);
    assert.equal(checked.state, 'available');
    assert.equal(checked.availableVersion, '0.2.0');
    assert.equal(checked.releaseNotes, 'Free Apache-2.0 release');

    const downloaded = await ctrl.downloadUpdate();
    assert.equal(fake.downloads, 1);
    assert.equal(downloaded.state, 'downloaded');
    assert.equal(downloaded.progress?.percent, 100);

    assert.equal(ctrl.quitAndInstall(), true);
    assert.equal(fake.installed, true);
    assert.ok(events.some((e) => e.state === 'downloading'));
    assert.ok(events.some((e) => e.state === 'downloaded'));
    ctrl.dispose();
});
