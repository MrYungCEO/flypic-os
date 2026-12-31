'use client';

/**
 * ViewerInspector — the metadata block at the top of the focus-view panel.
 * Shows model (friendly name + provider), status, key parameters, references
 * and timing, all derived from GenerationMeta plus what the browser learned
 * from the loaded media (pixel size, playback length, fps).
 */

import React from 'react';
import {
  Cpu, CheckCircle2, Loader2, XCircle, CalendarClock, Film, ImageIcon,
} from 'lucide-react';
import {
  type GenerationMeta, describeModel, formatTook, formatPlayback, formatRelativeTime,
  formatAbsoluteTime, resolutionLabel, aspectLabel, qualityLabel,
} from '@/lib/generation-meta';

export interface LiveMediaInfo {
  width?: number;
  height?: number;
  durationSec?: number;
  fps?: number;
}

interface ViewerInspectorProps {
  kind: 'image' | 'video';
  meta?: GenerationMeta;
  live?: LiveMediaInfo;
  timestamp?: number;
  compact?: boolean;
}

function Spec({ label, value, mono = false, accent }: { label: string; value: React.ReactNode; mono?: boolean; accent?: string }) {
  return (
    <div className="group/spec relative min-w-0 rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2 transition-colors duration-200 hover:border-white/[0.12] hover:bg-white/[0.045]">
      <dt className="text-[9px] font-medium uppercase tracking-[0.16em] text-white/35">{label}</dt>
      <dd
        className={`mt-0.5 truncate text-[13px] font-medium text-white/90 ${mono ? 'font-mono tracking-tight' : ''}`}
        style={accent ? { color: accent } : undefined}
        title={typeof value === 'string' ? value : undefined}
      >
        {value}
      </dd>
    </div>
  );
}

const STATUS_STYLE = {
  completed: { label: 'Completed', Icon: CheckCircle2, color: '#6ee7b7', bg: 'rgba(16,185,129,0.10)', border: 'rgba(16,185,129,0.28)' },
  processing: { label: 'Processing', Icon: Loader2, color: '#fcd34d', bg: 'rgba(245,158,11,0.10)', border: 'rgba(245,158,11,0.28)' },
  failed: { label: 'Failed', Icon: XCircle, color: '#fca5a5', bg: 'rgba(239,68,68,0.10)', border: 'rgba(239,68,68,0.28)' },
} as const;

export function ViewerInspector({ kind, meta = {}, live = {}, timestamp, compact = false }: ViewerInspectorProps) {
  const model = describeModel(meta.model, meta.modelName, meta.modelProvider);
  const status = STATUS_STYLE[meta.status ?? 'completed'];
  const StatusIcon = status.Icon;

  // Prefer real pixel size from the loaded media over stored columns.
  const width = live.width || meta.width || undefined;
  const height = live.height || meta.height || undefined;
  const playback = live.durationSec ?? meta.playbackSec ?? undefined;
  const fps = live.fps ?? meta.fps ?? undefined;
  const took = formatTook(meta.generationMs);

  const specs: Array<{ label: string; value: string; mono?: boolean; accent?: string }> = [];
  const aspect = aspectLabel(meta.aspectRatio, width, height);
  if (aspect) specs.push({ label: 'Aspect', value: aspect, mono: true });
  const res = resolutionLabel(width, height);
  if (width && height) specs.push({ label: 'Resolution', value: `${width}×${height}${res ? ` · ${res}` : ''}`, mono: true });
  const q = qualityLabel(meta.quality);
  if (q) specs.push({ label: 'Quality', value: q });
  if (kind === 'video') {
    const pb = formatPlayback(playback);
    if (pb) specs.push({ label: 'Duration', value: `${pb} · ${playback!.toFixed(1)}s`, mono: true });
    if (fps) specs.push({ label: 'Frame rate', value: `${Math.round(fps)} fps`, mono: true });
  }
  if (meta.seed != null && meta.seed !== '') specs.push({ label: 'Seed', value: String(meta.seed), mono: true });
  if (meta.mode) specs.push({ label: 'Mode', value: meta.mode.replace(/[-_]/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) });
  else if (model?.task) specs.push({ label: 'Mode', value: model.task });
  if (took) specs.push({ label: 'Took', value: took, mono: true, accent: '#c4b5fd' });
  if (meta.keySource) specs.push({ label: 'Key', value: meta.keySource === 'byok' ? 'Your key' : 'FlyPic' });

  const refs = (meta.references || []).filter(Boolean).slice(0, 6);

  return (
    <section aria-label="Generation details" className={compact ? 'space-y-3' : 'space-y-4'}>
      {/* Model header */}
      <div className="flex items-start gap-3">
        <div
          className="relative flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl border border-white/10"
          style={{
            background: 'linear-gradient(140deg, rgba(139,92,246,0.35) 0%, rgba(236,72,153,0.22) 60%, rgba(14,165,233,0.18) 100%)',
            boxShadow: '0 8px 24px -8px rgba(139,92,246,0.55), inset 0 1px 0 rgba(255,255,255,0.18)',
          }}
          aria-hidden="true"
        >
          {kind === 'video' ? <Film className="h-5 w-5 text-white/90" /> : <ImageIcon className="h-5 w-5 text-white/90" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-[9px] font-semibold uppercase tracking-[0.2em] text-white/35">
              {kind === 'video' ? 'Video' : 'Image'} · Model
            </span>
          </div>
          <h3 className="truncate text-[15px] font-semibold leading-tight tracking-tight text-white" title={meta.model || undefined}>
            {model?.name ?? 'Unknown model'}
          </h3>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-white/45">
            <Cpu className="h-3 w-3 flex-shrink-0" />
            <span className="truncate">{model?.provider ?? 'Model not recorded'}</span>
          </p>
        </div>
        <span
          className="inline-flex flex-shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-semibold"
          style={{ color: status.color, background: status.bg, borderColor: status.border }}
        >
          <StatusIcon className={`h-3 w-3 ${meta.status === 'processing' ? 'animate-spin' : ''}`} />
          {status.label}
        </span>
      </div>

      {/* Parameters */}
      {specs.length > 0 && (
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2">
          {specs.map((s) => (
            <Spec key={s.label} {...s} />
          ))}
        </dl>
      )}

      {/* References */}
      {refs.length > 0 && (
        <div>
          <p className="mb-1.5 text-[9px] font-medium uppercase tracking-[0.16em] text-white/35">
            References · {refs.length}
          </p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {refs.map((r, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={`${r}-${i}`}
                src={r}
                alt={`Reference ${i + 1}`}
                loading="lazy"
                className="h-12 w-12 flex-shrink-0 rounded-lg border border-white/10 object-cover"
              />
            ))}
          </div>
        </div>
      )}

      {/* Timing */}
      {timestamp && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-white/45">
          {timestamp && (
            <span className="inline-flex items-center gap-1.5" title={formatAbsoluteTime(timestamp)}>
              <CalendarClock className="h-3.5 w-3.5 text-white/35" />
              <span className="text-white/70">{formatRelativeTime(timestamp)}</span>
              <span className="hidden sm:inline">· {formatAbsoluteTime(timestamp)}</span>
            </span>
          )}
        </div>
      )}
    </section>
  );
}

export default ViewerInspector;
