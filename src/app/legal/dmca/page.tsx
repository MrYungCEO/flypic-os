import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'DMCA Policy',
    description: 'How to submit a copyright takedown notice or counter-notification to FlyPic under the Digital Millennium Copyright Act.',
};

export default function DmcaPage() {
    return (
        <>
            <h1>DMCA &amp; Copyright Policy</h1>
            <span className="effective">Last updated: April 20, 2026 &middot; Effective: April 20, 2026</span>

            <p>
                FlyPic respects the intellectual property rights of others and expects its users to do the same. We
                respond to notices of alleged copyright infringement in accordance with the U.S. Digital Millennium
                Copyright Act (17 U.S.C. &sect; 512, &ldquo;<strong>DMCA</strong>&rdquo;) and, where applicable, the EU
                Directive 2019/790 and similar laws in other jurisdictions.
            </p>

            <h2>1. Designated Copyright Agent</h2>
            <p>
                Send all copyright notices to our designated agent:
            </p>
            <div className="callout">
                <strong>FlyPic &mdash; DMCA Agent</strong><br />
                Email: <a href="mailto:dmca@flypic.ai">dmca@flypic.ai</a><br />
                Subject line: <em>&ldquo;DMCA Takedown Notice&rdquo;</em><br />
                Postal mail is accepted but email is faster. Request the postal address at the email above if you need it.
            </div>

            <h2>2. Submitting a Takedown Notice</h2>
            <p>
                To be effective under the DMCA, a notice must be in writing and include <strong>all</strong> of the
                following. Notices that miss elements may be invalid.
            </p>
            <ol>
                <li>An electronic or physical signature of the copyright owner or a person authorized to act on their behalf.</li>
                <li>A description of the copyrighted work that you claim has been infringed (e.g., title, registration number if any, a URL to the original).</li>
                <li>
                    A description of the material on FlyPic that you claim is infringing, sufficient for us to locate
                    it. <strong>Direct URLs or generation IDs are strongly preferred.</strong>
                </li>
                <li>Your contact information: full legal name, mailing address, telephone number, and email.</li>
                <li>A statement that you have a good-faith belief that use of the material is not authorized by the copyright owner, its agent, or the law.</li>
                <li>A statement, <strong>under penalty of perjury</strong>, that the information in the notice is accurate and that you are the copyright owner or are authorized to act on the owner&apos;s behalf.</li>
            </ol>

            <p>
                You can use the template below:
            </p>
            <div className="callout" style={{ fontFamily: 'ui-monospace, SFMono-Regular, monospace', fontSize: '0.8rem', whiteSpace: 'pre-wrap' }}>{`To: FlyPic DMCA Agent <dmca@flypic.ai>
Subject: DMCA Takedown Notice

1. I am the owner of / authorized to act for the owner of the copyrighted work described below.

2. Copyrighted work:
   Title: ____________
   Proof of ownership / original URL: ____________

3. Infringing material on FlyPic:
   URL(s) or generation ID(s): ____________

4. My contact information:
   Full legal name: ____________
   Address: ____________
   Phone: ____________
   Email: ____________

5. I have a good-faith belief that the use of the material described above is not
   authorized by the copyright owner, its agent, or the law.

6. The information in this notice is accurate, and under penalty of perjury, I am
   the copyright owner or authorized to act on the owner's behalf.

Signature: ____________
Date: ____________`}</div>

            <h2>3. What happens next</h2>
            <ol>
                <li>We review the notice for completeness, typically within 1&ndash;3 business days.</li>
                <li>If valid, we remove or disable access to the material, notify the user who posted it, and forward them a copy of your notice (including your contact details, as required by law).</li>
                <li>Repeat infringers have their accounts terminated under our repeat-infringer policy below.</li>
            </ol>

            <h2>4. Counter-Notifications</h2>
            <p>
                If you believe your content was removed in error or as a result of misidentification, you may submit a
                counter-notification. Like a takedown notice, it must be in writing and include all of the following:
            </p>
            <ol>
                <li>Your electronic or physical signature.</li>
                <li>Identification of the material that was removed and the location where it appeared before removal.</li>
                <li>
                    A statement <strong>under penalty of perjury</strong> that you have a good-faith belief the
                    material was removed or disabled as a result of mistake or misidentification.
                </li>
                <li>
                    Your name, address, and phone number, and a statement consenting to the jurisdiction of the federal
                    district court for the judicial district where you live (or, if outside the US, the Northern District
                    of California), and that you will accept service of process from the person who submitted the
                    original notice or their agent.
                </li>
            </ol>
            <p>
                Send counter-notifications to <a href="mailto:dmca@flypic.ai">dmca@flypic.ai</a>. If we receive a valid
                counter-notification, we may restore the material in 10&ndash;14 business days unless the original
                complainant files a court action seeking to restrain the activity.
            </p>

            <h2>5. Repeat-Infringer Policy</h2>
            <p>
                Consistent with 17 U.S.C. &sect; 512(i), we terminate the accounts of users who are determined to be
                repeat infringers. Three valid DMCA strikes within a 12-month period will generally result in permanent
                termination. We may act on fewer strikes for egregious,
                commercial, or malicious infringement.
            </p>

            <h2>6. Misuse of the DMCA Process</h2>
            <p>
                Under 17 U.S.C. &sect; 512(f), any person who knowingly materially misrepresents that material is
                infringing, or that it was removed by mistake or misidentification, may be liable for damages,
                including costs and attorneys&apos; fees. Filing fraudulent or retaliatory notices is a federal offense
                and may result in termination of your FlyPic account. We may publish anonymized notices to a public
                transparency archive (e.g., Lumen).
            </p>

            <h2>7. Outside the United States</h2>
            <p>
                If you are a rights-holder outside the US, you may submit equivalent notices under your local law
                (e.g., EU DSA trusted-flagger process, UK CDPA, Canada&apos;s notice-and-notice) to the same address.
                Please identify the legal basis and provide the equivalent elements listed above.
            </p>

            <h2>8. Trademark, Publicity, &amp; Other Rights</h2>
            <p>
                For trademark infringement, unauthorized use of a person&apos;s name or likeness, or other non-copyright
                rights issues, email <a href="mailto:ip@flypic.ai">ip@flypic.ai</a> with a description of the right you
                hold, the content you&apos;re reporting, and your good-faith basis for the complaint.
            </p>
        </>
    );
}
