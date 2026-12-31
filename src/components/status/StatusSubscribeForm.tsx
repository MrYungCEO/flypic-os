'use client';

import { useState } from 'react';
import { X } from 'lucide-react';

interface Props {
  services: Array<{ id: string; key: string; name: string; group: string | null }>;
  onClose: () => void;
}

export default function StatusSubscribeForm({ services, onClose }: Props) {
  const [channel, setChannel] = useState<'email' | 'sms'>('email');
  const [address, setAddress] = useState('');
  const [serviceKeys, setServiceKeys] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  async function submit() {
    setSubmitting(true);
    setResult(null);
    try {
      const res = await fetch('/api/status/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel, address, serviceKeys }),
      });
      const data = await res.json();
      if (!res.ok) {
        setResult({ ok: false, message: data.error || 'Subscription failed.' });
      } else if (data.status === 'already-subscribed') {
        setResult({ ok: true, message: 'You are already subscribed. Preferences updated.' });
      } else if (data.status === 'pending-confirmation') {
        setResult({ ok: true, message: 'Check your inbox for a confirmation email.' });
      } else {
        setResult({ ok: true, message: 'Subscribed.' });
      }
    } catch (err: any) {
      setResult({ ok: false, message: err?.message || 'Network error.' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl w-full max-w-md p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Subscribe to updates</h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-zinc-800">
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-sm text-zinc-400">
          We will email or text you when an incident is posted, updated, or resolved.
        </p>

        <div className="flex rounded-md overflow-hidden border border-zinc-700 w-fit">
          <button
            onClick={() => setChannel('email')}
            className={`px-3 py-1.5 text-sm ${
              channel === 'email' ? 'bg-zinc-700 text-white' : 'bg-zinc-900 text-zinc-400'
            }`}
          >
            Email
          </button>
          <button
            onClick={() => setChannel('sms')}
            className={`px-3 py-1.5 text-sm ${
              channel === 'sms' ? 'bg-zinc-700 text-white' : 'bg-zinc-900 text-zinc-400'
            }`}
          >
            SMS
          </button>
        </div>

        <input
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder={channel === 'email' ? 'you@example.com' : '+15551234567'}
          className="w-full bg-zinc-950 border border-zinc-700 rounded px-3 py-2 text-sm"
        />

        <div>
          <div className="text-xs text-zinc-400 mb-1.5">
            Notify me about (leave all unchecked for everything)
          </div>
          <div className="space-y-1 max-h-44 overflow-y-auto border border-zinc-800 rounded p-2 bg-zinc-950/60">
            {services.map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-sm text-zinc-300">
                <input
                  type="checkbox"
                  checked={serviceKeys.includes(s.key)}
                  onChange={(e) => {
                    setServiceKeys((prev) =>
                      e.target.checked ? [...prev, s.key] : prev.filter((k) => k !== s.key),
                    );
                  }}
                />
                {s.name}
              </label>
            ))}
          </div>
        </div>

        {result && (
          <div
            className={`text-sm rounded px-3 py-2 ${
              result.ok ? 'bg-emerald-900/30 text-emerald-200' : 'bg-rose-900/30 text-rose-200'
            }`}
          >
            {result.message}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-3 py-1.5 text-sm rounded bg-zinc-800">
            Close
          </button>
          <button
            onClick={submit}
            disabled={submitting || !address.trim()}
            className="px-3 py-1.5 text-sm rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50"
          >
            {submitting ? 'Subscribing…' : 'Subscribe'}
          </button>
        </div>
      </div>
    </div>
  );
}
