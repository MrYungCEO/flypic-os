import type { EmailMessage, EmailProvider, SendResult } from '../types';

/**
 * Loops.so provider — transactional email via Loops API
 * https://loops.so/docs/api-reference/send-transactional-email
 *
 * Also supports contact management for campaign/marketing emails.
 */
export class LoopsProvider implements EmailProvider {
    readonly name = 'loops' as const;

    private readonly apiKey: string;
    private readonly defaultFrom: string;

    constructor() {
        const key = process.env.LOOPS_API_KEY;
        if (!key) throw new Error('LOOPS_API_KEY is not set');
        this.apiKey = key;
        this.defaultFrom = process.env.EMAIL_FROM || 'FlyPic <hello@flypic.ai>';
    }

    async send(message: EmailMessage): Promise<SendResult> {
        try {
            // Loops transactional email endpoint
            const res = await fetch('https://app.loops.so/api/v1/transactional', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${this.apiKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    email: message.to,
                    transactionalId: message.tag || message.metadata?.transactionalId || '',
                    dataVariables: {
                        subject: message.subject,
                        body: message.html,
                        ...(message.metadata || {}),
                    },
                }),
            });

            if (!res.ok) {
                const text = await res.text().catch(() => '');
                const retriable = res.status === 429 || res.status >= 500;
                return { success: false, error: `Loops ${res.status}: ${text.slice(0, 500)}`, retriable };
            }

            const json = (await res.json().catch(() => ({}))) as { success?: boolean; id?: string };
            return { success: !!json.success, providerMessageId: json.id };
        } catch (err) {
            return { success: false, error: err instanceof Error ? err.message : String(err), retriable: true };
        }
    }
}

/**
 * Sync a FlyPic user to Loops as a contact for campaigns.
 */
export async function syncContactToLoops(params: {
    email: string;
    firstName?: string;
    userId?: string;
    subscriptionStatus?: string;
    credits?: number;
    createdAt?: string;
    source?: string;
}): Promise<boolean> {
    const apiKey = process.env.LOOPS_API_KEY;
    if (!apiKey) return false;

    try {
        const res = await fetch('https://app.loops.so/api/v1/contacts/create', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                email: params.email,
                firstName: params.firstName || '',
                userId: params.userId || '',
                source: params.source || 'app',
                subscribed: true,
                userGroup: params.subscriptionStatus || 'free',
                // Custom properties — configure these in Loops dashboard
                plan: params.subscriptionStatus || 'free',
                credits: params.credits ?? 0,
                signupDate: params.createdAt || new Date().toISOString(),
            }),
        });

        if (res.status === 409) {
            // Contact already exists — update instead
            await fetch('https://app.loops.so/api/v1/contacts/update', {
                method: 'PUT',
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    email: params.email,
                    firstName: params.firstName || undefined,
                    userGroup: params.subscriptionStatus || 'free',
                    plan: params.subscriptionStatus || 'free',
                    credits: params.credits ?? 0,
                }),
            });
            return true;
        }

        return res.ok;
    } catch (err) {
        console.error('[loops] syncContact failed:', err);
        return false;
    }
}

/**
 * Trigger a Loops event (for automated campaign flows).
 */
export async function triggerLoopsEvent(params: {
    email: string;
    eventName: string;
    properties?: Record<string, string | number | boolean>;
}): Promise<boolean> {
    const apiKey = process.env.LOOPS_API_KEY;
    if (!apiKey) return false;

    try {
        const res = await fetch('https://app.loops.so/api/v1/events/send', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                email: params.email,
                eventName: params.eventName,
                eventProperties: params.properties || {},
            }),
        });
        return res.ok;
    } catch {
        return false;
    }
}
