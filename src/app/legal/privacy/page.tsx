import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Privacy Policy',
    description: 'How FlyPic collects, uses, stores, and protects your personal data — including GDPR, CCPA, and AI-specific disclosures.',
};

export default function PrivacyPage() {
    return (
        <>
            <h1>Privacy Policy</h1>
            <span className="effective">Last updated: April 20, 2026 &middot; Effective: April 20, 2026</span>

            <p>
                This Privacy Policy explains how FlyPic (&ldquo;<strong>FlyPic</strong>&rdquo;, &ldquo;<strong>we</strong>&rdquo;)
                collects, uses, discloses, and safeguards personal data when you use flypic.ai and related services (the
                &ldquo;<strong>Service</strong>&rdquo;). It applies to visitors, registered users, and paying customers
                worldwide, and is designed to meet the transparency requirements of the EU/UK GDPR, the California
                Consumer Privacy Act (CCPA/CPRA), and comparable laws.
            </p>

            <div className="callout">
                <strong>Quick summary:</strong> we collect the minimum data needed to run the Service, process payments,
                prevent abuse, and improve the product. We don&apos;t sell your personal data. Your private prompts and
                generations are not used to train public generative models without your opt-in consent.
            </div>

            <h2>1. Who we are (Data Controller)</h2>
            <p>
                FlyPic acts as the data controller for personal data processed through the Service. You can reach our
                privacy team at <a href="mailto:privacy@flypic.ai">privacy@flypic.ai</a>. EU/UK users may also reach
                our representative at the same address.
            </p>

            <h2>2. Data we collect</h2>
            <table>
                <thead>
                    <tr>
                        <th>Category</th>
                        <th>Examples</th>
                        <th>Source</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td>Account data</td>
                        <td>Email, name, profile image, authentication provider (e.g., Google), password hash (handled by Clerk)</td>
                        <td>You / OAuth provider</td>
                    </tr>
                    <tr>
                        <td>Billing data</td>
                        <td>Plan, credit balance, partial card metadata, billing email, VAT ID, purchase history</td>
                        <td>You / Stripe</td>
                    </tr>
                    <tr>
                        <td>Content &amp; generations</td>
                        <td>Prompts, uploaded images, characters, reference files, generated Outputs, workflow definitions</td>
                        <td>You</td>
                    </tr>
                    <tr>
                        <td>Usage &amp; device</td>
                        <td>Pages viewed, features used, IP address (truncated where possible), browser, OS, timestamps, referrer</td>
                        <td>Automatic</td>
                    </tr>
                    <tr>
                        <td>Communications</td>
                        <td>Support tickets, emails, chat messages, feedback surveys</td>
                        <td>You</td>
                    </tr>
                    <tr>
                        <td>Cookies &amp; similar</td>
                        <td>Session, preference, analytics, and (with consent) marketing identifiers. See our <a href="/legal/cookies">Cookie Policy</a>.</td>
                        <td>Automatic</td>
                    </tr>
                </tbody>
            </table>
            <p>
                We do not ask for, and you should not upload, special categories of data (health, biometric,
                government IDs) unless strictly necessary. Facial features in uploaded images are processed only to
                deliver the Output you requested and are not used to build a persistent biometric identifier.
            </p>

            <h2>3. How we use your data &amp; legal bases (GDPR Art. 6)</h2>
            <table>
                <thead>
                    <tr>
                        <th>Purpose</th>
                        <th>Legal basis</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td>Provide the Service, run generations, store your library</td>
                        <td>Performance of contract (Art. 6(1)(b))</td>
                    </tr>
                    <tr>
                        <td>Process payments, invoices, tax</td>
                        <td>Performance of contract &amp; legal obligation (Art. 6(1)(b),(c))</td>
                    </tr>
                    <tr>
                        <td>Prevent abuse, fraud, and policy violations (e.g., CSAM scanning, rate limits)</td>
                        <td>Legitimate interests &amp; legal obligation (Art. 6(1)(f),(c))</td>
                    </tr>
                    <tr>
                        <td>Improve and secure the Service, debug issues, aggregate analytics</td>
                        <td>Legitimate interests (Art. 6(1)(f))</td>
                    </tr>
                    <tr>
                        <td>Send service emails (receipts, security alerts)</td>
                        <td>Performance of contract (Art. 6(1)(b))</td>
                    </tr>
                    <tr>
                        <td>Send marketing emails, show marketing cookies</td>
                        <td>Consent, which you can withdraw at any time (Art. 6(1)(a))</td>
                    </tr>
                    <tr>
                        <td>Comply with law, respond to lawful requests, defend legal claims</td>
                        <td>Legal obligation &amp; legitimate interests (Art. 6(1)(c),(f))</td>
                    </tr>
                </tbody>
            </table>

            <h2>4. AI models &amp; training</h2>
            <p>
                To produce Outputs, your prompt and any reference media are transmitted to the model provider you
                select (for example, Google Gemini / Imagen / Veo, fal.ai, Replicate, OpenAI, and similar). These
                providers act as processors and are contractually bound to use your content only to deliver the Output
                to us. We do not use your private prompts, uploads, or Outputs to train FlyPic&apos;s or any third
                party&apos;s public generative models without your explicit, revocable opt-in consent. Content you
                choose to publish to the Community feed is handled according to its publication settings.
            </p>

            <h2>5. Automated decision-making</h2>
            <p>
                We use automated systems (including AI classifiers) to detect policy-violating content such as CSAM,
                non-consensual sexual imagery, and fraud. A human reviewer evaluates flagged content before account
                action is taken, except in clear-cut cases involving illegal content, where we may act immediately to
                comply with law. You have the right to contest automated decisions at{' '}
                <a href="mailto:privacy@flypic.ai">privacy@flypic.ai</a>.
            </p>

            <h2>6. Sharing &amp; disclosures</h2>
            <p>We share personal data only with:</p>
            <ul>
                <li><strong>Service providers / processors</strong> acting on our instructions &mdash; examples below.</li>
                <li><strong>Other users</strong> when you publish to the Community feed or share a generation link.</li>
                <li><strong>Corporate transactions</strong> &mdash; in the event of a merger, acquisition, or asset sale, subject to confidentiality and your continued rights.</li>
                <li><strong>Law enforcement or regulators</strong> when required by a valid legal process or to protect rights, safety, or property.</li>
            </ul>
            <p><strong>We do not sell personal data</strong> and we do not &ldquo;share&rdquo; it for cross-context behavioral advertising as defined by the CPRA.</p>

            <h3>Key sub-processors</h3>
            <table>
                <thead>
                    <tr><th>Provider</th><th>Purpose</th><th>Region</th></tr>
                </thead>
                <tbody>
                    <tr><td>Vercel</td><td>Application hosting, edge delivery</td><td>US / EU</td></tr>
                    <tr><td>Clerk</td><td>Authentication &amp; user management</td><td>US</td></tr>
                    <tr><td>Stripe</td><td>Payment processing</td><td>US / EU</td></tr>
                    <tr><td>Supabase / Postgres provider</td><td>Database &amp; storage</td><td>US / EU</td></tr>
                    <tr><td>Cloudflare R2 / S3-compatible storage</td><td>Media storage &amp; CDN</td><td>Global</td></tr>
                    <tr><td>Google (Gemini, Imagen, Veo)</td><td>AI image/video generation</td><td>US / EU</td></tr>
                    <tr><td>fal.ai, Replicate, OpenAI</td><td>AI model inference</td><td>US</td></tr>
                    <tr><td>Resend / Postmark</td><td>Transactional email</td><td>US / EU</td></tr>
                    <tr><td>PostHog / Plausible</td><td>Product analytics (aggregated)</td><td>EU / US</td></tr>
                </tbody>
            </table>

            <h2>7. International transfers</h2>
            <p>
                We transfer data to countries outside the EEA/UK (primarily the United States). Transfers are
                protected by Standard Contractual Clauses, the UK Addendum, or an adequacy decision, plus supplementary
                technical measures (encryption in transit and at rest, minimization, access controls). A copy of the
                SCCs can be requested at <a href="mailto:privacy@flypic.ai">privacy@flypic.ai</a>.
            </p>

            <h2>8. Retention</h2>
            <table>
                <thead>
                    <tr><th>Data</th><th>Retention period</th></tr>
                </thead>
                <tbody>
                    <tr><td>Account profile</td><td>Until account deletion + 30 days for backups</td></tr>
                    <tr><td>Generations &amp; uploads in your library</td><td>Until you delete them, or 90 days after account deletion</td></tr>
                    <tr><td>Deleted generations</td><td>Purged from primary storage within 30 days; 90 days in encrypted backups</td></tr>
                    <tr><td>Moderation evidence (policy violations)</td><td>Up to 24 months to detect repeat offenders and cooperate with authorities</td></tr>
                    <tr><td>Billing &amp; invoicing records</td><td>7 years (tax &amp; accounting law)</td></tr>
                    <tr><td>Support tickets</td><td>3 years from last interaction</td></tr>
                    <tr><td>Server logs</td><td>30 days; 90 days for security events</td></tr>
                </tbody>
            </table>

            <h2>9. Security</h2>
            <p>
                We use TLS 1.2+ in transit, AES-256 at rest, least-privilege access controls, SSO+MFA for employees,
                isolated per-user storage namespaces, and regular penetration testing. No system is perfectly secure,
                however. Report vulnerabilities to{' '}
                <a href="mailto:security@flypic.ai">security@flypic.ai</a>.
            </p>

            <h2>10. Your rights</h2>
            <p>Depending on where you live, you may have the right to:</p>
            <ul>
                <li>Access the personal data we hold about you and receive a portable copy.</li>
                <li>Correct inaccurate or incomplete data.</li>
                <li>Delete your data (&ldquo;right to be forgotten&rdquo;), subject to legal exceptions.</li>
                <li>Restrict or object to certain processing, including profiling.</li>
                <li>Withdraw consent where processing is based on consent.</li>
                <li>Opt out of sale/sharing and of targeted advertising (California, Colorado, Virginia, etc.). We do not sell or share.</li>
                <li>Not be discriminated against for exercising your rights.</li>
                <li>Lodge a complaint with your data protection authority (e.g., Ireland&apos;s DPC, the UK ICO, or your state AG).</li>
            </ul>
            <p>
                To exercise a right, email <a href="mailto:privacy@flypic.ai">privacy@flypic.ai</a> or use the
                in-product &ldquo;Export my data&rdquo; and &ldquo;Delete my account&rdquo; controls. We will respond
                within 30 days (45 days for California requests if an extension is needed). We may need to verify your
                identity before acting.
            </p>

            <h2>11. Children</h2>
            <p>
                The Service is not directed to children under 16. We do not knowingly collect personal data from
                children under 16. If you believe a child has provided us with personal data, email{' '}
                <a href="mailto:privacy@flypic.ai">privacy@flypic.ai</a> and we will delete it.
            </p>

            <h2>12. California notices (CCPA/CPRA)</h2>
            <p>
                In the last 12 months, we have collected the categories of personal information listed in Section 2.
                We disclose those categories to service providers only for business purposes. We do not sell or share
                personal information for cross-context behavioral advertising, and we do not knowingly sell or share
                the personal information of minors. California residents may designate an authorized agent and submit
                verifiable requests via <a href="mailto:privacy@flypic.ai">privacy@flypic.ai</a>.
            </p>

            <h2>13. Changes</h2>
            <p>
                We will post any material changes to this Policy on this page and, where required, notify you by email
                or in-product notice at least 14 days before the changes take effect.
            </p>

            <h2>14. Contact</h2>
            <p>
                FlyPic Privacy Team &mdash; <a href="mailto:privacy@flypic.ai">privacy@flypic.ai</a>
            </p>
        </>
    );
}
