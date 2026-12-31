
import dotenv from 'dotenv';
import path from 'path';

// Load .env from current directory
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const url = process.env.DATABASE_URL;

console.log("--- DEBUGGING DATABASE_URL ---");

if (!url) {
    console.error("❌ DATABASE_URL is NOT defined in .env");
} else {
    // Check for @ symbol
    if (!url.includes('@')) {
        console.error("❌ CRITICAL: DATABASE_URL is missing the '@' symbol.");
        console.log("Current Value (first 20 chars):", url.substring(0, 20) + "...");
    } else {
        console.log("✅ DATABASE_URL contains '@'.");
    }

    // Check for postgresql protocol
    if (!url.startsWith('postgres://') && !url.startsWith('postgresql://')) {
        console.error("❌ CRITICAL: DATABASE_URL does not start with 'postgres://' or 'postgresql://'.");
        console.log("Starts with:", url.substring(0, 10));
    } else {
        console.log("✅ DATABASE_URL starts with valid protocol.");
    }

    // Test the split logic from src/lib/db.ts
    const host = url.split('@')[1] || 'unknown-host';
    console.log(`\nLogic from db.ts would resolve host to: "${host}"`);
}
console.log("------------------------------");
