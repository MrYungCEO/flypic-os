import type { EmailMessage, EmailProvider, SendResult } from '../types';

/**
 * SMTP provider — sends via Namecheap Private Email (or any SMTP server).
 * Uses dynamic import for nodemailer to avoid Edge runtime issues.
 *
 * Env vars:
 *   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM
 */
export class SmtpProvider implements EmailProvider {
    readonly name = 'smtp' as const;

    private transporter: any = null;
    private readonly host: string;
    private readonly port: number;
    private readonly user: string;
    private readonly pass: string;
    private readonly defaultFrom: string;

    constructor() {
        this.host = process.env.SMTP_HOST || '';
        this.port = parseInt(process.env.SMTP_PORT || '587', 10);
        this.user = process.env.SMTP_USER || '';
        this.pass = process.env.SMTP_PASS || '';

        if (!this.host || !this.user || !this.pass) {
            throw new Error('SMTP_HOST, SMTP_USER, and SMTP_PASS are required');
        }

        this.defaultFrom = process.env.EMAIL_FROM || `FlyPic <${this.user}>`;
    }

    private async getTransporter() {
        if (this.transporter) return this.transporter;
        const nodemailer = await import('nodemailer');
        this.transporter = nodemailer.default.createTransport({
            host: this.host,
            port: this.port,
            secure: this.port === 465,
            auth: { user: this.user, pass: this.pass },
        });
        return this.transporter;
    }

    async send(message: EmailMessage): Promise<SendResult> {
        try {
            const transport = await this.getTransporter();
            const info = await transport.sendMail({
                from: message.from || this.defaultFrom,
                to: message.to,
                replyTo: message.replyTo,
                subject: message.subject,
                html: message.html,
                text: message.text,
            });

            return {
                success: true,
                providerMessageId: info.messageId,
            };
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            console.error('[SMTP] Send failed:', msg);
            const retriable = msg.includes('ECONNREFUSED') || msg.includes('ETIMEDOUT') || msg.includes('rate');
            return {
                success: false,
                error: `SMTP: ${msg.slice(0, 500)}`,
                retriable,
            };
        }
    }
}
