import { cta, escape, getAppUrl, paragraph, renderLayout, statRow, statsTable, highlightBox, badge, BRAND } from './layout';
import { PLAN_FEATURES, featureLabel, tierForPlanId } from '@/lib/plans/features';

export interface PaymentReceiptVars {
  displayName?: string | null;
  email: string;
  planName: string;
  planId: string;
  /** @deprecated Ignored — plans unlock features, not credits. */
  creditsGranted?: number;
  amountUsd: number;
  paidAt: Date;
  receiptNumber?: string;
  /** @deprecated Ignored — credit packs are retired. */
  isCreditPack?: boolean;
}

function formatMoney(usd: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(usd);
}

function formatDate(d: Date): string {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(d);
}

export function renderPaymentReceipt(vars: PaymentReceiptVars): { subject: string; html: string; text: string } {
  const name = (vars.displayName || vars.email.split('@')[0] || 'there').trim();
  const url = getAppUrl();
  const amount = formatMoney(vars.amountUsd);
  const subject = `Receipt — ${vars.planName} Plan`;

  // What the plan unlocks (plans sell features; usage is unlimited on the user's own AI keys).
  const tier = tierForPlanId(vars.planId);
  const features = [
    'Unlimited generations with your own AI keys',
    ...(tier ? PLAN_FEATURES[tier].map(featureLabel) : []),
  ];

  const rows = [
    statRow('Plan', vars.planName),
    statRow('Amount', amount),
    statRow('Date', formatDate(vars.paidAt)),
    vars.receiptNumber ? statRow('Receipt #', vars.receiptNumber) : '',
  ].join('');

  const body = `
    ${paragraph(`Thanks <strong style="color:${BRAND.white}">${escape(name)}</strong> — your payment went through.`)}
    ${highlightBox(`
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.1em;color:${BRAND.textMuted};margin-bottom:8px;">Unlocked with ${escape(vars.planName)}</div>
      ${features.map((f) => `<div style="font-size:14px;color:${BRAND.text};line-height:1.7;">&#10003; ${escape(f)}</div>`).join('')}
    `, BRAND.success)}
    ${statsTable(rows)}
    ${cta('Open Studio', `${url}/app`)}
    ${paragraph(`Need an invoice or have a billing question? Just reply to this email.`)}
  `;

  const html = renderLayout({
    previewText: `${amount} · ${vars.planName} plan is active on your account.`,
    heading: 'Payment received',
    subheading: `${amount} charged · ${vars.planName} plan active`,
    bodyHtml: body,
    footerExtra: `Billed via Whop${vars.receiptNumber ? ` · Ref ${escape(vars.receiptNumber)}` : ''}`,
  });

  const text = [
    `Thanks ${name} — your payment went through.`,
    `Your ${vars.planName} plan is active.`,
    ``,
    `Plan:          ${vars.planName}`,
    `Amount:        ${amount}`,
    `Date:          ${formatDate(vars.paidAt)}`,
    vars.receiptNumber ? `Receipt #:     ${vars.receiptNumber}` : '',
    ``,
    `Unlocked with ${vars.planName}:`,
    ...features.map((f) => `  - ${f}`),
    ``,
    `Open the studio: ${url}/app`,
    `— the FlyPic team`,
  ].filter(Boolean).join('\n');

  return { subject, html, text };
}
