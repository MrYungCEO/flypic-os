'use client';

import { useState, useEffect } from 'react';
import {
  Bot,
  Settings,
  Power,
  Save,
  RefreshCw,
  Download,
  Search,
  MessageSquare,
  Image as ImageIcon,
  ChevronRight,
  ChevronLeft,
  Ban,
  CreditCard,
  Eye,
  EyeOff,
  Shield,
  Zap,
  Clock,
  TrendingUp,
  Activity,
  AlertTriangle,
  AlertCircle,
  CheckCircle,
  XCircle,
  Loader2,
  Filter,
  Users,
  BarChart3,
  History,
  Cpu,
  Terminal,
  Copy,
  ExternalLink,
} from 'lucide-react';

// ─── Types ───────────────────────────────────────────────────────────────────

interface DesignAgentConfig {
  id: string;
  enabled: boolean;
  defaultModel: string;
  defaultImageModel: string;
  maxTokens: number;
  rateLimit: number;
  defaultPersonality: string;
  systemPromptOverride: string | null;
  enabledFeatures: {
    imageGen: boolean;
    imageEdit: boolean;
    brandIntegration: boolean;
  };
  enabledModels: string[];
  updatedAt: string;
}

interface GenerationLog {
  id: string;
  prompt: string;
  imageUrl: string;
  type: string;
  model: string | null;
  quality: string | null;
  aspectRatio: string | null;
  creditsUsed: number | null;
  duration: number | null;
  width: number | null;
  height: number | null;
  isPublic: boolean;
  createdAt: string;
  user: {
    id: string;
    email: string;
    displayName: string | null;
    avatarUrl: string | null;
  };
}

interface UsageLog {
  id: string;
  userId: string;
  chatId: string | null;
  action: string;
  model: string | null;
  tokensIn: number;
  tokensOut: number;
  creditsUsed: number;
  success: boolean;
  errorMessage: string | null;
  metadata: any;
  duration: number | null;
  createdAt: string;
  user: {
    id: string;
    email: string;
    displayName: string | null;
    avatarUrl: string | null;
    telegramConnection: { username: string | null; firstName: string | null } | null;
  };
}

interface ErrorLog extends UsageLog {}

interface ModelPerformance {
  model: string;
  total: number;
  success: number;
  failed: number;
  avgDuration: number;
  credits: number;
  successRate: number;
}

type SubTab = 'overview' | 'config' | 'generations' | 'errors' | 'analytics';

// ─── Main Component ──────────────────────────────────────────────────────────

