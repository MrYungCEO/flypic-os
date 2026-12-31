/**
 * DEV/TEST ONLY — seed a LOCAL database with a demo FlyPic user for the
 * InfiniBot connect/embed screenshots: Pro plan, an OpenRouter BYOK key
 * (fake, only works with scripts/dev/mock-openrouter.mjs), one OpenRouter
 * image model and a few library items from /public.
 *
 *   DATABASE_URL=postgresql://…localhost… BYOK_ENCRYPTION_KEY=… npx tsx scripts/dev/seed-oauth-demo.mts
 */
import { prisma } from '../../src/lib/db';
import { saveUserKey } from '../../src/lib/byok/store';

if (!/127\.0\.0\.1|localhost/.test(process.env.DATABASE_URL || '')) {
    console.error('seed-oauth-demo only runs against a local database');
    process.exit(2);
}
const BASE = process.env.FLYPIC_BASE || 'http://localhost:3100';
const USER = 'user_demo_infinibot';

const images = [
    ['image-1764230401771-fab873.png', 'Editorial portrait, golden hour, 85mm'],
    ['image-1764347400879-yi7zdl.png', 'Neon street at night, cinematic'],
    ['image-1764346805069-xewkhz.png', 'Product shot on black velvet'],
    ['image-1764347624743-7dvmyv.png', 'Isometric studio desk, soft light'],
    ['image-1764641788773-mqvg4o.png', 'Fashion lookbook, desert dunes'],
    ['image-1764641429492-en4tfs.png', 'Minimal perfume bottle, gold accents'],
    ['image-1764641784471-n4rnlk.png', 'Character sheet, three angles'],
];

async function main() {
    await prisma.user.upsert({
        where: { id: USER },
        create: { id: USER, email: 'creator@flypic.test', subscriptionStatus: 'pro', displayName: 'Demo Creator' } as never,
        update: { subscriptionStatus: 'pro' },
    });
    await saveUserKey(USER, 'openrouter', ['sk-or-v1', 'mock-local-test-key-0000'].join('-'), 'local mock');
    await prisma.aiModel.upsert({
        where: { modelId: 'google/gemini-2.5-flash-image' },
        create: { modelId: 'google/gemini-2.5-flash-image', name: 'Nano Banana (Gemini 2.5 Flash Image)', type: 'image', provider: 'openrouter', isActive: true, isDefault: true },
        update: { isActive: true },
    });
    const existing = await prisma.generation.count({ where: { userId: USER } });
    if (existing === 0) {
        let t = Date.now() - images.length * 3600_000;
        for (const [file, prompt] of images) {
            await prisma.generation.create({ data: { userId: USER, prompt, imageUrl: `${BASE}/${file}`, type: 'image', model: 'google/gemini-2.5-flash-image', aspectRatio: '1:1', createdAt: new Date((t += 3600_000)) } });
        }
    }
    console.log(`seeded ${USER} (pro, openrouter key, ${await prisma.generation.count({ where: { userId: USER } })} library items)`);
}
main().finally(() => prisma.$disconnect());
