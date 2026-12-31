import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

interface SeedCategory {
    slug: string;
    name: string;
    description: string;
    sortOrder: number;
    articles: SeedArticle[];
}
interface SeedArticle {
    slug: string;
    title: string;
    excerpt: string;
    body: string;
    tags?: string[];
    isFeatured?: boolean;
    sortOrder?: number;
}

const data: SeedCategory[] = [
    {
        slug: 'getting-started',
        name: 'Getting started',
        description: 'Your first steps with FlyPic.',
        sortOrder: 0,
        articles: [
            {
                slug: 'welcome-to-flypic',
                title: 'Welcome to FlyPic',
                excerpt: 'A 2-minute overview of what FlyPic can do and how to generate your first image.',
                isFeatured: true,
                sortOrder: 0,
                tags: ['basics', 'onboarding'],
                body: `FlyPic is a creative studio that turns prompts and references into images, videos, and complete storyboards — all in one place.

## What you can create
- **Images** from text prompts using state-of-the-art models
- **Videos** with camera motion, lip-sync, and motion transfer
- **Storyboards** with matched scenes and voiceover
- **Workflows** that chain multiple generation steps

## Your first generation
1. Open the Studio and click **Generate**
2. Type a prompt like "sunset over tokyo, cinematic, 4k"
3. Pick a model and aspect ratio, then hit **Generate**
4. Your image lands in your gallery and on your dashboard

Free accounts start with 50 credits. Each generation costs a small number of credits depending on the model.`,
            },
            {
                slug: 'how-credits-work',
                title: 'How credits work',
                excerpt: 'Credits are FlyPic\'s internal currency. Here\'s how they\'re calculated.',
                isFeatured: true,
                sortOrder: 1,
                tags: ['credits', 'billing'],
                body: `Every generation costs credits. Costs vary based on the model and type of output.

## Typical costs
- **Fast image models** (e.g. FLUX-Schnell): 1–2 credits per image
- **Premium image models** (e.g. FLUX-Pro, Gemini Image): 4–10 credits
- **Video** (short clips): 30–200 credits depending on length and model
- **Workflows**: sum of the costs of all nodes that run

## Getting more credits
- Free plan: 50 credits on signup plus periodic top-ups
- Paid plans refill credits monthly — see the Billing page
- Refer friends to earn bonus credits

If a generation fails, the credits are refunded automatically.`,
            },
            {
                slug: 'choosing-the-right-model',
                title: 'Choosing the right model',
                excerpt: 'Different AI models are good at different things. Here\'s a cheat sheet.',
                sortOrder: 2,
                tags: ['models', 'basics'],
                body: `FlyPic routes your prompt to whichever AI model fits best. Here's a quick guide:

## For photoreal images
- **FLUX-1.1 Pro** — best overall quality, great for portraits and products
- **FLUX Schnell** — 10× faster, lower cost, slightly lower detail

## For illustrations & art
- **Gemini Image** — strong on stylized output and text rendering
- **FLUX-Dev** — excellent for painterly and anime styles

## For video
- **Kling / Runway / Pika** — check the Video tab for what's currently available

Tip: if you're iterating on a concept, start with a fast/cheap model to nail the composition, then re-render with a premium model once you're happy.`,
            },
        ],
    },
    {
        slug: 'billing-and-plans',
        name: 'Billing & plans',
        description: 'Subscriptions, invoices, and credit refills.',
        sortOrder: 1,
        articles: [
            {
                slug: 'upgrade-or-downgrade-plan',
                title: 'How to upgrade or downgrade your plan',
                excerpt: 'Change plans anytime from the Billing page. Here\'s what happens to your credits and billing cycle.',
                sortOrder: 0,
                tags: ['billing', 'plans'],
                body: `You can upgrade, downgrade, or cancel anytime.

## To change plans
1. Open **Billing** from the sidebar
2. Click **Manage subscription**
3. Pick a new plan

## Upgrading
Your new plan kicks in immediately. You'll be charged the prorated difference and your credit balance is topped up to the new plan's monthly allowance.

## Downgrading
Your current plan runs to the end of the billing period, then the new (lower) plan starts. Credits you already have are kept; you won't lose any.

## Canceling
You keep access until the end of the paid period. After that, your account reverts to free and you keep any unspent credits.`,
            },
            {
                slug: 'refund-policy',
                title: 'Refund policy',
                excerpt: 'When we can issue a refund and how to request one.',
                sortOrder: 1,
                tags: ['refunds', 'billing'],
                body: `We offer refunds on a case-by-case basis for genuine problems:

- Billed incorrectly (e.g. duplicate charges)
- Subscription was auto-renewed despite cancellation
- Service outage affecting a significant portion of your billing period

Credits spent on successful generations are non-refundable, but failed generations are refunded automatically.

To request a refund, open a ticket from the Help widget or email support and include your account email and the approximate charge date.`,
            },
            {
                slug: 'invoice-download',
                title: 'Download invoices and receipts',
                excerpt: 'Your Billing page has every invoice you\'ve ever paid.',
                sortOrder: 2,
                tags: ['billing', 'invoices'],
                body: `Every paid invoice is available for download:

1. Open **Billing** from the sidebar
2. Scroll to **Payment history**
3. Click the download icon on any row to grab the PDF

If you need a custom-field invoice (VAT ID, company name, etc.), reply on the PDF via ticket and we'll reissue it.`,
            },
        ],
    },
    {
        slug: 'workflows-and-automation',
        name: 'Workflows & automation',
        description: 'Chain generations together and schedule them.',
        sortOrder: 2,
        articles: [
            {
                slug: 'what-is-a-workflow',
                title: 'What is a workflow?',
                excerpt: 'Workflows chain multiple generation steps into a single click.',
                sortOrder: 0,
                tags: ['workflows', 'automation'],
                body: `A workflow is a pipeline of generation steps that run in sequence. For example:

**Character → Scene → Voiceover → Video**

Each step feeds the next. Build one once, run it 100 times with different inputs.

## Using a template
1. Open **Workflows**
2. Pick a template from the gallery
3. Fill in the inputs and hit **Run**

## Building your own
Use the **Builder** tab to drag nodes onto the canvas and wire them together. Every node type has a credit cost shown up front, so you know what a full run will cost before clicking Run.`,
            },
            {
                slug: 'scheduled-workflows',
                title: 'Scheduling workflows',
                excerpt: 'Run any workflow on a schedule — great for daily content.',
                sortOrder: 1,
                tags: ['workflows', 'scheduling'],
                body: `Any workflow can be scheduled to run automatically.

1. Open the workflow you want to schedule
2. Click **Schedule run**
3. Pick a time and repeat pattern (once, daily, weekly)
4. Fill in the inputs — these are locked for the schedule

Results land in your history just like manual runs. You can pause or edit the schedule from the **Scheduled** tab.

Note: scheduled runs use credits from your account balance at the time they run. If your balance is too low, the run is skipped and you're notified.`,
            },
        ],
    },
    {
        slug: 'troubleshooting',
        name: 'Troubleshooting',
        description: 'Common issues and how to fix them.',
        sortOrder: 3,
        articles: [
            {
                slug: 'generation-failed',
                title: 'My generation failed — what do I do?',
                excerpt: 'Most failures are one-offs. Here\'s how to retry and when to contact us.',
                isFeatured: true,
                sortOrder: 0,
                tags: ['errors', 'troubleshooting'],
                body: `If a generation fails, your credits are refunded automatically — check your balance.

## Try this first
1. **Retry** the same prompt — most failures are transient capacity issues
2. Try a **different model** — sometimes one provider is down but others are up
3. Check our status page at **/status** for known incidents

## When to contact support
Open a ticket if:
- The same prompt fails on multiple models in a row
- Your credits weren't refunded after a failure
- You see the same error message repeatedly

Include the prompt, model, and approximate time of the failure — that helps us trace it quickly.`,
            },
            {
                slug: 'payment-failed',
                title: 'My payment failed',
                excerpt: 'Usually a bank-side issue. Here\'s how to recover.',
                sortOrder: 1,
                tags: ['billing', 'payments'],
                body: `Most payment failures come from the card issuer. The most common fixes:

- **Update your card** on the Billing page — expired cards are the #1 cause
- **Contact your bank** — many banks block "unknown international merchants" by default; a quick call unblocks us
- **Try a different card** — temporarily use an alternate card to restore access

We retry failed payments 3 times over 7 days. After that, access is paused until billing is fixed. Your data is safe — nothing is deleted, access is just read-only.`,
            },
            {
                slug: 'cant-sign-in',
                title: 'I can\'t sign in',
                excerpt: 'Reset steps and what to check before contacting support.',
                sortOrder: 2,
                tags: ['auth', 'signin'],
                body: `If you're locked out:

1. Try the **Forgot password** link from the sign-in page
2. If you signed up with Google, make sure you're using the same Google account
3. Check your spam folder for any verification email
4. Clear cookies for flypic.ai and try again

If none of that works, open a ticket with the email you signed up with. We verify identity through the signup email before making any account changes.`,
            },
        ],
    },
    {
        slug: 'account-and-privacy',
        name: 'Account & privacy',
        description: 'Your account, your data, your images.',
        sortOrder: 4,
        articles: [
            {
                slug: 'who-owns-my-images',
                title: 'Who owns the images I generate?',
                excerpt: 'You do. Here\'s the short version of the content license.',
                sortOrder: 0,
                tags: ['legal', 'ownership'],
                body: `You own everything you generate on FlyPic and can use it commercially. There are a few reasonable limits:

- Don't generate content that violates the terms of service (e.g. hate, CSAM, non-consensual likenesses)
- Don't use someone else's trademarks or likeness without permission
- We may show your work as an example on the community feed — you can opt out of that in Settings

If a generation is flagged or blocked by a model provider, you aren't charged for it.`,
            },
            {
                slug: 'privacy-and-data',
                title: 'How we handle your data',
                excerpt: 'Prompts, images, and training — what we do and don\'t do.',
                sortOrder: 1,
                tags: ['privacy', 'data'],
                body: `**We do not train our own models on your content.** Your prompts and generations are yours.

Some third-party models (from providers like OpenAI, Google, Replicate) may process your content to run inference. We route to providers that either don't train on customer data or let us opt out — and we opt out by default.

You can:
- Mark any generation **private** so it never appears in public feeds
- Delete any generation from your history at any time
- Delete your entire account from Settings → Account (purges everything)

See the privacy policy for the full breakdown.`,
            },
            {
                slug: 'delete-my-account',
                title: 'How to delete my account',
                excerpt: 'One click from Settings. Data is gone for good.',
                sortOrder: 2,
                tags: ['account', 'privacy'],
                body: `To delete your account:

1. Open **Settings** from the sidebar
2. Scroll to the **Danger zone** section
3. Click **Delete account** and confirm

This permanently removes:
- Your profile and authentication
- All generations, workflows, projects, and credits
- Billing history (we keep anonymized transaction records for tax compliance only)

It cannot be undone. If you're unsure, try downloading your content first (from the History tab).`,
            },
        ],
    },
];

