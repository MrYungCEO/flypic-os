/**
 * FlyPic Email Layout System
 *
 * Premium dark-theme email templates with brand consistency.
 * Table-based layout + inline styles for Gmail, Outlook, Apple Mail.
 */

export interface LayoutOptions {
  previewText: string;
  heading: string;
  bodyHtml: string;
  footerExtra?: string;
  /** Optional hero image URL shown below the heading */
  heroImage?: string;
  /** Optional subheading below the main heading */
  subheading?: string;
}

export const BRAND = {
  name: 'FlyPic',
  tagline: 'AI Creative Studio',
  primary: '#8B5CF6',       // violet-500
  primaryDark: '#6D28D9',   // violet-700
  primaryLight: '#A78BFA',  // violet-400
  accent: '#D946EF',        // fuchsia-500
  accentAlt: '#F59E0B',     // amber-500
  success: '#10B981',       // emerald-500
  warning: '#F59E0B',       // amber-500
  error: '#EF4444',         // red-500
  bg: '#08080C',            // near-black
  bgCard: '#0E0E14',        // dark card
  bgCardAlt: '#141420',     // slightly lighter card
  bgSurface: '#1A1A2E',    // surface for highlights
  border: '#1E1E32',        // subtle border
  borderLight: '#2A2A44',   // lighter border for emphasis
  text: '#E5E7EB',          // gray-200
  textSecondary: '#9CA3AF', // gray-400
  textMuted: '#6B7280',     // gray-500
  textDim: '#4B5563',       // gray-600
  white: '#FFFFFF',
};

function appUrl(): string {
  return (
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    'https://flypic.ai'
  ).replace(/\/$/, '');
}

// ── FlyPic Logo — hosted PNG for email client compatibility ──
const LOGO_URL = 'https://www.flypic.ai/logo.png';

function logoImg(size: number = 36): string {
  return `<img src="${LOGO_URL}" alt="FlyPic" width="${size}" height="${size}" style="display:block;width:${size}px;height:${size}px;border-radius:${Math.round(size * 0.22)}px;border:0;" />`;
}

