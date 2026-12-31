'use client';

import { useState, useEffect } from 'react';
import {
  Bot,
  Settings,
  Users,
  BarChart3,
  History,
  Power,
  Save,
  RefreshCw,
  Download,
  Search,
  MessageSquare,
  Image as ImageIcon,
  ChevronRight,
  Ban,
  CreditCard,
  Eye,
  Shield,
  Zap,
  Clock,
  ArrowLeft,
  Layout,
  TrendingUp,
  Activity,
} from 'lucide-react';
import Link from 'next/link';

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
  updatedAt: Date;
}

interface RecentInteraction {
  id: string;
  userId: string;
  chatId: string;
  userMessage: string;
  agentResponse: string | null;
  generatedImages: string[];
  toolsUsed: string[];
  tokensIn: number | null;
  tokensOut: number | null;
  costUsd: number | null;
  createdAt: Date;
  user: {
    email: string;
    telegramConnection: {
      username: string | null;
      firstName: string | null;
    } | null;
  };
}

interface AIModel {
  modelId: string;
  name: string;
}

interface Props {
  initialConfig: DesignAgentConfig;
  recentInteractions: RecentInteraction[];
  totalUsers: number;
  interactionsToday: number;
  imagesGeneratedToday: number;
  textModels: AIModel[];
  imageModels: AIModel[];
  userEmail: string;
}

