import { cta, ctaSecondary, escape, getAppUrl, paragraph, renderLayout, featureRow, badge, showcaseGrid, BRAND } from './layout';

export interface WelcomeVars {
  displayName?: string | null;
  email: string;
  /** @deprecated Ignored — FlyPic has no credits (users bring their own AI keys). */
  credits?: number;
}

export function renderWelcome(vars: WelcomeVars): { subject: string; html: string; text: string } {
  const name = (vars.displayName || vars.email.split('@')[0] || 'there').trim();
  const url = getAppUrl();

  const subject = `Welcome to FlyPic, ${name}`;

  const body = `
    ${paragraph(`Hey <strong style="color:${BRAND.white}">${escape(name)}</strong> — welcome to FlyPic.`)}
    ${paragraph(`FlyPic runs on <strong style="color:${BRAND.white}">your own AI keys</strong>, so there are no usage limits. Add your keys once and every model in the studio is yours to use — images, videos, motion transfer, the whole kit.`)}
    ${cta('Start Creating', `${url}/app`)}
    ${featureRow('🎨', 'Generate Images', 'Type a prompt, pick a model, and create studio-quality images in seconds')}
    ${featureRow('🎬', 'Create Videos', 'Text-to-video and image-to-video with Kling, Seedance, and more')}
    ${featureRow('🔗', 'Build Workflows', 'Chain AI nodes together and automate your content pipeline')}
    ${featureRow('🤖', 'AI Design Agent', 'Chat with an AI that knows your brand and generates on command')}
    ${showcaseGrid(undefined, 6, 'Made with FlyPic')}
    ${paragraph(`If you get stuck, just reply to this email — a real person reads it.`)}
  `;

  const html = renderLayout({
    previewText: `Add your AI keys and create without limits.`,
    heading: `Welcome to FlyPic`,
    subheading: `Your AI creative studio is ready, ${name}`,
    bodyHtml: body,
  });

  const text = [
    `Hey ${name} — welcome to FlyPic.`,
    ``,
    `FlyPic runs on your own AI keys, so there are no usage limits. Add your keys once and start creating.`,
    ``,
    `Start creating: ${url}/app`,
    ``,
    `What you can do:`,
    `  - Generate images from text prompts`,
    `  - Create AI videos with Kling, Seedance, and more`,
    `  - Build automated workflows`,
    `  - Chat with an AI design agent`,
    ``,
    `Stuck? Reply to this email — a real person reads it.`,
    ``,
    `— the FlyPic team`,
  ].join('\n');

  return { subject, html, text };
}