// ── FlyPic Logo as inline SVG (for preview/fallback only) ──
function logoSvg(size: number = 36): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024" fill="none">
    <defs>
      <linearGradient id="flypic-email-grad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${BRAND.primary}"/>
        <stop offset="100%" stop-color="#6D28D9"/>
      </linearGradient>
      <linearGradient id="flypic-email-shine" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="white" stop-opacity="0.25"/>
        <stop offset="50%" stop-color="white" stop-opacity="0.05"/>
        <stop offset="100%" stop-color="black" stop-opacity="0.15"/>
      </linearGradient>
    </defs>
    <path d="M224.24,286.55C309.65,215.33 748.89,215.33 834.30,286.55C919.71,357.77 919.71,724.07 834.30,795.29C748.89,866.52 309.65,866.52 224.24,795.29C138.83,724.07 138.83,357.77 224.24,286.55Z" fill="url(#flypic-email-grad)"/>
    <path d="M224.24,286.55C309.65,215.33 748.89,215.33 834.30,286.55C919.71,357.77 919.71,724.07 834.30,795.29C748.89,866.52 309.65,866.52 224.24,795.29C138.83,724.07 138.83,357.77 224.24,286.55Z" fill="url(#flypic-email-shine)"/>
    <path d="M272.84,350.93C280.77,358.46 290.59,365.83 299.40,371.90C308.21,377.96 316.76,384.48 335.75,394.26C354.73,404.05 417.97,432.98 434.99,441.79C452.02,450.60 451.59,452.18 457.36,457.17C463.13,462.16 472.02,471.47 476.23,477.43C480.44,483.40 485.65,494.32 487.41,499.80C489.17,505.28 492.43,496.71 488.81,516.57C485.19,536.44 466.84,627.59 461.55,641.68C456.27,655.77 454.98,623.09 451.07,617.22C447.15,611.35 438.39,603.37 433.60,599.75C428.80,596.13 426.41,593.71 416.82,591.36C407.23,589.01 375.47,585.13 365.10,582.97C354.73,580.82 349.98,579.51 342.73,575.98C335.49,572.46 320.33,563.39 313.38,557.81C306.43,552.23 296.83,541.04 293.11,536.14C289.39,531.25 285.74,523.55 286.82,522.86C287.90,522.18 294.93,528.71 300.80,531.25C306.67,533.80 315.25,537.71 328.76,541.04C342.26,544.36 383.06,551.40 397.25,555.02C411.44,558.64 429.90,568.27 430.10,566.90C430.16,566.49 402.02,546.80 398.65,545.23C387.40,540.04 362.44,534.75 349.72,529.85C337.00,524.96 316.20,514.79 307.79,510.28C299.37,505.78 295.58,503.09 289.62,497.70C283.65,492.32 271.12,479.96 265.15,471.84C259.18,463.72 250.80,448.79 246.98,439.69C243.17,430.59 235.64,407.92 237.90,406.84C240.15,405.77 256.60,426.33 263.06,432.00C269.51,437.68 275.02,441.90 284.02,447.38C293.03,452.86 311.51,463.71 327.36,471.14C343.21,478.58 382.67,493.16 397.25,500.50C411.83,507.84 430.13,524.15 431.50,523.56C431.90,523.40 411.87,499.56 407.04,496.31C390.89,485.44 333.30,456.65 316.18,445.98C299.05,435.32 291.67,427.07 284.72,420.12C277.78,413.17 270.86,403.21 266.55,396.36C262.25,389.51 256.91,378.44 253.97,371.20C251.04,363.96 247.15,352.07 245.58,344.64C244.02,337.20 238.97,317.20 242.79,318.08C246.60,318.96 264.92,343.39 272.84,350.93ZM701.28,506.79C682.60,509.04 596.79,519.24 574.78,522.86C552.76,526.49 551.27,529.52 544.03,532.65C536.78,535.78 529.03,540.24 523.06,545.23C517.09,550.22 506.38,561.15 501.39,568.30C496.40,575.44 494.26,570.62 487.41,596.25C480.56,621.89 449.04,735.66 452.47,751.41C455.89,767.17 500.52,717.98 511.88,708.78C523.23,699.58 528.75,692.08 533.54,685.72C538.34,679.35 542.40,675.09 546.12,663.35C549.84,651.61 557.26,611.92 560.10,601.84C562.94,591.77 564.14,593.61 566.39,591.36C568.64,589.11 566.00,587.92 576.18,585.77C586.35,583.62 627.34,578.72 639.08,575.98C650.82,573.24 652.90,571.38 660.05,566.20C667.19,561.01 683.35,547.26 690.10,538.94C696.85,530.62 706.71,511.29 708.27,506.79C709.84,502.29 719.97,504.54 701.28,506.79ZM775.37,360.01C750.81,364.42 632.44,386.28 605.53,391.47C578.62,396.65 590.02,394.51 583.17,397.06C576.32,399.60 562.77,405.82 556.61,409.64C550.44,413.45 544.12,418.35 539.13,424.32C534.14,430.28 524.48,445.62 520.96,452.27C517.44,458.93 517.30,458.73 513.97,471.84C510.65,484.95 494.36,539.37 497.20,545.93C500.04,552.49 525.73,523.86 534.24,518.67C542.75,513.49 551.74,510.84 558.00,508.89C564.27,506.93 574.37,510.07 578.97,504.69C583.57,499.31 587.72,476.51 590.85,470.45C593.99,464.38 587.54,464.98 601.34,461.36C615.13,457.74 673.75,448.11 689.40,444.58C705.06,441.06 706.51,439.33 713.17,436.20C719.82,433.07 731.16,426.43 736.93,422.22C742.70,418.01 749.80,411.33 754.40,406.14C759.00,400.96 766.06,391.63 769.78,385.18C773.50,378.72 780.18,363.54 780.96,360.01C781.75,356.49 799.93,355.61 775.37,360.01ZM673.33,530.55C672.45,530.73 641.88,542.87 637.68,543.83C623.69,547.06 586.88,549.90 573.38,553.62C559.88,557.34 547.59,565.99 541.23,570.39C534.87,574.80 530.98,580.86 527.95,585.07C524.92,589.28 523.48,587.92 519.56,600.45C515.65,612.97 504.89,659.85 499.99,674.53C495.10,689.21 485.20,703.13 484.62,705.29C484.44,705.93 494.98,691.38 495.80,689.91C498.54,685.02 500.47,682.28 504.19,670.34C507.91,658.40 518.25,616.58 522.36,604.64C526.47,592.70 530.12,589.67 533.54,585.07C536.97,580.47 541.64,575.41 546.82,571.79C552.01,568.17 557.67,562.73 570.59,559.21C583.50,555.69 626.75,549.37 639.08,546.63C651.41,543.89 653.86,541.89 658.65,539.64C663.44,537.39 676.26,529.97 673.33,530.55ZM283.33,386.57C283.09,386.57 314.67,414.49 317.57,416.63C327.26,423.77 339.99,430.94 352.52,437.60C365.04,444.25 396.66,458.48 407.04,464.15C417.41,469.83 420.83,472.36 426.61,478.13C432.38,483.91 443.87,498.05 448.27,505.39C452.68,512.73 457.08,529.18 458.06,530.55C458.35,530.97 455.78,516.70 455.26,515.18C453.50,510.09 449.49,500.18 445.48,494.21C441.47,488.24 432.38,477.73 426.61,472.54C420.83,467.36 418.72,464.99 404.24,457.17C389.76,449.34 340.09,426.51 323.16,416.63C306.24,406.74 284.11,386.57 283.33,386.57ZM744.62,386.57C744.55,386.52 729.17,394.88 727.15,395.66C720.39,398.30 715.38,401.14 696.39,405.44C677.41,409.75 608.19,422.50 591.55,426.41C574.92,430.33 582.17,429.98 577.57,433.40C572.98,436.83 563.30,444.91 558.70,450.88C554.10,456.84 544.92,475.25 544.72,476.04C544.65,476.27 556.22,457.85 557.31,456.47C560.93,451.87 565.59,446.81 570.59,443.19C575.58,439.57 574.36,435.69 592.95,430.61C611.54,425.52 684.40,411.54 703.38,406.84C722.36,402.15 722.77,399.90 728.54,397.06C734.32,394.22 744.81,386.77 744.62,386.57ZM274.94,460.66C275.11,460.90 305.15,486.41 310.58,489.32C328.69,499.00 387.70,521.54 404.24,529.85C420.78,538.17 427.33,548.14 428.70,548.73C429.11,548.91 415.34,535.14 414.03,534.05C409.62,530.43 412.32,529.91 397.25,522.86C382.18,515.82 323.51,492.43 306.39,483.72C289.27,475.02 274.35,459.88 274.94,460.66ZM319.67,550.12C319.54,550.18 341.91,560.98 345.53,562.00C357.57,565.43 393.99,571.55 405.64,574.59C417.28,577.62 429.68,584.26 428.70,583.67C428.41,583.50 402.02,571.37 398.65,570.39C387.40,567.16 359.38,563.44 348.33,560.61C337.27,557.77 320.06,549.93 319.67,550.12Z" fill="#ffffff" fill-rule="evenodd"/>
  </svg>`;
}

// ── Reusable Components ──

export function cta(label: string, href: string, color?: string): string {
  const bg = color || BRAND.primary;
  return `
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:28px 0;" width="100%">
      <tr>
        <td align="center">
          <table role="presentation" cellspacing="0" cellpadding="0" border="0">
            <tr>
              <td style="border-radius:12px;background:linear-gradient(135deg, ${bg}, ${BRAND.accent});mso-padding-alt:0;">
                <!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${href}" style="height:50px;v-text-anchor:middle;width:220px;" arcsize="24%" fillcolor="${bg}" stroke="f"><w:anchorlock/><center style="color:#ffffff;font-family:Inter,Helvetica,sans-serif;font-size:15px;font-weight:700;"><![endif]-->
                <a href="${href}" target="_blank"
                   style="display:inline-block;padding:15px 36px;font-family:Inter,Helvetica,Arial,sans-serif;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;letter-spacing:0.02em;">
                  ${escape(label)}
                </a>
                <!--[if mso]></center></v:roundrect><![endif]-->
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>`;
}

export function ctaSecondary(label: string, href: string): string {
  return `
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:16px 0;" width="100%">
      <tr>
        <td align="center">
          <a href="${href}" target="_blank"
             style="display:inline-block;padding:12px 28px;font-family:Inter,Helvetica,Arial,sans-serif;font-size:14px;font-weight:600;color:${BRAND.primaryLight};text-decoration:none;border:1px solid ${BRAND.borderLight};border-radius:10px;">
            ${escape(label)}
          </a>
        </td>
      </tr>
    </table>`;
}

// ── Curated showcase images from the landing page ──
export const SHOWCASE_IMAGES = [
  'https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776091048976.png',
  'https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776091018379.png',
  'https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776000406218.png',
  'https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776090999578.png',
  'https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776091037554.png',
  'https://ossbmy0m12fsmnno.public.blob.vercel-storage.com/showcase/flypic-1776081023953.png',
];

/**
 * 2x3 or 3x2 image showcase grid for emails.
 * Uses curated community images to show what FlyPic can do.
 */
export function showcaseGrid(images?: string[], count: number = 6, caption?: string): string {
  const imgs = (images || SHOWCASE_IMAGES).slice(0, count);
  const cols = count <= 4 ? 2 : 3;
  const colWidth = Math.floor(100 / cols);
  const url = appUrl();

  let rows = '';
  for (let i = 0; i < imgs.length; i += cols) {
    const rowImgs = imgs.slice(i, i + cols);
    const cells = rowImgs.map(src =>
      `<td width="${colWidth}%" style="padding:3px;">
        <a href="${url}/app" style="text-decoration:none;">
          <img src="${src}" alt="" width="100%" style="display:block;border-radius:10px;width:100%;height:auto;" />
        </a>
      </td>`
    ).join('');
    // Fill empty cells if row is incomplete
    const empty = cols - rowImgs.length;
    const emptyCells = Array(empty).fill(`<td width="${colWidth}%" style="padding:3px;"></td>`).join('');
    rows += `<tr>${cells}${emptyCells}</tr>`;
  }

  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:20px 0;border-radius:14px;overflow:hidden;background:${BRAND.bgSurface};border:1px solid ${BRAND.border};">
      ${caption ? `<tr><td style="padding:14px 16px 6px;text-align:center;">
        <span style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.12em;color:${BRAND.textMuted};">${escape(caption)}</span>
      </td></tr>` : ''}
      <tr><td style="padding:6px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
          ${rows}
        </table>
      </td></tr>
      <tr><td style="padding:6px 16px 14px;text-align:center;">
        <a href="${url}/app" style="font-size:12px;color:${BRAND.primaryLight};text-decoration:none;font-weight:600;">See more in FlyPic &rarr;</a>
      </td></tr>
    </table>`;
}