async function main() {
    console.log('🌱 Seeding support knowledge base…');

    for (const cat of data) {
        const category = await prisma.kbCategory.upsert({
            where: { slug: cat.slug },
            update: {
                name: cat.name,
                description: cat.description,
                sortOrder: cat.sortOrder,
                isPublished: true,
            },
            create: {
                slug: cat.slug,
                name: cat.name,
                description: cat.description,
                sortOrder: cat.sortOrder,
                isPublished: true,
            },
        });
        console.log(`  ✓ Category: ${category.name}`);

        for (const art of cat.articles) {
            await prisma.kbArticle.upsert({
                where: { slug: art.slug },
                update: {
                    title: art.title,
                    excerpt: art.excerpt,
                    body: art.body,
                    categoryId: category.id,
                    tags: art.tags || [],
                    isFeatured: art.isFeatured || false,
                    sortOrder: art.sortOrder || 0,
                    isPublished: true,
                },
                create: {
                    slug: art.slug,
                    title: art.title,
                    excerpt: art.excerpt,
                    body: art.body,
                    categoryId: category.id,
                    tags: art.tags || [],
                    isFeatured: art.isFeatured || false,
                    sortOrder: art.sortOrder || 0,
                    isPublished: true,
                },
            });
            console.log(`      • ${art.title}`);
        }
    }

    const catCount = await prisma.kbCategory.count();
    const artCount = await prisma.kbArticle.count();
    console.log(`\n✅ Done — ${catCount} categories, ${artCount} articles`);
}

main()
    .catch(e => {
        console.error(e);
        process.exit(1);
    })
    .finally(() => prisma.$disconnect());
