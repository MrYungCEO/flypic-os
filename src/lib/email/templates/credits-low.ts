import { cta, escape, getAppUrl, paragraph, renderLayout, highlightBox, BRAND } from './layout';

export interface CreditsLowVars {
  displayName?: string | null;
  email: string;
  creditsRemaining: number;
  thresholdPercent: 20 | 10 | 5;
  subscriptionStatus: string;
}

export function renderCreditsLow(vars: CreditsLowVars): { subject: string; html: string; text: string } {
  const name = (vars.displayName || vars.email.split('@')[0] || 'there').trim();
  const url = getAppUrl();
  const isUrgent = vars.thresholdPercent <= 10;
  const color = vars.thresholdPercent <= 5 ? BRAND.error : vars.thresholdPercent <= 10 ? BRAND.warning : BRAND.primaryLight;

  const subject =
    vars.thresholdPercent === 5
      ? `You're at ${vars.creditsRemaining} credits`
      : vars.thresholdPercent === 10
        ? `Heads up — ${vars.creditsRemaining} credits left`
        : `${vars.creditsRemaining} credits left on FlyPic`;

  const body = `
    ${paragraph(`Hey <strong style="color:${BRAND.white}">${escape(name)}</strong> —`)}
    ${highlightBox(`
      <div style="text-align:center;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.1em;color:${BRAND.textMuted};margin-bottom:8px;">Credits remaining</div>
        <div style="font-size:36px;font-weight:800;color:${color};letter-spacing:-0.02em;">${vars.creditsRemaining}</div>
        <div style="font-size:12px;color:${BRAND.textMuted};margin-top:4px;">~${vars.thresholdPercent}% of your balance</div>
      </div>
    `, color)}
    ${paragraph(`Didn't want you to run out mid-generation.`)}
    ${cta('See Plans', `${url}/app?mode=settings&tab=billing`)}
    ${isUrgent
      ? paragraph(`If you're on a subscription, your renewal will refill automatically. On the free plan? Starter gets you 500 credits for $9/mo.`)
      : paragraph(`Plans auto-refill on renewal. Upgrade anytime for more credits at a better per-credit rate.`)
    }
  `;

  const html = renderLayout({
    previewText: `${vars.creditsRemaining} credits remaining — about ${vars.thresholdPercent}% of your balance.`,
    heading: 'Your credits are running low',
    bodyHtml: body,
  });

  const text = [
    `Hey ${name} —`,
    ``,
    `You're down to ${vars.creditsRemaining} credits (about ${vars.thresholdPercent}%).`,
    ``,
    `See plans: ${url}/app?mode=settings&tab=billing`,
    ``,
    `— the FlyPic team`,
  ].join('\n');

  return { subject, html, text };
}