/**
 * Single featured image with optional caption.
 */
export function featuredImage(src: string, caption?: string): string {
  const url = appUrl();
  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:20px 0;">
      <tr><td style="padding:0;">
        <a href="${url}/app" style="text-decoration:none;">
          <img src="${src}" alt="" width="100%" style="display:block;border-radius:12px;width:100%;height:auto;border:1px solid ${BRAND.border};" />
        </a>
      </td></tr>
      ${caption ? `<tr><td style="padding:8px 0 0;text-align:center;">
        <span style="font-size:12px;color:${BRAND.textMuted};font-style:italic;">${escape(caption)}</span>
      </td></tr>` : ''}
    </table>`;
}

export function divider(): string {
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0;">
    <tr><td style="height:1px;background:linear-gradient(90deg, transparent, ${BRAND.border}, transparent);"></td></tr>
  </table>`;
}

export function badge(text: string, color?: string): string {
  const c = color || BRAND.primary;
  return `<span style="display:inline-block;padding:4px 12px;border-radius:20px;background:${c}20;color:${c};font-size:11px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;">${escape(text)}</span>`;
}

export function featureRow(icon: string, title: string, description: string): string {
  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:12px 0;">
      <tr>
        <td width="44" valign="top" style="padding-right:14px;">
          <div style="width:40px;height:40px;border-radius:10px;background:${BRAND.bgSurface};border:1px solid ${BRAND.border};text-align:center;line-height:40px;font-size:18px;">${icon}</div>
        </td>
        <td valign="top">
          <div style="font-size:14px;font-weight:700;color:${BRAND.white};margin-bottom:3px;">${escape(title)}</div>
          <div style="font-size:13px;color:${BRAND.textSecondary};line-height:1.5;">${escape(description)}</div>
        </td>
      </tr>
    </table>`;
}

export function highlightBox(content: string, accentColor?: string): string {
  const c = accentColor || BRAND.primary;
  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:20px 0;">
      <tr>
        <td style="padding:20px 24px;border-radius:12px;background:${BRAND.bgSurface};border:1px solid ${BRAND.border};border-left:3px solid ${c};">
          ${content}
        </td>
      </tr>
    </table>`;
}

