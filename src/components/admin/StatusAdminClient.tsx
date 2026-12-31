'use client';

import { useState, useTransition } from 'react';
import {
  Activity, AlertTriangle, CheckCircle2, Clock, Loader2, Plus, RefreshCw, Trash2, Wrench, X,
} from 'lucide-react';
import {
  addIncidentUpdate,
  createIncident,
  deleteIncident,
  deleteSubscriber,
  runStatusProbesNow,
  updateServiceStatus,
} from '@/app/admin/statusActions';
import {
  INCIDENT_IMPACTS, INCIDENT_STATUSES, SERVICE_STATUSES, STATUS_COLORS, STATUS_LABELS,
} from '@/lib/status/constants';

interface Props {
  initial: {
    services: any[];
    incidents: any[];
    subscribers: any[];
  };
}

export default function StatusAdminClient({ initial }: Props) {
  const [data, setData] = useState(initial);
  const [isPending, startTransition] = useTransition();
  const [showNew, setShowNew] = useState(false);

  const refresh = async () => {
    const res = await fetch('/api/admin/status/data', { cache: 'no-store' });
    if (res.ok) setData(await res.json());
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 p-8">
      <div className="max-w-6xl mx-auto space-y-8">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold flex items-center gap-2">
              <Activity className="w-6 h-6 text-emerald-400" />
              Status page admin
            </h1>
            <p className="text-sm text-zinc-400 mt-1">
              Manage services, incidents, and subscribers.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() =>
                startTransition(async () => {
                  await runStatusProbesNow();
                  await refresh();
                })
              }
              disabled={isPending}
              className="px-3 py-2 rounded-md bg-zinc-800 hover:bg-zinc-700 text-sm inline-flex items-center gap-2"
            >
              {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              Run probes now
            </button>
            <a
              href="/status"
              target="_blank"
              className="px-3 py-2 rounded-md bg-zinc-800 hover:bg-zinc-700 text-sm"
            >
              View public page
            </a>
          </div>
        </header>

        <section className="rounded-lg bg-zinc-900/60 border border-zinc-800">
          <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
            <h2 className="font-medium">Services</h2>
            <span className="text-xs text-zinc-500">{data.services.length} monitored</span>
          </div>
          <div className="divide-y divide-zinc-800">
            {data.services.map((s) => (
              <div key={s.id} className="p-4 flex items-center gap-4">
                <span
                  className="w-3 h-3 rounded-full"
                  style={{ background: STATUS_COLORS[s.status as keyof typeof STATUS_COLORS] || '#555' }}
                />
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{s.name}</span>
                    <span className="text-xs text-zinc-500">{s.group}</span>
                  </div>
                  <div className="text-xs text-zinc-500 mt-0.5">
                    {s.probeKind} · {s.probeTarget ?? '—'}
                    {s.lastCheckAt && (
                      <> · last check {new Date(s.lastCheckAt).toLocaleTimeString()}</>
                    )}
                    {s.lastCheckMs != null && <> · {s.lastCheckMs}ms</>}
                  </div>
                  {s.lastError && (
                    <div className="text-xs text-rose-400 mt-1 truncate">{s.lastError}</div>
                  )}
                </div>
                <select
                  value={s.status}
                  onChange={(e) => {
                    const value = e.target.value;
                    startTransition(async () => {
                      await updateServiceStatus(s.id, value);
                      await refresh();
                    });
                  }}
                  className="bg-zinc-800 text-sm rounded px-2 py-1 border border-zinc-700"
                >
                  {SERVICE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-lg bg-zinc-900/60 border border-zinc-800">
          <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
            <h2 className="font-medium">Incidents</h2>
            <button
              onClick={() => setShowNew(true)}
              className="px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-sm inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              New incident
            </button>
          </div>
          <div className="divide-y divide-zinc-800">
            {data.incidents.length === 0 && (
              <div className="p-6 text-center text-sm text-zinc-500">No incidents yet.</div>
            )}
            {data.incidents.map((inc) => (
              <IncidentRow key={inc.id} incident={inc} onChanged={refresh} />
            ))}
          </div>
        </section>

        <section className="rounded-lg bg-zinc-900/60 border border-zinc-800">
          <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
            <h2 className="font-medium">Subscribers</h2>
            <span className="text-xs text-zinc-500">{data.subscribers.length} total</span>
          </div>
          <div className="divide-y divide-zinc-800 max-h-96 overflow-y-auto">
            {data.subscribers.length === 0 && (
              <div className="p-6 text-center text-sm text-zinc-500">No subscribers yet.</div>
            )}
            {data.subscribers.map((sub) => (
              <div key={sub.id} className="p-3 flex items-center gap-3 text-sm">
                <span className="text-xs uppercase tracking-wider text-zinc-500 w-12">
                  {sub.channel}
                </span>
                <span className="flex-1 font-mono">{sub.address}</span>
                <span
                  className={`text-xs px-2 py-0.5 rounded ${
                    sub.verified ? 'bg-emerald-900/40 text-emerald-300' : 'bg-amber-900/40 text-amber-300'
                  }`}
                >
                  {sub.verified ? 'verified' : 'pending'}
                </span>
                <button
                  onClick={() =>
                    startTransition(async () => {
                      await deleteSubscriber(sub.id);
                      await refresh();
                    })
                  }
                  className="p-1.5 rounded hover:bg-zinc-800 text-zinc-400"
                  title="Remove"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>

      {showNew && (
        <NewIncidentModal
          services={data.services}
          onClose={() => setShowNew(false)}
          onCreated={async () => {
            setShowNew(false);
            await refresh();
          }}
        />
      )}
    </div>
  );
}

function IncidentRow({ incident, onChanged }: { incident: any; onChanged: () => void }) {
  const [expand, setExpand] = useState(false);
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState(incident.status);
  const [notify, setNotify] = useState(true);
  const [isPending, startTransition] = useTransition();

  const icon =
    incident.isMaintenance ? <Wrench className="w-4 h-4 text-indigo-400" /> :
    incident.status === 'resolved' ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> :
    <AlertTriangle className="w-4 h-4 text-amber-400" />;

  return (
    <div className="p-4">
      <div className="flex items-center gap-3">
        {icon}
        <button onClick={() => setExpand((v) => !v)} className="flex-1 text-left">
          <div className="font-medium">{incident.title}</div>
          <div className="text-xs text-zinc-500 mt-0.5 flex items-center gap-2 flex-wrap">
            <span>{new Date(incident.startedAt).toLocaleString()}</span>
            <span>·</span>
            <span className="capitalize">{incident.status.replace('_', ' ')}</span>
            <span>·</span>
            <span>impact: {incident.impact}</span>
            <span>·</span>
            <span>
              {incident.services.map((s: any) => s.service.name).join(', ') || 'no services'}
            </span>
          </div>
        </button>
        <button
          onClick={() =>
            startTransition(async () => {
              if (!confirm('Delete this incident and all updates?')) return;
              await deleteIncident(incident.id);
              onChanged();
            })
          }
          className="p-1.5 rounded hover:bg-zinc-800 text-zinc-400"
          title="Delete"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
      {expand && (
        <div className="mt-4 pl-7 space-y-4">
          <div className="space-y-2">
            {incident.updates.map((u: any) => (
              <div key={u.id} className="text-sm border border-zinc-800 rounded p-3 bg-zinc-950/40">
                <div className="flex items-center gap-2 text-xs text-zinc-500 mb-1">
                  <Clock className="w-3.5 h-3.5" />
                  {new Date(u.createdAt).toLocaleString()}
                  <span className="px-1.5 py-0.5 rounded bg-zinc-800 capitalize">
                    {u.status.replace('_', ' ')}
                  </span>
                  {u.authorEmail && <span>{u.authorEmail}</span>}
                </div>
                <div className="whitespace-pre-wrap">{u.message}</div>
              </div>
            ))}
          </div>

          <div className="border border-zinc-800 rounded p-3 bg-zinc-950/60 space-y-2">
            <div className="flex gap-2">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="bg-zinc-900 border border-zinc-700 rounded px-2 py-1.5 text-sm"
              >
                {INCIDENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.replace('_', ' ')}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1.5 text-xs text-zinc-400">
                <input
                  type="checkbox"
                  checked={notify}
                  onChange={(e) => setNotify(e.target.checked)}
                />
                Notify subscribers
              </label>
            </div>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="What's the latest? (Markdown ok)"
              rows={3}
              className="w-full bg-zinc-900 border border-zinc-700 rounded px-3 py-2 text-sm"
            />
            <div className="flex justify-end">
              <button
                disabled={isPending || !message.trim()}
                onClick={() =>
                  startTransition(async () => {
                    await addIncidentUpdate({
                      incidentId: incident.id,
                      status,
                      message,
                      notify,
                    });
                    setMessage('');
                    onChanged();
                  })
                }
                className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-sm disabled:opacity-50"
              >
                {isPending ? 'Posting…' : 'Post update'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function NewIncidentModal({
  services,
  onClose,
  onCreated,
}: {
  services: any[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const [title, setTitle] = useState('');
  const [impact, setImpact] = useState('minor');
  const [status, setStatus] = useState('investigating');
  const [message, setMessage] = useState('');
  const [serviceIds, setServiceIds] = useState<string[]>([]);
  const [isMaintenance, setIsMaintenance] = useState(false);
  const [scheduledFor, setScheduledFor] = useState('');
  const [scheduledUntil, setScheduledUntil] = useState('');
  const [notify, setNotify] = useState(true);
  const [isPending, startTransition] = useTransition();

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl w-full max-w-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold">New incident</h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-zinc-800">
            <X className="w-4 h-4" />
          </button>
        </div>

        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Incident title"
          className="w-full bg-zinc-950 border border-zinc-700 rounded px-3 py-2 text-sm"
        />

        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs text-zinc-400 space-y-1">
            <span>Impact</span>
            <select
              value={impact}
              onChange={(e) => setImpact(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-700 rounded px-2 py-1.5 text-sm"
            >
              {INCIDENT_IMPACTS.map((i) => (
                <option key={i} value={i}>
                  {i}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-zinc-400 space-y-1">
            <span>Status</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-700 rounded px-2 py-1.5 text-sm"
            >
              {INCIDENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.replace('_', ' ')}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="flex items-center gap-2 text-sm text-zinc-300">
          <input
            type="checkbox"
            checked={isMaintenance}
            onChange={(e) => {
              setIsMaintenance(e.target.checked);
              if (e.target.checked) {
                setImpact('maintenance');
                setStatus('scheduled');
              }
            }}
          />
          Scheduled maintenance
        </label>

        {isMaintenance && (
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs text-zinc-400 space-y-1">
              <span>Starts</span>
              <input
                type="datetime-local"
                value={scheduledFor}
                onChange={(e) => setScheduledFor(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-700 rounded px-2 py-1.5 text-sm"
              />
            </label>
            <label className="text-xs text-zinc-400 space-y-1">
              <span>Ends</span>
              <input
                type="datetime-local"
                value={scheduledUntil}
                onChange={(e) => setScheduledUntil(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-700 rounded px-2 py-1.5 text-sm"
              />
            </label>
          </div>
        )}

        <div>
          <div className="text-xs text-zinc-400 mb-1.5">Affected services</div>
          <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto">
            {services.map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-sm text-zinc-300">
                <input
                  type="checkbox"
                  checked={serviceIds.includes(s.id)}
                  onChange={(e) => {
                    setServiceIds((prev) =>
                      e.target.checked ? [...prev, s.id] : prev.filter((x) => x !== s.id),
                    );
                  }}
                />
                {s.name}
              </label>
            ))}
          </div>
        </div>

        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Initial update — what's happening and what are we doing?"
          rows={4}
          className="w-full bg-zinc-950 border border-zinc-700 rounded px-3 py-2 text-sm"
        />

        <label className="flex items-center gap-2 text-sm text-zinc-300">
          <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
          Notify verified subscribers
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="px-3 py-1.5 rounded bg-zinc-800 text-sm">
            Cancel
          </button>
          <button
            disabled={isPending || !title.trim() || !message.trim() || serviceIds.length === 0}
            onClick={() =>
              startTransition(async () => {
                await createIncident({
                  title,
                  impact,
                  status,
                  message,
                  serviceIds,
                  isMaintenance,
                  scheduledFor: scheduledFor || undefined,
                  scheduledUntil: scheduledUntil || undefined,
                  notify,
                });
                onCreated();
              })
            }
            className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-sm disabled:opacity-50"
          >
            {isPending ? 'Creating…' : 'Create incident'}
          </button>
        </div>
      </div>
    </div>
  );
}
