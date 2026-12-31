import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { prisma } from '@/lib/db';
import { IMPACT_COLORS } from '@/lib/status/constants';

export const dynamic = 'force-dynamic';

export default async function IncidentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const incident = await prisma.incident.findUnique({
    where: { id },
    include: {
      services: { include: { service: true } },
      updates: { orderBy: { createdAt: 'asc' } },
    },
  });
  if (!incident) notFound();

  const impactColor = IMPACT_COLORS[incident.impact as keyof typeof IMPACT_COLORS] || '#6b7280';

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="border-b border-zinc-800 bg-zinc-950/90 backdrop-blur">
        <div className="max-w-3xl mx-auto px-4 py-4">
          <Link href="/status" className="inline-flex items-center gap-1.5 text-sm text-zinc-400 hover:text-zinc-200">
            <ArrowLeft className="w-4 h-4" />
            Back to status
          </Link>
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-4 py-10">
        <div className="flex items-center gap-2 mb-2">
          <span className="w-2 h-2 rounded-full" style={{ background: impactColor }} />
          <span
            className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded"
            style={{ background: impactColor + '22', color: impactColor }}
          >
            {incident.impact}
          </span>
          <span className="text-xs text-zinc-500 capitalize">
            {incident.status.replace('_', ' ')}
          </span>
        </div>
        <h1 className="text-2xl font-semibold">{incident.title}</h1>
        <div className="text-sm text-zinc-500 mt-1">
          Started {new Date(incident.startedAt).toLocaleString()}
          {incident.resolvedAt && <> · Resolved {new Date(incident.resolvedAt).toLocaleString()}</>}
        </div>
        <div className="text-sm text-zinc-400 mt-1">
          Affecting: {incident.services.map((s) => s.service.name).join(', ') || '—'}
        </div>

        <div className="mt-8 space-y-4">
          {incident.updates.map((u) => (
            <div key={u.id} className="border-l-2 border-zinc-700 pl-4">
              <div className="text-xs text-zinc-500 flex items-center gap-2">
                <span className="capitalize font-medium text-zinc-300">
                  {u.status.replace('_', ' ')}
                </span>
                <span>· {new Date(u.createdAt).toLocaleString()}</span>
              </div>
              <div className="text-sm text-zinc-200 whitespace-pre-wrap mt-1">{u.message}</div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
