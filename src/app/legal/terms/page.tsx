import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Terms of Service',
    description: 'FlyPic Terms of Service — the rules that govern your use of our AI image and video generation platform.',
};

export default function TermsPage() {
    return (
        <>
            <h1>Terms of Service</h1>
            <span className="effective">Last updated: April 20, 2026 &middot; Effective: April 20, 2026</span>

            <p>
                Welcome to FlyPic. These Terms of Service (&ldquo;<strong>Terms</strong>&rdquo;) form a binding legal agreement
                between you and FlyPic (&ldquo;<strong>FlyPic</strong>&rdquo;, &ldquo;<strong>we</strong>&rdquo;,
                &ldquo;<strong>us</strong>&rdquo;, or &ldquo;<strong>our</strong>&rdquo;) governing your access to and use of
                flypic.ai, our web and mobile applications, APIs, and any related services (collectively, the
                &ldquo;<strong>Service</strong>&rdquo;).
            </p>

            <div className="callout">
                By creating an account, clicking &ldquo;I agree&rdquo;, or using the Service, you accept these Terms,
                our <a href="/legal/privacy">Privacy Policy</a>, and our <a href="/legal/acceptable-use">Acceptable Use
                Policy</a>. If you do not agree, do not use the Service.
            </div>

            <h2>1. Eligibility &amp; Account</h2>
            <p>
                You must be at least 16 years old (or the age of digital consent in your jurisdiction) to use FlyPic. If
                you are using the Service on behalf of an organization, you represent that you have authority to bind
                that organization. You are responsible for all activity that occurs under your account and for keeping
                your credentials secure. Notify us at <a href="mailto:security@flypic.ai">security@flypic.ai</a>{' '}
                immediately if you suspect unauthorized access.
            </p>

            <h2>2. The Service</h2>
            <p>
                FlyPic provides tools that allow you to generate, edit, and transform images, videos, and related media
                using artificial intelligence models supplied by FlyPic and third-party model providers
                (&ldquo;<strong>Outputs</strong>&rdquo;). Because these models are probabilistic, Outputs are generated
                on a best-effort basis. We do not guarantee that any particular Output will be unique, accurate,
                suitable for a specific purpose, or free from similarity to existing works.
            </p>

            <h2>3. User Content &amp; Outputs</h2>
            <h3>3.1 Your Inputs</h3>
            <p>
                &ldquo;<strong>Inputs</strong>&rdquo; means anything you upload or submit to the Service, including
                prompts, reference images, audio, video, characters, and workflows. You retain all rights you have in
                your Inputs. By submitting Inputs, you grant FlyPic a worldwide, non-exclusive, royalty-free license to
                host, reproduce, process, adapt, and transmit the Inputs solely as needed to operate, improve, and
                secure the Service and to deliver Outputs back to you.
            </p>

            <h3>3.2 Your Outputs</h3>
            <p>
                Subject to your compliance with these Terms, FlyPic assigns to you all right, title, and interest that
                FlyPic may have in the Outputs you generate through your account. You may use Outputs for personal and
                commercial purposes. Because AI-generated content may not be eligible for copyright protection in every
                jurisdiction and may resemble content created by others, we make no representation that Outputs are
                original or free from third-party claims.
            </p>

            <h3>3.3 License to FlyPic</h3>
            <p>
                You grant FlyPic a worldwide, non-exclusive, royalty-free, sublicensable, and transferable license to
                use, reproduce, distribute, display, adapt, and create derivative works from your Inputs and Outputs
                for the following purposes: (a) operating, maintaining, and improving the Service; (b) monitoring
                abuse and training safety classifiers; (c) marketing, promoting, and advertising the Service,
                including featuring user-generated content in promotional materials, social media, advertisements,
                case studies, and showcase galleries; and (d) creating compilations or derivative works that
                incorporate multiple users&apos; Outputs for display within the Service or in promotional contexts.
            </p>
            <p>
                We will not use the content of your private (non-published) Inputs or Outputs to train public
                generative AI models without your opt-in consent. Content you publish to the FlyPic Community
                (e.g., the public feed, shared links, or community galleries) is additionally licensed for display,
                distribution, and promotion both within and outside the Service.
            </p>
            <p>
                This license survives termination of your account with respect to content that was published to the
                Community or included in promotional materials prior to termination.
            </p>

            <h3>3.4 Your Responsibility</h3>
            <p>
                You represent and warrant that (a) you own or have all necessary rights to your Inputs, including
                rights of publicity for any likenesses of real people; (b) your Inputs and use of Outputs will not
                violate any law or third-party right; and (c) you will comply with our{' '}
                <a href="/legal/acceptable-use">Acceptable Use Policy</a>.
            </p>

            <h2>4. Provider Keys, Subscriptions &amp; Payment</h2>
            <h3>4.1 Your Own Provider Keys</h3>
            <p>
                Generation runs on API keys that you supply for third-party AI providers
                (&ldquo;<strong>Provider Keys</strong>&rdquo;). You obtain Provider Keys directly from those
                providers, and your use of them is governed by your own agreement with each provider. The providers
                bill you directly for the usage your generations incur; those charges are separate from, and are not
                collected, set, or refunded by, FlyPic. FlyPic does not sell or maintain credit balances and does not
                meter generation volume.
            </p>
            <p>
                You are responsible for keeping your Provider Keys valid and adequately funded, for any limits or
                restrictions your providers impose, and for all charges incurred through your Provider Keys when
                used with the Service.
            </p>

            <h3>4.2 Plans</h3>
            <p>
                Paid plans unlock features of the Service (for example, workflows, batch generation, scheduling, API
                access, and the number of generations you can run at once). Plans do not include third-party
                provider usage. The features included in each plan are described at the time of purchase.
            </p>
            <p>
                Paid plans auto-renew on a monthly or annual cycle until cancelled. You authorize us and our payment
                processor to charge your payment method on each renewal date. You can cancel at any time from your
                billing settings; cancellation takes effect at the end of the current billing period.
            </p>

            <h3>4.3 Taxes</h3>
            <p>
                Fees are exclusive of taxes. You are responsible for all applicable sales, use, VAT, GST, or similar
                taxes, other than taxes on FlyPic&apos;s net income.
            </p>

            <h3>4.4 Refunds</h3>
            <p>
                Except where required by law (for example, the 14-day right of withdrawal in the EU/UK for consumers
                who have not yet used the digital content):
            </p>
            <ul>
                <li><strong>Subscriptions</strong> are non-refundable once a billing period has started. You may cancel to prevent future charges.</li>
                <li><strong>Third-party provider charges</strong> incurred through your Provider Keys are billed by the provider, not by FlyPic. FlyPic cannot refund them; any refund or dispute is a matter between you and that provider. This applies to failed generations and to generations that complete but do not match your expectations.</li>
            </ul>
            <p>
                To request a refund permitted by law, email <a href="mailto:billing@flypic.ai">billing@flypic.ai</a>{' '}
                within 14 days of the charge with your account email and order ID.
            </p>

            <h3>4.5 Chargebacks</h3>
            <p>
                Filing a chargeback without first contacting us may result in account suspension. We will work with you
                to resolve billing disputes if you reach out.
            </p>

            <h2>5. Prohibited Uses</h2>
            <p>
                The activities listed below are strictly prohibited. This list supplements, and does not replace, our{' '}
                <a href="/legal/acceptable-use">Acceptable Use Policy</a>. You may not:
            </p>
            <ul>
                <li>Generate child sexual abuse material (CSAM) or any content that sexualizes minors in any form.</li>
                <li>Generate non-consensual sexual content, &ldquo;deepfake&rdquo; sexual imagery of real persons, or intimate imagery without verifiable consent.</li>
                <li>Generate content intended to defame, harass, threaten, dox, or incite violence against a person or group.</li>
                <li>Impersonate real individuals, public figures, or officials in a way that is misleading, defamatory, or intended to deceive voters or consumers.</li>
                <li>Generate content that promotes terrorism, violent extremism, or the creation of weapons (including CBRN or malware).</li>
                <li>Generate fraudulent documents, counterfeit currency, forged identification, or anything designed to facilitate scams, phishing, or identity theft.</li>
                <li>Violate intellectual property, trademark, or publicity rights of any third party.</li>
                <li>Reverse-engineer the Service, scrape at scale, circumvent rate limits, or use the Service to train a competing generative model.</li>
                <li>Interfere with the integrity or security of the Service or attempt to access accounts or data you are not authorized to access.</li>
                <li>Use the Service in a way that violates any applicable law or regulation, including export controls and sanctions.</li>
            </ul>
            <p>
                Violations may result in immediate suspension or termination of your account
                and referral to law enforcement where appropriate.
            </p>

            <h2>6. Third-Party Models &amp; Services</h2>
            <p>
                The Service integrates with third-party AI providers (for example, Google, fal.ai, Replicate, OpenAI,
                and similar). Outputs routed through those providers are also subject to their usage policies. We do
                not control, and are not responsible for, the availability or behavior of third-party services, but we
                will make reasonable efforts to ensure your Inputs are transmitted securely.
            </p>

            <h2>7. Intellectual Property</h2>
            <p>
                The Service, including all software, designs, logos, and documentation, is the property of FlyPic or
                its licensors and is protected by intellectual-property laws. Nothing in these Terms transfers any
                right in the Service to you other than the limited license granted here. &ldquo;FlyPic&rdquo; and the
                FlyPic logo are trademarks of FlyPic; you may not use them without our prior written consent.
            </p>

            <h2>8. DMCA &amp; Copyright</h2>
            <p>
                We respond to notices of claimed copyright infringement in accordance with the U.S. Digital Millennium
                Copyright Act and comparable laws in other jurisdictions. See our{' '}
                <a href="/legal/dmca">DMCA Policy</a> for instructions on submitting takedown notices and
                counter-notifications.
            </p>

            <h2>9. Suspension &amp; Termination</h2>
            <p>
                We may suspend or terminate your account, with or without notice, if we reasonably believe you have
                violated these Terms, created risk for FlyPic or other users, or engaged in fraud. You may terminate
                your account at any time from your account settings. Upon termination, your license to use the Service
                ends, and we may delete your content subject to our retention obligations.
            </p>

            <h2>10. Disclaimers</h2>
            <p>
                THE SERVICE AND ALL OUTPUTS ARE PROVIDED &ldquo;AS IS&rdquo; AND &ldquo;AS AVAILABLE&rdquo;. TO THE
                MAXIMUM EXTENT PERMITTED BY LAW, FLYPIC DISCLAIMS ALL WARRANTIES, EXPRESS OR IMPLIED, INCLUDING
                MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, NON-INFRINGEMENT, AND ANY WARRANTY THAT OUTPUTS WILL
                BE ORIGINAL, ACCURATE, OR SUITABLE FOR YOUR INTENDED USE. AI MODELS MAY PRODUCE UNEXPECTED, INACCURATE,
                OFFENSIVE, OR SIMILAR RESULTS; YOU ARE RESPONSIBLE FOR REVIEWING OUTPUTS BEFORE USE.
            </p>

            <h2>11. Limitation of Liability</h2>
            <p>
                TO THE MAXIMUM EXTENT PERMITTED BY LAW, FLYPIC&apos;S AGGREGATE LIABILITY ARISING OUT OF OR RELATED TO
                THE SERVICE IS LIMITED TO THE GREATER OF (A) THE AMOUNTS YOU PAID US IN THE 12 MONTHS BEFORE THE EVENT
                GIVING RISE TO LIABILITY, OR (B) USD $100. IN NO EVENT WILL FLYPIC BE LIABLE FOR INDIRECT, INCIDENTAL,
                SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES, INCLUDING LOST PROFITS, LOST DATA, OR BUSINESS
                INTERRUPTION, EVEN IF ADVISED OF THE POSSIBILITY. SOME JURISDICTIONS DO NOT ALLOW THE EXCLUSION OR
                LIMITATION OF CERTAIN DAMAGES; IN THOSE JURISDICTIONS OUR LIABILITY IS LIMITED TO THE SMALLEST EXTENT
                PERMITTED BY LAW.
            </p>

            <h2>12. Indemnification</h2>
            <p>
                You agree to defend, indemnify, and hold harmless FlyPic and its officers, employees, and affiliates
                from any claim, demand, or loss (including reasonable attorneys&apos; fees) arising out of your Inputs,
                your use of Outputs, your breach of these Terms, or your violation of any law or third-party right.
            </p>

            <h2>13. Governing Law &amp; Disputes</h2>
            <p>
                These Terms are governed by the laws of the State of Delaware, USA, without regard to conflict-of-law
                rules. The parties consent to the exclusive jurisdiction of the state and federal courts located in
                Delaware, except where mandatory consumer-protection laws require otherwise.
            </p>
            <p>
                <strong>Informal resolution.</strong> Before filing a claim, you agree to contact us at{' '}
                <a href="mailto:legal@flypic.ai">legal@flypic.ai</a> and attempt to resolve the dispute in good faith
                for at least 30 days.
            </p>

            <h2>14. Changes to these Terms</h2>
            <p>
                We may update these Terms from time to time. If the changes are material, we will provide at least 14
                days&apos; notice by email or in-product notice before they take effect. Continuing to use the Service
                after the effective date constitutes acceptance of the updated Terms.
            </p>

            <h2>15. Contact</h2>
            <p>
                FlyPic &mdash; <a href="mailto:legal@flypic.ai">legal@flypic.ai</a>
            </p>
        </>
    );
}
