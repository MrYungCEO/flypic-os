'use client';

import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';

export default function HelpfulVote({ slug }: { slug: string }) {
    const [voted, setVoted] = useState<null | 'yes' | 'no'>(null);

    const vote = async (helpful: boolean) => {
        if (voted) return;
        setVoted(helpful ? 'yes' : 'no');
        await fetch(`/api/support/kb/${slug}/helpful`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ helpful }),
        });
    };

    return (
        <div className="mt-10 p-5 rounded-xl bg-white/5 border border-white/10">
            {voted ? (
                <div className="flex items-center gap-2 text-emerald-400 text-sm">
                    <CheckCircle2 size={16} /> Thanks for the feedback!
                </div>
            ) : (
                <>
                    <p className="text-sm text-white/70 mb-3">Was this article helpful?</p>
                    <div className="flex gap-2">
                        <button onClick={() => vote(true)} className="px-4 py-2 rounded-md bg-white/5 hover:bg-emerald-500/20 hover:text-emerald-400 border border-white/10 text-sm">👍 Yes</button>
                        <button onClick={() => vote(false)} className="px-4 py-2 rounded-md bg-white/5 hover:bg-red-500/20 hover:text-red-400 border border-white/10 text-sm">👎 No</button>
                    </div>
                </>
            )}
        </div>
    );
}