export default function DesignAgentAdmin() {
  const [subTab, setSubTab] = useState<SubTab>('overview');
  const [loading, setLoading] = useState(true);

  // Config state
  const [config, setConfig] = useState<DesignAgentConfig | null>(null);
  const [configDirty, setConfigDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  // Generation logs state
  const [generations, setGenerations] = useState<GenerationLog[]>([]);
  const [genTotal, setGenTotal] = useState(0);
  const [genPage, setGenPage] = useState(1);

  // Usage/error logs state
  const [usageLogs, setUsageLogs] = useState<UsageLog[]>([]);
  const [usageTotal, setUsageTotal] = useState(0);
  const [recentErrors, setRecentErrors] = useState<ErrorLog[]>([]);
  const [errorSummary, setErrorSummary] = useState<{ action: string; count: number }[]>([]);
  const [modelPerformance, setModelPerformance] = useState<ModelPerformance[]>([]);

  // Analytics state
  const [analytics, setAnalytics] = useState<any>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [logFilter, setLogFilter] = useState<'all' | 'success' | 'errors'>('all');
  const [dayRange, setDayRange] = useState(30);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
  const [expandedGenId, setExpandedGenId] = useState<string | null>(null);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  // ── Data Loaders ─────────────────────────────────────────────────────────

  const loadConfig = async () => {
    try {
      const res = await fetch('/api/admin/design-agent/config');
      if (res.ok) setConfig(await res.json());
    } catch (e) {
      console.error('Failed to load config:', e);
    }
  };

  const loadGenerationLogs = async (page = 1, filter = logFilter, search = searchQuery) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        limit: '30',
        filter,
        days: dayRange.toString(),
        ...(search ? { search } : {}),
      });
      const res = await fetch(`/api/admin/design-agent/generation-logs?${params}`);
      if (res.ok) {
        const data = await res.json();
        setGenerations(data.generations || []);
        setGenTotal(data.genTotal || 0);
        setUsageLogs(data.usageLogs || []);
        setUsageTotal(data.usageTotal || 0);
        setRecentErrors(data.recentErrors || []);
        setErrorSummary(data.errorSummary || []);
        setModelPerformance(data.modelPerformance || []);
      }
    } catch (e) {
      console.error('Failed to load generation logs:', e);
    }
    setLoading(false);
  };

  const loadAnalytics = async (days = 30) => {
    try {
      const res = await fetch(`/api/admin/design-agent/analytics?days=${days}`);
      if (res.ok) setAnalytics(await res.json());
    } catch (e) {
      console.error('Failed to load analytics:', e);
    }
  };

  const saveConfig = async () => {
    if (!config) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/design-agent/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      if (res.ok) {
        setConfig(await res.json());
        setConfigDirty(false);
      } else {
        alert('Failed to save configuration');
      }
    } catch (e) {
      alert('Failed to save configuration');
    }
    setSaving(false);
  };

  const handleConfigChange = (key: string, value: any) => {
    setConfig(prev => prev ? { ...prev, [key]: value } : prev);
    setConfigDirty(true);
  };

  const handleFeatureToggle = (feature: string) => {
    setConfig(prev => prev ? {
      ...prev,
      enabledFeatures: {
        ...prev.enabledFeatures,
        [feature]: !prev.enabledFeatures[feature as keyof typeof prev.enabledFeatures],
      },
    } : prev);
    setConfigDirty(true);
  };

  // ── Effects ──────────────────────────────────────────────────────────────

  useEffect(() => {
    loadConfig();
    loadGenerationLogs();
    loadAnalytics(dayRange);
  }, []);

  useEffect(() => {
    if (subTab === 'analytics' && !analytics) {
      loadAnalytics(dayRange);
    }
  }, [subTab]);

  // ── Helpers ──────────────────────────────────────────────────────────────

  const formatDuration = (ms: number | null) => {
    if (!ms) return '-';
    if (ms < 1000) return `${ms}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
  };

  const formatDate = (d: string) => {
    const date = new Date(d);
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  const getUserName = (user: any) => {
    return user?.telegramConnection?.username
      ? `@${user.telegramConnection.username}`
      : user?.displayName || user?.email || 'Unknown';
  };

  const totalErrors = recentErrors.length;
  const totalSuccessRate = modelPerformance.length > 0
    ? Math.round(modelPerformance.reduce((a, m) => a + m.success, 0) / Math.max(modelPerformance.reduce((a, m) => a + m.total, 0), 1) * 100)
    : 100;

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="p-6 lg:p-8 max-w-[1400px] mx-auto space-y-6">
      {/* Sub-tab Navigation */}
      <div className="flex items-center gap-1 p-1 rounded-2xl bg-white/[0.03] border border-white/[0.06] w-fit">
        {([
          { id: 'overview', label: 'Overview', icon: <Bot size={16} /> },
          { id: 'config', label: 'Configuration', icon: <Settings size={16} /> },
          { id: 'generations', label: 'Generation Logs', icon: <ImageIcon size={16} /> },
          { id: 'errors', label: 'Errors & Diagnostics', icon: <AlertTriangle size={16} /> },
          { id: 'analytics', label: 'Analytics', icon: <BarChart3 size={16} /> },
        ] as { id: SubTab; label: string; icon: React.ReactNode }[]).map(tab => (
          <button
            key={tab.id}
            onClick={() => setSubTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all duration-200 ${
              subTab === tab.id
                ? 'bg-gradient-to-r from-violet-600/20 to-fuchsia-600/20 text-white border border-violet-500/30 shadow-[0_0_15px_-3px_rgba(139,92,246,0.3)]'
                : 'text-neutral-500 hover:text-neutral-300 hover:bg-white/[0.04]'
            }`}
          >
            {tab.icon}
            {tab.label}
            {tab.id === 'errors' && totalErrors > 0 && (
              <span className="ml-1 px-1.5 py-0.5 text-[10px] font-bold bg-red-500/20 text-red-400 rounded-full">{totalErrors}</span>
            )}
          </button>
        ))}
      </div>

      {/* ═══ OVERVIEW TAB ═══ */}
      {subTab === 'overview' && (
        <div className="space-y-6">
          {/* Status + Quick Stats */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
            <QuickStat
              icon={<Power size={18} className={config?.enabled ? 'text-emerald-400' : 'text-red-400'} />}
              label="Agent Status"
              value={config?.enabled ? 'Active' : 'Disabled'}
              accent={config?.enabled ? 'emerald' : 'red'}
            />
            <QuickStat
              icon={<MessageSquare size={18} className="text-blue-400" />}
              label="Conversations (30d)"
              value={analytics?.overview?.conversations?.month || 0}
            />
            <QuickStat
              icon={<ImageIcon size={18} className="text-purple-400" />}
              label="Images Generated"
              value={analytics?.overview?.imagesGenerated || 0}
            />
            <QuickStat
              icon={<Activity size={18} className="text-cyan-400" />}
              label="Success Rate"
              value={`${totalSuccessRate}%`}
              accent={totalSuccessRate >= 95 ? 'emerald' : totalSuccessRate >= 80 ? 'amber' : 'red'}
            />
            <QuickStat
              icon={<AlertTriangle size={18} className="text-red-400" />}
              label="Recent Errors"
              value={totalErrors}
              accent={totalErrors === 0 ? 'emerald' : 'red'}
            />
          </div>

          {/* Model Performance Overview */}
          {modelPerformance.length > 0 && (
            <GlassCard title="Model Performance" icon={<Cpu size={18} className="text-violet-400" />}>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-white/[0.06]">
                      <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Model</th>
                      <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Total Calls</th>
                      <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Success Rate</th>
                      <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Avg Duration</th>
                      <th className="px-4 py-3 text-left text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">Credits Used</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {modelPerformance.map(m => (
                      <tr key={m.model} className="hover:bg-white/[0.02] transition-colors">
                        <td className="px-4 py-3">
                          <span className="text-sm font-medium text-white">{m.model}</span>
                        </td>
                        <td className="px-4 py-3 text-sm text-neutral-400 tabular-nums">{m.total}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <div className="w-20 h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${m.successRate >= 95 ? 'bg-emerald-500' : m.successRate >= 80 ? 'bg-amber-500' : 'bg-red-500'}`}
                                style={{ width: `${m.successRate}%` }}
                              />
                            </div>
                            <span className={`text-sm tabular-nums ${m.successRate >= 95 ? 'text-emerald-400' : m.successRate >= 80 ? 'text-amber-400' : 'text-red-400'}`}>
                              {m.successRate}%
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm text-neutral-400 tabular-nums">{formatDuration(m.avgDuration)}</td>
                        <td className="px-4 py-3 text-sm text-neutral-400 tabular-nums">{m.credits.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </GlassCard>
          )}

          {/* Recent Errors Quick View */}
          {recentErrors.length > 0 && (
            <GlassCard
              title="Recent Errors"
              icon={<AlertCircle size={18} className="text-red-400" />}
              action={<button onClick={() => setSubTab('errors')} className="text-xs text-violet-400 hover:text-violet-300 flex items-center gap-1">View All <ChevronRight size={14} /></button>}
            >
              <div className="space-y-2 max-h-[300px] overflow-y-auto scrollbar-none">
                {recentErrors.slice(0, 5).map(err => (
                  <div key={err.id} className="flex items-start gap-3 p-3 rounded-xl bg-red-500/[0.04] border border-red-500/10 hover:border-red-500/20 transition-colors">
                    <XCircle size={16} className="text-red-400 mt-0.5 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-mono text-red-300 bg-red-500/10 px-1.5 py-0.5 rounded">{err.action}</span>
                        <span className="text-[11px] text-neutral-600">{formatDate(err.createdAt)}</span>
                      </div>
                      <p className="text-sm text-neutral-400 truncate">{err.errorMessage || 'No error message'}</p>
                      <span className="text-[11px] text-neutral-600">{getUserName(err.user)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </GlassCard>
          )}

          {/* Recent Generations Preview */}
          {generations.length > 0 && (
            <GlassCard
              title="Recent Generations"
              icon={<ImageIcon size={18} className="text-purple-400" />}
              action={<button onClick={() => setSubTab('generations')} className="text-xs text-violet-400 hover:text-violet-300 flex items-center gap-1">View All <ChevronRight size={14} /></button>}
            >
              <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
                {generations.slice(0, 12).map(gen => (
                  <button
                    key={gen.id}
                    onClick={() => setPreviewImage(gen.imageUrl)}
                    className="group relative aspect-square rounded-xl overflow-hidden border border-white/[0.06] hover:border-violet-500/30 transition-all duration-300"
                  >
                    <img
                      src={gen.imageUrl}
                      alt={gen.prompt}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                    <div className="absolute bottom-0 left-0 right-0 p-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                      <p className="text-[10px] text-white/80 truncate">{gen.prompt}</p>
                      <div className="flex items-center gap-1 mt-0.5">
                        <span className="text-[9px] text-violet-300">{gen.model || 'unknown'}</span>
                        {gen.duration && <span className="text-[9px] text-neutral-500">{formatDuration(gen.duration)}</span>}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </GlassCard>
          )}
        </div>
      )}

      {/* ═══ CONFIGURATION TAB ═══ */}
      {subTab === 'config' && config && (
        <div className="space-y-6 max-w-4xl">
          {/* Save Bar */}
          {configDirty && (
            <div className="sticky top-20 z-30 flex items-center justify-between p-3 rounded-2xl bg-violet-600/10 border border-violet-500/20 backdrop-blur-xl">
              <span className="text-sm text-violet-300">You have unsaved changes</span>
              <button
                onClick={saveConfig}
                disabled={saving}
                className="flex items-center gap-2 px-5 py-2 bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 rounded-xl text-sm font-medium transition-all shadow-lg shadow-violet-500/25"
              >
                {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          )}

          {/* Global Toggle */}
          <GlassCard>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className={`p-3 rounded-xl ${config.enabled ? 'bg-emerald-500/10 border border-emerald-500/20' : 'bg-red-500/10 border border-red-500/20'}`}>
                  <Power size={22} className={config.enabled ? 'text-emerald-400' : 'text-red-400'} />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-white">Agent Status</h3>
                  <p className="text-sm text-neutral-500">Toggle the Design Agent on or off globally</p>
                </div>
              </div>
              <ToggleSwitch
                enabled={config.enabled}
                onToggle={() => handleConfigChange('enabled', !config.enabled)}
              />
            </div>
          </GlassCard>

          {/* Model Settings */}
          <GlassCard title="Model Settings" icon={<Zap size={18} className="text-amber-400" />}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <InputField
                label="Default Text Model"
                value={config.defaultModel}
                onChange={(v) => handleConfigChange('defaultModel', v)}
                placeholder="e.g. gemini-2.0-flash"
              />
              <InputField
                label="Default Image Model"
                value={config.defaultImageModel}
                onChange={(v) => handleConfigChange('defaultImageModel', v)}
                placeholder="e.g. flux-dev"
              />
              <InputField
                label="Max Tokens"
                value={config.maxTokens.toString()}
                onChange={(v) => handleConfigChange('maxTokens', parseInt(v) || 4096)}
                type="number"
              />
              <InputField
                label="Rate Limit (req/hour)"
                value={config.rateLimit.toString()}
                onChange={(v) => handleConfigChange('rateLimit', parseInt(v) || 50)}
                type="number"
              />
            </div>
          </GlassCard>

          {/* Personality */}
          <GlassCard title="Personality & Prompt" icon={<MessageSquare size={18} className="text-blue-400" />}>
            <InputField
              label="Default Personality"
              value={config.defaultPersonality}
              onChange={(v) => handleConfigChange('defaultPersonality', v)}
              placeholder="e.g. friendly-helper"
            />
            <div className="mt-4">
              <label className="block text-sm text-neutral-400 mb-2">System Prompt Override</label>
              <textarea
                value={config.systemPromptOverride || ''}
                onChange={(e) => handleConfigChange('systemPromptOverride', e.target.value || null)}
                placeholder="Leave empty to use the default system prompt..."
                rows={6}
                className="w-full bg-white/[0.03] border border-white/[0.08] rounded-xl px-4 py-3 text-neutral-200 focus:outline-none focus:border-violet-500/50 resize-none font-mono text-sm placeholder:text-neutral-700 transition-colors"
              />
            </div>
          </GlassCard>

          {/* Feature Toggles */}
          <GlassCard title="Feature Controls" icon={<Shield size={18} className="text-blue-400" />}>
            <div className="space-y-1">
              <FeatureRow
                label="Image Generation"
                description="Allow users to generate images via the agent"
                enabled={config.enabledFeatures.imageGen}
                onToggle={() => handleFeatureToggle('imageGen')}
              />
              <FeatureRow
                label="Image Editing"
                description="Allow users to edit existing images"
                enabled={config.enabledFeatures.imageEdit}
                onToggle={() => handleFeatureToggle('imageEdit')}
              />
              <FeatureRow
                label="Brand Integration"
                description="Apply user's brand settings to generated content"
                enabled={config.enabledFeatures.brandIntegration}
                onToggle={() => handleFeatureToggle('brandIntegration')}
              />
            </div>
          </GlassCard>

          {/* Enabled Models */}
          <GlassCard title="Enabled Models" icon={<Cpu size={18} className="text-violet-400" />}>
            <div className="flex flex-wrap gap-2">
              {config.enabledModels.map(m => (
                <span key={m} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-500/10 border border-violet-500/20 text-sm text-violet-300">
                  {m}
                  <button
                    onClick={() => handleConfigChange('enabledModels', config.enabledModels.filter(x => x !== m))}
                    className="text-violet-400/60 hover:text-red-400 transition-colors"
                  >
                    <XCircle size={14} />
                  </button>
                </span>
              ))}
            </div>
            <AddModelInput
              onAdd={(model) => {
                if (model && !config.enabledModels.includes(model)) {
                  handleConfigChange('enabledModels', [...config.enabledModels, model]);
                }
              }}
            />
          </GlassCard>
        </div>
      )}

      {/* ═══ GENERATION LOGS TAB ═══ */}
      {subTab === 'generations' && (
        <div className="space-y-6">
          {/* Toolbar */}
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-600" size={18} />
              <input
                type="text"
                placeholder="Search prompts, users, models..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && loadGenerationLogs(1)}
                className="w-full bg-white/[0.03] border border-white/[0.08] rounded-xl pl-10 pr-4 py-2.5 text-sm text-neutral-200 focus:outline-none focus:border-violet-500/50 placeholder:text-neutral-700 transition-colors"
              />
            </div>
            <div className="flex items-center gap-2">
              {[7, 14, 30, 90].map(d => (
                <button
                  key={d}
                  onClick={() => { setDayRange(d); loadGenerationLogs(1, logFilter, searchQuery); }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    dayRange === d
                      ? 'bg-violet-600/20 text-violet-300 border border-violet-500/30'
                      : 'text-neutral-500 hover:text-neutral-300 hover:bg-white/[0.04]'
                  }`}
                >
                  {d}d
                </button>
              ))}
              <button
                onClick={() => loadGenerationLogs(genPage)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-neutral-400 hover:text-white bg-white/[0.03] hover:bg-white/[0.06] rounded-lg border border-white/[0.06] transition-all"
              >
                <RefreshCw size={14} />
                Refresh
              </button>
            </div>
          </div>

          {/* Generation Results Grid */}
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-6 h-6 animate-spin text-violet-400" />
            </div>
          ) : generations.length === 0 ? (
            <div className="text-center py-16 text-neutral-600">
              <ImageIcon size={40} className="mx-auto mb-3 opacity-30" />
              <p>No generations found</p>
            </div>
          ) : (
            <div className="space-y-3">
              {generations.map(gen => (
                <div
                  key={gen.id}
                  className="group relative rounded-2xl border border-white/[0.06] bg-white/[0.02] hover:border-white/[0.1] transition-all duration-300 overflow-hidden"
                >
                  <div className="flex items-start gap-4 p-4">
                    {/* Image Preview */}
                    <button
                      onClick={() => setPreviewImage(gen.imageUrl)}
                      className="relative w-20 h-20 rounded-xl overflow-hidden border border-white/[0.08] shrink-0 hover:border-violet-500/40 transition-colors"
                    >
                      <img src={gen.imageUrl} alt="" className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <Eye size={16} className="text-white" />
                      </div>
                    </button>

                    {/* Details */}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-neutral-200 line-clamp-2 mb-2">{gen.prompt}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <Tag color="violet">{gen.model || 'unknown'}</Tag>
                        {gen.type && <Tag color="blue">{gen.type}</Tag>}
                        {gen.aspectRatio && <Tag color="neutral">{gen.aspectRatio}</Tag>}
                        {gen.quality && <Tag color="amber">{gen.quality}</Tag>}
                        {gen.duration && <Tag color="cyan">{formatDuration(gen.duration)}</Tag>}
                        {gen.creditsUsed && <Tag color="emerald">{gen.creditsUsed.toFixed(2)} cr</Tag>}
                        {gen.width && gen.height && <Tag color="neutral">{gen.width}x{gen.height}</Tag>}
                      </div>
                    </div>

                    {/* Right Info */}
                    <div className="text-right shrink-0">
                      <div className="text-xs text-neutral-500">{formatDate(gen.createdAt)}</div>
                      <div className="text-xs text-neutral-600 mt-1">{gen.user?.displayName || gen.user?.email}</div>
                      <div className="flex items-center gap-1 mt-2 justify-end">
                        {gen.isPublic ? (
                          <span className="text-[10px] text-emerald-400/70 flex items-center gap-0.5"><Eye size={10} /> Public</span>
                        ) : (
                          <span className="text-[10px] text-neutral-600 flex items-center gap-0.5"><EyeOff size={10} /> Private</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Expanded Details */}
                  {expandedGenId === gen.id && (
                    <div className="px-4 pb-4 pt-0 border-t border-white/[0.04]">
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3">
                        <MiniStat label="Generation ID" value={gen.id.slice(0, 12) + '...'} />
                        <MiniStat label="User ID" value={gen.user?.id?.slice(0, 12) + '...'} />
                        <MiniStat label="Model" value={gen.model || '-'} />
                        <MiniStat label="Credits" value={gen.creditsUsed?.toFixed(4) || '-'} />
                      </div>
                      <div className="mt-3 p-3 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                        <label className="text-[10px] text-neutral-600 uppercase tracking-wider">Full Prompt</label>
                        <p className="text-sm text-neutral-300 mt-1 whitespace-pre-wrap">{gen.prompt}</p>
                      </div>
                    </div>
                  )}

                  <button
                    onClick={() => setExpandedGenId(expandedGenId === gen.id ? null : gen.id)}
                    className="w-full py-1.5 text-center text-[11px] text-neutral-600 hover:text-neutral-400 border-t border-white/[0.04] transition-colors"
                  >
                    {expandedGenId === gen.id ? 'Collapse' : 'Expand Details'}
                  </button>
                </div>
              ))}

              {/* Pagination */}
              <Pagination
                page={genPage}
                totalPages={Math.ceil(genTotal / 30)}
                onPageChange={(p) => { setGenPage(p); loadGenerationLogs(p); }}
              />
            </div>
          )}
        </div>
      )}

      {/* ═══ ERRORS & DIAGNOSTICS TAB ═══ */}
      {subTab === 'errors' && (
        <div className="space-y-6">
          {/* Error Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <QuickStat
              icon={<XCircle size={18} className="text-red-400" />}
              label="Total Errors (30d)"
              value={totalErrors}
              accent="red"
            />
            <QuickStat
              icon={<CheckCircle size={18} className="text-emerald-400" />}
              label="Overall Success Rate"
              value={`${totalSuccessRate}%`}
              accent={totalSuccessRate >= 95 ? 'emerald' : 'red'}
            />
            <QuickStat
              icon={<Activity size={18} className="text-amber-400" />}
              label="Error Categories"
              value={errorSummary.length}
            />
          </div>

          {/* Error Breakdown by Action */}
          {errorSummary.length > 0 && (
            <GlassCard title="Errors by Action Type" icon={<BarChart3 size={18} className="text-red-400" />}>
              <div className="space-y-3">
                {errorSummary.map(e => {
                  const maxCount = Math.max(...errorSummary.map(x => x.count), 1);
                  return (
                    <div key={e.action} className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-sm text-neutral-300 font-mono">{e.action}</span>
                        <span className="text-sm font-semibold text-red-400 tabular-nums">{e.count} errors</span>
                      </div>
                      <div className="w-full h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                        <div className="h-full bg-gradient-to-r from-red-500 to-orange-500 rounded-full" style={{ width: `${(e.count / maxCount) * 100}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </GlassCard>
          )}

          {/* Error Log Table */}
          <GlassCard title="Error Log" icon={<Terminal size={18} className="text-red-400" />}>
            {recentErrors.length === 0 ? (
              <div className="text-center py-12 text-neutral-600">
                <CheckCircle size={40} className="mx-auto mb-3 opacity-30" />
                <p>No errors in the last {dayRange} days</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[600px] overflow-y-auto scrollbar-none">
                {recentErrors.map(err => (
                  <div
                    key={err.id}
                    className={`rounded-xl border transition-all duration-200 ${
                      expandedLogId === err.id
                        ? 'bg-red-500/[0.06] border-red-500/20'
                        : 'bg-white/[0.01] border-white/[0.04] hover:border-red-500/10'
                    }`}
                  >
                    <button
                      onClick={() => setExpandedLogId(expandedLogId === err.id ? null : err.id)}
                      className="w-full flex items-start gap-3 p-3 text-left"
                    >
                      <XCircle size={16} className="text-red-400 mt-0.5 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-mono text-red-300 bg-red-500/10 px-1.5 py-0.5 rounded">{err.action}</span>
                          {err.model && <span className="text-xs text-violet-300 bg-violet-500/10 px-1.5 py-0.5 rounded">{err.model}</span>}
                          <span className="text-[11px] text-neutral-600">{formatDate(err.createdAt)}</span>
                        </div>
                        <p className="text-sm text-neutral-400 mt-1 truncate">{err.errorMessage || 'No error message recorded'}</p>
                      </div>
                      <span className="text-xs text-neutral-600 shrink-0">{getUserName(err.user)}</span>
                    </button>

                    {expandedLogId === err.id && (
                      <div className="px-3 pb-3 pt-0 space-y-3 border-t border-red-500/10 mx-3 mt-1">
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3">
                          <MiniStat label="Log ID" value={err.id.slice(0, 12) + '...'} />
                          <MiniStat label="User" value={getUserName(err.user)} />
                          <MiniStat label="Duration" value={formatDuration(err.duration)} />
                          <MiniStat label="Tokens In/Out" value={`${err.tokensIn} / ${err.tokensOut}`} />
                        </div>
                        {err.errorMessage && (
                          <div className="p-3 rounded-xl bg-red-500/[0.06] border border-red-500/10">
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-[10px] text-red-400 uppercase tracking-wider font-semibold">Error Message</label>
                              <button
                                onClick={() => navigator.clipboard.writeText(err.errorMessage || '')}
                                className="text-neutral-600 hover:text-neutral-400 transition-colors"
                              >
                                <Copy size={12} />
                              </button>
                            </div>
                            <p className="text-sm text-red-300 font-mono whitespace-pre-wrap break-all">{err.errorMessage}</p>
                          </div>
                        )}
                        {err.metadata && (
                          <div className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                            <label className="text-[10px] text-neutral-600 uppercase tracking-wider">Metadata</label>
                            <pre className="text-xs text-neutral-400 mt-1 overflow-x-auto font-mono">{JSON.stringify(err.metadata, null, 2)}</pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      )}

      {/* ═══ ANALYTICS TAB ═══ */}
      {subTab === 'analytics' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex gap-2">
              {[7, 14, 30, 90].map(d => (
                <button
                  key={d}
                  onClick={() => { setDayRange(d); loadAnalytics(d); }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    dayRange === d
                      ? 'bg-violet-600/20 text-violet-300 border border-violet-500/30'
                      : 'text-neutral-500 hover:text-neutral-300 hover:bg-white/[0.04]'
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
            <button
              onClick={() => loadAnalytics(dayRange)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-neutral-400 hover:text-white bg-white/[0.03] hover:bg-white/[0.06] rounded-lg border border-white/[0.06] transition-all"
            >
              <RefreshCw size={14} />
              Refresh
            </button>
          </div>

          {!analytics ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="w-6 h-6 animate-spin text-violet-400" />
            </div>
          ) : (
            <>
              {/* Overview KPIs */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <QuickStat
                  icon={<MessageSquare size={18} className="text-blue-400" />}
                  label="Conversations Today"
                  value={analytics.overview?.conversations?.today || 0}
                />
                <QuickStat
                  icon={<MessageSquare size={18} className="text-indigo-400" />}
                  label="Conversations This Week"
                  value={analytics.overview?.conversations?.week || 0}
                />
                <QuickStat
                  icon={<ImageIcon size={18} className="text-purple-400" />}
                  label="Images Generated"
                  value={analytics.overview?.imagesGenerated || 0}
                />
                <QuickStat
                  icon={<CreditCard size={18} className="text-emerald-400" />}
                  label="Credits Consumed"
                  value={Number(analytics.overview?.creditsUsed || 0).toFixed(2)}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <QuickStat
                  icon={<Users size={18} className="text-cyan-400" />}
                  label="Active Users Today"
                  value={analytics.overview?.activeUsers?.today || 0}
                />
                <QuickStat
                  icon={<Users size={18} className="text-blue-400" />}
                  label="Active Users This Week"
                  value={analytics.overview?.activeUsers?.week || 0}
                />
                <QuickStat
                  icon={<Users size={18} className="text-violet-400" />}
                  label="Active Users This Month"
                  value={analytics.overview?.activeUsers?.month || 0}
                />
                <QuickStat
                  icon={<Activity size={18} className="text-emerald-400" />}
                  label="Success Rate"
                  value={`${analytics.overview?.successRate || 100}%`}
                  accent={(analytics.overview?.successRate || 100) >= 95 ? 'emerald' : 'red'}
                />
              </div>

              {/* Usage Breakdowns */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <GlassCard title="Usage by Action" icon={<Activity size={18} className="text-blue-400" />}>
                  {analytics.usageByAction?.length > 0 ? (
                    <div className="space-y-3">
                      {analytics.usageByAction.map((item: any) => (
                        <div key={item.action} className="flex items-center justify-between">
                          <span className="text-sm text-neutral-300 font-mono">{item.action}</span>
                          <div className="flex items-center gap-4">
                            <span className="text-sm text-neutral-500 tabular-nums">{item.count} calls</span>
                            <span className="text-sm text-emerald-400 tabular-nums">{Number(item.creditsUsed).toFixed(2)} cr</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-neutral-600 text-center py-6">No data</p>
                  )}
                </GlassCard>

                <GlassCard title="Usage by Model" icon={<Cpu size={18} className="text-violet-400" />}>
                  {analytics.usageByModel?.length > 0 ? (
                    <div className="space-y-3">
                      {analytics.usageByModel.map((item: any) => (
                        <div key={item.model} className="flex items-center justify-between">
                          <span className="text-sm text-neutral-300">{item.model}</span>
                          <div className="flex items-center gap-4">
                            <span className="text-sm text-neutral-500 tabular-nums">{item.count} calls</span>
                            <span className="text-sm text-emerald-400 tabular-nums">{Number(item.creditsUsed).toFixed(2)} cr</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-neutral-600 text-center py-6">No data</p>
                  )}
                </GlassCard>
              </div>

              {/* Top Users */}
              {analytics.topUsers?.length > 0 && (
                <GlassCard title="Top Users by Activity" icon={<TrendingUp size={18} className="text-amber-400" />}>
                  <div className="space-y-2">
                    {analytics.topUsers.map((item: any, idx: number) => (
                      <div key={item.userId} className="flex items-center justify-between py-2 border-b border-white/[0.04] last:border-0">
                        <div className="flex items-center gap-3">
                          <span className="w-7 h-7 flex items-center justify-center bg-white/[0.04] border border-white/[0.06] rounded-lg text-xs font-bold text-neutral-400">
                            {idx + 1}
                          </span>
                          <span className="text-sm text-neutral-300">
                            {item.user?.telegramConnection?.username
                              ? `@${item.user.telegramConnection.username}`
                              : item.user?.email || item.userId.slice(0, 8)}
                          </span>
                        </div>
                        <span className="text-sm text-neutral-500 tabular-nums">{item._count} interactions</span>
                      </div>
                    ))}
                  </div>
                </GlassCard>
              )}

              {/* Daily Activity Chart Placeholder */}
              {analytics.charts?.daily?.length > 0 && (
                <GlassCard title="Daily Activity" icon={<BarChart3 size={18} className="text-cyan-400" />}>
                  <div className="overflow-x-auto">
                    <div className="flex items-end gap-1 h-32 min-w-[600px]">
                      {analytics.charts.daily.map((d: any, i: number) => {
                        const maxVal = Math.max(...analytics.charts.daily.map((x: any) => x.messages), 1);
                        const height = (d.messages / maxVal) * 100;
                        return (
                          <div key={i} className="flex-1 flex flex-col items-center gap-1" title={`${d.date}: ${d.messages} msgs, ${d.images} imgs`}>
                            <div className="w-full flex flex-col gap-0.5">
                              <div
                                className="w-full bg-gradient-to-t from-violet-600/40 to-violet-400/20 rounded-t-sm"
                                style={{ height: `${height}%`, minHeight: d.messages > 0 ? 2 : 0 }}
                              />
                              {d.images > 0 && (
                                <div
                                  className="w-full bg-gradient-to-t from-fuchsia-600/40 to-fuchsia-400/20 rounded-t-sm"
                                  style={{ height: `${(d.images / maxVal) * 100}%`, minHeight: 2 }}
                                />
                              )}
                            </div>
                            {i % Math.ceil(analytics.charts.daily.length / 8) === 0 && (
                              <span className="text-[8px] text-neutral-600 whitespace-nowrap">{d.date?.slice(5)}</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-4 mt-3 justify-center">
                      <div className="flex items-center gap-1.5">
                        <div className="w-2.5 h-2.5 rounded-sm bg-violet-500/40" />
                        <span className="text-[10px] text-neutral-500">Messages</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <div className="w-2.5 h-2.5 rounded-sm bg-fuchsia-500/40" />
                        <span className="text-[10px] text-neutral-500">Images</span>
                      </div>
                    </div>
                  </div>
                </GlassCard>
              )}
            </>
          )}
        </div>
      )}

      {/* ═══ IMAGE PREVIEW MODAL ═══ */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm"
          onClick={() => setPreviewImage(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh] m-4" onClick={e => e.stopPropagation()}>
            <img src={previewImage} alt="" className="max-w-full max-h-[85vh] rounded-2xl border border-white/10 shadow-2xl" />
            <button
              onClick={() => setPreviewImage(null)}
              className="absolute -top-3 -right-3 w-8 h-8 bg-neutral-900 border border-white/10 rounded-full flex items-center justify-center text-neutral-400 hover:text-white transition-colors"
            >
              ×
            </button>
            <a
              href={previewImage}
              target="_blank"
              rel="noopener noreferrer"
              className="absolute bottom-3 right-3 flex items-center gap-1.5 px-3 py-1.5 bg-black/60 backdrop-blur-sm rounded-lg text-xs text-neutral-300 hover:text-white border border-white/10 transition-colors"
            >
              <ExternalLink size={12} />
              Open Original
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function GlassCard({
  title,
  icon,
  action,
  children,
}: {
  title?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="relative rounded-2xl border border-white/[0.06] bg-white/[0.02] backdrop-blur-xl overflow-hidden">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
      {(title || action) && (
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.04]">
          {title && (
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              {icon}
              {title}
            </h3>
          )}
          {action}
        </div>
      )}
      <div className="p-5">{children}</div>
    </div>
  );
}

function QuickStat({
  icon,
  label,
  value,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  accent?: string;
}) {
  return (
    <div className="group relative p-4 rounded-2xl border border-white/[0.06] bg-white/[0.02] backdrop-blur-xl hover:border-white/[0.12] transition-all duration-300 overflow-hidden">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
      <div className="flex items-center gap-2 mb-2">
        <div className="p-1.5 rounded-lg bg-white/[0.04] border border-white/[0.06]">{icon}</div>
        <span className="text-[10px] text-neutral-500 font-semibold uppercase tracking-wider">{label}</span>
      </div>
      <div className={`text-2xl font-bold tabular-nums ${
        accent === 'emerald' ? 'text-emerald-400' :
        accent === 'red' ? 'text-red-400' :
        accent === 'amber' ? 'text-amber-400' : 'text-white'
      }`}>
        {value}
      </div>
    </div>
  );
}

function ToggleSwitch({ enabled, onToggle }: { enabled: boolean; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      className={`relative w-14 h-7 rounded-full transition-all duration-300 ${
        enabled
          ? 'bg-gradient-to-r from-emerald-600 to-emerald-500 shadow-[0_0_15px_-3px_rgba(16,185,129,0.4)]'
          : 'bg-neutral-700'
      }`}
    >
      <div className={`absolute top-1 w-5 h-5 bg-white rounded-full shadow transition-transform duration-300 ${enabled ? 'translate-x-8' : 'translate-x-1'}`} />
    </button>
  );
}

function FeatureRow({ label, description, enabled, onToggle }: {
  label: string;
  description: string;
  enabled: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between py-3 border-b border-white/[0.03] last:border-0">
      <div>
        <div className="text-sm font-medium text-white">{label}</div>
        <div className="text-xs text-neutral-500">{description}</div>
      </div>
      <ToggleSwitch enabled={enabled} onToggle={onToggle} />
    </div>
  );
}

function InputField({ label, value, onChange, placeholder, type = 'text' }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
}) {
  return (
    <div>
      <label className="block text-sm text-neutral-400 mb-2">{label}</label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full bg-white/[0.03] border border-white/[0.08] rounded-xl px-4 py-2.5 text-neutral-200 focus:outline-none focus:border-violet-500/50 text-sm placeholder:text-neutral-700 transition-colors"
      />
    </div>
  );
}

function AddModelInput({ onAdd }: { onAdd: (model: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <div className="flex items-center gap-2 mt-3">
      <input
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && value.trim()) { onAdd(value.trim()); setValue(''); } }}
        placeholder="Add model ID..."
        className="flex-1 bg-white/[0.03] border border-white/[0.08] rounded-xl px-4 py-2 text-sm text-neutral-200 focus:outline-none focus:border-violet-500/50 placeholder:text-neutral-700 transition-colors"
      />
      <button
        onClick={() => { if (value.trim()) { onAdd(value.trim()); setValue(''); } }}
        className="px-4 py-2 bg-violet-600/20 text-violet-300 border border-violet-500/30 rounded-xl text-sm font-medium hover:bg-violet-600/30 transition-colors"
      >
        Add
      </button>
    </div>
  );
}

function Tag({ children, color }: { children: React.ReactNode; color: string }) {
  const colors: Record<string, string> = {
    violet: 'bg-violet-500/10 text-violet-300 border-violet-500/20',
    blue: 'bg-blue-500/10 text-blue-300 border-blue-500/20',
    emerald: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/20',
    amber: 'bg-amber-500/10 text-amber-300 border-amber-500/20',
    cyan: 'bg-cyan-500/10 text-cyan-300 border-cyan-500/20',
    red: 'bg-red-500/10 text-red-300 border-red-500/20',
    neutral: 'bg-white/[0.04] text-neutral-400 border-white/[0.06]',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium border ${colors[color] || colors.neutral}`}>
      {children}
    </span>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="p-2 rounded-lg bg-white/[0.02] border border-white/[0.04]">
      <div className="text-[10px] text-neutral-600 uppercase tracking-wider">{label}</div>
      <div className="text-sm text-neutral-300 font-mono mt-0.5 truncate">{value}</div>
    </div>
  );
}

function Pagination({ page, totalPages, onPageChange }: { page: number; totalPages: number; onPageChange: (p: number) => void }) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between pt-4">
      <span className="text-xs text-neutral-600">Page {page} of {totalPages}</span>
      <div className="flex gap-2">
        <button
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          className="flex items-center gap-1 px-3 py-1.5 text-xs bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] rounded-lg text-neutral-400 disabled:opacity-30 transition-colors"
        >
          <ChevronLeft size={14} /> Previous
        </button>
        <button
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          className="flex items-center gap-1 px-3 py-1.5 text-xs bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] rounded-lg text-neutral-400 disabled:opacity-30 transition-colors"
        >
          Next <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}
