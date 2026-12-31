import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function updateVideoRecords() {
    try {
        console.log('🔍 Searching for video records...\n');

        // Find all generations that look like videos (URL contains .mp4, .webm, or video-)
        const allGenerations = await prisma.generation.findMany({
            select: {
                id: true,
                imageUrl: true,
                type: true,
                prompt: true,
                createdAt: true,
            },
        });

        const videoRecords = allGenerations.filter(gen => {
            const url = gen.imageUrl.toLowerCase();
            return url.includes('.mp4') ||
                url.includes('.webm') ||
                url.includes('video-') ||
                url.includes('/video/') ||
                url.includes('replicate') && url.includes('output');
        });

        console.log(`📊 Found ${videoRecords.length} potential video records\n`);

        if (videoRecords.length === 0) {
            console.log('✅ No video records found to update');
            return;
        }

        // Show what we found
        console.log('Videos to update:');
        videoRecords.forEach((record, index) => {
            console.log(`${index + 1}. ID: ${record.id}`);
            console.log(`   Current type: ${record.type}`);
            console.log(`   URL: ${record.imageUrl.substring(0, 80)}...`);
            console.log(`   Prompt: ${record.prompt.substring(0, 60)}...`);
            console.log(`   Created: ${record.createdAt}`);
            console.log('');
        });

        // Update records that don't already have type='video'
        const recordsToUpdate = videoRecords.filter(r => r.type !== 'video');

        if (recordsToUpdate.length === 0) {
            console.log('✅ All video records already have correct type');
            return;
        }

        console.log(`\n🔄 Updating ${recordsToUpdate.length} records to type='video'...\n`);

        const result = await prisma.generation.updateMany({
            where: {
                id: {
                    in: recordsToUpdate.map(r => r.id),
                },
            },
            data: {
                type: 'video',
            },
        });

        console.log(`✅ Successfully updated ${result.count} video records!`);
        console.log('\n🎉 Videos should now appear in your history and community feeds');

    } catch (error) {
        console.error('❌ Error updating video records:', error);
        throw error;
    } finally {
        await prisma.$disconnect();
    }
}

updateVideoRecords();
