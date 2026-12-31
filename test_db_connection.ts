import { PrismaClient } from '@prisma/client';
import fs from 'node:fs';
import path from 'node:path';

// Manually load .env file
try {
    const envPath = path.resolve(__dirname, '.env');
    if (fs.existsSync(envPath)) {
        const envContent = fs.readFileSync(envPath, 'utf-8');
        envContent.split('\n').forEach(line => {
            const match = line.match(/^([^=]+)=(.*)$/);
            if (match) {
                const key = match[1].trim();
                let value = match[2].trim();
                // Remove quotes if present
                if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
                    value = value.slice(1, -1);
                }
                process.env[key] = value;
            }
        });
        console.log('.env file loaded manually');
    }
} catch (error) {
    console.error('Error loading .env file:', error);
}

const prisma = new PrismaClient();

async function main() {
    console.log('Attempting to connect to database...');
    try {
        const count = await prisma.generation.count();
        console.log(`Connected successfully! Found ${count} generations.`);
    } catch (e) {
        console.error('Connection failed:', e);
        process.exit(1);
    } finally {
        await prisma.$disconnect();
    }
}

main();
