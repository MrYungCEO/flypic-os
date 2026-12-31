import { NextResponse } from "next/server";
import { auth, currentUser } from "@clerk/nextjs/server";
import { prisma } from "@/lib/db";
import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "stripe_unconfigured", {
    apiVersion: "2024-11-20.acacia" as unknown as Stripe.LatestApiVersion, // Use latest or compatible version
});

export async function POST(req: Request) {
    try {
        const { userId } = await auth();
        const user = await currentUser();

        if (!userId || !user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const { priceId } = await req.json();

        // Map internal IDs to Stripe Price IDs
        // Ideally these should be in env vars or DB
        let stripePriceId = "";
        if (priceId === "pro") {
            stripePriceId = process.env.STRIPE_PRICE_ID_PRO || "price_pro_placeholder";
        } else if (priceId === "creator") {
            stripePriceId = process.env.STRIPE_PRICE_ID_CREATOR || "price_creator_placeholder";
        } else {
            return NextResponse.json({ error: "Invalid price ID" }, { status: 400 });
        }

        // Get or create Stripe Customer
        const dbUser = await prisma.user.findUnique({ where: { id: userId } });

        if (!dbUser) {
            // Should not happen if middleware/auth works, but handle it
            return NextResponse.json({ error: "User not found" }, { status: 404 });
        }

        let customerId = dbUser.stripeCustomerId;

        if (!customerId) {
            const customer = await stripe.customers.create({
                email: user.emailAddresses[0].emailAddress,
                metadata: {
                    userId: userId,
                },
            });
            customerId = customer.id;
            await prisma.user.update({
                where: { id: userId },
                data: { stripeCustomerId: customerId },
            });
        }

        let siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
        if (!siteUrl.startsWith("http")) {
            siteUrl = `https://${siteUrl}`;
        }

        const session = await stripe.checkout.sessions.create({
            customer: customerId,
            line_items: [
                {
                    price: stripePriceId,
                    quantity: 1,
                },
            ],
            mode: "subscription",
            success_url: `${siteUrl}/dashboard/billing?success=true`,
            cancel_url: `${siteUrl}/dashboard/billing?canceled=true`,
            metadata: {
                userId: userId,
                plan: priceId, // 'pro' or 'creator'
            },
        });

        return NextResponse.json({ url: session.url });
    } catch (error) {
        console.error("Stripe Checkout Error:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}
