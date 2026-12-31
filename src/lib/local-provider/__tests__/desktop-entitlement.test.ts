/**
 * FlyPic Desktop local models are included on Free (and Starter/Pro/Admin) as
 * well as offline guest desktop mode with zero Pro paywall. Authentication is
 * still enforced for cloud worker endpoints (signed-out register → 401).
 * In-memory DB, no network.
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { clock, fakePrisma, resetDb, rows, seedUser } from '../../provider-jobs/__tests__/fake-db';
import { registerWorker, heartbeatWorker, localStatusForUser } from '../workers';
import { routeLocalGeneration } from '../route';
import { claimLocalJob } from '../../provider-jobs/local';
import { localEntitlement } from '../entitlement';

const ld = () => ({ prisma: fakePrisma, now: () => clock.now });
const machine = (id = 'm-1') => ({ machineId: id, name: 'Desk', comfyuiUp: true, models: [{ modelId: 'motion-swap', type: 'video' }] });
const VIDEO = 'https://flypic-media.fly.storage.tigris.dev/uploads/drive.mp4';
const IMG = 'https://flypic-media.fly.storage.tigris.dev/uploads/char.png';

beforeEach(() => resetDb());

test('register: Free, Starter, blank status, and unknown users are all entitled (no Pro paywall)', async () => {
    seedUser('u_free', 'free');
    seedUser('u_starter', 'starter');
    seedUser('u_blank', null);
    for (const u of ['u_free', 'u_starter', 'u_blank', 'u_missing']) {
        const res = await registerWorker(u, machine(`m-${u}`), ld());
        assert.equal(res.status, 200, u);
        assert.ok((res.body as any).workerId, u);
    }
    assert.equal(rows('localWorker').length, 4);
});

test('register: Pro, legacy Creator/Studio and admins are also allowed', async () => {
    seedUser('u_pro', 'pro');
    seedUser('u_creator', 'creator');
    seedUser('u_studio', 'studio');
    seedUser('u_admin', 'free', 'admin');
    for (const u of ['u_pro', 'u_creator', 'u_studio', 'u_admin']) {
        const res = await registerWorker(u, machine(`m-${u}`), ld());
        assert.equal(res.status, 200, u);
        assert.ok((res.body as any).workerId, u);
    }
    assert.equal(rows('localWorker').length, 4);
});

test('register still requires auth before entitlement checks', async () => {
    assert.equal((await registerWorker(null, machine(), ld())).status, 401);
});

test('offline guest mode (no user / no DB) resolves entitled=true on Free tier', async () => {
    const guest = await localEntitlement(null, null);
    assert.deepEqual(guest, { entitled: true, plan: 'free' });

    const brokenDb = await localEntitlement('u_offline', {
        user: { findUnique: async () => { throw new Error('DB unavailable offline'); } },
    });
    assert.deepEqual(brokenDb, { entitled: true, plan: 'free' });
});

test('downgrade from Pro to Free/Starter keeps local worker online and able to claim jobs', async () => {
    seedUser('u_down', 'pro');
    const reg = await registerWorker('u_down', machine(), ld());
    const workerId = (reg.body as any).workerId;
    rows('user').find((u) => u.id === 'u_down')!.subscriptionStatus = 'free';

    const hb = await heartbeatWorker('u_down', { workerId, comfyuiUp: true }, ld());
    assert.equal(hb.status, 200);
    assert.equal(rows('localWorker').find((w) => w.id === workerId)!.status, 'online');

    const claim = await claimLocalJob('u_down', workerId, { waitMs: 0, deps: { prisma: fakePrisma, now: () => clock.now } as any });
    assert.equal(claim.status, 200);
});

test('status reports entitled=true for Free and Pro users alike', async () => {
    seedUser('u_free', 'free');
    seedUser('u_pro', 'pro');
    const freeStatus = await localStatusForUser('u_free', ld());
    assert.equal(freeStatus.status, 200);
    assert.equal((freeStatus.body as any).entitled, true);
    assert.equal((freeStatus.body as any).plan, 'free');
    assert.equal((freeStatus.body as any).online, false);

    await registerWorker('u_free', machine('m-free'), ld());
    const freeOnline = await localStatusForUser('u_free', ld());
    assert.equal((freeOnline.body as any).entitled, true);
    assert.equal((freeOnline.body as any).online, true);

    await registerWorker('u_pro', machine('m-pro'), ld());
    const proOnline = await localStatusForUser('u_pro', ld());
    assert.equal((proOnline.body as any).entitled, true);
    assert.equal((proOnline.body as any).online, true);
});

test('routing a local generation: Free user with online worker → 202 (no Pro paywall)', async () => {
    seedUser('u_free', 'free');
    const body = { video: VIDEO, referenceImages: [IMG], prompt: 'swap' };
    const jobs = { prisma: fakePrisma, now: () => clock.now } as any;

    // Without worker online, gets 409 open_flypic_desktop (never 402 Pro paywall).
    const noWorker = await routeLocalGeneration({ userId: 'u_free', modelId: 'motion-swap', body }, { local: ld(), jobs });
    assert.ok(noWorker);
    assert.equal(noWorker!.status, 409);

    await registerWorker('u_free', machine(), ld());
    const ok = await routeLocalGeneration({ userId: 'u_free', modelId: 'motion-swap', body }, { local: ld(), jobs });
    assert.equal(ok!.status, 202);

    // Cloud models are never touched by local routing.
    assert.equal(await routeLocalGeneration({ userId: 'u_free', modelId: 'kling/v2', body }, { local: ld(), jobs }), null);
});

test('studio readiness: Free user with online desktop gets ready and requiresPlan null', async () => {
    const { computeReadiness } = await import('../../../hooks/useProviderReadiness');
    const model = { modelId: 'motion-swap', provider: 'local', type: 'video', name: 'Motion Swap' };
    const base = { loading: false, loaded: true, cryptoConfigured: true, byokEnabled: false, plan: 'free' as const, providers: {} };
    const freeReady = computeReadiness({ ...base, local: { online: true, workersOnline: 1, models: ['motion-swap'], entitled: true } }, model);
    assert.equal(freeReady.status, 'ready');
    assert.equal(freeReady.requiresPlan, null);
});