export default function DesignAgentAdminClient({
  initialConfig,
  recentInteractions,
  totalUsers,
  interactionsToday,
  imagesGeneratedToday,
  textModels,
  imageModels,
  userEmail,
}: Props) {
  const [activeTab, setActiveTab] = useState<'overview' | 'config' | 'users' | 'analytics' | 'logs'>('overview');
  const [config, setConfig] = useState(initialConfig);
  const [saving, setSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  // Users state
  const [users, setUsers] = useState<any[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [userPage, setUserPage] = useState(1);
  const [totalUserPages, setTotalUserPages] = useState(1);

  // Analytics state
  const [analytics, setAnalytics] = useState<any>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [analyticsDays, setAnalyticsDays] = useState(30);

  // Logs state
  const [logs, setLogs] = useState<any>({ usageLogs: [], interactions: [] });
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logsPage, setLogsPage] = useState(1);

  const handleConfigChange = (key: string, value: any) => {
    setConfig(prev => ({ ...prev, [key]: value }));
    setIsDirty(true);
  };

  const handleFeatureToggle = (feature: string) => {
    setConfig(prev => ({
      ...prev,
      enabledFeatures: {
        ...prev.enabledFeatures,
        [feature]: !prev.enabledFeatures[feature as keyof typeof prev.enabledFeatures],
      },
    }));
    setIsDirty(true);
  };

  const saveConfig = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/design-agent/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });

      if (!res.ok) throw new Error('Failed to save');

      const updated = await res.json();
      setConfig(updated);
      setIsDirty(false);
      alert('Configuration saved!');
    } catch (error) {
      alert('Failed to save configuration');
    }
    setSaving(false);
  };

  const loadUsers = async (page = 1, search = '') => {
    setLoadingUsers(true);
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        limit: '20',
        ...(search ? { search } : {}),
      });
      const res = await fetch(`/api/admin/design-agent/users?${params}`);
      const data = await res.json();
      setUsers(data.users || []);
      setTotalUserPages(data.pagination?.totalPages || 1);
    } catch (error) {
      console.error('Failed to load users:', error);
    }
    setLoadingUsers(false);
  };

  const loadAnalytics = async (days = 30) => {
    setLoadingAnalytics(true);
    try {
      const res = await fetch(`/api/admin/design-agent/analytics?days=${days}`);
      const data = await res.json();
      setAnalytics(data);
    } catch (error) {
      console.error('Failed to load analytics:', error);
    }
    setLoadingAnalytics(false);
  };

  const loadLogs = async (page = 1) => {
    setLoadingLogs(true);
    try {
      const res = await fetch(`/api/admin/design-agent/interactions?page=${page}&limit=50`);
      const data = await res.json();
      setLogs(data);
    } catch (error) {
      console.error('Failed to load logs:', error);
    }
    setLoadingLogs(false);
  };

  const exportData = (type: string) => {
    window.open(`/api/admin/design-agent/export?type=${type}`, '_blank');
  };

  useEffect(() => {
    if (activeTab === 'users' && users.length === 0) {
      loadUsers();
    } else if (activeTab === 'analytics' && !analytics) {
      loadAnalytics();
    } else if (activeTab === 'logs' && logs.interactions.length === 0) {
      loadLogs();
    }
  }, [activeTab]);

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-neutral-200 font-sans flex">
      {/* Sidebar */}
      <aside className="w-64 border-r border-neutral-800 bg-neutral-950/50 backdrop-blur-xl hidden md:flex flex-col">
        <div className="p-6 border-b border-neutral-800">
          <Link href="/admin" className="flex items-center gap-2 text-neutral-400 hover:text-white text-sm mb-4">
            <ArrowLeft size={16} />
            Back to Admin
          </Link>
          <div className="flex items-center gap-2 text-xl font-bold text-white">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-purple-500 to-pink-600 flex items-center justify-center">
              <Bot className="w-5 h-5 text-white" />
            </div>
            Design Agent
          </div>
          <div className="text-xs text-neutral-500 mt-2">{userEmail}</div>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          <SidebarItem
            icon={<Layout size={20} />}
            label="Overview"
            active={activeTab === 'overview'}
            onClick={() => setActiveTab('overview')}
          />
          <SidebarItem
            icon={<Settings size={20} />}
            label="Configuration"
            active={activeTab === 'config'}
            onClick={() => setActiveTab('config')}
          />
          <SidebarItem
            icon={<Users size={20} />}
            label="Users"
            active={activeTab === 'users'}
            onClick={() => setActiveTab('users')}
          />
          <SidebarItem
            icon={<BarChart3 size={20} />}
            label="Analytics"
            active={activeTab === 'analytics'}
            onClick={() => setActiveTab('analytics')}
          />
          <SidebarItem
            icon={<History size={20} />}
            label="Logs"
            active={activeTab === 'logs'}
            onClick={() => setActiveTab('logs')}
          />
        </nav>

        <div className="p-4 border-t border-neutral-800">
          <div className="flex items-center gap-2 text-sm">
            <div className={`w-2 h-2 rounded-full ${config.enabled ? 'bg-emerald-500' : 'bg-red-500'}`} />
            <span className="text-neutral-400">Agent {config.enabled ? 'Active' : 'Disabled'}</span>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto">
        <header className="h-16 border-b border-neutral-800 bg-neutral-950/50 backdrop-blur-xl flex items-center justify-between px-8 sticky top-0 z-10">
          <h1 className="text-xl font-semibold text-white">
            {activeTab === 'overview' ? 'Dashboard Overview' :
              activeTab === 'config' ? 'Agent Configuration' :
              activeTab === 'users' ? 'User Management' :
              activeTab === 'analytics' ? 'Usage Analytics' : 'Activity Logs'}
          </h1>
          {activeTab === 'config' && (
            <button
              onClick={saveConfig}
              disabled={!isDirty || saving}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium transition-colors ${
                isDirty && !saving
                  ? 'bg-white text-black hover:bg-neutral-200'
                  : 'bg-neutral-800 text-neutral-500 cursor-not-allowed'
              }`}
            >
              <Save size={18} />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          )}
        </header>

        {/* Overview Tab */}
        {activeTab === 'overview' && (
          <div className="p-8 max-w-6xl mx-auto space-y-8">
            {/* Stats Cards */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <StatCard
                icon={<Users className="w-5 h-5 text-blue-400" />}
                label="Connected Users"
                value={totalUsers}
              />
              <StatCard
                icon={<MessageSquare className="w-5 h-5 text-emerald-400" />}
                label="Messages Today"
                value={interactionsToday}
              />
              <StatCard
                icon={<ImageIcon className="w-5 h-5 text-purple-400" />}
                label="Images Generated"
                value={imagesGeneratedToday}
              />
              <StatCard
                icon={<Activity className="w-5 h-5 text-orange-400" />}
                label="Success Rate"
                value="99%"
              />
            </div>

            {/* Recent Activity */}
            <div className="bg-neutral-900/50 rounded-xl border border-neutral-800 overflow-hidden">
              <div className="p-4 border-b border-neutral-800 flex items-center justify-between">
                <h2 className="text-lg font-semibold text-white">Recent Interactions</h2>
                <button
                  onClick={() => setActiveTab('logs')}
                  className="text-sm text-indigo-400 hover:text-indigo-300 flex items-center gap-1"
                >
                  View All <ChevronRight size={16} />
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-neutral-800/50 border-b border-neutral-700">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-400 uppercase">User</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-400 uppercase">Message</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-400 uppercase">Tools</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-400 uppercase">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800">
                    {recentInteractions.map((interaction) => (
                      <tr key={interaction.id} className="hover:bg-neutral-800/30">
                        <td className="px-4 py-3">
                          <div className="text-sm text-white">
                            {interaction.user.telegramConnection?.username || interaction.user.email}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-sm text-neutral-300 truncate max-w-xs">
                            {interaction.userMessage.substring(0, 50)}...
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex gap-1">
                            {interaction.toolsUsed.map((tool) => (
                              <span
                                key={tool}
                                className="text-xs bg-neutral-800 text-neutral-300 px-2 py-0.5 rounded"
                              >
                                {tool}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm text-neutral-400">
                          {new Date(interaction.createdAt).toLocaleTimeString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Configuration Tab */}
        {activeTab === 'config' && (
          <div className="p-8 max-w-4xl mx-auto space-y-6">
            {/* Global Toggle */}
            <div className="bg-neutral-900/50 p-6 rounded-xl border border-neutral-800">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className="p-3 bg-neutral-800 rounded-lg">
                    <Power className={config.enabled ? 'text-emerald-400' : 'text-red-400'} />
                  </div>
                  <div>
                    <h3 className="text-lg font-medium text-white">Agent Status</h3>
                    <p className="text-sm text-neutral-400">Toggle the Design Agent on or off globally</p>
                  </div>
                </div>
                <button
                  onClick={() => handleConfigChange('enabled', !config.enabled)}
                  className={`relative w-14 h-7 rounded-full transition-colors ${
                    config.enabled ? 'bg-emerald-600' : 'bg-neutral-700'
                  }`}
                >
                  <div
                    className={`absolute top-1 w-5 h-5 bg-white rounded-full transition-transform ${
                      config.enabled ? 'translate-x-8' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Model Settings */}
            <div className="bg-neutral-900/50 p-6 rounded-xl border border-neutral-800 space-y-4">
              <h3 className="text-lg font-medium text-white flex items-center gap-2">
                <Zap className="text-yellow-400" size={20} />
                Model Settings
              </h3>
              
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-neutral-400 mb-2">Default Text Model</label>
                  <select
                    value={config.defaultModel}
                    onChange={(e) => handleConfigChange('defaultModel', e.target.value)}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-4 py-2.5 text-neutral-200 focus:outline-none focus:border-indigo-500"
                  >
                    {textModels.map((m) => (
                      <option key={m.modelId} value={m.modelId}>{m.name}</option>
                    ))}
                    <option value="gemini-2.0-flash">gemini-2.0-flash</option>
                    <option value="anthropic/claude-sonnet-4">claude-sonnet-4</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm text-neutral-400 mb-2">Default Image Model</label>
                  <select
                    value={config.defaultImageModel}
                    onChange={(e) => handleConfigChange('defaultImageModel', e.target.value)}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-4 py-2.5 text-neutral-200 focus:outline-none focus:border-indigo-500"
                  >
                    {imageModels.map((m) => (
                      <option key={m.modelId} value={m.modelId}>{m.name}</option>
                    ))}
                    <option value="flux-dev">flux-dev</option>
                    <option value="flux-schnell">flux-schnell</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-neutral-400 mb-2">Max Tokens</label>
                  <input
                    type="number"
                    value={config.maxTokens}
                    onChange={(e) => handleConfigChange('maxTokens', parseInt(e.target.value))}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-4 py-2.5 text-neutral-200 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-sm text-neutral-400 mb-2">Rate Limit (requests/hour)</label>
                  <input
                    type="number"
                    value={config.rateLimit}
                    onChange={(e) => handleConfigChange('rateLimit', parseInt(e.target.value))}
                    className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-4 py-2.5 text-neutral-200 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            </div>

            {/* Feature Toggles */}
            <div className="bg-neutral-900/50 p-6 rounded-xl border border-neutral-800 space-y-4">
              <h3 className="text-lg font-medium text-white flex items-center gap-2">
                <Shield className="text-blue-400" size={20} />
                Features
              </h3>

              <div className="space-y-3">
                <FeatureToggle
                  label="Image Generation"
                  description="Allow users to generate images via the agent"
                  enabled={config.enabledFeatures.imageGen}
                  onToggle={() => handleFeatureToggle('imageGen')}
                />
                <FeatureToggle
                  label="Image Editing"
                  description="Allow users to edit existing images"
                  enabled={config.enabledFeatures.imageEdit}
                  onToggle={() => handleFeatureToggle('imageEdit')}
                />
                <FeatureToggle
                  label="Brand Integration"
                  description="Apply user's brand settings to generated content"
                  enabled={config.enabledFeatures.brandIntegration}
                  onToggle={() => handleFeatureToggle('brandIntegration')}
                />
              </div>
            </div>

            {/* System Prompt Override */}
            <div className="bg-neutral-900/50 p-6 rounded-xl border border-neutral-800 space-y-4">
              <h3 className="text-lg font-medium text-white">System Prompt Override</h3>
              <p className="text-sm text-neutral-400">
                Override the default system prompt. Leave empty to use the default.
              </p>
              <textarea
                value={config.systemPromptOverride || ''}
                onChange={(e) => handleConfigChange('systemPromptOverride', e.target.value || null)}
                placeholder="Enter custom system prompt..."
                rows={6}
                className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-4 py-3 text-neutral-200 focus:outline-none focus:border-indigo-500 resize-none font-mono text-sm"
              />
            </div>
          </div>
        )}

        {/* Users Tab */}
        {activeTab === 'users' && (
          <div className="p-8 max-w-6xl mx-auto space-y-6">
            <div className="flex items-center justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" size={20} />
                <input
                  type="text"
                  placeholder="Search users..."
                  value={userSearch}
                  onChange={(e) => {
                    setUserSearch(e.target.value);
                    loadUsers(1, e.target.value);
                  }}
                  className="w-full bg-neutral-900 border border-neutral-800 rounded-lg pl-10 pr-4 py-2.5 text-neutral-200 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => loadUsers(userPage, userSearch)}
                  className="flex items-center gap-2 px-4 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm"
                >
                  <RefreshCw size={16} />
                  Refresh
                </button>
                <button
                  onClick={() => exportData('users')}
                  className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm"
                >
                  <Download size={16} />
                  Export CSV
                </button>
              </div>
            </div>

            {loadingUsers ? (
              <div className="flex items-center justify-center py-12">
                <RefreshCw className="w-6 h-6 animate-spin text-neutral-400" />
              </div>
            ) : (
              <div className="bg-neutral-900/50 rounded-xl border border-neutral-800 overflow-hidden">
                <table className="w-full">
                  <thead className="bg-neutral-800/50 border-b border-neutral-700">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-400 uppercase">User</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-400 uppercase">Telegram</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-400 uppercase">Brand</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-400 uppercase">Interactions</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-400 uppercase">Credits</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-400 uppercase">Status</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-400 uppercase">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800">
                    {users.map((user) => (
                      <tr key={user.id} className="hover:bg-neutral-800/30">
                        <td className="px-4 py-3">
                          <div className="text-sm text-white">{user.email}</div>
                          <div className="text-xs text-neutral-500">{user.id.slice(0, 8)}...</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-sm text-neutral-300">
                            @{user.telegramConnection?.username || 'N/A'}
                          </div>
                          <div className="text-xs text-neutral-500">
                            {user.telegramConnection?.firstName || ''}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-sm text-neutral-300">
                            {user.brand?.brandName || '-'}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm text-neutral-400">
                          {user._count?.designInteractions || 0}
                        </td>
                        <td className="px-4 py-3 text-sm text-neutral-400">
                          {user.credits}
                        </td>
                        <td className="px-4 py-3">
                          {user.isBlocked ? (
                            <span className="text-xs bg-red-500/20 text-red-400 px-2 py-1 rounded">Blocked</span>
                          ) : (
                            <span className="text-xs bg-emerald-500/20 text-emerald-400 px-2 py-1 rounded">Active</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex gap-2">
                            <button className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded" title="View">
                              <Eye size={16} />
                            </button>
                            <button className="p-1.5 text-neutral-400 hover:text-yellow-400 hover:bg-neutral-800 rounded" title="Adjust Credits">
                              <CreditCard size={16} />
                            </button>
                            <button className="p-1.5 text-neutral-400 hover:text-red-400 hover:bg-neutral-800 rounded" title="Block">
                              <Ban size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Pagination */}
                <div className="p-4 border-t border-neutral-800 flex items-center justify-between">
                  <span className="text-sm text-neutral-400">
                    Page {userPage} of {totalUserPages}
                  </span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        setUserPage(p => Math.max(1, p - 1));
                        loadUsers(Math.max(1, userPage - 1), userSearch);
                      }}
                      disabled={userPage <= 1}
                      className="px-3 py-1 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50 rounded text-sm"
                    >
                      Previous
                    </button>
                    <button
                      onClick={() => {
                        setUserPage(p => Math.min(totalUserPages, p + 1));
                        loadUsers(Math.min(totalUserPages, userPage + 1), userSearch);
                      }}
                      disabled={userPage >= totalUserPages}
                      className="px-3 py-1 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50 rounded text-sm"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Analytics Tab */}
        {activeTab === 'analytics' && (
          <div className="p-8 max-w-6xl mx-auto space-y-6">
            <div className="flex items-center justify-between">
              <div className="flex gap-2">
                {[7, 14, 30, 90].map((days) => (
                  <button
                    key={days}
                    onClick={() => {
                      setAnalyticsDays(days);
                      loadAnalytics(days);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-sm ${
                      analyticsDays === days
                        ? 'bg-indigo-600 text-white'
                        : 'bg-neutral-800 text-neutral-400 hover:bg-neutral-700'
                    }`}
                  >
                    {days}d
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => loadAnalytics(analyticsDays)}
                  className="flex items-center gap-2 px-4 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm"
                >
                  <RefreshCw size={16} />
                  Refresh
                </button>
                <button
                  onClick={() => exportData('usage')}
                  className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm"
                >
                  <Download size={16} />
                  Export
                </button>
              </div>
            </div>

            {loadingAnalytics ? (
              <div className="flex items-center justify-center py-12">
                <RefreshCw className="w-6 h-6 animate-spin text-neutral-400" />
              </div>
            ) : analytics ? (
              <>
                {/* Overview Cards */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <StatCard
                    icon={<MessageSquare className="w-5 h-5 text-blue-400" />}
                    label="Conversations (Month)"
                    value={analytics.overview?.conversations?.month || 0}
                  />
                  <StatCard
                    icon={<ImageIcon className="w-5 h-5 text-purple-400" />}
                    label="Images Generated"
                    value={analytics.overview?.imagesGenerated || 0}
                  />
                  <StatCard
                    icon={<CreditCard className="w-5 h-5 text-emerald-400" />}
                    label="Credits Used"
                    value={Number(analytics.overview?.creditsUsed || 0).toFixed(2)}
                  />
                  <StatCard
                    icon={<TrendingUp className="w-5 h-5 text-orange-400" />}
                    label="Success Rate"
                    value={`${analytics.overview?.successRate || 100}%`}
                  />
                </div>

                {/* Usage by Action */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="bg-neutral-900/50 p-6 rounded-xl border border-neutral-800">
                    <h3 className="text-lg font-medium text-white mb-4">Usage by Action</h3>
                    <div className="space-y-3">
                      {analytics.usageByAction?.map((item: any) => (
                        <div key={item.action} className="flex items-center justify-between">
                          <span className="text-sm text-neutral-300">{item.action}</span>
                          <div className="flex items-center gap-4">
                            <span className="text-sm text-neutral-400">{item.count} calls</span>
                            <span className="text-sm text-emerald-400">{Number(item.creditsUsed).toFixed(2)} credits</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-neutral-900/50 p-6 rounded-xl border border-neutral-800">
                    <h3 className="text-lg font-medium text-white mb-4">Usage by Model</h3>
                    <div className="space-y-3">
                      {analytics.usageByModel?.map((item: any) => (
                        <div key={item.model} className="flex items-center justify-between">
                          <span className="text-sm text-neutral-300">{item.model}</span>
                          <div className="flex items-center gap-4">
                            <span className="text-sm text-neutral-400">{item.count} calls</span>
                            <span className="text-sm text-emerald-400">{Number(item.creditsUsed).toFixed(2)} credits</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Top Users */}
                <div className="bg-neutral-900/50 p-6 rounded-xl border border-neutral-800">
                  <h3 className="text-lg font-medium text-white mb-4">Top Users by Activity</h3>
                  <div className="space-y-2">
                    {analytics.topUsers?.map((item: any, idx: number) => (
                      <div key={item.userId} className="flex items-center justify-between py-2 border-b border-neutral-800 last:border-0">
                        <div className="flex items-center gap-3">
                          <span className="w-6 h-6 flex items-center justify-center bg-neutral-800 rounded text-xs">{idx + 1}</span>
                          <span className="text-sm text-neutral-300">
                            {item.user?.telegramConnection?.username || item.user?.email || item.userId.slice(0, 8)}
                          </span>
                        </div>
                        <span className="text-sm text-neutral-400">{item._count} interactions</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : null}
          </div>
        )}

        {/* Logs Tab */}
        {activeTab === 'logs' && (
          <div className="p-8 max-w-6xl mx-auto space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-medium text-white">Recent Activity</h2>
              <div className="flex gap-2">
                <button
                  onClick={() => loadLogs(logsPage)}
                  className="flex items-center gap-2 px-4 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm"
                >
                  <RefreshCw size={16} />
                  Refresh
                </button>
                <button
                  onClick={() => exportData('interactions')}
                  className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm"
                >
                  <Download size={16} />
                  Export
                </button>
              </div>
            </div>

            {loadingLogs ? (
              <div className="flex items-center justify-center py-12">
                <RefreshCw className="w-6 h-6 animate-spin text-neutral-400" />
              </div>
            ) : (
              <div className="bg-neutral-900/50 rounded-xl border border-neutral-800 overflow-hidden">
                <table className="w-full">
                  <thead className="bg-neutral-800/50 border-b border-neutral-700">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-400 uppercase">Time</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-400 uppercase">User</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-400 uppercase">Message</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-400 uppercase">Tools</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-400 uppercase">Images</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-neutral-400 uppercase">Tokens</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800">
                    {logs.interactions?.map((log: any) => (
                      <tr key={log.id} className="hover:bg-neutral-800/30">
                        <td className="px-4 py-3 text-sm text-neutral-400">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-sm text-white">
                            {log.user?.telegramConnection?.username || log.user?.email || 'Unknown'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-sm text-neutral-300 truncate max-w-xs" title={log.userMessage}>
                            {log.userMessage?.substring(0, 60)}...
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {log.toolsUsed?.map((tool: string) => (
                              <span
                                key={tool}
                                className="text-xs bg-neutral-800 text-neutral-300 px-2 py-0.5 rounded"
                              >
                                {tool}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-sm text-neutral-400">
                          {log.generatedImages?.length || 0}
                        </td>
                        <td className="px-4 py-3 text-sm text-neutral-400">
                          {log.tokensIn || 0} / {log.tokensOut || 0}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="p-4 border-t border-neutral-800 flex items-center justify-between">
                  <span className="text-sm text-neutral-400">
                    Page {logsPage}
                  </span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        setLogsPage(p => Math.max(1, p - 1));
                        loadLogs(Math.max(1, logsPage - 1));
                      }}
                      disabled={logsPage <= 1}
                      className="px-3 py-1 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50 rounded text-sm"
                    >
                      Previous
                    </button>
                    <button
                      onClick={() => {
                        setLogsPage(p => p + 1);
                        loadLogs(logsPage + 1);
                      }}
                      className="px-3 py-1 bg-neutral-800 hover:bg-neutral-700 rounded text-sm"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

function SidebarItem({
  icon,
  label,
  active = false,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
        active
          ? 'bg-neutral-800 text-white'
          : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function StatCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | number;
}) {
  return (
    <div className="bg-neutral-900/50 p-5 rounded-xl border border-neutral-800">
      <div className="flex items-center gap-3 mb-2">
        {icon}
        <span className="text-sm text-neutral-400">{label}</span>
      </div>
      <div className="text-2xl font-bold text-white">{value}</div>
    </div>
  );
}

function FeatureToggle({
  label,
  description,
  enabled,
  onToggle,
}: {
  label: string;
  description: string;
  enabled: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between py-2">
      <div>
        <div className="text-sm font-medium text-white">{label}</div>
        <div className="text-xs text-neutral-500">{description}</div>
      </div>
      <button
        onClick={onToggle}
        className={`relative w-12 h-6 rounded-full transition-colors ${
          enabled ? 'bg-emerald-600' : 'bg-neutral-700'
        }`}
      >
        <div
          className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-transform ${
            enabled ? 'translate-x-7' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}
