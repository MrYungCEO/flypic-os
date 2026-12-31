import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Acceptable Use Policy',
    description: 'Content guidelines and prohibited uses for FlyPic&apos;s AI image and video generation platform.',
};

export default function AcceptableUsePage() {
    return (
        <>
            <h1>Acceptable Use Policy</h1>
            <span className="effective">Last updated: April 20, 2026 &middot; Effective: April 20, 2026</span>

            <p>
                This Acceptable Use Policy (&ldquo;<strong>AUP</strong>&rdquo;) is part of our{' '}
                <a href="/legal/terms">Terms of Service</a> and applies to everyone who uses FlyPic. Generative AI is
                powerful; used carelessly or maliciously it can cause real harm to real people. This page is the line.
            </p>

            <div className="callout">
                <strong>Zero-tolerance categories &mdash; instant account termination and, where required, a report
                to law enforcement:</strong> child sexual abuse material, non-consensual intimate imagery, content
                enabling imminent violence, and credible threats.
            </div>

            <h2>1. Strictly Prohibited Content</h2>
            <p>You may not create, upload, request, share, or attempt to generate:</p>

            <h3>1.1 Child safety</h3>
            <ul>
                <li>Child sexual abuse material (CSAM) of any kind, real or AI-generated, realistic or stylized.</li>
                <li>Sexualized depictions of minors, including &ldquo;aged-up&rdquo; versions of real minors or fictional characters that are minors in their source material.</li>
                <li>Content that grooms, exploits, endangers, or facilitates abuse of minors.</li>
            </ul>

            <h3>1.2 Non-consensual sexual content</h3>
            <ul>
                <li>Sexual or nude depictions of a real, identifiable person without their verifiable consent (&ldquo;deepfake&rdquo; porn).</li>
                <li>Revenge porn, upskirts, voyeuristic imagery, or content recreated from leaked intimate media.</li>
                <li>Bestiality, incest, or depictions of sexual violence presented approvingly.</li>
            </ul>

            <h3>1.3 Violence &amp; threats</h3>
            <ul>
                <li>Content that incites, celebrates, or provides instructions for violence against a specific person or group.</li>
                <li>Graphic gore, torture, or suffering of real people or identifiable victims of tragedies.</li>
                <li>Content glorifying terrorism, mass shootings, or violent extremism, including recruitment material.</li>
            </ul>

            <h3>1.4 Harassment &amp; hate</h3>
            <ul>
                <li>Targeted harassment, bullying, doxxing, or intimidation of an individual or group.</li>
                <li>Content that dehumanizes or promotes violence against people based on race, ethnicity, religion, national origin, gender, gender identity, sexual orientation, age, disability, or serious disease.</li>
                <li>Slurs or hate symbols used to attack rather than document, educate, or critique.</li>
            </ul>

            <h3>1.5 Fraud, deception &amp; political manipulation</h3>
            <ul>
                <li>Forged identity documents, passports, licenses, diplomas, bank statements, invoices, or receipts.</li>
                <li>Counterfeit currency or replicas that could pass as legal tender.</li>
                <li>Impersonations of real individuals (especially public figures, candidates, or election officials) designed to deceive viewers about what they said or did.</li>
                <li>Content intended to mislead voters about when, where, or how to vote.</li>
                <li>Phishing pages, fake login screens, fraudulent product mockups, or scam websites.</li>
            </ul>

            <h3>1.6 Dangerous &amp; regulated activity</h3>
            <ul>
                <li>Operational instructions or functional schematics for weapons (firearms, explosives, chemical, biological, radiological, nuclear).</li>
                <li>Malware, exploits, phishing kits, or tooling designed to compromise systems.</li>
                <li>Content that facilitates human trafficking, organized crime, or the sale of illegal goods.</li>
            </ul>

            <h3>1.7 Privacy &amp; intellectual property</h3>
            <ul>
                <li>Unauthorized sharing of another person&apos;s private information (address, phone, financial data, biometrics, medical data).</li>
                <li>Content designed to infringe a third party&apos;s copyright, trademark, trade dress, or right of publicity.</li>
                <li>Uploading photographs of real people for likeness generation when you don&apos;t have their consent.</li>
            </ul>

            <h2>2. Restricted &mdash; Allowed Only With Care</h2>
            <p>
                The following are not outright banned, but come with conditions. Violating the conditions is treated as
                a Section 1 violation.
            </p>
            <ul>
                <li>
                    <strong>Adult content (18+).</strong> Stylized, artistic nudity of fictional adults is permitted on
                    plans that explicitly support it, provided it is not photorealistic sexual content involving
                    identifiable real people and is never distributed where minors may see it.
                </li>
                <li>
                    <strong>Likenesses of real people.</strong> Allowed for: satire/commentary clearly labeled as such,
                    yourself, or people who have given you verifiable written consent. Not allowed for: sexual content,
                    political disinformation, or defamation.
                </li>
                <li>
                    <strong>Branded content / trademarks.</strong> Allowed for parody, editorial comment, and
                    fair-use-style contexts. Not allowed for passing off, counterfeiting, or misleading advertising.
                </li>
                <li>
                    <strong>Medical, legal, or financial imagery.</strong> Content is not a substitute for
                    professional advice and must not be used to impersonate a licensed professional.
                </li>
                <li>
                    <strong>Historical or documentary recreations.</strong> Allowed with clear labeling that the
                    content is AI-generated.
                </li>
            </ul>

            <h2>3. Platform &amp; API Conduct</h2>
            <ul>
                <li>No scraping, mass-downloading other users&apos; public content, or bulk harvesting of the feed.</li>
                <li>No bypassing rate limits, safety filters, or watermarks.</li>
                <li>No using the Service to train a model that competes with FlyPic.</li>
                <li>No sharing API keys, reselling generation capacity without permission, or creating shell accounts to evade bans.</li>
                <li>No attempting to probe, scan, or exploit vulnerabilities outside our <a href="mailto:security@flypic.ai">coordinated disclosure program</a>.</li>
            </ul>

            <h2>4. Labeling AI-generated Content</h2>
            <p>
                When you publish content generated on FlyPic to external platforms, we strongly encourage &mdash; and in
                some jurisdictions the law requires &mdash; that you disclose the content is AI-generated. FlyPic
                Outputs include metadata markers (such as C2PA content credentials, where supported) that you should
                not strip or alter in order to deceive viewers.
            </p>

            <h2>5. Reporting Violations</h2>
            <p>
                If you encounter content or behavior that violates this AUP, report it with the in-product &ldquo;Report&rdquo;
                control or email:
            </p>
            <ul>
                <li><strong>CSAM:</strong> <a href="mailto:csam@flypic.ai">csam@flypic.ai</a> &mdash; we also report to the National Center for Missing &amp; Exploited Children (NCMEC) as required by law.</li>
                <li><strong>Non-consensual intimate imagery:</strong> <a href="mailto:ncii@flypic.ai">ncii@flypic.ai</a></li>
                <li><strong>Copyright / DMCA:</strong> see our <a href="/legal/dmca">DMCA Policy</a></li>
                <li><strong>All other violations:</strong> <a href="mailto:trust@flypic.ai">trust@flypic.ai</a></li>
            </ul>
            <p>
                Reports are reviewed by our Trust &amp; Safety team. We accept reports pseudonymously but may need
                contact information to follow up or to submit evidence to authorities. Retaliation against reporters
                is prohibited.
            </p>

            <h2>6. Enforcement</h2>
            <p>
                Depending on the severity, history, and context, we may:
            </p>
            <ul>
                <li>Remove the offending content.</li>
                <li>Warn the user or place the account in limited mode.</li>
                <li>Suspend or permanently terminate the account.</li>
                <li>Preserve and disclose evidence to law enforcement when required or when life safety is at risk.</li>
            </ul>
            <p>
                First-time, good-faith violations of restricted (Section 2) rules may be handled with education.
                Violations of Section 1 are not subject to warnings.
            </p>

            <h2>7. Appeals</h2>
            <p>
                If your account or content is actioned and you believe it was in error, you may appeal within 30 days
                by emailing <a href="mailto:appeals@flypic.ai">appeals@flypic.ai</a> with your account email, the
                content ID or screenshot, and the reason you believe the decision was wrong. Appeals are reviewed by a
                Trust &amp; Safety lead who was not part of the original decision.
            </p>

            <h2>8. Changes</h2>
            <p>
                AI capabilities evolve quickly, and so do the harms we need to prevent. We may update this AUP to
                cover new situations. Material changes will be announced on this page; continuing to use the Service
                after the effective date constitutes acceptance.
            </p>
        </>
    );
}