// ── Main Layout ──

export function renderLayout(opts: LayoutOptions): string {
  const url = appUrl();
  const year = new Date().getUTCFullYear();

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="x-apple-disable-message-reformatting" />
  <meta name="color-scheme" content="dark" />
  <meta name="supported-color-schemes" content="dark" />
  <title>${escape(opts.heading)}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');
    body { margin:0; padding:0; -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%; }
    table { border-spacing:0; border-collapse:collapse; }
    img { border:0; height:auto; line-height:100%; outline:none; text-decoration:none; -ms-interpolation-mode:bicubic; }
    a { color:${BRAND.primaryLight}; }
    @media only screen and (max-width:600px) {
      .email-container { width:100% !important; padding:12px !important; }
      .email-card { border-radius:16px !important; }
      .email-body { padding:24px 20px !important; }
      .email-header { padding:24px 20px 16px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:${BRAND.bg};font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:${BRAND.text};-webkit-font-smoothing:antialiased;">
  <!-- Preview text -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escape(opts.previewText)}${'&#847; '.repeat(40)}</div>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:${BRAND.bg};">
    <tr>
      <td align="center" style="padding:40px 16px;" class="email-container">
        <table role="presentation" width="560" cellspacing="0" cellpadding="0" border="0"
               style="max-width:560px;width:100%;background:${BRAND.bgCard};border:1px solid ${BRAND.border};border-radius:20px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.3);"
               class="email-card">

          <!-- Gradient top accent -->
          <tr>
            <td style="height:3px;background:linear-gradient(90deg, ${BRAND.primary}, ${BRAND.accent}, ${BRAND.primary});"></td>
          </tr>

          <!-- Logo + Brand Header -->
          <tr>
            <td style="padding:32px 36px 20px;" class="email-header">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td>
                    <a href="${url}" style="text-decoration:none;">
                      <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                        <tr>
                          <td style="vertical-align:middle;padding-right:12px;">${logoImg(36)}</td>
                          <td style="vertical-align:middle;">
                            <span style="font-size:20px;font-weight:800;color:${BRAND.white};letter-spacing:-0.02em;">FlyPic</span>
                          </td>
                        </tr>
                      </table>
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Heading -->
          <tr>
            <td style="padding:0 36px 8px;" class="email-body">
              <h1 style="margin:0;font-size:24px;font-weight:800;line-height:1.3;color:${BRAND.white};letter-spacing:-0.02em;">
                ${escape(opts.heading)}
              </h1>
              ${opts.subheading ? `<p style="margin:6px 0 0;font-size:14px;color:${BRAND.textSecondary};line-height:1.5;">${escape(opts.subheading)}</p>` : ''}
            </td>
          </tr>

          ${opts.heroImage ? `
          <!-- Hero Image -->
          <tr>
            <td style="padding:8px 36px 16px;" class="email-body">
              <img src="${opts.heroImage}" alt="" width="488" style="width:100%;max-width:488px;height:auto;border-radius:12px;display:block;" />
            </td>
          </tr>` : ''}

          <!-- Body Content -->
          <tr>
            <td style="padding:12px 36px 36px;font-size:15px;line-height:1.7;color:${BRAND.text};" class="email-body">
              ${opts.bodyHtml}
            </td>
          </tr>

          <!-- Bottom accent -->
          <tr>
            <td style="height:1px;background:linear-gradient(90deg, transparent, ${BRAND.border}, transparent);"></td>
          </tr>
        </table>

        <!-- Footer -->
        <table role="presentation" width="560" cellspacing="0" cellpadding="0" border="0"
               style="max-width:560px;width:100%;margin-top:24px;">
          <tr>
            <td style="padding:0 20px;text-align:center;">
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto 16px;">
                <tr>
                  <td style="vertical-align:middle;padding-right:8px;">${logoImg(20)}</td>
                  <td style="vertical-align:middle;">
                    <span style="font-size:13px;font-weight:700;color:${BRAND.textMuted};">FlyPic</span>
                    <span style="font-size:11px;color:${BRAND.textDim};margin-left:6px;">AI Creative Studio</span>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 8px;font-size:12px;line-height:1.6;color:${BRAND.textDim};">
                &copy; ${year} FlyPic &middot; <a href="${url}" style="color:${BRAND.textMuted};text-decoration:underline;">flypic.ai</a>
              </p>
              ${opts.footerExtra ? `<p style="margin:0 0 8px;font-size:12px;color:${BRAND.textDim};">${opts.footerExtra}</p>` : ''}
              <p style="margin:0;font-size:11px;color:${BRAND.textDim};">
                <a href="${url}/app?mode=settings" style="color:${BRAND.textMuted};text-decoration:underline;">Manage preferences</a>
                &nbsp;&middot;&nbsp;
                <a href="${url}/legal/privacy" style="color:${BRAND.textMuted};text-decoration:underline;">Privacy</a>
                &nbsp;&middot;&nbsp;
                <a href="${url}/legal/terms" style="color:${BRAND.textMuted};text-decoration:underline;">Terms</a>
              </p>
            </td>
          </tr>
        </table>

      </td>
    </tr>
  </table>
</body>
</html>`;
}

// ── Utility Helpers ──

export function paragraph(html: string): string {
  return `<p style="margin:0 0 16px 0;line-height:1.7;">${html}</p>`;
}

export function statRow(label: string, value: string): string {
  return `
    <tr>
      <td style="padding:12px 0;border-bottom:1px solid ${BRAND.border};font-size:14px;color:${BRAND.textSecondary};">${escape(label)}</td>
      <td style="padding:12px 0;border-bottom:1px solid ${BRAND.border};font-size:14px;color:${BRAND.white};text-align:right;font-weight:700;">${escape(value)}</td>
    </tr>`;
}

export function statsTable(rows: string): string {
  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:16px 0;background:${BRAND.bgSurface};border:1px solid ${BRAND.border};border-radius:12px;overflow:hidden;">
      <tr><td style="padding:4px 20px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
          ${rows}
        </table>
      </td></tr>
    </table>`;
}

export function escape(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getAppUrl(): string {
  return appUrl();
}
