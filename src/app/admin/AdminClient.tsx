'use client'

import { useState, useEffect } from 'react'
import {
    saveConfig,
    getConfigs,
    getUsers,
    updateUserCredits,
    updateUserRole,
    updateUserPlan,
    getAIModels,
    addAIModel,
    updateAIModel,
    deleteAIModel,
    setDefaultModel,
    fetchAvailableModels,
    fetchReplicateModels
} from './actions'
import {
    LayoutDashboard,
    Settings,
    Save,
    Shield,
    Globe,
    Key,
    Users,
    Crown,
    CreditCard,
    Edit,
    Cpu,
    Plus,
    Trash2,
    Star,
    Check,
    X,
    Search,
    RefreshCw,
    Image,
    MessageSquare,
    Loader2,
    Layers,
    Workflow,
    GitBranch,
    Coins,
    Video,
    PlayCircle,
    Bot,
    Volume2,
    DollarSign,
    TrendingUp,
    TrendingDown,
    AlertTriangle,
    Activity,
    Clock,
    BarChart3,
    Zap,
    UserCheck,
    ArrowUpRight,
    ArrowDownRight,
    Timer,
    Eye,
    Gift,
    Image as ImageIcon,
    Target,
    ChevronRight,
    BookOpen,
    Bug,
    Megaphone
} from "lucide-react";
import { AnimatedAreaChart, AnimatedBarChart, AnimatedPieChart, AnimatedKPICard, AnimatedSection, HourlyBarChart } from '@/components/admin/charts/AdminCharts';
import AuditLogViewer from '@/components/admin/AuditLogViewer';
import CarouselManager from '@/components/admin/CarouselManager';
import WorkflowManager from '@/components/admin/WorkflowManager';
import ElevenLabsManager from '@/components/admin/ElevenLabsManager';
import PricingManager from '@/components/admin/PricingManager';
import KpiDashboard from '@/components/admin/KpiDashboard';
import GuidedTourManager from '@/components/admin/GuidedTourManager';
import DesignAgentAdmin from '@/components/admin/DesignAgentAdmin';
import SupportAdmin from '@/components/admin/SupportAdmin';
import EmailDashboard from '@/components/admin/EmailDashboard';
import ErrorsDashboard from '@/components/admin/ErrorsDashboard';
import InsightsDashboard from '@/components/admin/InsightsDashboard';
import { AffiliatesAdminClient } from '@/app/admin/affiliates/AffiliatesAdminClient';
import { LifeBuoy, Mail } from 'lucide-react';
import { FlyPicLogo } from '@/components/ui/FlyPicLogo';
import {
    getNodeTypeCosts,
    updateNodeTypeCost,
    getModelsWithCosts,
    updateModelCreditCost,
    getCreditValue,
    updateCreditValue
} from './creditControlActions';

interface AIModel {
    id: string
    modelId: string
    name: string
    description: string | null
    type: string
    provider?: string
    isActive: boolean
    isDefault: boolean
    iconUrl?: string | null
    contextLength: number | null
    pricing: any
}

interface ReplicateModel {
    id: string
    name: string
    owner: string
    description?: string
    coverImage?: string
    runCount?: number
    latestVersion?: string
    inputSchema?: any
    provider?: 'replicate' | 'atlas-cloud'
    type?: 'video' | 'image'
    pricing?: any
    creditCost?: number
}

interface AvailableModel {
    id: string
    name: string
    description?: string
    contextLength?: number
    outputModalities: string[]
    pricing?: any
}

interface NodeTypeCost {
    id: string
    nodeType: string
    displayName: string
    creditCost: number
    description: string | null
    isActive: boolean
    apiCostPerUnit: number | null
    apiCostPer1MTokens: number | null
    avgTokensPerRequest: number | null
}

interface ModelWithCost {
    id: string
    modelId: string
    name: string
    type: string
    creditCost: number | null
    isDefault: boolean
    apiCostPerImage: number | null
    apiCostPer1MTokens: number | null
    avgTokensPerRequest: number | null
}

export default function AdminClient({
    initialConfigs,
    initialUsers,
    initialModels,
    initialNodeCosts,
    initialModelCosts,
    initialCreditValue,
    userEmail
}: {
    initialConfigs: { key: string, value: string }[]
    initialUsers: any[]
    initialModels: AIModel[]
    initialNodeCosts: NodeTypeCost[]
    initialModelCosts: ModelWithCost[]
    initialCreditValue: number
    userEmail: string
}) {
    const [configs, setConfigs] = useState(initialConfigs)
    const [users, setUsers] = useState(initialUsers)
    const [models, setModels] = useState<AIModel[]>(initialModels)
    const [nodeCosts, setNodeCosts] = useState(initialNodeCosts)
    const [modelCosts, setModelCosts] = useState(initialModelCosts)
    const [creditValue, setCreditValue] = useState(initialCreditValue)
    const [activeTab, setActiveTab] = useState<'config' | 'users' | 'models' | 'carousel' | 'workflows' | 'pricing' | 'elevenlabs' | 'analytics' | 'auditLog' | 'kpi' | 'insights' | 'guidedTours' | 'designAgent' | 'support' | 'affiliates' | 'email' | 'errors'>('analytics')
    const [showAddModal, setShowAddModal] = useState(false)
    const [availableModels, setAvailableModels] = useState<AvailableModel[]>([])
    const [replicateModels, setReplicateModels] = useState<ReplicateModel[]>([])
    const [loadingModels, setLoadingModels] = useState(false)
    const [loadingReplicateModels, setLoadingReplicateModels] = useState(false)
    const [searchTerm, setSearchTerm] = useState('')
    const [modelTypeFilter, setModelTypeFilter] = useState<'all' | 'image' | 'text'>('all')
    
    // User management state
    const [userSearch, setUserSearch] = useState('')
    const [userPlanFilter, setUserPlanFilter] = useState<string>('all')
    const [userSortBy, setUserSortBy] = useState<'recent' | 'credits' | 'generations' | 'active'>('recent')
    const [expandedUserId, setExpandedUserId] = useState<string | null>(null)

    // Affiliate creation state
    const [affiliateLoading, setAffiliateLoading] = useState<string | null>(null)
    const [affiliateMsg, setAffiliateMsg] = useState<{ userId: string; msg: string; ok: boolean } | null>(null)

    // Analytics state
    const [analytics, setAnalytics] = useState<any>(null)
    const [revenueData, setRevenueData] = useState<any>(null)
    const [recentActivity, setRecentActivity] = useState<any[]>([])
    const [loadingAnalytics, setLoadingAnalytics] = useState(false)
    const [analyticsDays, setAnalyticsDays] = useState(30)

    const loadAnalytics = async (days = 30) => {
        setLoadingAnalytics(true)
        try {
            const [analyticsRes, revenueRes, auditRes] = await Promise.all([
                fetch(`/api/admin/analytics?days=${days}`),
                fetch(`/api/admin/revenue?days=${days}`),
                fetch(`/api/admin/audit-log?limit=15`),
            ])
            if (analyticsRes.ok) {
                setAnalytics(await analyticsRes.json())
            }
            if (revenueRes.ok) {
                const rev = await revenueRes.json()
                setRevenueData(rev.metrics || rev)
            }
            if (auditRes.ok) {
                const audit = await auditRes.json()
                setRecentActivity(audit.logs || [])
            }
        } catch (error) {
            console.error('Failed to load analytics:', error)
        }
        setLoadingAnalytics(false)
    }

    // Load analytics on mount
    useEffect(() => {
        if (activeTab === 'analytics' && !analytics) {
            loadAnalytics(analyticsDays)
        }
    }, [activeTab])

    const handleSave = async (key: string, value: string) => {
        await saveConfig(key, value)
        const updated = await getConfigs()
        setConfigs(updated)
        alert(`Saved ${key}`)
    }

    const handleUpdateUserCredits = async (userId: string, credits: number) => {
        await updateUserCredits(userId, credits)
        const updated = await getUsers()
        setUsers(updated)
    }

    const handleUpdateUserRole = async (userId: string, role: string) => {
        await updateUserRole(userId, role)
        const updated = await getUsers()
        setUsers(updated)
    }

    const handleUpdateUserPlan = async (userId: string, subscriptionStatus: string) => {
        await updateUserPlan(userId, subscriptionStatus)
        const updated = await getUsers()
        setUsers(updated)
    }

    const handleMakeAffiliate = async (userId: string) => {
        setAffiliateLoading(userId)
        setAffiliateMsg(null)
        try {
            const res = await fetch('/api/admin/referral/create-affiliate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId, autoApprove: true }),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error || 'Failed')
            setAffiliateMsg({ userId, msg: data.message, ok: true })
            setTimeout(() => setAffiliateMsg(null), 4000)
        } catch (err: any) {
            setAffiliateMsg({ userId, msg: err.message, ok: false })
            setTimeout(() => setAffiliateMsg(null), 4000)
        } finally {
            setAffiliateLoading(null)
        }
    }

    const handleUpdateNodeCost = async (id: string, data: any) => {
        await updateNodeTypeCost(id, data)
        const updated = await getNodeTypeCosts()
        setNodeCosts(updated)
    }

    const handleUpdateModelCost = async (id: string, data: any) => {
        await updateModelCreditCost(id, data)
        const updated = await getModelsWithCosts()
        setModelCosts(updated)
    }

    const handleUpdateCreditValue = async (value: number) => {
        await updateCreditValue(value)
        const updated = await getCreditValue()
        setCreditValue(updated)
    }

    const handleFetchAvailableModels = async () => {
        setLoadingModels(true)
        try {
            const models = await fetchAvailableModels()
            setAvailableModels(models)
        } catch (error) {
            alert('Failed to fetch models. Make sure your API key is configured.')
        }
        setLoadingModels(false)
    }

    const handleAddModel = async (model: AvailableModel, type: 'image' | 'text') => {
        try {
            await addAIModel({
                modelId: model.id,
                name: model.name,
                description: model.description,
                type,
                provider: 'openrouter',
                contextLength: model.contextLength,
                pricing: model.pricing,
                iconUrl: '' // Can be edited later
            })
            const updated = await getAIModels()
            setModels(updated)
            alert(`Added ${model.name}`)
        } catch (error: any) {
            alert(error.message || 'Failed to add model')
        }
    }

    const handleFetchReplicateModels = async () => {
        setLoadingReplicateModels(true)
        try {
            const models = await fetchReplicateModels()
            setReplicateModels(models)
        } catch (error: any) {
            alert(error.message || 'Failed to fetch Replicate models. Make sure your Replicate API token is configured.')
        }
        setLoadingReplicateModels(false)
    }

    const handleAddReplicateModel = async (model: ReplicateModel) => {
        try {
            await addAIModel({
                modelId: model.id,
                name: model.provider === 'atlas-cloud' ? model.name : `${model.owner}/${model.name}`,
                description: model.description,
                type: model.type || 'video',
                provider: model.provider || 'replicate',
                inputSchema: model.inputSchema,
                pricing: model.pricing,
                creditCost: model.creditCost,
                replicateVersion: model.latestVersion,
                iconUrl: model.coverImage,
            })
            const updated = await getAIModels()
            setModels(updated)
            alert(`Added ${model.name}`)
        } catch (error: any) {
            alert(error.message || 'Failed to add model')
        }
    }

    const handleDeleteModel = async (id: string) => {
        if (!confirm('Are you sure you want to delete this model?')) return
        try {
            await deleteAIModel(id)
            const updated = await getAIModels()
            setModels(updated)
        } catch (error: any) {
            alert(error.message || 'Failed to delete model')
        }
    }

    const handleSetDefault = async (id: string) => {
        try {
            await setDefaultModel(id)
            const updated = await getAIModels()
            setModels(updated)
        } catch (error: any) {
            alert(error.message || 'Failed to set default model')
        }
    }

    const handleToggleActive = async (id: string, isActive: boolean) => {
        try {
            await updateAIModel(id, { isActive: !isActive })
            const updated = await getAIModels()
            setModels(updated)
        } catch (error: any) {
            alert(error.message || 'Failed to update model')
        }
    }



    const handleUpdateIcon = async (id: string, iconUrl: string) => {
        try {
            await updateAIModel(id, { iconUrl })
            const updated = await getAIModels()
            setModels(updated)
        } catch (error: any) {
            alert(error.message || 'Failed to update model icon')
        }
    }

    const filteredAvailableModels = availableModels.filter(model => {
        const matchesSearch = model.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            model.id.toLowerCase().includes(searchTerm.toLowerCase())
        const hasImage = model.outputModalities.includes('image')
        const matchesType = modelTypeFilter === 'all' ||
            (modelTypeFilter === 'image' && hasImage) ||
            (modelTypeFilter === 'text' && !hasImage)
        const notAlreadyAdded = !models.find(m => m.modelId === model.id)
        return matchesSearch && matchesType && notAlreadyAdded
    })

    const imageModels = models.filter(m => m.type === 'image')
    const textModels = models.filter(m => m.type === 'text')
    const videoModels = models.filter(m => m.type === 'video')

    return (
        <div className="min-h-screen bg-[#050508] text-neutral-200 font-sans flex relative overflow-hidden">
            {/* Ambient glow effects — deeper, more refined */}
            <div className="fixed inset-0 pointer-events-none">
                <div className="absolute -top-32 left-[15%] w-[500px] h-[500px] bg-violet-600/12 rounded-full blur-[200px]" />
                <div className="absolute bottom-[10%] right-[10%] w-[400px] h-[400px] bg-fuchsia-600/8 rounded-full blur-[200px]" />
                <div className="absolute top-[40%] left-[50%] -translate-x-1/2 w-[700px] h-[700px] bg-purple-600/5 rounded-full blur-[250px]" />
                {/* Subtle grid overlay */}
                <div className="absolute inset-0 opacity-[0.015]" style={{ backgroundImage: 'linear-gradient(rgba(139,92,246,0.3) 1px, transparent 1px), linear-gradient(90deg, rgba(139,92,246,0.3) 1px, transparent 1px)', backgroundSize: '60px 60px' }} />
            </div>

            {/* ═══ Floating Dock Sidebar ═══ */}
            <aside className="w-[270px] m-3 rounded-[28px] hidden md:flex flex-col relative z-10 group/sidebar">
                {/* Outer glow border */}
                <div className="absolute -inset-px rounded-[29px] bg-gradient-to-b from-violet-500/25 via-white/[0.06] to-fuchsia-500/15 pointer-events-none" />
                {/* Inner glass */}
                <div className="absolute inset-0 rounded-[28px] bg-[rgba(8,8,14,0.85)] backdrop-blur-3xl pointer-events-none" />
                {/* Inner top shine */}
                <div className="absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent pointer-events-none" />

                <div className="relative z-10 p-5 pb-4">
                    <div className="flex items-center gap-3">
                        <FlyPicLogo size={40} gradient="from-violet-500 to-fuchsia-600" />
                        <div>
                            <span className="text-base font-bold bg-gradient-to-r from-white via-violet-200 to-fuchsia-200 bg-clip-text text-transparent">Admin HUD</span>
                            <div className="text-[10px] text-neutral-600 font-mono truncate max-w-[160px]">{userEmail}</div>
                        </div>
                    </div>
                </div>

                <div className="relative z-10 mx-4 h-px bg-gradient-to-r from-transparent via-white/[0.06] to-transparent" />

                <nav className="relative z-10 flex-1 px-3 py-3 space-y-0.5 overflow-y-auto scrollbar-none">
                    <SidebarItem
                        icon={<Settings size={20} />}
                        label="Configuration"
                        active={activeTab === 'config'}
                        onClick={() => setActiveTab('config')}
                    />
                    <SidebarItem
                        icon={<Cpu size={20} />}
                        label="AI Models"
                        active={activeTab === 'models'}
                        onClick={() => setActiveTab('models')}
                    />
                    <SidebarItem
                        icon={<Users size={20} />}
                        label="User Management"
                        active={activeTab === 'users'}
                        onClick={() => setActiveTab('users')}
                    />
                    <SidebarItem
                        icon={<Layers size={20} />}
                        label="Carousel"
                        active={activeTab === 'carousel'}
                        onClick={() => setActiveTab('carousel')}
                    />
                    <SidebarItem
                        icon={<Workflow size={20} />}
                        label="Workflows"
                        active={activeTab === 'workflows'}
                        onClick={() => setActiveTab('workflows')}
                    />
                    <SidebarItem
                        icon={<Coins size={20} />}
                        label="Credit Pricing"
                        active={activeTab === 'pricing'}
                        onClick={() => setActiveTab('pricing')}
                    />
                    <SidebarItem
                        icon={<Volume2 size={20} />}
                        label="ElevenLabs TTS"
                        active={activeTab === 'elevenlabs'}
                        onClick={() => setActiveTab('elevenlabs')}
                    />
                    <SidebarItem
                        icon={<LayoutDashboard size={20} />}
                        label="Analytics"
                        active={activeTab === 'analytics'}
                        onClick={() => setActiveTab('analytics')}
                    />
                    <SidebarItem
                        icon={<Activity size={20} />}
                        label="Advanced KPIs"
                        active={activeTab === 'kpi'}
                        onClick={() => setActiveTab('kpi')}
                    />
                    <SidebarItem
                        icon={<Target size={20} />}
                        label="AI Insights"
                        active={activeTab === 'insights'}
                        onClick={() => setActiveTab('insights')}
                    />
                    <SidebarItem
                        icon={<Shield size={20} />}
                        label="Audit Log"
                        active={activeTab === 'auditLog'}
                        onClick={() => setActiveTab('auditLog')}
                    />
                    <SidebarItem
                        icon={<BookOpen size={20} />}
                        label="Guided Tours"
                        active={activeTab === 'guidedTours'}
                        onClick={() => setActiveTab('guidedTours')}
                    />
                    <SidebarItem
                        icon={<Bot size={20} />}
                        label="Design Agent"
                        active={activeTab === 'designAgent'}
                        onClick={() => setActiveTab('designAgent')}
                    />
                    <SidebarItem
                        icon={<LifeBuoy size={20} />}
                        label="Support"
                        active={activeTab === 'support'}
                        onClick={() => setActiveTab('support')}
                    />
                    <SidebarItem
                        icon={<Mail size={20} />}
                        label="Email Campaigns"
                        active={activeTab === 'email'}
                        onClick={() => setActiveTab('email')}
                    />
                    <SidebarItem
                        icon={<AlertTriangle size={20} />}
                        label="Errors & Health"
                        active={activeTab === 'errors'}
                        onClick={() => setActiveTab('errors')}
                    />

                    <div className="my-2 border-t border-neutral-800" />

                    <SidebarItem
                        icon={<CreditCard size={20} />}
                        label="Revenue & KPIs"
                        href="/admin/revenue"
                    />
                    <SidebarItem
                        icon={<AlertTriangle size={20} />}
                        label="Dunning"
                        href="/admin/dunning"
                    />
                    <SidebarItem
                        icon={<Activity size={20} />}
                        label="Status Page"
                        href="/admin/status"
                    />
                    <SidebarItem
                        icon={<Zap size={20} />}
                        label="Error Monitoring"
                        href="/admin/monitoring"
                    />
                    <SidebarItem
                        icon={<MessageSquare size={20} />}
                        label="System Prompts"
                        href="/admin/system-prompts"
                    />
                    <SidebarItem
                        icon={<Megaphone size={20} />}
                        label="Broadcasts"
                        href="/admin/broadcasts"
                    />
                    <SidebarItem
                        icon={<Bug size={20} />}
                        label="Bug Tracker"
                        href="/errors"
                    />
                    <SidebarItem
                        icon={<Users size={20} />}
                        label="Affiliates"
                        active={activeTab === 'affiliates'}
                        onClick={() => setActiveTab('affiliates')}
                    />
                    <SidebarItem
                        icon={<ImageIcon size={20} />}
                        label="Generations"
                        href="/admin/generations"
                    />
                    <SidebarItem
                        icon={<Users size={20} />}
                        label="Waitlist"
                        href="/admin/waitlist"
                    />
                    <SidebarItem
                        icon={<GitBranch size={20} />}
                        label="Workflow Builder"
                        href="/app?mode=BUILDER"
                    />
                    <SidebarItem icon={<LayoutDashboard size={20} />} label="User Dashboard" href="/app" />
                </nav>
            </aside>

            {/* Main Content */}
            <main className="flex-1 overflow-y-auto relative z-10">
                <header className="h-16 border-b border-white/[0.04] bg-[rgba(8,8,14,0.6)] backdrop-blur-2xl flex items-center justify-between px-8 sticky top-0 z-20">
                    <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-violet-500/10 to-transparent" />
                    <h1 className="text-lg font-bold bg-gradient-to-r from-white via-violet-200 to-fuchsia-200 bg-clip-text text-transparent">
                        {activeTab === 'config' ? 'System Configuration' :
                            activeTab === 'models' ? 'AI Model Management' :
                                activeTab === 'carousel' ? 'Carousel Management' :
                                    activeTab === 'workflows' ? 'Workflow Management' :
                                        activeTab === 'pricing' ? 'Credit Pricing' :
                                            activeTab === 'elevenlabs' ? 'ElevenLabs TTS' :
                                                activeTab === 'analytics' ? 'Platform Analytics' :
                                                    activeTab === 'auditLog' ? 'Admin Audit Log' :
                                                        activeTab === 'kpi' ? 'Advanced KPIs' :
                                                        activeTab === 'insights' ? 'AI Insights' :
                                                        activeTab === 'users' ? 'User Management' :
                                                        activeTab === 'guidedTours' ? 'Guided Tour Manager' :
                                                        activeTab === 'designAgent' ? 'Design Agent' :
                                                        activeTab === 'support' ? 'Customer Support' :
                                                        activeTab === 'email' ? 'Email Campaigns' :
                                                        activeTab === 'errors' ? 'Errors & Health' :
                                                        activeTab === 'affiliates' ? 'Affiliates & Payouts' : 'Admin'}
                    </h1>
                    {activeTab === 'models' && (
                        <button
                            onClick={() => {
                                setShowAddModal(true)
                                if (availableModels.length === 0) {
                                    handleFetchAvailableModels()
                                }
                            }}
                            className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 rounded-2xl font-medium transition-all duration-300 shadow-lg shadow-purple-500/25 hover:shadow-purple-500/40 hover:scale-105"
                        >
                            <Plus size={18} />
                            Add Model
                        </button>
                    )}
                </header>

                {activeTab === 'config' && (
                    <div className="p-8 max-w-5xl mx-auto">
                        <div className="grid gap-6">
                            <ConfigRow
                                icon={<Key className="text-indigo-400" />}
                                label="OpenRouter API Key"
                                description="Required for AI generation features"
                                configKey="OPENROUTER_API_KEY"
                                initialValue={configs.find(c => c.key === 'OPENROUTER_API_KEY')?.value || ''}
                                onSave={handleSave}
                            />
                            <ConfigRow
                                icon={<Globe className="text-emerald-400" />}
                                label="Site URL"
                                description="Base URL for the application"
                                configKey="NEXT_PUBLIC_SITE_URL"
                                initialValue={configs.find(c => c.key === 'NEXT_PUBLIC_SITE_URL')?.value || ''}
                                onSave={handleSave}
                            />
                            <ConfigRow
                                icon={<MessageSquare className="text-blue-400" />}
                                label="Telegram Bot Token"
                                description="Token for the Telegram Bot integration"
                                configKey="TELEGRAM_BOT_TOKEN"
                                initialValue={configs.find(c => c.key === 'TELEGRAM_BOT_TOKEN')?.value || ''}
                                onSave={handleSave}
                            />
                            <ConfigRow
                                icon={<Video className="text-pink-400" />}
                                label="Replicate API Token"
                                description="Required for video generation via Replicate (get from replicate.com/account/api-tokens)"
                                configKey="REPLICATE_API_TOKEN"
                                initialValue={configs.find(c => c.key === 'REPLICATE_API_TOKEN')?.value || ''}
                                onSave={handleSave}
                            />
                            <ConfigRow
                                icon={<Video className="text-purple-400" />}
                                label="Atlas Cloud API Key"
                                description="Required for WAN 2.6 uncensored video generation via Atlas Cloud"
                                configKey="ATLAS_CLOUD_API_KEY"
                                initialValue={configs.find(c => c.key === 'ATLAS_CLOUD_API_KEY')?.value || ''}
                                onSave={handleSave}
                            />
                        </div>
                    </div>
                )}

                {activeTab === 'models' && (
                    <div className="p-8 max-w-6xl mx-auto space-y-8">
                        {/* Image Generation Models */}
                        <div>
                            <div className="flex items-center gap-2 mb-4">
                                <Image className="w-5 h-5 text-purple-400" />
                                <h2 className="text-lg font-semibold text-white">Image Generation Models</h2>
                            </div>
                            <div className="grid gap-4">
                                {imageModels.length === 0 ? (
                                    <div className="bg-neutral-900/50 rounded-xl border border-neutral-800 p-8 text-center text-neutral-500">
                                        No image models configured. Click "Add Model" to add one.
                                    </div>
                                ) : (
                                    imageModels.map(model => (
                                        <ModelCard
                                            key={model.id}
                                            model={model}
                                            onDelete={() => handleDeleteModel(model.id)}
                                            onSetDefault={() => handleSetDefault(model.id)}
                                            onToggleActive={() => handleToggleActive(model.id, model.isActive)}
                                            onUpdateIcon={(url) => handleUpdateIcon(model.id, url)}
                                        />
                                    ))
                                )}
                            </div>
                        </div>

                        {/* Text Models */}
                        <div>
                            <div className="flex items-center gap-2 mb-4">
                                <MessageSquare className="w-5 h-5 text-emerald-400" />
                                <h2 className="text-lg font-semibold text-white">Text Models</h2>
                            </div>
                            <div className="grid gap-4">
                                {textModels.length === 0 ? (
                                    <div className="bg-neutral-900/50 rounded-xl border border-neutral-800 p-8 text-center text-neutral-500">
                                        No text models configured. Click "Add Model" to add one.
                                    </div>
                                ) : (
                                    textModels.map(model => (
                                        <ModelCard
                                            key={model.id}
                                            model={model}
                                            onDelete={() => handleDeleteModel(model.id)}
                                            onSetDefault={() => handleSetDefault(model.id)}
                                            onToggleActive={() => handleToggleActive(model.id, model.isActive)}
                                            onUpdateIcon={(url) => handleUpdateIcon(model.id, url)}
                                        />
                                    ))
                                )}
                            </div>
                        </div>

                        {/* Video Models */}
                        <div>
                            <div className="flex items-center gap-2 mb-4">
                                <Video className="w-5 h-5 text-pink-400" />
                                <h2 className="text-lg font-semibold text-white">Video Models</h2>
                            </div>
                            <div className="grid gap-4">
                                {videoModels.length === 0 ? (
                                    <div className="bg-neutral-900/50 rounded-xl border border-neutral-800 p-8 text-center text-neutral-500">
                                        No video models configured. Click "Add Model" → "Replicate" tab to add one.
                                    </div>
                                ) : (
                                    videoModels.map(model => (
                                        <ModelCard
                                            key={model.id}
                                            model={model}
                                            onDelete={() => handleDeleteModel(model.id)}
                                            onSetDefault={() => handleSetDefault(model.id)}
                                            onToggleActive={() => handleToggleActive(model.id, model.isActive)}
                                            onUpdateIcon={(url) => handleUpdateIcon(model.id, url)}
                                        />
                                    ))
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {activeTab === 'users' && (() => {
                    const filteredUsers = users
                        .filter((u: any) => {
                            const q = userSearch.toLowerCase()
                            const matchesSearch = !q || u.email.toLowerCase().includes(q) || (u.displayName || '').toLowerCase().includes(q) || u.id.toLowerCase().includes(q)
                            const matchesPlan = userPlanFilter === 'all' || u.subscriptionStatus === userPlanFilter || (userPlanFilter === 'admin' && u.role === 'admin')
                            return matchesSearch && matchesPlan
                        })
                        .sort((a: any, b: any) => {
                            if (userSortBy === 'credits') return b.credits - a.credits
                            if (userSortBy === 'generations') return b._count.generations - a._count.generations
                            if (userSortBy === 'active') return (b.lastActiveDate || '').localeCompare(a.lastActiveDate || '')
                            return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
                        })

                    const totalUsers = users.length
                    const proUsers = users.filter((u: any) => u.subscriptionStatus === 'pro' || u.subscriptionStatus === 'creator').length
                    const adminUsers = users.filter((u: any) => u.role === 'admin').length
                    const activeToday = users.filter((u: any) => u.lastActiveDate === new Date().toISOString().split('T')[0]).length

                    return (
                    <div className="p-8 max-w-7xl mx-auto space-y-6">
                        {/* Stats Overview */}
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            {[
                                { label: 'Total Users', value: totalUsers, icon: Users, color: 'from-blue-500/20 to-cyan-500/20', border: 'border-blue-500/20', text: 'text-blue-400' },
                                { label: 'Pro / Creator', value: proUsers, icon: Crown, color: 'from-amber-500/20 to-yellow-500/20', border: 'border-amber-500/20', text: 'text-amber-400' },
                                { label: 'Admins', value: adminUsers, icon: Shield, color: 'from-violet-500/20 to-purple-500/20', border: 'border-violet-500/20', text: 'text-violet-400' },
                                { label: 'Active Today', value: activeToday, icon: Activity, color: 'from-emerald-500/20 to-green-500/20', border: 'border-emerald-500/20', text: 'text-emerald-400' },
                            ].map((stat) => {
                                const StatIcon = stat.icon
                                return (
                                    <div key={stat.label} className={`relative overflow-hidden rounded-2xl bg-gradient-to-br ${stat.color} backdrop-blur-xl border ${stat.border} p-4`}>
                                        <div className="absolute top-0 right-0 w-20 h-20 bg-white/[0.02] rounded-full -translate-y-1/2 translate-x-1/2" />
                                        <div className="flex items-center gap-3">
                                            <div className={`p-2 rounded-xl bg-black/20 border border-white/[0.06]`}>
                                                <StatIcon className={`w-4 h-4 ${stat.text}`} />
                                            </div>
                                            <div>
                                                <p className="text-2xl font-bold text-white">{stat.value.toLocaleString()}</p>
                                                <p className="text-[11px] text-neutral-400">{stat.label}</p>
                                            </div>
                                        </div>
                                    </div>
                                )
                            })}
                        </div>

                        {/* Search, Filters & Sort */}
                        <div className="flex flex-wrap items-center gap-3">
                            {/* Search */}
                            <div className="relative flex-1 min-w-[240px] max-w-md">
                                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
                                <input
                                    type="text"
                                    value={userSearch}
                                    onChange={(e) => setUserSearch(e.target.value)}
                                    placeholder="Search by email, name, or ID..."
                                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white/[0.04] backdrop-blur-xl border border-white/[0.08] text-sm text-neutral-200 focus:outline-none focus:border-violet-500/40 focus:bg-white/[0.06] placeholder:text-neutral-600 transition-all"
                                />
                                {userSearch && (
                                    <button onClick={() => setUserSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 p-0.5 hover:bg-white/[0.06] rounded">
                                        <X className="w-3.5 h-3.5 text-neutral-500" />
                                    </button>
                                )}
                            </div>

                            {/* Plan Filter Pills */}
                            <div className="flex items-center gap-1.5 rounded-xl bg-white/[0.03] backdrop-blur-xl border border-white/[0.06] p-1">
                                {[
                                    { key: 'all', label: 'All' },
                                    { key: 'free', label: 'Free' },
                                    { key: 'pro', label: 'Pro' },
                                    { key: 'creator', label: 'Creator' },
                                    { key: 'admin', label: 'Admin' },
                                ].map(f => (
                                    <button
                                        key={f.key}
                                        onClick={() => setUserPlanFilter(f.key)}
                                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${userPlanFilter === f.key ? 'bg-white/[0.12] text-white shadow-sm' : 'text-neutral-500 hover:text-neutral-300'}`}
                                    >
                                        {f.label}
                                    </button>
                                ))}
                            </div>

                            {/* Sort */}
                            <select
                                value={userSortBy}
                                onChange={(e) => setUserSortBy(e.target.value as any)}
                                className="px-3 py-2.5 rounded-xl bg-white/[0.04] backdrop-blur-xl border border-white/[0.08] text-xs text-neutral-300 focus:outline-none focus:border-violet-500/40 transition-all cursor-pointer"
                            >
                                <option value="recent">Newest First</option>
                                <option value="credits">Most Credits</option>
                                <option value="generations">Most Generations</option>
                                <option value="active">Recently Active</option>
                            </select>

                            <span className="text-xs text-neutral-600 ml-auto">{filteredUsers.length} user{filteredUsers.length !== 1 ? 's' : ''}</span>
                        </div>

                        {/* User Table */}
                        <div className="rounded-2xl bg-white/[0.02] backdrop-blur-2xl border border-white/[0.06] overflow-hidden shadow-2xl shadow-black/20">
                            <div className="overflow-x-auto">
                                <table className="w-full">
                                    <thead>
                                        <tr className="border-b border-white/[0.06]">
                                            <th className="px-5 py-3.5 text-left text-[10px] font-semibold text-neutral-500 uppercase tracking-wider">User</th>
                                            <th className="px-5 py-3.5 text-left text-[10px] font-semibold text-neutral-500 uppercase tracking-wider">Status</th>
                                            <th className="px-5 py-3.5 text-left text-[10px] font-semibold text-neutral-500 uppercase tracking-wider">Credits</th>
                                            <th className="px-5 py-3.5 text-left text-[10px] font-semibold text-neutral-500 uppercase tracking-wider">Activity</th>
                                            <th className="px-5 py-3.5 text-left text-[10px] font-semibold text-neutral-500 uppercase tracking-wider">Joined</th>
                                            <th className="px-5 py-3.5 text-right text-[10px] font-semibold text-neutral-500 uppercase tracking-wider">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredUsers.map((user: any) => {
                                            const isExpanded = expandedUserId === user.id
                                            const planColors: Record<string, string> = {
                                                free: 'bg-neutral-500/10 text-neutral-400 border-neutral-500/20',
                                                pro: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
                                                creator: 'bg-pink-500/10 text-pink-400 border-pink-500/20',
                                            }
                                            const planStyle = planColors[user.subscriptionStatus] || planColors.free
                                            const isActive = user.lastActiveDate === new Date().toISOString().split('T')[0]

                                            return (
                                                <tr key={user.id} className="group border-b border-white/[0.03] hover:bg-white/[0.02] transition-colors">
                                                    {/* User Info */}
                                                    <td className="px-5 py-4">
                                                        <div className="flex items-center gap-3">
                                                            <div className="relative">
                                                                {user.avatarUrl ? (
                                                                    <img src={user.avatarUrl} alt="" className="w-9 h-9 rounded-full object-cover border border-white/[0.08]" />
                                                                ) : (
                                                                    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-violet-500/20 to-pink-500/20 border border-white/[0.08] flex items-center justify-center">
                                                                        <span className="text-xs font-bold text-white/60">{(user.displayName || user.email)[0]?.toUpperCase()}</span>
                                                                    </div>
                                                                )}
                                                                {isActive && (
                                                                    <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-emerald-500 rounded-full border-2 border-neutral-950" />
                                                                )}
                                                                {user.role === 'admin' && (
                                                                    <div className="absolute -top-1 -right-1 w-4 h-4 bg-violet-500 rounded-full border-2 border-neutral-950 flex items-center justify-center">
                                                                        <Shield className="w-2 h-2 text-white" />
                                                                    </div>
                                                                )}
                                                            </div>
                                                            <div className="min-w-0">
                                                                <div className="flex items-center gap-1.5">
                                                                    <span className="text-[13px] font-medium text-white truncate max-w-[180px]">{user.displayName || user.email.split('@')[0]}</span>
                                                                </div>
                                                                <span className="text-[11px] text-neutral-500 truncate block max-w-[200px]">{user.email}</span>
                                                            </div>
                                                        </div>
                                                    </td>

                                                    {/* Status Badges */}
                                                    <td className="px-5 py-4">
                                                        <div className="flex flex-col gap-1.5">
                                                            <span className={`inline-flex items-center w-fit px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide border ${planStyle}`}>
                                                                {user.subscriptionStatus === 'pro' && <Crown className="w-2.5 h-2.5 mr-1" />}
                                                                {user.subscriptionStatus}
                                                            </span>
                                                            <span className={`inline-flex items-center w-fit px-2 py-0.5 rounded-md text-[10px] font-medium border ${user.role === 'admin' ? 'bg-violet-500/10 text-violet-400 border-violet-500/20' : 'bg-white/[0.03] text-neutral-500 border-white/[0.06]'}`}>
                                                                {user.role}
                                                            </span>
                                                        </div>
                                                    </td>

                                                    {/* Credits */}
                                                    <td className="px-5 py-4">
                                                        <div className="flex items-center gap-2">
                                                            <div className="flex flex-col">
                                                                <span className="text-sm font-semibold text-white tabular-nums">{user.credits.toLocaleString()}</span>
                                                                <div className="w-16 h-1 rounded-full bg-white/[0.06] mt-1">
                                                                    <div className={`h-full rounded-full transition-all ${user.credits > 100 ? 'bg-emerald-500/60' : user.credits > 20 ? 'bg-amber-500/60' : 'bg-red-500/60'}`} style={{ width: `${Math.min(100, (user.credits / 500) * 100)}%` }} />
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </td>

                                                    {/* Activity */}
                                                    <td className="px-5 py-4">
                                                        <div className="space-y-1">
                                                            <div className="flex items-center gap-1.5">
                                                                <ImageIcon className="w-3 h-3 text-pink-400/60" />
                                                                <span className="text-xs text-neutral-300 tabular-nums">{user._count.generations}</span>
                                                                <span className="text-[10px] text-neutral-600">gens</span>
                                                            </div>
                                                            <div className="flex items-center gap-1.5">
                                                                <Zap className="w-3 h-3 text-amber-400/60" />
                                                                <span className="text-xs text-neutral-300 tabular-nums">{user.currentStreak || 0}</span>
                                                                <span className="text-[10px] text-neutral-600">streak</span>
                                                            </div>
                                                            {user.lastActiveDate && (
                                                                <div className="flex items-center gap-1">
                                                                    <span className="text-[10px] text-neutral-600">Last: {(() => {
                                                                        const d = new Date(user.lastActiveDate + 'T00:00:00')
                                                                        const now = new Date()
                                                                        const diff = Math.floor((now.getTime() - d.getTime()) / 86400000)
                                                                        if (diff === 0) return 'today'
                                                                        if (diff === 1) return 'yesterday'
                                                                        if (diff < 7) return `${diff}d ago`
                                                                        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
                                                                    })()}</span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </td>

                                                    {/* Joined */}
                                                    <td className="px-5 py-4">
                                                        <div className="flex flex-col">
                                                            <span className="text-xs text-neutral-400">{new Date(user.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                                                            <span className="text-[10px] text-neutral-600">{(() => {
                                                                const days = Math.floor((Date.now() - new Date(user.createdAt).getTime()) / 86400000)
                                                                if (days === 0) return 'today'
                                                                if (days === 1) return '1 day ago'
                                                                if (days < 30) return `${days} days ago`
                                                                if (days < 365) return `${Math.floor(days / 30)} months ago`
                                                                return `${Math.floor(days / 365)}y ${Math.floor((days % 365) / 30)}m ago`
                                                            })()}</span>
                                                        </div>
                                                    </td>

                                                    {/* Actions */}
                                                    <td className="px-5 py-4">
                                                        <div className="flex items-center justify-end gap-1.5">
                                                            <button
                                                                onClick={() => setExpandedUserId(isExpanded ? null : user.id)}
                                                                className={`p-1.5 rounded-lg transition-all ${isExpanded ? 'bg-violet-500/15 text-violet-400 border border-violet-500/20' : 'text-neutral-500 hover:text-neutral-300 hover:bg-white/[0.06]'}`}
                                                                title="Edit user details"
                                                            >
                                                                <Edit className="w-3.5 h-3.5" />
                                                            </button>
                                                            <button
                                                                onClick={() => handleMakeAffiliate(user.id)}
                                                                disabled={affiliateLoading === user.id}
                                                                className="p-1.5 rounded-lg text-purple-400/60 hover:text-purple-400 hover:bg-purple-500/10 transition-all disabled:opacity-50"
                                                                title="Make affiliate"
                                                            >
                                                                {affiliateLoading === user.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Gift className="w-3.5 h-3.5" />}
                                                            </button>
                                                        </div>
                                                        {affiliateMsg?.userId === user.id && (
                                                            <p className={`text-[10px] mt-1 text-right ${affiliateMsg.ok ? 'text-green-400' : 'text-red-400'}`}>
                                                                {affiliateMsg.msg}
                                                            </p>
                                                        )}
                                                    </td>
                                                </tr>
                                            )
                                        })}
                                    </tbody>
                                </table>
                                {filteredUsers.length === 0 && (
                                    <div className="flex flex-col items-center justify-center py-16">
                                        <div className="w-14 h-14 rounded-2xl bg-white/[0.03] border border-white/[0.06] flex items-center justify-center mb-3">
                                            <Users className="w-6 h-6 text-neutral-700" />
                                        </div>
                                        <p className="text-neutral-500 text-sm">No users match your filters</p>
                                        {userSearch && <p className="text-neutral-600 text-xs mt-1">Try a different search term</p>}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Expanded User Detail Panel */}
                        {expandedUserId && (() => {
                            const user = users.find((u: any) => u.id === expandedUserId)
                            if (!user) return null
                            return (
                                <div className="rounded-2xl bg-white/[0.03] backdrop-blur-2xl border border-white/[0.08] p-6 shadow-2xl shadow-black/20 space-y-5">
                                    {/* Header */}
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-3">
                                            {user.avatarUrl ? (
                                                <img src={user.avatarUrl} alt="" className="w-12 h-12 rounded-xl object-cover border border-white/[0.1]" />
                                            ) : (
                                                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-violet-500/20 to-pink-500/20 border border-white/[0.1] flex items-center justify-center">
                                                    <span className="text-lg font-bold text-white/60">{(user.displayName || user.email)[0]?.toUpperCase()}</span>
                                                </div>
                                            )}
                                            <div>
                                                <h3 className="text-base font-semibold text-white">{user.displayName || user.email.split('@')[0]}</h3>
                                                <p className="text-xs text-neutral-500">{user.email}</p>
                                                <p className="text-[10px] text-neutral-600 font-mono mt-0.5">ID: {user.id}</p>
                                            </div>
                                        </div>
                                        <button onClick={() => setExpandedUserId(null)} className="p-2 rounded-xl hover:bg-white/[0.06] transition-colors">
                                            <X className="w-4 h-4 text-neutral-500" />
                                        </button>
                                    </div>

                                    {/* Edit Controls */}
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                        {/* Role */}
                                        <div className="space-y-2">
                                            <label className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider">Role</label>
                                            <select
                                                value={user.role}
                                                onChange={(e) => handleUpdateUserRole(user.id, e.target.value)}
                                                className="w-full px-3 py-2.5 rounded-xl bg-white/[0.04] backdrop-blur-xl border border-white/[0.08] text-sm text-neutral-200 focus:outline-none focus:border-violet-500/40 transition-all cursor-pointer"
                                            >
                                                <option value="user">User</option>
                                                <option value="admin">Admin</option>
                                            </select>
                                        </div>

                                        {/* Plan */}
                                        <div className="space-y-2">
                                            <label className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider">Subscription Plan</label>
                                            <select
                                                value={user.subscriptionStatus}
                                                onChange={(e) => handleUpdateUserPlan(user.id, e.target.value)}
                                                className="w-full px-3 py-2.5 rounded-xl bg-white/[0.04] backdrop-blur-xl border border-white/[0.08] text-sm text-neutral-200 focus:outline-none focus:border-violet-500/40 transition-all cursor-pointer"
                                            >
                                                <option value="free">Free</option>
                                                <option value="pro">Pro</option>
                                                <option value="creator">Creator</option>
                                            </select>
                                        </div>

                                        {/* Credits */}
                                        <div className="space-y-2">
                                            <label className="text-[10px] font-semibold text-neutral-500 uppercase tracking-wider">Credits</label>
                                            <div className="flex items-center gap-2">
                                                <input
                                                    type="number"
                                                    defaultValue={user.credits}
                                                    onBlur={(e) => {
                                                        const v = parseInt(e.target.value) || 0
                                                        if (v !== user.credits) handleUpdateUserCredits(user.id, v)
                                                    }}
                                                    className="w-full px-3 py-2.5 rounded-xl bg-white/[0.04] backdrop-blur-xl border border-white/[0.08] text-sm text-neutral-200 focus:outline-none focus:border-violet-500/40 transition-all tabular-nums"
                                                />
                                                <CreditCard className="w-4 h-4 text-neutral-600 flex-shrink-0" />
                                            </div>
                                        </div>
                                    </div>

                                    {/* Detail Stats */}
                                    <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                                        {[
                                            { label: 'Generations', value: user._count.generations, icon: ImageIcon, color: 'text-pink-400' },
                                            { label: 'Likes Given', value: user._count.likes, icon: Eye, color: 'text-red-400' },
                                            { label: 'Projects', value: user._count.projects, icon: Layers, color: 'text-blue-400' },
                                            { label: 'Day Streak', value: user.currentStreak || 0, icon: Zap, color: 'text-amber-400' },
                                            { label: 'Days Active', value: user.totalDaysActive || 0, icon: Activity, color: 'text-emerald-400' },
                                        ].map(s => {
                                            const SIcon = s.icon
                                            return (
                                                <div key={s.label} className="rounded-xl bg-white/[0.02] border border-white/[0.05] p-3 flex items-center gap-2.5">
                                                    <SIcon className={`w-4 h-4 ${s.color} opacity-60`} />
                                                    <div>
                                                        <p className="text-sm font-semibold text-white tabular-nums">{s.value.toLocaleString()}</p>
                                                        <p className="text-[10px] text-neutral-600">{s.label}</p>
                                                    </div>
                                                </div>
                                            )
                                        })}
                                    </div>

                                    {/* Extra Info Row */}
                                    <div className="flex flex-wrap gap-4 text-[11px] text-neutral-500 pt-1 border-t border-white/[0.04]">
                                        <span>Provider: <span className="text-neutral-400 font-medium">{user.paymentProvider}</span></span>
                                        <span>Privacy: <span className="text-neutral-400 font-medium">{user.defaultPrivate ? 'Private' : 'Public'}</span></span>
                                        <span>Updated: <span className="text-neutral-400 font-medium">{new Date(user.updatedAt).toLocaleDateString()}</span></span>
                                        {user.lastActiveDate && <span>Last Active: <span className="text-neutral-400 font-medium">{user.lastActiveDate}</span></span>}
                                    </div>
                                </div>
                            )
                        })()}
                    </div>
                    )
                })()}

                {activeTab === 'carousel' && (
                    <div className="p-8 max-w-6xl mx-auto">
                        <CarouselManager />
                    </div>
                )}

                {activeTab === 'workflows' && (
                    <div className="p-8 max-w-6xl mx-auto">
                        <WorkflowManager />
                    </div>
                )}

                {activeTab === 'pricing' && (
                    <div className="p-8 max-w-6xl mx-auto">
                        <PricingManager
                            nodeCosts={nodeCosts}
                            modelCosts={modelCosts}
                            creditValue={creditValue}
                            onUpdateNodeCost={handleUpdateNodeCost}
                            onUpdateModelCost={handleUpdateModelCost}
                            onUpdateCreditValue={handleUpdateCreditValue}
                        />
                    </div>
                )}

                {activeTab === 'elevenlabs' && (
                    <div className="p-8 max-w-4xl mx-auto">
                        <ElevenLabsManager />
                    </div>
                )}

                {/* Analytics Tab */}
                {activeTab === 'analytics' && (
                    <div className="p-8 max-w-7xl mx-auto space-y-6">
                        {/* Period Selector & Refresh */}
                        <div className="flex items-center justify-between">
                            <div className="flex gap-2">
                                {[7, 14, 30, 90].map((days) => (
                                    <button
                                        key={days}
                                        onClick={() => {
                                            setAnalyticsDays(days)
                                            loadAnalytics(days)
                                        }}
                                        className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                                            analyticsDays === days
                                                ? 'bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow-lg'
                                                : 'bg-neutral-800 text-neutral-400 hover:bg-neutral-700 hover:text-white'
                                        }`}
                                    >
                                        {days}d
                                    </button>
                                ))}
                            </div>
                            <button
                                onClick={() => loadAnalytics(analyticsDays)}
                                disabled={loadingAnalytics}
                                className="flex items-center gap-2 px-4 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm"
                            >
                                <RefreshCw size={16} className={loadingAnalytics ? 'animate-spin' : ''} />
                                Refresh
                            </button>
                        </div>

                        {loadingAnalytics ? (
                            <div className="flex items-center justify-center py-24">
                                <div className="flex flex-col items-center gap-4">
                                    <Loader2 className="w-10 h-10 text-purple-400 animate-spin" />
                                    <span className="text-neutral-400">Loading analytics...</span>
                                </div>
                            </div>
                        ) : analytics ? (
                            <>
                                {/* === QUICK NAV === */}
                                <div className="sticky top-16 z-10 -mx-8 px-8 py-2 bg-[rgba(5,5,8,0.85)] backdrop-blur-xl border-b border-white/[0.04]">
                                    <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
                                        {[
                                            { id: 'kpi', label: 'KPIs' },
                                            { id: 'activity', label: 'Activity' },
                                            { id: 'revenue', label: 'Revenue' },
                                            { id: 'revenue-kpis', label: 'Revenue KPIs' },
                                            { id: 'distributions', label: 'Distributions' },
                                            { id: 'users', label: 'Users' },
                                            { id: 'retention', label: 'Retention' },
                                            { id: 'generation-stats', label: 'Generation' },
                                            { id: 'costs', label: 'Costs' },
                                            { id: 'charts', label: 'Charts' },
                                            { id: 'errors', label: 'Errors' },
                                            { id: 'funnel', label: 'Funnel' },
                                            { id: 'health', label: 'Health' },
                                        ].map(nav => (
                                            <button
                                                key={nav.id}
                                                onClick={() => document.getElementById(`analytics-${nav.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                                                className="px-3 py-1.5 rounded-lg text-[11px] font-medium text-neutral-500 hover:text-white hover:bg-white/[0.06] transition-colors whitespace-nowrap flex-shrink-0"
                                            >
                                                {nav.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {/* === TOP KPI ROW (Animated) === */}
                                <div id="analytics-kpi"></div>
                                <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
                                    <AnimatedKPICard icon={<Users className="w-5 h-5 text-blue-400" />} label="Total Users" value={analytics.users?.total || 0} subtext={`+${analytics.users?.newWeek || 0} this week`} trend="up" />
                                    <AnimatedKPICard icon={<MessageSquare className="w-5 h-5 text-purple-400" />} label="Generations" value={analytics.generations?.total || 0} subtext={`${analytics.generations?.today || 0} today`} trend="up" />
                                    <AnimatedKPICard icon={<Image className="w-5 h-5 text-pink-400" />} label="Images" value={analytics.generations?.imagesTotal || 0} subtext={`${analytics.generations?.imagesToday || 0} today`} trend="up" />
                                    <AnimatedKPICard icon={<DollarSign className="w-5 h-5 text-emerald-400" />} label="Revenue" value={`$${Number(analytics.revenue?.totalPeriod || 0).toFixed(0)}`} subtext={`MRR $${Number(analytics.revenue?.mrr || 0).toFixed(0)}`} trend="up" />
                                    <AnimatedKPICard icon={<Coins className="w-5 h-5 text-yellow-400" />} label="Credits Used" value={`${Number(analytics.credits?.usedPeriod || 0).toFixed(1)}`} subtext={`${analytics.credits?.totalInSystem || 0} in system`} trend="neutral" />
                                    <AnimatedKPICard icon={<Activity className="w-5 h-5 text-cyan-400" />} label="Success Rate" value={`${analytics.generations?.successRate || 100}%`} subtext={`${analytics.errors?.total || 0} failures`} trend={(analytics.generations?.successRate ?? 100) >= 95 ? 'up' : 'down'} />
                                </div>

                                <div id="analytics-activity"></div>
                                {/* === LIVE ACTIVITY PREVIEW === */}
                                {recentActivity.length > 0 && (
                                    <div className="bg-white/[0.02] backdrop-blur-xl p-5 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                        <div className="flex items-center justify-between mb-3">
                                            <div className="flex items-center gap-2">
                                                <div className="relative">
                                                    <Shield className="w-4 h-4 text-amber-400" />
                                                    <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                                                </div>
                                                <span className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Live Activity</span>
                                            </div>
                                            <button onClick={() => setActiveTab('auditLog' as any)} className="text-[10px] text-violet-400 hover:text-violet-300 uppercase tracking-wider font-semibold flex items-center gap-1 transition-colors">
                                                View All <ChevronRight size={12} />
                                            </button>
                                        </div>
                                        <div className="space-y-1 max-h-52 overflow-y-auto scrollbar-none">
                                            {recentActivity.map((log: any, i: number) => {
                                                const isSystem = log.adminEmail === 'system';
                                                const email = isSystem ? (log.metadata?.userEmail || log.newValue?.email || 'system') : log.adminEmail;
                                                const actionLabels: Record<string, { label: string; color: string }> = {
                                                    'user.signup': { label: 'Signed up', color: 'text-emerald-400' },
                                                    'generation.created': { label: 'Generated', color: 'text-pink-400' },
                                                    'video.generated': { label: 'Video', color: 'text-violet-400' },
                                                    'generation.liked': { label: 'Liked', color: 'text-red-400' },
                                                    'generation.deleted': { label: 'Deleted', color: 'text-neutral-500' },
                                                    'payment.subscription': { label: 'Subscribed', color: 'text-emerald-400' },
                                                    'payment.renewal': { label: 'Renewed', color: 'text-green-400' },
                                                    'payment.credit_pack': { label: 'Bought credits', color: 'text-yellow-400' },
                                                    'payment.stripe': { label: 'Payment', color: 'text-emerald-400' },
                                                    'user.credits.update': { label: 'Credits set', color: 'text-amber-400' },
                                                    'user.role.update': { label: 'Role changed', color: 'text-violet-400' },
                                                    'config.update': { label: 'Config updated', color: 'text-cyan-400' },
                                                    'model.delete': { label: 'Model deleted', color: 'text-red-400' },
                                                    'workflow.executed': { label: 'Ran workflow', color: 'text-blue-400' },
                                                    'project.created': { label: 'New project', color: 'text-cyan-400' },
                                                    'referral.activated': { label: 'Referral activated', color: 'text-emerald-400' },
                                                };
                                                const cfg = actionLabels[log.action] || { label: log.action, color: 'text-neutral-400' };
                                                const timeAgo = (() => {
                                                    const s = Math.floor((Date.now() - new Date(log.createdAt).getTime()) / 1000);
                                                    if (s < 60) return 'now';
                                                    if (s < 3600) return `${Math.floor(s / 60)}m`;
                                                    if (s < 86400) return `${Math.floor(s / 3600)}h`;
                                                    return `${Math.floor(s / 86400)}d`;
                                                })();
                                                return (
                                                    <div key={log.id} className="flex items-center gap-3 py-1.5 px-2 rounded-lg hover:bg-white/[0.02] transition-colors group">
                                                        <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${cfg.color.replace('text-', 'bg-')}`} />
                                                        <span className="text-xs text-neutral-500 truncate flex-1 min-w-0">
                                                            <span className="text-neutral-300 font-medium">{email?.split('@')[0]}</span>
                                                            {' '}
                                                            <span className={cfg.color}>{cfg.label}</span>
                                                            {log.newValue?.model && <span className="text-neutral-600"> · {String(log.newValue.model).split('/').pop()}</span>}
                                                            {log.newValue?.plan && <span className="text-neutral-600"> · {log.newValue.plan}</span>}
                                                            {log.newValue?.credits && <span className="text-neutral-600"> · {log.newValue.credits} cr</span>}
                                                        </span>
                                                        <span className="text-[9px] text-neutral-700 font-mono flex-shrink-0 w-6 text-right">{timeAgo}</span>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                <div id="analytics-revenue"></div>
                                {/* === REVENUE & FINANCIAL SECTION === */}
                                <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                    <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                                        <DollarSign className="w-5 h-5 text-emerald-400" />
                                        Revenue & Financial Metrics ({analyticsDays}d)
                                    </h3>
                                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-6">
                                        <div className="bg-neutral-800/50 p-4 rounded-xl text-center">
                                            <div className="text-2xl font-bold text-emerald-400">${Number(analytics.revenue?.mrr || 0).toFixed(0)}</div>
                                            <div className="text-xs text-neutral-500 mt-1">MRR</div>
                                        </div>
                                        <div className="bg-neutral-800/50 p-4 rounded-xl text-center">
                                            <div className="text-2xl font-bold text-blue-400">${Number(analytics.revenue?.arr || 0).toLocaleString()}</div>
                                            <div className="text-xs text-neutral-500 mt-1">ARR</div>
                                        </div>
                                        <div className="bg-neutral-800/50 p-4 rounded-xl text-center">
                                            <div className="text-2xl font-bold text-cyan-400">${Number(analytics.revenue?.totalPeriod || 0).toFixed(0)}</div>
                                            <div className="text-xs text-neutral-500 mt-1">Revenue ({analyticsDays}d)</div>
                                        </div>
                                        <div className="bg-neutral-800/50 p-4 rounded-xl text-center">
                                            <div className="text-2xl font-bold text-violet-400">{analytics.revenue?.paidUsers || 0}</div>
                                            <div className="text-xs text-neutral-500 mt-1">Paid Users</div>
                                        </div>
                                        <div className="bg-neutral-800/50 p-4 rounded-xl text-center">
                                            <div className="text-2xl font-bold text-green-400">{analytics.revenue?.newSubscriptions || 0}</div>
                                            <div className="text-xs text-neutral-500 mt-1">New Subs</div>
                                        </div>
                                        <div className="bg-neutral-800/50 p-4 rounded-xl text-center">
                                            <div className="text-2xl font-bold text-orange-400">{analytics.revenue?.totalPayments || 0}</div>
                                            <div className="text-xs text-neutral-500 mt-1">Payments</div>
                                        </div>
                                    </div>
                                    {analytics.revenue?.estimated && (
                                        <div className="mb-4 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-300/80">
                                            Revenue includes estimates for subscribers without payment records. As more payments flow through Whop, estimates will be replaced by actuals.
                                        </div>
                                    )}

                                    {/* Revenue by Plan */}
                                    {analytics.revenue?.byPlan?.length > 0 && (
                                        <div>
                                            <h4 className="text-sm font-medium text-neutral-400 mb-3">Revenue by Plan</h4>
                                            <div className="space-y-2">
                                                {analytics.revenue.byPlan.map((p: any) => {
                                                    const maxRev = Math.max(...analytics.revenue.byPlan.map((x: any) => x.revenue || 1))
                                                    const percent = Math.round((p.revenue / maxRev) * 100)
                                                    return (
                                                        <div key={p.plan}>
                                                            <div className="flex justify-between text-sm mb-1">
                                                                <span className="text-neutral-300 capitalize">{p.plan}</span>
                                                                <span className="text-emerald-400">${p.revenue.toFixed(2)} ({p.count} payments)</span>
                                                            </div>
                                                            <div className="h-2 bg-neutral-800 rounded-full overflow-hidden">
                                                                <div className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full" style={{ width: `${percent}%` }} />
                                                            </div>
                                                        </div>
                                                    )
                                                })}
                                            </div>
                                        </div>
                                    )}

                                    {/* Daily Revenue Chart (Animated Recharts) */}
                                    {analytics.revenue?.daily?.length > 0 && (
                                        <div className="mt-6">
                                            <h4 className="text-sm font-medium text-neutral-400 mb-3">Daily Revenue</h4>
                                            <AnimatedAreaChart
                                                data={analytics.revenue.daily}
                                                areas={[
                                                    { key: 'grossRevenue', color: '#10b981', name: 'Gross Revenue' },
                                                    { key: 'netRevenue', color: '#06b6d4', name: 'Net Revenue' },
                                                ]}
                                                height={160}
                                            />
                                        </div>
                                    )}
                                </div>

                                <div id="analytics-revenue-kpis"></div>
                                {/* === REVENUE KPIs (from /api/admin/revenue) === */}
                                {revenueData && (
                                    <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                        <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                                            <TrendingUp className="w-5 h-5 text-emerald-400" />
                                            Revenue KPIs
                                        </h3>
                                        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3 mb-6">
                                            {[
                                                { label: 'ARPU', value: `$${Number(revenueData.arpu || 0).toFixed(2)}`, color: 'text-emerald-400' },
                                                { label: 'LTV', value: `$${Number(revenueData.ltv || 0).toFixed(0)}`, color: 'text-cyan-400' },
                                                { label: 'Lifetime Rev', value: `$${Number(revenueData.lifetimeRevenue || 0).toLocaleString()}`, color: 'text-violet-400' },
                                                { label: 'Conversion', value: `${Number(revenueData.overallConversionRate || 0).toFixed(1)}%`, color: 'text-pink-400' },
                                                { label: 'Retention', value: `${Number(revenueData.retentionRate || 0).toFixed(0)}%`, color: 'text-blue-400' },
                                                { label: 'Churn Rate', value: `${Number(revenueData.churnRate || 0).toFixed(1)}%`, color: 'text-orange-400' },
                                            ].map((m, i) => (
                                                <div key={i} className="bg-white/[0.03] p-3 rounded-xl border border-white/[0.04] text-center">
                                                    <div className={`text-xl font-bold ${m.color}`}>{m.value}</div>
                                                    <div className="text-[9px] text-neutral-500 mt-1 uppercase tracking-wider">{m.label}</div>
                                                </div>
                                            ))}
                                        </div>

                                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                            {/* Top Customers */}
                                            {revenueData.topCustomers?.length > 0 && (
                                                <div>
                                                    <h4 className="text-sm font-medium text-neutral-400 mb-3">Top Customers</h4>
                                                    <div className="space-y-2">
                                                        {revenueData.topCustomers.slice(0, 5).map((c: any, i: number) => (
                                                            <div key={i} className="flex items-center justify-between bg-white/[0.02] p-3 rounded-xl border border-white/[0.04]">
                                                                <div className="flex items-center gap-2">
                                                                    <span className={`w-5 h-5 flex items-center justify-center rounded text-[10px] font-bold ${i === 0 ? 'bg-amber-500/20 text-amber-400' : i === 1 ? 'bg-neutral-400/20 text-neutral-300' : 'bg-neutral-800 text-neutral-500'}`}>{i + 1}</span>
                                                                    <div>
                                                                        <span className="text-xs text-white font-medium">{c.name || c.email?.split('@')[0] || 'Unknown'}</span>
                                                                        <span className="text-[10px] text-neutral-600 ml-2">{c.plan}</span>
                                                                    </div>
                                                                </div>
                                                                <span className="text-xs font-bold text-emerald-400">${Number(c.totalSpent || 0).toFixed(0)}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}

                                            {/* Recent Payments */}
                                            {revenueData.recentPayments?.length > 0 && (
                                                <div>
                                                    <h4 className="text-sm font-medium text-neutral-400 mb-3">Recent Payments</h4>
                                                    <div className="space-y-2 max-h-52 overflow-y-auto">
                                                        {revenueData.recentPayments.map((p: any, i: number) => (
                                                            <div key={i} className="flex items-center justify-between bg-white/[0.02] p-2.5 rounded-xl border border-white/[0.04]">
                                                                <div className="flex items-center gap-2">
                                                                    <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
                                                                    <div>
                                                                        <span className="text-xs text-white font-medium">${Number(p.amount || 0).toFixed(2)}</span>
                                                                        <span className="text-[10px] text-neutral-500 ml-2">{p.plan}</span>
                                                                    </div>
                                                                </div>
                                                                <div className="flex items-center gap-2">
                                                                    {p.isFirst && <span className="px-1.5 py-0.5 rounded text-[8px] font-bold uppercase bg-emerald-500/15 text-emerald-400 border border-emerald-500/20">New</span>}
                                                                    <span className="text-[10px] text-neutral-600">{p.date ? new Date(p.date).toLocaleDateString() : ''}</span>
                                                                </div>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        {/* Plan Distribution Pie Chart */}
                                        {revenueData.planDistribution?.length > 0 && (
                                            <div className="mt-5">
                                                <h4 className="text-sm font-medium text-neutral-400 mb-3">Plan Distribution</h4>
                                                <AnimatedPieChart
                                                    data={revenueData.planDistribution.map((p: any) => ({ name: p.plan || 'Free', value: p.count || 0 }))}
                                                    height={200}
                                                />
                                            </div>
                                        )}
                                    </div>
                                )}

                                <div id="analytics-distributions"></div>
                                {/* === CREDIT DISTRIBUTION + GENERATION TYPES (PIE CHARTS) === */}
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                    {/* Credit Balance Distribution */}
                                    {analytics.users?.creditDistribution?.length > 0 && (
                                        <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                            <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
                                                <Coins className="w-4 h-4 text-yellow-400" />
                                                Credit Balance Distribution
                                            </h3>
                                            <AnimatedPieChart
                                                data={analytics.users.creditDistribution.map((d: any) => ({ name: `${d.bucket} cr`, value: d.count }))}
                                                height={180}
                                            />
                                        </div>
                                    )}

                                    {/* Generation Type Breakdown */}
                                    {analytics.generations?.byType?.length > 0 && (
                                        <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                            <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
                                                <ImageIcon className="w-4 h-4 text-pink-400" />
                                                Generation Types
                                            </h3>
                                            <AnimatedPieChart
                                                data={analytics.generations.byType.map((t: any) => ({ name: t.type || 'unknown', value: t.count }))}
                                                height={180}
                                            />
                                        </div>
                                    )}
                                </div>

                                <div id="analytics-users"></div>
                                {/* === USER ACTIVITY & RETENTION === */}
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                    {/* Active Users */}
                                    <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                        <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                                            <Users className="w-5 h-5 text-blue-400" />
                                            User Activity
                                        </h3>
                                        <div className="grid grid-cols-3 gap-4">
                                            <div className="bg-neutral-800/50 p-4 rounded-xl text-center">
                                                <div className="text-2xl font-bold text-white">{analytics.users?.activeToday || 0}</div>
                                                <div className="text-xs text-neutral-500 mt-1">Active Today</div>
                                            </div>
                                            <div className="bg-neutral-800/50 p-4 rounded-xl text-center">
                                                <div className="text-2xl font-bold text-white">{analytics.users?.activeWeek || 0}</div>
                                                <div className="text-xs text-neutral-500 mt-1">This Week</div>
                                            </div>
                                            <div className="bg-neutral-800/50 p-4 rounded-xl text-center">
                                                <div className="text-2xl font-bold text-white">{analytics.users?.activeMonth || 0}</div>
                                                <div className="text-xs text-neutral-500 mt-1">This Month</div>
                                            </div>
                                        </div>
                                        <div className="mt-4 pt-4 border-t border-neutral-800 space-y-2">
                                            <div className="flex justify-between text-sm">
                                                <span className="text-neutral-400">New signups (week)</span>
                                                <span className="text-emerald-400 font-medium">+{analytics.users?.newWeek || 0}</span>
                                            </div>
                                            <div className="flex justify-between text-sm">
                                                <span className="text-neutral-400">Blocked users</span>
                                                <span className="text-red-400 font-medium">{analytics.users?.blocked || 0}</span>
                                            </div>
                                            {analytics.users?.total > 0 && (
                                                <div className="flex justify-between text-sm">
                                                    <span className="text-neutral-400">DAU/MAU ratio</span>
                                                    <span className="text-cyan-400 font-medium">
                                                        {analytics.users?.activeMonth > 0
                                                            ? Math.round((analytics.users.activeToday / analytics.users.activeMonth) * 100)
                                                            : 0}%
                                                    </span>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Users by Plan */}
                                    <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                        <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                                            <Crown className="w-5 h-5 text-yellow-400" />
                                            Users by Plan
                                        </h3>
                                        <div className="space-y-3">
                                            {analytics.users?.byPlan?.map((p: any) => {
                                                const total = analytics.users?.total || 1
                                                const percent = Math.round((p.count / total) * 100)
                                                return (
                                                    <div key={p.plan}>
                                                        <div className="flex justify-between text-sm mb-1">
                                                            <span className="text-neutral-300 capitalize">{p.plan || 'Free'}</span>
                                                            <span className="text-neutral-400">{p.count} ({percent}%)</span>
                                                        </div>
                                                        <div className="h-2 bg-neutral-800 rounded-full overflow-hidden">
                                                            <div
                                                                className="h-full bg-gradient-to-r from-purple-500 to-pink-500 rounded-full"
                                                                style={{ width: `${percent}%` }}
                                                            />
                                                        </div>
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    </div>
                                </div>

                                <div id="analytics-retention"></div>
                                {/* === RETENTION COHORT TABLE === */}
                                {analytics.retention?.length > 0 && (
                                    <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                        <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                                            <UserCheck className="w-5 h-5 text-blue-400" />
                                            User Retention Cohorts
                                        </h3>
                                        <div className="overflow-x-auto">
                                            <table className="w-full text-sm">
                                                <thead>
                                                    <tr className="text-neutral-500 border-b border-neutral-800">
                                                        <th className="text-left py-2 pr-4">Cohort</th>
                                                        <th className="text-center py-2 px-3">Users</th>
                                                        <th className="text-center py-2 px-3">Week 1</th>
                                                        <th className="text-center py-2 px-3">Week 2</th>
                                                        <th className="text-center py-2 px-3">Week 3</th>
                                                        <th className="text-center py-2 px-3">Week 4</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {analytics.retention.map((c: any) => {
                                                        const pct = (val: number) => c.totalUsers > 0 ? Math.round((val / c.totalUsers) * 100) : 0
                                                        const cellColor = (val: number) => {
                                                            const p = pct(val)
                                                            if (p >= 50) return 'bg-emerald-500/30 text-emerald-300'
                                                            if (p >= 25) return 'bg-yellow-500/20 text-yellow-300'
                                                            if (p > 0) return 'bg-orange-500/20 text-orange-300'
                                                            return 'bg-neutral-800/50 text-neutral-600'
                                                        }
                                                        return (
                                                            <tr key={c.cohort} className="border-b border-neutral-800/50">
                                                                <td className="py-2 pr-4 text-neutral-300 font-mono text-xs">{c.cohort}</td>
                                                                <td className="text-center py-2 px-3 text-white font-medium">{c.totalUsers}</td>
                                                                <td className={`text-center py-2 px-3 rounded ${cellColor(c.week1)}`}>{pct(c.week1)}%</td>
                                                                <td className={`text-center py-2 px-3 rounded ${cellColor(c.week2)}`}>{pct(c.week2)}%</td>
                                                                <td className={`text-center py-2 px-3 rounded ${cellColor(c.week3)}`}>{pct(c.week3)}%</td>
                                                                <td className={`text-center py-2 px-3 rounded ${cellColor(c.week4)}`}>{pct(c.week4)}%</td>
                                                            </tr>
                                                        )
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}

                                {/* === ACTIVITY OVERVIEW === */}
                                <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                    <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                                        <Activity className="w-5 h-5 text-cyan-400" />
                                        Activity Overview ({analyticsDays}d)
                                    </h3>
                                    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3 mb-6">
                                        {[
                                            { label: 'Generations', value: analytics.activity?.totalGenerations || analytics.generations?.month || 0, color: 'text-cyan-400' },
                                            { label: 'Active Creators', value: analytics.activity?.activeCreators || analytics.users?.activeMonth || 0, color: 'text-emerald-400' },
                                            { label: 'Credits Used', value: Number(analytics.activity?.totalCreditsUsed || 0).toLocaleString(), color: 'text-yellow-400' },
                                            { label: 'Avg/Creator', value: analytics.activity?.avgGensPerCreator || 0, color: 'text-purple-400' },
                                            { label: 'Agent Chats', value: analytics.activity?.agentSessions || 0, color: 'text-pink-400' },
                                            { label: 'Agent Messages', value: analytics.activity?.agentMessages || 0, color: 'text-amber-400' },
                                        ].map((m, i) => (
                                            <div key={i} className="bg-neutral-800/50 p-3 rounded-xl text-center">
                                                <div className={`text-xl font-bold ${m.color}`}>{typeof m.value === 'number' ? m.value.toLocaleString() : m.value}</div>
                                                <div className="text-[10px] text-neutral-500 mt-1">{m.label}</div>
                                            </div>
                                        ))}
                                    </div>

                                    {/* Generation Trend (Animated Recharts — images vs videos) */}
                                    {analytics.dailyGenerations?.length > 0 && (
                                        <div>
                                            <h4 className="text-sm font-medium text-neutral-400 mb-3">Generation Trend</h4>
                                            <AnimatedAreaChart
                                                data={analytics.dailyGenerations}
                                                areas={[
                                                    { key: 'images', color: '#ec4899', name: 'Images' },
                                                    { key: 'videos', color: '#8b5cf6', name: 'Videos' },
                                                ]}
                                                height={150}
                                            />
                                        </div>
                                    )}
                                </div>

                                <div id="analytics-generation-stats"></div>
                                {/* === GENERATION STATS === */}
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                    {/* By Model */}
                                    <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                        <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                                            <Cpu className="w-5 h-5 text-cyan-400" />
                                            Usage by Model ({analyticsDays}d)
                                        </h3>
                                        <div className="space-y-2 max-h-72 overflow-y-auto">
                                            {analytics.usageByModel?.length > 0 ? (
                                                analytics.usageByModel.map((m: any, i: number) => {
                                                    const maxCount = analytics.usageByModel[0]?.count || 1;
                                                    const barPct = Math.round((m.count / maxCount) * 100);
                                                    return (
                                                        <div key={m.model || i}>
                                                            <div className="flex items-center justify-between mb-1">
                                                                <span className="text-xs text-neutral-300 truncate max-w-[55%]">{m.model}</span>
                                                                <div className="flex items-center gap-3 text-xs">
                                                                    <span className="text-neutral-500">{m.count.toLocaleString()}</span>
                                                                    <span className="text-cyan-400 font-medium">{m.credits} cr</span>
                                                                </div>
                                                            </div>
                                                            <div className="h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                                                                <div className="h-full bg-gradient-to-r from-cyan-500 to-blue-500 rounded-full transition-all" style={{ width: `${barPct}%` }} />
                                                            </div>
                                                        </div>
                                                    );
                                                })
                                            ) : (
                                                <div className="text-center text-neutral-500 py-4 text-sm">No model data in period</div>
                                            )}
                                        </div>
                                    </div>

                                    {/* By Tool/Action */}
                                    <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                        <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                                            <Workflow className="w-5 h-5 text-orange-400" />
                                            Usage by Tool ({analyticsDays}d)
                                        </h3>
                                        <div className="space-y-2 max-h-72 overflow-y-auto">
                                            {analytics.usageByTool?.length > 0 ? (
                                                analytics.usageByTool.map((t: any, i: number) => {
                                                    const maxCount = analytics.usageByTool[0]?.count || 1;
                                                    const barPct = Math.round((t.count / maxCount) * 100);
                                                    return (
                                                        <div key={t.tool || i}>
                                                            <div className="flex items-center justify-between mb-1">
                                                                <span className="text-xs text-neutral-300">{t.tool}</span>
                                                                <div className="flex items-center gap-3 text-xs">
                                                                    <span className="text-neutral-500">{t.count.toLocaleString()}</span>
                                                                    <span className="text-orange-400 font-medium">{t.credits} cr</span>
                                                                </div>
                                                            </div>
                                                            <div className="h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                                                                <div className="h-full bg-gradient-to-r from-orange-500 to-amber-500 rounded-full transition-all" style={{ width: `${barPct}%` }} />
                                                            </div>
                                                        </div>
                                                    );
                                                })
                                            ) : (
                                                <div className="text-center text-neutral-500 py-4 text-sm">No tool data in period</div>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* === USER ENGAGEMENT + QUALITY === */}
                                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                                    {/* User Engagement */}
                                    {analytics.users?.engagement && (
                                        <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                            <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                                                <Users className="w-4 h-4 text-violet-400" />
                                                User Engagement
                                            </h3>
                                            <div className="grid grid-cols-2 gap-3">
                                                <div className="bg-neutral-800/50 p-3 rounded-xl text-center">
                                                    <div className="text-xl font-bold text-violet-400">{analytics.users.engagement.avgGenerationsPerUser}</div>
                                                    <div className="text-[10px] text-neutral-500 mt-1">Avg Gens/User</div>
                                                </div>
                                                <div className="bg-neutral-800/50 p-3 rounded-xl text-center">
                                                    <div className="text-xl font-bold text-cyan-400">{analytics.users.engagement.medianCredits}</div>
                                                    <div className="text-[10px] text-neutral-500 mt-1">Median Gens</div>
                                                </div>
                                                <div className="bg-neutral-800/50 p-3 rounded-xl text-center">
                                                    <div className="text-xl font-bold text-emerald-400">{analytics.users.engagement.powerUsers}</div>
                                                    <div className="text-[10px] text-neutral-500 mt-1">Power Users (50+)</div>
                                                </div>
                                                <div className="bg-neutral-800/50 p-3 rounded-xl text-center">
                                                    <div className="text-xl font-bold text-amber-400">{analytics.users.engagement.casualUsers}</div>
                                                    <div className="text-[10px] text-neutral-500 mt-1">Casual (1-10)</div>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {/* Quality Distribution */}
                                    {analytics.qualityDistribution?.length > 0 && (
                                        <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                            <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                                                <Eye className="w-4 h-4 text-blue-400" />
                                                Quality Distribution ({analyticsDays}d)
                                            </h3>
                                            <div className="space-y-2">
                                                {analytics.qualityDistribution.map((q: any) => {
                                                    const total = analytics.qualityDistribution.reduce((s: number, x: any) => s + x.count, 0);
                                                    const pct = total > 0 ? Math.round((q.count / total) * 100) : 0;
                                                    return (
                                                        <div key={q.quality}>
                                                            <div className="flex justify-between text-xs mb-1">
                                                                <span className="text-neutral-300 capitalize">{q.quality}</span>
                                                                <span className="text-blue-400">{q.count} ({pct}%)</span>
                                                            </div>
                                                            <div className="h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                                                                <div className="h-full bg-gradient-to-r from-blue-500 to-indigo-500 rounded-full" style={{ width: `${pct}%` }} />
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}

                                    {/* Daily Generations Sparkline (Animated Recharts) */}
                                    {analytics.dailyGenerations?.length > 0 && (
                                        <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                            <h3 className="text-sm font-semibold text-white mb-2 flex items-center gap-2">
                                                <TrendingUp className="w-4 h-4 text-green-400" />
                                                Daily Generations ({analyticsDays}d)
                                            </h3>
                                            <div className="text-xs text-neutral-500 mb-3">
                                                {analytics.dailyGenerations.reduce((s: number, d: any) => s + d.total, 0).toLocaleString()} total
                                            </div>
                                            <AnimatedBarChart
                                                data={analytics.dailyGenerations}
                                                bars={[
                                                    { key: 'images', color: '#10b981', name: 'Images' },
                                                    { key: 'videos', color: '#8b5cf6', name: 'Videos' },
                                                ]}
                                                height={100}
                                            />
                                        </div>
                                    )}
                                </div>

                                <div id="analytics-costs"></div>
                                {/* === COST PER FEATURE === */}
                                {analytics.costPerFeature?.length > 0 && (
                                    <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                        <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                                            <BarChart3 className="w-5 h-5 text-yellow-400" />
                                            Cost Per Feature ({analyticsDays}d)
                                        </h3>
                                        <div className="overflow-x-auto">
                                            <table className="w-full text-sm">
                                                <thead>
                                                    <tr className="text-neutral-500 border-b border-neutral-800">
                                                        <th className="text-left py-2 pr-4">Feature</th>
                                                        <th className="text-right py-2 px-3">Calls</th>
                                                        <th className="text-right py-2 px-3">Total Credits</th>
                                                        <th className="text-right py-2 px-3">Avg Credits</th>
                                                        <th className="text-right py-2 px-3">Avg Duration</th>
                                                        <th className="text-right py-2 px-3">Tokens In</th>
                                                        <th className="text-right py-2 px-3">Tokens Out</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {analytics.costPerFeature
                                                        .sort((a: any, b: any) => b.totalCredits - a.totalCredits)
                                                        .map((c: any) => {
                                                            const maxCredits = Math.max(...analytics.costPerFeature.map((x: any) => x.totalCredits || 1))
                                                            const barWidth = Math.round((c.totalCredits / maxCredits) * 100)
                                                            return (
                                                                <tr key={c.action} className="border-b border-neutral-800/50 hover:bg-neutral-800/30">
                                                                    <td className="py-2 pr-4">
                                                                        <div className="text-neutral-300 font-medium">{c.action}</div>
                                                                        <div className="h-1 bg-neutral-800 rounded-full mt-1 overflow-hidden">
                                                                            <div className="h-full bg-gradient-to-r from-yellow-500 to-orange-500 rounded-full" style={{ width: `${barWidth}%` }} />
                                                                        </div>
                                                                    </td>
                                                                    <td className="text-right py-2 px-3 text-neutral-400">{c.calls.toLocaleString()}</td>
                                                                    <td className="text-right py-2 px-3 text-emerald-400 font-medium">{c.totalCredits}</td>
                                                                    <td className="text-right py-2 px-3 text-purple-400">{c.avgCredits}</td>
                                                                    <td className="text-right py-2 px-3 text-neutral-400">{c.avgDuration > 0 ? `${c.avgDuration}ms` : '-'}</td>
                                                                    <td className="text-right py-2 px-3 text-neutral-500">{c.totalTokensIn.toLocaleString()}</td>
                                                                    <td className="text-right py-2 px-3 text-neutral-500">{c.totalTokensOut.toLocaleString()}</td>
                                                                </tr>
                                                            )
                                                        })}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}

                                {/* === CREDIT DISTRIBUTION & TOP SPENDERS === */}
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                    {/* Credit Balance Distribution */}
                                    <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                        <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                                            <Coins className="w-5 h-5 text-yellow-400" />
                                            Credit Balance Distribution
                                        </h3>
                                        <div className="space-y-3">
                                            {analytics.users?.creditDistribution?.map((d: any) => {
                                                const max = Math.max(...(analytics.users?.creditDistribution?.map((x: any) => x.count) || [1]))
                                                const percent = Math.round((d.count / max) * 100)
                                                return (
                                                    <div key={d.bucket}>
                                                        <div className="flex justify-between text-sm mb-1">
                                                            <span className="text-neutral-300">{d.bucket} credits</span>
                                                            <span className="text-neutral-400">{d.count} users</span>
                                                        </div>
                                                        <div className="h-2 bg-neutral-800 rounded-full overflow-hidden">
                                                            <div
                                                                className="h-full bg-gradient-to-r from-yellow-500 to-orange-500 rounded-full"
                                                                style={{ width: `${percent}%` }}
                                                            />
                                                        </div>
                                                    </div>
                                                )
                                            })}
                                        </div>
                                    </div>

                                    {/* Top Spenders */}
                                    <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                        <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                                            <Crown className="w-5 h-5 text-amber-400" />
                                            Top Spenders ({analyticsDays}d)
                                        </h3>
                                        <div className="space-y-2 max-h-64 overflow-y-auto">
                                            {analytics.credits?.topSpenders?.length > 0 ? (
                                                analytics.credits.topSpenders.map((s: any, idx: number) => (
                                                    <div key={s.userId} className="flex items-center justify-between py-2 border-b border-neutral-800/50 last:border-0">
                                                        <div className="flex items-center gap-3">
                                                            <span className={`w-6 h-6 flex items-center justify-center rounded text-xs font-bold ${
                                                                idx === 0 ? 'bg-amber-500/20 text-amber-400' :
                                                                idx === 1 ? 'bg-neutral-400/20 text-neutral-300' :
                                                                idx === 2 ? 'bg-orange-600/20 text-orange-400' :
                                                                'bg-neutral-800 text-neutral-500'
                                                            }`}>{idx + 1}</span>
                                                            <span className="text-sm text-neutral-300">
                                                                {s.user?.telegramConnection?.username || s.user?.email?.split('@')[0] || s.userId.slice(0, 8)}
                                                            </span>
                                                        </div>
                                                        <span className="text-sm font-medium text-emerald-400">{Number(s.creditsUsed).toFixed(1)} cr</span>
                                                    </div>
                                                ))
                                            ) : (
                                                <div className="text-center text-neutral-500 py-4">No spending data yet</div>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                <div id="analytics-charts"></div>
                                {/* === DAILY ACTIVITY CHART (Animated Recharts) === */}
                                {analytics.charts?.daily?.length > 0 && (
                                    <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                        <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                                            <LayoutDashboard className="w-5 h-5 text-purple-400" />
                                            Daily Activity ({analyticsDays}d)
                                        </h3>
                                        <AnimatedAreaChart
                                            data={analytics.charts.daily}
                                            areas={[
                                                { key: 'interactions', color: '#a855f7', name: 'Interactions' },
                                                { key: 'users', color: '#06b6d4', name: 'Users' },
                                            ]}
                                            height={200}
                                        />
                                    </div>
                                )}

                                {/* === HOURLY USAGE (Animated Recharts Bar) === */}
                                {analytics.charts?.hourly?.length > 0 && (
                                    <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                        <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                                            <PlayCircle className="w-5 h-5 text-green-400" />
                                            Usage by Hour
                                        </h3>
                                        <HourlyBarChart data={analytics.charts.hourly} height={140} />
                                    </div>
                                )}

                                <div id="analytics-errors"></div>
                                {/* === ERROR RATES & SYSTEM HEALTH === */}
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                    {/* Error Overview */}
                                    <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                        <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                                            <AlertTriangle className="w-5 h-5 text-red-400" />
                                            Error Rates ({analyticsDays}d)
                                        </h3>
                                        <div className="grid grid-cols-3 gap-4 mb-4">
                                            <div className="bg-neutral-800/50 p-3 rounded-xl text-center">
                                                <div className={`text-2xl font-bold ${(analytics.errors?.rate || 0) > 5 ? 'text-red-400' : 'text-emerald-400'}`}>
                                                    {analytics.errors?.rate || 0}%
                                                </div>
                                                <div className="text-xs text-neutral-500 mt-1">Error Rate</div>
                                            </div>
                                            <div className="bg-neutral-800/50 p-3 rounded-xl text-center">
                                                <div className="text-2xl font-bold text-red-400">{analytics.errors?.total || 0}</div>
                                                <div className="text-xs text-neutral-500 mt-1">Total Failures</div>
                                            </div>
                                            <div className="bg-neutral-800/50 p-3 rounded-xl text-center">
                                                <div className="text-2xl font-bold text-emerald-400">{analytics.generations?.successRate || 100}%</div>
                                                <div className="text-xs text-neutral-500 mt-1">Success Rate</div>
                                            </div>
                                        </div>

                                        {/* Errors by Action */}
                                        {analytics.errors?.byAction?.length > 0 && (
                                            <div className="space-y-2">
                                                <h4 className="text-sm font-medium text-neutral-400">Failures by Action</h4>
                                                {analytics.errors.byAction.map((e: any) => {
                                                    const maxErr = Math.max(...analytics.errors.byAction.map((x: any) => x.count || 1))
                                                    const barW = Math.round((e.count / maxErr) * 100)
                                                    return (
                                                        <div key={e.action}>
                                                            <div className="flex justify-between text-sm mb-1">
                                                                <span className="text-neutral-300">{e.action}</span>
                                                                <span className="text-red-400">{e.count}</span>
                                                            </div>
                                                            <div className="h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                                                                <div className="h-full bg-gradient-to-r from-red-500 to-orange-500 rounded-full" style={{ width: `${barW}%` }} />
                                                            </div>
                                                        </div>
                                                    )
                                                })}
                                            </div>
                                        )}
                                    </div>

                                    {/* Recent Errors Log */}
                                    <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                        <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                                            <Zap className="w-5 h-5 text-orange-400" />
                                            Recent Errors
                                        </h3>
                                        <div className="space-y-2 max-h-72 overflow-y-auto">
                                            {analytics.errors?.recent?.length > 0 ? (
                                                analytics.errors.recent.map((e: any, idx: number) => (
                                                    <div key={idx} className="bg-neutral-800/50 p-3 rounded-xl">
                                                        <div className="flex items-center justify-between mb-1">
                                                            <span className="text-xs font-medium text-red-400">{e.action}</span>
                                                            <span className="text-[10px] text-neutral-600">{new Date(e.time).toLocaleString()}</span>
                                                        </div>
                                                        <p className="text-xs text-neutral-400 line-clamp-2">{e.error || 'Unknown error'}</p>
                                                        {e.model && <span className="text-[10px] text-neutral-600 mt-1 block">Model: {e.model}</span>}
                                                    </div>
                                                ))
                                            ) : (
                                                <div className="text-center text-neutral-500 py-4">No errors recorded</div>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                <div id="analytics-funnel"></div>
                                {/* === CONVERSION FUNNEL === */}
                                <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300">
                                    <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                                        <Target className="w-5 h-5 text-pink-400" />
                                        Conversion Funnel ({analyticsDays}d)
                                    </h3>

                                    {(!analytics.conversionFunnel || analytics.conversionFunnel.funnel?.every((f: any) => f.count === 0)) ? (
                                        <div className="text-center py-8">
                                            <Target className="w-10 h-10 text-neutral-700 mx-auto mb-3" />
                                            <p className="text-sm text-neutral-500 mb-1">No conversion data yet</p>
                                            <p className="text-xs text-neutral-600">Events will appear as visitors interact with your landing page. Tracking is live — data populates automatically.</p>
                                        </div>
                                    ) : (() => {
                                        const funnel = analytics.conversionFunnel?.funnel || [];
                                        const pageViews = funnel.find((f: any) => f.event === 'landing_page_view')?.count || 0;
                                        const ctaClicks = funnel.find((f: any) => f.event === 'cta_click')?.count || 0;
                                        const popupShown = funnel.find((f: any) => f.event === 'popup_shown')?.count || 0;
                                        const popupConverts = funnel.find((f: any) => f.event === 'popup_cta_click')?.count || 0;
                                        const ctaRate = pageViews > 0 ? ((ctaClicks / pageViews) * 100).toFixed(1) : '0';
                                        const popupRate = popupShown > 0 ? ((popupConverts / popupShown) * 100).toFixed(1) : '0';
                                        const totalSessions = funnel.find((f: any) => f.event === 'landing_page_view')?.uniqueUsers || 0;

                                        return (
                                        <>
                                            {/* Funnel KPI Cards */}
                                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
                                                <div className="bg-white/[0.03] p-3 rounded-xl border border-white/[0.04] text-center">
                                                    <div className="text-2xl font-bold text-blue-400 tabular-nums">{pageViews}</div>
                                                    <div className="text-[9px] text-neutral-500 mt-0.5 uppercase tracking-wider">Page Views</div>
                                                </div>
                                                <div className="bg-white/[0.03] p-3 rounded-xl border border-white/[0.04] text-center">
                                                    <div className="text-2xl font-bold text-pink-400 tabular-nums">{ctaClicks}</div>
                                                    <div className="text-[9px] text-neutral-500 mt-0.5 uppercase tracking-wider">CTA Clicks</div>
                                                </div>
                                                <div className="bg-white/[0.03] p-3 rounded-xl border border-white/[0.04] text-center">
                                                    <div className="text-2xl font-bold text-emerald-400 tabular-nums">{ctaRate}%</div>
                                                    <div className="text-[9px] text-neutral-500 mt-0.5 uppercase tracking-wider">Click Rate</div>
                                                </div>
                                                <div className="bg-white/[0.03] p-3 rounded-xl border border-white/[0.04] text-center">
                                                    <div className="text-2xl font-bold text-amber-400 tabular-nums">{popupRate}%</div>
                                                    <div className="text-[9px] text-neutral-500 mt-0.5 uppercase tracking-wider">Popup Convert</div>
                                                </div>
                                            </div>

                                            {/* Funnel Visualization — stepped bars with drop-off */}
                                            {funnel.length > 0 && (
                                                <div className="mb-6">
                                                    <h4 className="text-sm font-medium text-neutral-400 mb-3">Funnel Steps</h4>
                                                    <div className="space-y-1.5">
                                                        {funnel.map((step: any, i: number) => {
                                                            const maxCount = funnel[0]?.count || 1;
                                                            const pct = maxCount > 0 ? (step.count / maxCount) * 100 : 0;
                                                            const prevCount = i > 0 ? funnel[i - 1]?.count || 0 : step.count;
                                                            const dropOff = prevCount > 0 ? (((prevCount - step.count) / prevCount) * 100).toFixed(0) : '0';
                                                            const labels: Record<string, string> = {
                                                                landing_page_view: 'Page Views',
                                                                section_viewed: 'Sections Viewed',
                                                                cta_click: 'CTA Clicks',
                                                                popup_shown: 'Popups Shown',
                                                                popup_cta_click: 'Popup Conversions',
                                                                popup_dismissed: 'Popup Dismissed',
                                                            };
                                                            const colors = ['from-blue-500 to-cyan-500', 'from-violet-500 to-purple-500', 'from-pink-500 to-rose-500', 'from-amber-500 to-orange-500', 'from-emerald-500 to-teal-500', 'from-neutral-500 to-neutral-400'];
                                                            return (
                                                                <div key={step.event} className="flex items-center gap-3">
                                                                    <span className="text-[10px] text-neutral-500 w-28 text-right truncate flex-shrink-0">{labels[step.event] || step.event}</span>
                                                                    <div className="flex-1 h-7 bg-white/[0.02] rounded-lg overflow-hidden relative">
                                                                        <div className={`h-full bg-gradient-to-r ${colors[i % colors.length]} rounded-lg transition-all duration-700`} style={{ width: `${Math.max(pct, 2)}%` }} />
                                                                        <span className="absolute inset-y-0 left-2 flex items-center text-[10px] font-bold text-white tabular-nums">{step.count}</span>
                                                                    </div>
                                                                    <div className="w-16 text-right flex-shrink-0">
                                                                        <span className="text-[10px] font-mono text-neutral-600">{step.uniqueUsers}s</span>
                                                                        {i > 0 && Number(dropOff) > 0 && (
                                                                            <span className="text-[9px] text-red-400/60 block">-{dropOff}%</span>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            )}

                                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                                {/* CTA Click Breakdown */}
                                                {analytics.conversionFunnel.ctaBreakdown?.length > 0 && (
                                                    <div className="bg-white/[0.02] p-4 rounded-xl border border-white/[0.04]">
                                                        <h4 className="text-sm font-medium text-neutral-400 mb-3">CTA Performance</h4>
                                                        <div className="space-y-2">
                                                            {analytics.conversionFunnel.ctaBreakdown.slice(0, 8).map((c: any) => {
                                                                const max = analytics.conversionFunnel.ctaBreakdown[0]?.count || 1;
                                                                const pctOfTotal = pageViews > 0 ? ((c.count / pageViews) * 100).toFixed(1) : '0';
                                                                return (
                                                                    <div key={c.cta}>
                                                                        <div className="flex justify-between text-xs mb-1">
                                                                            <span className="text-neutral-300 capitalize">{c.cta.replace(/_/g, ' ')}</span>
                                                                            <span className="flex items-center gap-2">
                                                                                <span className="text-neutral-600">{pctOfTotal}% of views</span>
                                                                                <span className="text-pink-400 font-mono font-bold">{c.count}</span>
                                                                            </span>
                                                                        </div>
                                                                        <div className="h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                                                                            <div className="h-full bg-gradient-to-r from-pink-500 to-rose-500 rounded-full" style={{ width: `${(c.count / max) * 100}%` }} />
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    </div>
                                                )}

                                                {/* Section Engagement */}
                                                {analytics.conversionFunnel.sectionBreakdown?.length > 0 && (
                                                    <div className="bg-white/[0.02] p-4 rounded-xl border border-white/[0.04]">
                                                        <h4 className="text-sm font-medium text-neutral-400 mb-3">Section Engagement</h4>
                                                        <AnimatedBarChart
                                                            data={analytics.conversionFunnel.sectionBreakdown.slice(0, 8).map((s: any) => ({ name: s.section, views: s.count }))}
                                                            bars={[{ key: 'views', color: '#8b5cf6', name: 'Views' }]}
                                                            layout="vertical"
                                                            height={200}
                                                        />
                                                    </div>
                                                )}
                                            </div>

                                            {/* Popup Performance */}
                                            {analytics.conversionFunnel.popupTypes?.length > 0 && (
                                                <div className="mt-4 bg-white/[0.02] p-4 rounded-xl border border-white/[0.04]">
                                                    <h4 className="text-sm font-medium text-neutral-400 mb-3">Popup Performance</h4>
                                                    <AnimatedPieChart
                                                        data={analytics.conversionFunnel.popupTypes.map((p: any) => ({
                                                            name: p.event.replace('popup_', '').replace(/_/g, ' '),
                                                            value: p.count,
                                                        }))}
                                                        height={180}
                                                    />
                                                </div>
                                            )}

                                            {/* Session Summary */}
                                            <div className="mt-4 flex items-center gap-3 px-4 py-3 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                                                <Users className="w-4 h-4 text-blue-400" />
                                                <span className="text-xs text-neutral-400">
                                                    <span className="text-white font-bold">{totalSessions}</span> unique sessions tracked ·
                                                    <span className="text-white font-bold"> {ctaClicks}</span> total CTA engagements ·
                                                    <span className="text-white font-bold"> {popupConverts}</span> popup conversions
                                                </span>
                                            </div>
                                        </>
                                        );
                                    })()}
                                </div>

                                <div id="analytics-health"></div>
                                {/* === SYSTEM HEALTH SUMMARY ROW === */}
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                    <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300 text-center">
                                        <div className="text-4xl font-bold text-blue-400">{analytics.workflows?.totalWorkflows || 0}</div>
                                        <div className="text-sm text-neutral-400 mt-2">Total Workflows</div>
                                    </div>
                                    <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300 text-center">
                                        <div className="text-4xl font-bold text-purple-400">{analytics.workflows?.workflowRuns || 0}</div>
                                        <div className="text-sm text-neutral-400 mt-2">Workflow Runs</div>
                                    </div>
                                    <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300 text-center">
                                        <div className="text-4xl font-bold text-emerald-400">{analytics.revenue?.totalPayments || 0}</div>
                                        <div className="text-sm text-neutral-400 mt-2">Total Payments</div>
                                    </div>
                                    <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-white/[0.12] transition-all duration-300 text-center">
                                        <div className="text-4xl font-bold text-yellow-400">{analytics.credits?.purchasedPeriod || 0}</div>
                                        <div className="text-sm text-neutral-400 mt-2">Credits Purchased</div>
                                    </div>
                                </div>

                                {/* === FRONTEND EVENTS === */}
                                {(analytics.frontendEvents?.topEvents?.length > 0 || analytics.frontendEvents?.byCategory?.length > 0) && (
                                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                        {/* Top Events */}
                                        <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-indigo-500/20 transition-all duration-300">
                                            <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                                                <Activity className="w-5 h-5 text-indigo-400" />
                                                Top Frontend Events
                                            </h3>
                                            <div className="space-y-2 max-h-64 overflow-y-auto">
                                                {analytics.frontendEvents.topEvents.map((e: any, idx: number) => {
                                                    const maxCount = analytics.frontendEvents.topEvents[0]?.count || 1
                                                    const barW = Math.round((e.count / maxCount) * 100)
                                                    return (
                                                        <div key={e.event}>
                                                            <div className="flex justify-between text-sm mb-1">
                                                                <span className="text-neutral-300">{e.event}</span>
                                                                <span className="text-indigo-400">{e.count}</span>
                                                            </div>
                                                            <div className="h-1.5 bg-neutral-800 rounded-full overflow-hidden">
                                                                <div className="h-full bg-gradient-to-r from-indigo-500 to-violet-500 rounded-full" style={{ width: `${barW}%` }} />
                                                            </div>
                                                        </div>
                                                    )
                                                })}
                                            </div>
                                        </div>

                                        {/* Events by Category */}
                                        <div className="bg-white/[0.02] backdrop-blur-xl p-6 rounded-2xl border border-white/[0.06] hover:border-indigo-500/20 transition-all duration-300">
                                            <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                                                <BarChart3 className="w-5 h-5 text-violet-400" />
                                                Events by Category
                                            </h3>
                                            <div className="space-y-3">
                                                {analytics.frontendEvents.byCategory.map((c: any) => {
                                                    const totalEvents = analytics.frontendEvents.byCategory.reduce((s: number, x: any) => s + x.count, 0) || 1
                                                    const percent = Math.round((c.count / totalEvents) * 100)
                                                    const categoryColors: Record<string, string> = {
                                                        feature_usage: 'from-purple-500 to-pink-500',
                                                        navigation: 'from-blue-500 to-cyan-500',
                                                        error: 'from-red-500 to-orange-500',
                                                        conversion: 'from-emerald-500 to-teal-500',
                                                    }
                                                    return (
                                                        <div key={c.category}>
                                                            <div className="flex justify-between text-sm mb-1">
                                                                <span className="text-neutral-300 capitalize">{c.category}</span>
                                                                <span className="text-neutral-400">{c.count} ({percent}%)</span>
                                                            </div>
                                                            <div className="h-2 bg-neutral-800 rounded-full overflow-hidden">
                                                                <div className={`h-full bg-gradient-to-r ${categoryColors[c.category] || 'from-neutral-500 to-neutral-400'} rounded-full`} style={{ width: `${percent}%` }} />
                                                            </div>
                                                        </div>
                                                    )
                                                })}
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </>
                        ) : (
                            <div className="flex flex-col items-center justify-center py-24 text-neutral-500">
                                <LayoutDashboard className="w-12 h-12 mb-4 opacity-50" />
                                <p>Click refresh to load analytics</p>
                            </div>
                        )}
                    </div>
                )}

                {/* Audit Log Tab */}
                {activeTab === 'auditLog' && (
                    <div className="p-8 max-w-5xl mx-auto">
                        <AuditLogViewer />
                    </div>
                )}

                {/* Advanced KPI Tab */}
                {activeTab === 'kpi' && (
                    <div className="p-8 max-w-6xl mx-auto">
                        <KpiDashboard />
                    </div>
                )}

                {/* AI Insights Tab */}
                {activeTab === 'insights' && (
                    <div className="p-8 max-w-6xl mx-auto">
                        <InsightsDashboard />
                    </div>
                )}

                {/* Guided Tours Tab */}
                {activeTab === 'guidedTours' && (
                    <div className="p-8 max-w-5xl mx-auto">
                        <GuidedTourManager />
                    </div>
                )}

                {/* Design Agent Tab */}
                {activeTab === 'designAgent' && (
                    <DesignAgentAdmin />
                )}

                {/* Customer Support Tab */}
                {activeTab === 'support' && (
                    <SupportAdmin />
                )}

                {/* Email Campaigns Tab */}
                {activeTab === 'email' && (
                    <EmailDashboard />
                )}

                {/* Errors & Health Tab */}
                {activeTab === 'errors' && (
                    <ErrorsDashboard />
                )}

                {/* Affiliates Tab */}
                {activeTab === 'affiliates' && (
                    <AffiliatesAdminClient embedded />
                )}
            </main>

            {/* Add Model Modal */}
            {showAddModal && (
                <AddModelModal
                    searchTerm={searchTerm}
                    setSearchTerm={setSearchTerm}
                    modelTypeFilter={modelTypeFilter}
                    setModelTypeFilter={setModelTypeFilter}
                    loadingModels={loadingModels}
                    handleFetchAvailableModels={handleFetchAvailableModels}
                    filteredAvailableModels={filteredAvailableModels}
                    availableModels={availableModels}
                    replicateModels={replicateModels}
                    loadingReplicateModels={loadingReplicateModels}
                    handleFetchReplicateModels={handleFetchReplicateModels}
                    onClose={() => setShowAddModal(false)}
                    onAdd={handleAddModel}
                    onAddReplicate={handleAddReplicateModel}
                    existingModels={models}
                />
            )}
        </div>
    )
}

function SidebarItem({ icon, label, active = false, href, onClick }: {
    icon: React.ReactNode,
    label: string,
    active?: boolean,
    href?: string,
    onClick?: () => void
}) {
    const Component = href ? 'a' : 'button';
    return (
        <Component
            href={href}
            onClick={onClick}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium transition-all duration-200 group relative ${active
                ? 'bg-white/[0.08] text-white border border-white/[0.1] shadow-[0_0_20px_-6px_rgba(139,92,246,0.3)]'
                : 'text-neutral-500 hover:text-neutral-200 hover:bg-white/[0.04] border border-transparent'
                }`}>
            {active && (
                <div className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-gradient-to-b from-violet-400 to-fuchsia-500" />
            )}
            <span className={`transition-colors duration-200 ${active ? 'text-violet-400' : 'group-hover:text-neutral-300'}`}>
                {icon}
            </span>
            <span>{label}</span>
        </Component>
    );
}

function AnalyticsCard({ icon, label, value, subtext, trend }: {
    icon: React.ReactNode,
    label: string,
    value: string | number,
    subtext?: string,
    trend?: 'up' | 'down' | 'neutral'
}) {
    return (
        <div className="group relative p-5 rounded-2xl border border-white/[0.06] bg-white/[0.02] backdrop-blur-xl hover:border-white/[0.12] transition-all duration-300 overflow-hidden">
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
            <div className="absolute inset-0 bg-gradient-to-br from-violet-600/3 to-fuchsia-600/3 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

            <div className="relative z-10 flex items-center gap-2 mb-3">
                <div className="p-2 rounded-xl bg-white/[0.04] border border-white/[0.06] group-hover:scale-105 transition-transform duration-300">
                    {icon}
                </div>
                <span className="text-[11px] text-neutral-500 font-semibold uppercase tracking-wider">{label}</span>
            </div>
            <div className="relative z-10 text-3xl font-bold text-white tabular-nums">{value}</div>
            {subtext && (
                <div className={`relative z-10 text-sm mt-2 font-medium ${
                    trend === 'up' ? 'text-emerald-400' : 
                    trend === 'down' ? 'text-red-400' : 
                    'text-neutral-500'
                }`}>
                    {trend === 'up' && '↑ '}{trend === 'down' && '↓ '}{subtext}
                </div>
            )}
        </div>
    );
}

function ConfigRow({ icon, label, description, configKey, initialValue, onSave }: {
    icon: React.ReactNode,
    label: string,
    description: string,
    configKey: string,
    initialValue: string,
    onSave: (key: string, value: string) => void
}) {
    const [value, setValue] = useState(initialValue)
    const [isDirty, setIsDirty] = useState(false)

    useEffect(() => {
        setValue(initialValue)
        setIsDirty(false)
    }, [initialValue])

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setValue(e.target.value)
        setIsDirty(e.target.value !== initialValue)
    }

    return (
        <div className="group relative p-6 rounded-3xl border border-white/10 bg-black/30 backdrop-blur-xl hover:border-purple-500/20 transition-all duration-500 overflow-hidden">
            {/* Subtle glow on hover */}
            <div className="absolute inset-0 bg-gradient-to-br from-purple-600/5 via-transparent to-pink-600/5 opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
            
            <div className="relative z-10 flex items-start gap-4 mb-4">
                <div className="p-3 rounded-2xl bg-gradient-to-br from-purple-500/20 to-pink-500/20 border border-purple-500/20">
                    {icon}
                </div>
                <div>
                    <h3 className="text-base font-semibold text-white">{label}</h3>
                    <p className="text-sm text-neutral-400">{description}</p>
                </div>
            </div>

            <div className="relative z-10 flex gap-3">
                <div className="flex-1 relative">
                    <input
                        type="password"
                        value={value}
                        onChange={handleChange}
                        className="w-full bg-black/40 border border-white/10 rounded-2xl px-4 py-3 text-neutral-200 focus:outline-none focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/30 transition-all font-mono text-sm backdrop-blur-xl"
                        placeholder={`Enter ${label}`}
                    />
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-600 font-mono pointer-events-none">
                        {configKey}
                    </div>
                </div>
                <button
                    onClick={() => {
                        onSave(configKey, value)
                        setIsDirty(false)
                    }}
                    disabled={!isDirty}
                    className={`flex items-center gap-2 px-6 py-3 rounded-2xl font-medium transition-all duration-300 ${isDirty
                        ? 'bg-gradient-to-r from-purple-600 to-pink-600 text-white hover:shadow-lg hover:shadow-purple-500/30 hover:scale-105'
                        : 'bg-white/5 border border-white/10 text-neutral-500 cursor-not-allowed'
                        }`}
                >
                    <Save size={16} />
                    Save
                </button>
            </div>
        </div>
    )
}

function ModelCard({ model, onDelete, onSetDefault, onToggleActive, onUpdateIcon }: {
    model: AIModel
    onDelete: () => void
    onSetDefault: () => void
    onToggleActive: () => void
    onUpdateIcon: (url: string) => void
}) {
    const [isEditingIcon, setIsEditingIcon] = useState(false)
    const [iconUrl, setIconUrl] = useState(model.iconUrl || '')

    return (
        <div className={`bg-neutral-900/50 p-5 rounded-xl border transition-colors ${model.isDefault ? 'border-indigo-500/50 ring-1 ring-indigo-500/20' : 'border-neutral-800 hover:border-neutral-700'
            }`}>
            <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                        {model.iconUrl ? (
                            <img src={model.iconUrl} alt="" className="w-5 h-5 rounded-md object-cover bg-white/10" />
                        ) : (
                            <div className="w-5 h-5 rounded-md bg-white/5 flex items-center justify-center">
                                <span className="text-[10px] text-white/30">?</span>
                            </div>
                        )}
                        <h3 className="text-base font-medium text-white truncate">{model.name}</h3>
                        {model.isDefault && (
                            <span className="flex items-center gap-1 text-xs bg-indigo-500/20 text-indigo-400 px-2 py-0.5 rounded-full">
                                <Star size={12} fill="currentColor" />
                                Default
                            </span>
                        )}
                        {!model.isActive && (
                            <span className="text-xs bg-neutral-700 text-neutral-400 px-2 py-0.5 rounded-full">
                                Inactive
                            </span>
                        )}
                        {model.provider === 'atlas-cloud' && (
                            <span className="text-xs bg-red-500/15 text-red-400 px-2 py-0.5 rounded-full font-semibold border border-red-500/20">
                                Uncensored
                            </span>
                        )}
                    </div>
                    <p className="text-sm text-neutral-500 font-mono">
                        {model.modelId}
                        {model.provider && model.provider !== 'openrouter' && (
                            <span className="ml-2 text-xs text-neutral-600">via {model.provider}</span>
                        )}
                    </p>
                    {model.description && (
                        <p className="text-sm text-neutral-400 mt-2 line-clamp-2">{model.description}</p>
                    )}
                    {model.contextLength && (
                        <p className="text-xs text-neutral-500 mt-2">
                            Context: {(model.contextLength / 1000).toFixed(0)}K tokens
                        </p>
                    )}

                    {isEditingIcon ? (
                        <div className="flex gap-2 mt-2">
                            <input
                                type="text"
                                value={iconUrl}
                                onChange={(e) => setIconUrl(e.target.value)}
                                placeholder="Icon URL..."
                                className="flex-1 bg-neutral-950 border border-neutral-800 rounded px-2 py-1 text-xs text-neutral-300 focus:border-indigo-500 outline-none"
                            />
                            <button
                                onClick={() => {
                                    onUpdateIcon(iconUrl)
                                    setIsEditingIcon(false)
                                }}
                                className="bg-indigo-600 text-white px-2 py-1 rounded text-xs hover:bg-indigo-500"
                            >
                                Save
                            </button>
                            <button
                                onClick={() => setIsEditingIcon(false)}
                                className="bg-neutral-800 text-neutral-400 px-2 py-1 rounded text-xs hover:bg-neutral-700"
                            >
                                Cancel
                            </button>
                        </div>
                    ) : (
                        <button
                            onClick={() => setIsEditingIcon(true)}
                            className="text-xs text-indigo-400 hover:text-indigo-300 mt-2 flex items-center gap-1"
                        >
                            <Edit size={12} />
                            {model.iconUrl ? 'Edit Icon' : 'Add Icon'}
                        </button>
                    )}
                </div>
                <div className="flex items-center gap-2">
                    {!model.isDefault && (
                        <button
                            onClick={onSetDefault}
                            className="p-2 text-neutral-400 hover:text-yellow-400 hover:bg-neutral-800 rounded-lg transition-colors"
                            title="Set as default"
                        >
                            <Star size={18} />
                        </button>
                    )}
                    <button
                        onClick={onToggleActive}
                        className={`p-2 rounded-lg transition-colors ${model.isActive
                            ? 'text-emerald-400 hover:bg-neutral-800'
                            : 'text-neutral-400 hover:text-emerald-400 hover:bg-neutral-800'
                            }`}
                        title={model.isActive ? 'Deactivate' : 'Activate'}
                    >
                        <Check size={18} />
                    </button>
                    {!model.isDefault && (
                        <button
                            onClick={onDelete}
                            className="p-2 text-neutral-400 hover:text-red-400 hover:bg-neutral-800 rounded-lg transition-colors"
                            title="Delete"
                        >
                            <Trash2 size={18} />
                        </button>
                    )}
                </div>
            </div>
        </div>
    )
}

function AvailableModelCard({ model, onAdd }: {
    model: AvailableModel
    onAdd: (model: AvailableModel, type: 'image' | 'text') => void
}) {
    const hasImage = model.outputModalities.includes('image')
    const suggestedType = hasImage ? 'image' : 'text'

    return (
        <div className="bg-neutral-800/50 p-4 rounded-xl border border-neutral-700 hover:border-neutral-600 transition-colors">
            <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                        <h4 className="text-sm font-medium text-white truncate">{model.name}</h4>
                        {hasImage && (
                            <span className="flex items-center gap-1 text-xs bg-purple-500/20 text-purple-400 px-2 py-0.5 rounded-full">
                                <Image size={10} />
                                Image
                            </span>
                        )}
                    </div>
                    <p className="text-xs text-neutral-500 font-mono">{model.id}</p>
                    {model.description && (
                        <p className="text-xs text-neutral-400 mt-1 line-clamp-1">{model.description}</p>
                    )}
                </div>
                <div className="flex items-center gap-2">
                    <button
                        onClick={() => onAdd(model, 'text')}
                        className="flex items-center gap-1 px-3 py-1.5 text-xs bg-emerald-600 hover:bg-emerald-500 rounded-lg font-medium transition-colors"
                    >
                        <MessageSquare size={12} />
                        Text
                    </button>
                    {hasImage && (
                        <button
                            onClick={() => onAdd(model, 'image')}
                            className="flex items-center gap-1 px-3 py-1.5 text-xs bg-purple-600 hover:bg-purple-500 rounded-lg font-medium transition-colors"
                        >
                            <Image size={12} />
                            Image
                        </button>
                    )}
                </div>
            </div>
        </div>
    )
}

function AddModelModal({
    searchTerm,
    setSearchTerm,
    modelTypeFilter,
    setModelTypeFilter,
    loadingModels,
    handleFetchAvailableModels,
    filteredAvailableModels,
    availableModels,
    replicateModels,
    loadingReplicateModels,
    handleFetchReplicateModels,
    onClose,
    onAdd,
    onAddReplicate,
    existingModels
}: {
    searchTerm: string
    setSearchTerm: (term: string) => void
    modelTypeFilter: 'all' | 'image' | 'text'
    setModelTypeFilter: (filter: 'all' | 'image' | 'text') => void
    loadingModels: boolean
    handleFetchAvailableModels: () => void
    filteredAvailableModels: AvailableModel[]
    availableModels: AvailableModel[]
    replicateModels: ReplicateModel[]
    loadingReplicateModels: boolean
    handleFetchReplicateModels: () => void
    onClose: () => void
    onAdd: (model: AvailableModel, type: 'image' | 'text') => void
    onAddReplicate: (model: ReplicateModel) => void
    existingModels: AIModel[]
}) {
    const [activeTab, setActiveTab] = useState<'browse' | 'manual' | 'replicate' | 'atlas-cloud'>('browse')

    // Manual entry state
    const [manualId, setManualId] = useState('')
    const [manualName, setManualName] = useState('')
    const [manualDescription, setManualDescription] = useState('')
    const [manualType, setManualType] = useState<'image' | 'text' | 'video'>('text')
    const [manualProvider, setManualProvider] = useState<'replicate' | 'atlas-cloud'>('replicate')
    const [manualContext, setManualContext] = useState('')
    const [manualPricingPrompt, setManualPricingPrompt] = useState('')
    const [manualPricingCompletion, setManualPricingCompletion] = useState('')
    const [manualPricingImage, setManualPricingImage] = useState('')
    const [curlInput, setCurlInput] = useState('')

    // Replicate search and pagination state
    const [replicateSearchTerm, setReplicateSearchTerm] = useState('')
    const [replicatePage, setReplicatePage] = useState(1)

    const handleParseCurl = () => {
        try {
            // Check if it's a Replicate-style cURL (extract model from URL)
            const replicateUrlMatch = curlInput.match(/api\.replicate\.com\/v1\/models\/([\w-]+\/[\w.-]+)/);

            if (replicateUrlMatch) {
                // Replicate format: extract model from URL path
                const modelId = replicateUrlMatch[1].replace('/predictions', '');
                setManualId(modelId);
                // Generate display name from model ID
                const nameParts = modelId.split('/');
                const displayName = nameParts[nameParts.length - 1]
                    .split('-')
                    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
                    .join(' ');
                setManualName(`${nameParts[0]}/${displayName}`);
                setManualType('video'); // Replicate models via this path are typically video

                // Try to extract input schema from JSON body
                const jsonMatch = curlInput.match(/\{[\s\S]*\}/m);
                if (jsonMatch) {
                    try {
                        const data = JSON.parse(jsonMatch[0]);
                        if (data.input) {
                            // Store input schema info in description
                            const inputKeys = Object.keys(data.input).join(', ');
                            setManualDescription(`Replicate video model. Inputs: ${inputKeys}`);
                        }
                    } catch (e) {
                        // JSON parse failed, continue
                    }
                }

                alert('Parsed Replicate model successfully! Set as video type.');
                return;
            }

            // Original OpenRouter-style parsing
            const jsonMatch = curlInput.match(/-d\s*'([^']*)'/) || curlInput.match(/-d\s*"([^"]*)"/) || curlInput.match(/-d\s*({[\s\S]*?})/)

            let jsonString = ''

            if (jsonMatch) {
                jsonString = jsonMatch[1]
            } else {
                // Fallback: try to find the first { and last }
                const firstBrace = curlInput.indexOf('{')
                const lastBrace = curlInput.lastIndexOf('}')
                if (firstBrace !== -1 && lastBrace !== -1) {
                    jsonString = curlInput.substring(firstBrace, lastBrace + 1)
                }
            }

            if (!jsonString) throw new Error("Could not find JSON body")

            const data = JSON.parse(jsonString)

            if (data.model) {
                setManualId(data.model)
                setManualName(data.model)

                if (data.modalities && Array.isArray(data.modalities)) {
                    if (data.modalities.includes('image')) {
                        setManualType('image')
                    } else {
                        setManualType('text')
                    }
                }

                alert('Parsed successfully!')
            } else {
                alert('JSON found but no "model" field present.')
            }
        } catch (e: any) {
            alert('Failed to parse cURL: ' + e.message)
        }
    }

    const handleManualSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        if (!manualId || !manualName) return

        // For video models, use the video add path
        if (manualType === 'video') {
            const replicateModel: ReplicateModel = {
                id: manualId,
                owner: manualId.split('/')[0] || manualId,
                name: manualProvider === 'atlas-cloud' ? manualName : (manualId.split('/')[1] || manualId),
                description: manualDescription || 'Manually added video model',
                coverImage: undefined,
                provider: manualProvider,
            }
            onAddReplicate(replicateModel)
            setManualId('')
            setManualName('')
            setManualDescription('')
            return
        }

        // For image/text models, use the original path
        const pricing: any = {}
        if (manualPricingPrompt) pricing.prompt = manualPricingPrompt
        if (manualPricingCompletion) pricing.completion = manualPricingCompletion
        if (manualPricingImage) pricing.image = manualPricingImage

        const model: AvailableModel = {
            id: manualId,
            name: manualName,
            description: manualDescription,
            outputModalities: [manualType],
            contextLength: manualContext ? parseInt(manualContext) : undefined,
            pricing: Object.keys(pricing).length > 0 ? pricing : undefined
        }

        onAdd(model, manualType)
        setManualId('')
        setManualName('')
        setManualDescription('')
    }

    return (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50 p-4">
            <div className="bg-neutral-900 rounded-2xl border border-neutral-800 w-full max-w-4xl max-h-[80vh] flex flex-col">
                <div className="p-6 border-b border-neutral-800 flex items-center justify-between">
                    <h2 className="text-xl font-semibold text-white">Add AI Model</h2>
                    <button
                        onClick={onClose}
                        className="text-neutral-400 hover:text-white transition-colors"
                    >
                        <X size={24} />
                    </button>
                </div>

                {/* Tabs */}
                <div className="flex border-b border-neutral-800 px-6">
                    <button
                        onClick={() => setActiveTab('browse')}
                        className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === 'browse'
                            ? 'border-indigo-500 text-white'
                            : 'border-transparent text-neutral-400 hover:text-neutral-200'
                            }`}
                    >
                        OpenRouter
                    </button>
                    <button
                        onClick={() => {
                            setActiveTab('replicate')
                            if (replicateModels.length === 0) {
                                handleFetchReplicateModels()
                            }
                        }}
                        className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === 'replicate'
                            ? 'border-pink-500 text-white'
                            : 'border-transparent text-neutral-400 hover:text-neutral-200'
                            }`}
                    >
                        Replicate (Video)
                    </button>
                    <button
                        onClick={() => setActiveTab('atlas-cloud')}
                        className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === 'atlas-cloud'
                            ? 'border-purple-500 text-white'
                            : 'border-transparent text-neutral-400 hover:text-neutral-200'
                            }`}
                    >
                        Atlas Cloud
                    </button>
                    <button
                        onClick={() => setActiveTab('manual')}
                        className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors ${activeTab === 'manual'
                            ? 'border-indigo-500 text-white'
                            : 'border-transparent text-neutral-400 hover:text-neutral-200'
                            }`}
                    >
                        Manual Entry
                    </button>
                </div>

                {activeTab === 'browse' && (
                    <>
                        <div className="p-6 border-b border-neutral-800 space-y-4">
                            <div className="flex gap-4">
                                <div className="flex-1 relative">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-neutral-500" />
                                    <input
                                        type="text"
                                        placeholder="Search models..."
                                        value={searchTerm}
                                        onChange={(e) => setSearchTerm(e.target.value)}
                                        className="w-full pl-10 pr-4 py-2.5 bg-neutral-800 border border-neutral-700 rounded-lg text-neutral-200 focus:outline-none focus:border-indigo-500"
                                    />
                                </div>
                                <select
                                    value={modelTypeFilter}
                                    onChange={(e) => setModelTypeFilter(e.target.value as any)}
                                    className="px-4 py-2.5 bg-neutral-800 border border-neutral-700 rounded-lg text-neutral-200 focus:outline-none focus:border-indigo-500"
                                >
                                    <option value="all">All Types</option>
                                    <option value="image">Image Models</option>
                                    <option value="text">Text Models</option>
                                </select>
                                <button
                                    onClick={handleFetchAvailableModels}
                                    disabled={loadingModels}
                                    className="flex items-center gap-2 px-4 py-2.5 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-lg text-neutral-200 transition-colors disabled:opacity-50"
                                >
                                    <RefreshCw size={18} className={loadingModels ? 'animate-spin' : ''} />
                                    Refresh
                                </button>
                            </div>
                        </div>

                        <div className="flex-1 overflow-y-auto p-6">
                            {loadingModels ? (
                                <div className="flex items-center justify-center py-12">
                                    <Loader2 className="w-8 h-8 animate-spin text-indigo-400" />
                                </div>
                            ) : filteredAvailableModels.length === 0 ? (
                                <div className="text-center py-12 text-neutral-500">
                                    {availableModels.length === 0
                                        ? 'Click Refresh to load available models'
                                        : 'No models match your search criteria'}
                                </div>
                            ) : (
                                <div className="grid gap-3">
                                    {filteredAvailableModels.slice(0, 50).map(model => (
                                        <AvailableModelCard
                                            key={model.id}
                                            model={model}
                                            onAdd={onAdd}
                                        />
                                    ))}
                                    {filteredAvailableModels.length > 50 && (
                                        <div className="text-center py-4 text-neutral-500 text-sm">
                                            Showing first 50 of {filteredAvailableModels.length} models. Use search to find more.
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </>
                )}

                {activeTab === 'replicate' && (
                    <div className="flex-1 flex flex-col overflow-hidden">
                        {/* Header with search */}
                        <div className="p-6 border-b border-neutral-800 space-y-4">
                            <div className="flex items-center justify-between">
                                <div>
                                    <h3 className="text-lg font-medium text-white">Video Generation Models</h3>
                                    <p className="text-sm text-neutral-400 mt-1">Add video generation models from Replicate</p>
                                </div>
                                <button
                                    onClick={handleFetchReplicateModels}
                                    disabled={loadingReplicateModels}
                                    className="flex items-center gap-2 px-4 py-2.5 bg-pink-600 hover:bg-pink-500 rounded-lg text-white font-medium transition-colors disabled:opacity-50"
                                >
                                    <RefreshCw size={18} className={loadingReplicateModels ? 'animate-spin' : ''} />
                                    Refresh Models
                                </button>
                            </div>
                            {/* Search Input */}
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-neutral-500" />
                                <input
                                    type="text"
                                    placeholder="Search video models..."
                                    value={replicateSearchTerm}
                                    onChange={(e) => {
                                        setReplicateSearchTerm(e.target.value);
                                        setReplicatePage(1); // Reset to first page on search
                                    }}
                                    className="w-full pl-10 pr-4 py-2.5 bg-neutral-800 border border-neutral-700 rounded-lg text-neutral-200 focus:outline-none focus:border-pink-500 placeholder:text-neutral-500"
                                />
                            </div>
                        </div>

                        {/* Scrollable content */}
                        <div className="flex-1 overflow-y-auto p-6">
                            {loadingReplicateModels ? (
                                <div className="flex items-center justify-center py-12">
                                    <Loader2 className="w-8 h-8 animate-spin text-pink-400" />
                                </div>
                            ) : replicateModels.length === 0 ? (
                                <div className="text-center py-12 text-neutral-500">
                                    <Video className="w-12 h-12 mx-auto mb-4 text-neutral-600" />
                                    <p>No video models loaded.</p>
                                    <p className="text-sm mt-2">Click "Refresh Models" to fetch available video models from Replicate.</p>
                                    <p className="text-xs mt-4 text-neutral-600">Make sure your Replicate API token is configured in the Configuration tab.</p>
                                </div>
                            ) : (() => {
                                // Filter models based on search and exclude already added
                                const filteredModels = replicateModels
                                    .filter(m => !existingModels.find(em => em.modelId === m.id))
                                    .filter(m => {
                                        if (!replicateSearchTerm.trim()) return true;
                                        const search = replicateSearchTerm.toLowerCase();
                                        return (
                                            m.name.toLowerCase().includes(search) ||
                                            m.owner.toLowerCase().includes(search) ||
                                            (m.description?.toLowerCase() || '').includes(search)
                                        );
                                    });

                                const modelsPerPage = 10;
                                const totalPages = Math.ceil(filteredModels.length / modelsPerPage);
                                const paginatedModels = filteredModels.slice(
                                    (replicatePage - 1) * modelsPerPage,
                                    replicatePage * modelsPerPage
                                );

                                if (filteredModels.length === 0) {
                                    return (
                                        <div className="text-center py-8 text-neutral-500">
                                            {replicateSearchTerm ? 'No models match your search.' : 'All available video models are already added.'}
                                        </div>
                                    );
                                }

                                return (
                                    <>
                                        {/* Results count */}
                                        <div className="text-sm text-neutral-400 mb-4">
                                            Showing {paginatedModels.length} of {filteredModels.length} models
                                            {replicateSearchTerm && ` matching "${replicateSearchTerm}"`}
                                        </div>

                                        {/* Models grid */}
                                        <div className="grid gap-4 mb-6">
                                            {paginatedModels.map(model => (
                                                <div key={model.id} className="bg-neutral-800/50 p-4 rounded-xl border border-neutral-700 hover:border-pink-500/50 transition-colors">
                                                    <div className="flex items-start gap-4">
                                                        {model.coverImage && (
                                                            <img
                                                                src={model.coverImage}
                                                                alt={model.name}
                                                                className="w-24 h-16 object-cover rounded-lg"
                                                            />
                                                        )}
                                                        <div className="flex-1 min-w-0">
                                                            <div className="flex items-center gap-2 mb-1">
                                                                <h4 className="text-sm font-medium text-white">{model.owner}/{model.name}</h4>
                                                                <span className="flex items-center gap-1 text-xs bg-pink-500/20 text-pink-400 px-2 py-0.5 rounded-full">
                                                                    <Video size={10} />
                                                                    Video
                                                                </span>
                                                            </div>
                                                            {model.description && (
                                                                <p className="text-xs text-neutral-400 line-clamp-2">{model.description}</p>
                                                            )}
                                                            {model.runCount && (
                                                                <p className="text-xs text-neutral-500 mt-1">{model.runCount.toLocaleString()} runs</p>
                                                            )}
                                                        </div>
                                                        <button
                                                            onClick={() => onAddReplicate(model)}
                                                            className="flex items-center gap-2 px-4 py-2 bg-pink-600 hover:bg-pink-500 rounded-lg text-white text-sm font-medium transition-colors"
                                                        >
                                                            <Plus size={16} />
                                                            Add
                                                        </button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>

                                        {/* Pagination controls */}
                                        {totalPages > 1 && (
                                            <div className="flex items-center justify-center gap-2">
                                                <button
                                                    onClick={() => setReplicatePage(p => Math.max(1, p - 1))}
                                                    disabled={replicatePage === 1}
                                                    className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg text-sm font-medium transition-colors"
                                                >
                                                    Previous
                                                </button>
                                                <div className="flex items-center gap-1">
                                                    {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                                                        let pageNum;
                                                        if (totalPages <= 5) {
                                                            pageNum = i + 1;
                                                        } else if (replicatePage <= 3) {
                                                            pageNum = i + 1;
                                                        } else if (replicatePage >= totalPages - 2) {
                                                            pageNum = totalPages - 4 + i;
                                                        } else {
                                                            pageNum = replicatePage - 2 + i;
                                                        }
                                                        return (
                                                            <button
                                                                key={pageNum}
                                                                onClick={() => setReplicatePage(pageNum)}
                                                                className={`w-8 h-8 rounded-lg text-sm font-medium transition-colors ${replicatePage === pageNum
                                                                    ? 'bg-pink-600 text-white'
                                                                    : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
                                                                    }`}
                                                            >
                                                                {pageNum}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                                <button
                                                    onClick={() => setReplicatePage(p => Math.min(totalPages, p + 1))}
                                                    disabled={replicatePage === totalPages}
                                                    className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg text-sm font-medium transition-colors"
                                                >
                                                    Next
                                                </button>
                                            </div>
                                        )}
                                    </>
                                );
                            })()}
                        </div>
                    </div>
                )}

                {activeTab === 'atlas-cloud' && (
                    <div className="flex-1 flex flex-col overflow-hidden">
                        <div className="p-6 border-b border-neutral-800">
                            <div className="flex items-center gap-3 mb-2">
                                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-500 to-pink-600 flex items-center justify-center">
                                    <Video size={20} className="text-white" />
                                </div>
                                <div>
                                    <h3 className="text-lg font-medium text-white">Atlas Cloud Models</h3>
                                    <p className="text-sm text-neutral-400">Uncensored video generation — no content filters</p>
                                </div>
                            </div>
                        </div>
                        <div className="flex-1 overflow-y-auto p-6 space-y-4">
                            {/* WAN 2.6 Card */}
                            {(() => {
                                const isAdded = existingModels.some(em => em.modelId === 'alibaba/wan-2.6/image-to-video');
                                return (
                                    <div className={`p-5 rounded-xl border transition-colors ${isAdded ? 'bg-neutral-800/30 border-neutral-700/50 opacity-60' : 'bg-neutral-800/50 border-neutral-700 hover:border-purple-500/50'}`}>
                                        <div className="flex items-start gap-4">
                                            <div className="w-20 h-14 rounded-lg bg-gradient-to-br from-purple-600/30 to-pink-600/30 border border-purple-500/20 flex items-center justify-center flex-shrink-0">
                                                <Video size={24} className="text-purple-400" />
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-2 mb-1.5">
                                                    <h4 className="text-sm font-semibold text-white">WAN 2.6</h4>
                                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase text-red-400 bg-red-500/15 border border-red-500/20">
                                                        Uncensored
                                                    </span>
                                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase text-purple-400 bg-purple-500/15 border border-purple-500/20">
                                                        Atlas Cloud
                                                    </span>
                                                </div>
                                                <p className="text-xs text-neutral-400 mb-2">
                                                    High-fidelity image-to-video generation with no content restrictions. Supports prompt, image input, negative prompt, duration, and aspect ratio controls.
                                                </p>
                                                <div className="flex items-center gap-3 text-[10px] text-neutral-500">
                                                    <span>Image-to-Video</span>
                                                    <span>•</span>
                                                    <span>Text-to-Video</span>
                                                    <span>•</span>
                                                    <span>No Content Filters</span>
                                                </div>
                                            </div>
                                            <button
                                                onClick={() => {
                                                    if (isAdded) return;
                                                    onAddReplicate({
                                                        id: 'alibaba/wan-2.6/image-to-video',
                                                        name: 'WAN 2.6 Video (Uncensored)',
                                                        owner: 'atlas-cloud',
                                                        description: 'Uncensored image-to-video via Atlas Cloud — high fidelity, no content filters',
                                                        provider: 'atlas-cloud',
                                                        inputSchema: {
                                                            duration: { values: [3, 5, 7, 10], default: 5 },
                                                        },
                                                    });
                                                }}
                                                disabled={isAdded}
                                                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors flex-shrink-0 ${
                                                    isAdded
                                                        ? 'bg-neutral-700/50 text-neutral-500 cursor-not-allowed'
                                                        : 'bg-purple-600 hover:bg-purple-500 text-white'
                                                }`}
                                            >
                                                {isAdded ? (
                                                    <><Check size={16} /> Added</>
                                                ) : (
                                                    <><Plus size={16} /> Add Model</>
                                                )}
                                            </button>
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* Seedance 2.0 (Replicate) — separate section header */}
                            <div className="flex items-center gap-2 pt-2">
                                <PlayCircle size={16} className="text-cyan-400" />
                                <h4 className="text-sm font-semibold text-neutral-300">Seedance 2.0 via Replicate</h4>
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase text-pink-400 bg-pink-500/15 border border-pink-500/20">Replicate</span>
                            </div>

                            {/* Seedance 2.0 Image-to-Video (Replicate) */}
                            {(() => {
                                const isAdded = existingModels.some(em => em.modelId === 'bytedance/seedance-2.0');
                                return (
                                    <div className={`p-5 rounded-xl border transition-colors ${isAdded ? 'bg-neutral-800/30 border-neutral-700/50 opacity-60' : 'bg-neutral-800/50 border-neutral-700 hover:border-pink-500/50'}`}>
                                        <div className="flex items-start gap-4">
                                            <div className="w-20 h-14 rounded-lg bg-gradient-to-br from-cyan-600/30 to-blue-600/30 border border-cyan-500/20 flex items-center justify-center flex-shrink-0">
                                                <Video size={24} className="text-cyan-400" />
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-2 mb-1.5">
                                                    <h4 className="text-sm font-semibold text-white">Seedance 2.0</h4>
                                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase text-pink-400 bg-pink-500/15 border border-pink-500/20">
                                                        Replicate
                                                    </span>
                                                </div>
                                                <p className="text-xs text-neutral-400 mb-2">
                                                    ByteDance Seedance 2.0 — cinematic image-to-video and text-to-video with high fidelity motion via Replicate.
                                                </p>
                                                <div className="flex items-center gap-3 text-[10px] text-neutral-500">
                                                    <span>Image-to-Video</span>
                                                    <span>•</span>
                                                    <span>Text-to-Video</span>
                                                    <span>•</span>
                                                    <span>Cinematic Motion</span>
                                                </div>
                                            </div>
                                            <button
                                                onClick={() => {
                                                    if (isAdded) return;
                                                    onAddReplicate({
                                                        id: 'bytedance/seedance-2.0',
                                                        name: 'Seedance 2.0',
                                                        owner: 'bytedance',
                                                        description: 'ByteDance Seedance 2.0 — cinematic video generation via Replicate',
                                                        provider: 'replicate',
                                                        inputSchema: {
                                                            duration: { values: [5, 10, 15], default: 5 },
                                                        },
                                                        pricing: {
                                                            usd_per_second: 0.074,
                                                            last_known_usd_per_second: 0.074,
                                                            pricing_note: '~115s H100 compute per 5s output @ $0.0032/sec',
                                                        },
                                                        creditCost: 15,
                                                    });
                                                }}
                                                disabled={isAdded}
                                                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors flex-shrink-0 ${
                                                    isAdded
                                                        ? 'bg-neutral-700/50 text-neutral-500 cursor-not-allowed'
                                                        : 'bg-pink-600 hover:bg-pink-500 text-white'
                                                }`}
                                            >
                                                {isAdded ? (
                                                    <><Check size={16} /> Added</>
                                                ) : (
                                                    <><Plus size={16} /> Add Model</>
                                                )}
                                            </button>
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* Seedance 2.0 Fast (Replicate) */}
                            {(() => {
                                const isAdded = existingModels.some(em => em.modelId === 'bytedance/seedance-2.0-fast');
                                return (
                                    <div className={`p-5 rounded-xl border transition-colors ${isAdded ? 'bg-neutral-800/30 border-neutral-700/50 opacity-60' : 'bg-neutral-800/50 border-neutral-700 hover:border-pink-500/50'}`}>
                                        <div className="flex items-start gap-4">
                                            <div className="w-20 h-14 rounded-lg bg-gradient-to-br from-emerald-600/30 to-teal-600/30 border border-emerald-500/20 flex items-center justify-center flex-shrink-0">
                                                <Zap size={24} className="text-emerald-400" />
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-2 mb-1.5">
                                                    <h4 className="text-sm font-semibold text-white">Seedance 2.0 Fast</h4>
                                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase text-pink-400 bg-pink-500/15 border border-pink-500/20">
                                                        Replicate
                                                    </span>
                                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase text-emerald-400 bg-emerald-500/15 border border-emerald-500/20">
                                                        Fast
                                                    </span>
                                                </div>
                                                <p className="text-xs text-neutral-400 mb-2">
                                                    Faster variant of Seedance 2.0 — optimized for speed with near-equal quality via Replicate.
                                                </p>
                                                <div className="flex items-center gap-3 text-[10px] text-neutral-500">
                                                    <span>Image-to-Video</span>
                                                    <span>•</span>
                                                    <span>Text-to-Video</span>
                                                    <span>•</span>
                                                    <span>Speed Optimized</span>
                                                </div>
                                            </div>
                                            <button
                                                onClick={() => {
                                                    if (isAdded) return;
                                                    onAddReplicate({
                                                        id: 'bytedance/seedance-2.0-fast',
                                                        name: 'Seedance 2.0 Fast',
                                                        owner: 'bytedance',
                                                        description: 'ByteDance Seedance 2.0 Fast — speed-optimized video generation via Replicate',
                                                        provider: 'replicate',
                                                        inputSchema: {
                                                            duration: { values: [5, 10, 15], default: 5 },
                                                        },
                                                        pricing: {
                                                            usd_per_second: 0.057,
                                                            last_known_usd_per_second: 0.057,
                                                            pricing_note: '~89s H100 compute per 5s output @ $0.0032/sec',
                                                        },
                                                        creditCost: 12,
                                                    });
                                                }}
                                                disabled={isAdded}
                                                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors flex-shrink-0 ${
                                                    isAdded
                                                        ? 'bg-neutral-700/50 text-neutral-500 cursor-not-allowed'
                                                        : 'bg-pink-600 hover:bg-pink-500 text-white'
                                                }`}
                                            >
                                                {isAdded ? (
                                                    <><Check size={16} /> Added</>
                                                ) : (
                                                    <><Plus size={16} /> Add Model</>
                                                )}
                                            </button>
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* Info box */}
                            <div className="p-4 rounded-xl bg-purple-500/5 border border-purple-500/15">
                                <div className="flex items-start gap-3">
                                    <AlertTriangle size={16} className="text-purple-400 mt-0.5 flex-shrink-0" />
                                    <div className="text-xs text-neutral-400 space-y-1">
                                        <p className="font-medium text-purple-300">Atlas Cloud API Key Required</p>
                                        <p>Make sure your Atlas Cloud API key is configured in the <strong className="text-neutral-300">Configuration</strong> tab before using this model.</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {activeTab === 'manual' && (
                    <form onSubmit={handleManualSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
                        {/* Curl Import */}
                        <div className="bg-neutral-800/50 p-4 rounded-xl border border-neutral-800">
                            <div className="space-y-2">
                                <label className="text-sm font-medium text-neutral-300">Import from cURL</label>
                                <div className="flex gap-2">
                                    <textarea
                                        value={curlInput}
                                        onChange={(e) => setCurlInput(e.target.value)}
                                        placeholder="Paste curl command here to auto-fill..."
                                        className="flex-1 bg-neutral-900 border border-neutral-700 rounded-lg px-3 py-2 text-neutral-200 focus:outline-none focus:border-indigo-500 font-mono text-xs h-20 resize-none"
                                    />
                                    <button
                                        type="button"
                                        onClick={handleParseCurl}
                                        className="px-4 bg-neutral-700 hover:bg-neutral-600 rounded-lg text-white font-medium text-sm transition-colors"
                                    >
                                        Import
                                    </button>
                                </div>
                                <p className="text-xs text-neutral-500">Auto-fills Model ID, Name, and Type from request body.</p>
                            </div>
                        </div>

                        <div className="grid gap-6 md:grid-cols-2">
                            <div className="space-y-2">
                                <label className="text-sm font-medium text-neutral-300">Model ID <span className="text-red-500">*</span></label>
                                <input
                                    type="text"
                                    required
                                    value={manualId}
                                    onChange={(e) => setManualId(e.target.value)}
                                    placeholder="vendor/model-name"
                                    className="w-full bg-neutral-800 border border-neutral-700 rounded-lg px-4 py-2.5 text-neutral-200 focus:outline-none focus:border-indigo-500 font-mono text-sm"
                                />
                                <p className="text-xs text-neutral-500">The exact API model ID string</p>
                            </div>

                            <div className="space-y-2">
                                <label className="text-sm font-medium text-neutral-300">Display Name <span className="text-red-500">*</span></label>
                                <input
                                    type="text"
                                    required
                                    value={manualName}
                                    onChange={(e) => setManualName(e.target.value)}
                                    placeholder="My Custom Model"
                                    className="w-full bg-neutral-800 border border-neutral-700 rounded-lg px-4 py-2.5 text-neutral-200 focus:outline-none focus:border-indigo-500"
                                />
                            </div>

                            <div className="col-span-2 space-y-2">
                                <label className="text-sm font-medium text-neutral-300">Description</label>
                                <input
                                    type="text"
                                    value={manualDescription}
                                    onChange={(e) => setManualDescription(e.target.value)}
                                    placeholder="Brief description of the model..."
                                    className="w-full bg-neutral-800 border border-neutral-700 rounded-lg px-4 py-2.5 text-neutral-200 focus:outline-none focus:border-indigo-500"
                                />
                            </div>

                            <div className="space-y-2">
                                <label className="text-sm font-medium text-neutral-300">Type <span className="text-red-500">*</span></label>
                                <select
                                    value={manualType}
                                    onChange={(e) => setManualType(e.target.value as any)}
                                    className="w-full bg-neutral-800 border border-neutral-700 rounded-lg px-4 py-2.5 text-neutral-200 focus:outline-none focus:border-indigo-500"
                                >
                                    <option value="text">Text Model</option>
                                    <option value="image">Image Model</option>
                                    <option value="video">Video Model</option>
                                </select>
                            </div>

                            {manualType === 'video' && (
                                <div className="space-y-2">
                                    <label className="text-sm font-medium text-neutral-300">Video Provider <span className="text-red-500">*</span></label>
                                    <select
                                        value={manualProvider}
                                        onChange={(e) => setManualProvider(e.target.value as any)}
                                        className="w-full bg-neutral-800 border border-neutral-700 rounded-lg px-4 py-2.5 text-neutral-200 focus:outline-none focus:border-indigo-500"
                                    >
                                        <option value="replicate">Replicate</option>
                                        <option value="atlas-cloud">Atlas Cloud (WAN 2.6)</option>
                                    </select>
                                </div>
                            )}

                            <div className="space-y-2">
                                <label className="text-sm font-medium text-neutral-300">Context Length (tokens)</label>
                                <input
                                    type="number"
                                    value={manualContext}
                                    onChange={(e) => setManualContext(e.target.value)}
                                    placeholder="e.g. 128000"
                                    className="w-full bg-neutral-800 border border-neutral-700 rounded-lg px-4 py-2.5 text-neutral-200 focus:outline-none focus:border-indigo-500"
                                />
                            </div>

                            <div className="col-span-2 border-t border-neutral-800 pt-6">
                                <h3 className="text-sm font-medium text-white mb-4">Pricing (Optional)</h3>
                                <div className="grid gap-4 md:grid-cols-3">
                                    <div className="space-y-2">
                                        <label className="text-xs text-neutral-400">Prompt ($/1M tokens)</label>
                                        <input
                                            type="text"
                                            value={manualPricingPrompt}
                                            onChange={(e) => setManualPricingPrompt(e.target.value)}
                                            placeholder="0.000001"
                                            className="w-full bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-neutral-200 focus:outline-none focus:border-indigo-500 text-sm"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs text-neutral-400">Completion ($/1M tokens)</label>
                                        <input
                                            type="text"
                                            value={manualPricingCompletion}
                                            onChange={(e) => setManualPricingCompletion(e.target.value)}
                                            placeholder="0.000001"
                                            className="w-full bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-neutral-200 focus:outline-none focus:border-indigo-500 text-sm"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <label className="text-xs text-neutral-400">Image ($/image)</label>
                                        <input
                                            type="text"
                                            value={manualPricingImage}
                                            onChange={(e) => setManualPricingImage(e.target.value)}
                                            placeholder="0.04"
                                            className="w-full bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-neutral-200 focus:outline-none focus:border-indigo-500 text-sm"
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="pt-4 flex justify-end">
                            <button
                                type="submit"
                                className="px-6 py-2.5 bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 shadow-lg shadow-purple-500/25 rounded-lg text-white font-medium transition-colors"
                            >
                                Add Model
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </div >
    )
}

// ── SVG Area Chart Component ──────────────────────────────────

function AreaChart({ data, valueKey, color = 'cyan', height = 100 }: {
    data: Array<Record<string, any>>;
    valueKey: string;
    color?: string;
    height?: number;
}) {
    if (!data || data.length === 0) return null;

    const values = data.map(d => Number(d[valueKey]) || 0);
    const maxVal = Math.max(...values, 1);
    const w = 100; // SVG viewBox width percentage
    const h = height;
    const padding = 2;

    // Generate path points
    const points = values.map((v, i) => {
        const x = padding + (i / Math.max(values.length - 1, 1)) * (w - padding * 2);
        const y = h - padding - (v / maxVal) * (h - padding * 2);
        return { x, y };
    });

    // SVG path for line
    const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ');
    // SVG path for filled area
    const areaPath = `${linePath} L${points[points.length - 1].x},${h} L${points[0].x},${h} Z`;

    const colorMap: Record<string, { stroke: string; fill: string; dot: string }> = {
        cyan: { stroke: '#06b6d4', fill: 'rgba(6,182,212,0.12)', dot: '#22d3ee' },
        emerald: { stroke: '#10b981', fill: 'rgba(16,185,129,0.12)', dot: '#34d399' },
        violet: { stroke: '#8b5cf6', fill: 'rgba(139,92,246,0.12)', dot: '#a78bfa' },
        amber: { stroke: '#f59e0b', fill: 'rgba(245,158,11,0.12)', dot: '#fbbf24' },
        pink: { stroke: '#ec4899', fill: 'rgba(236,72,153,0.12)', dot: '#f472b6' },
    };
    const c = colorMap[color] || colorMap.cyan;

    return (
        <div className="relative" style={{ height }}>
            <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="w-full h-full">
                {/* Grid lines */}
                {[0.25, 0.5, 0.75].map(pct => (
                    <line key={pct} x1={padding} y1={h - padding - pct * (h - padding * 2)} x2={w - padding} y2={h - padding - pct * (h - padding * 2)} stroke="rgba(255,255,255,0.04)" strokeWidth="0.3" />
                ))}
                {/* Gradient fill */}
                <defs>
                    <linearGradient id={`area-grad-${color}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={c.fill.replace('0.12', '0.25')} />
                        <stop offset="100%" stopColor={c.fill.replace('0.12', '0.02')} />
                    </linearGradient>
                </defs>
                <path d={areaPath} fill={`url(#area-grad-${color})`} />
                {/* Line */}
                <path d={linePath} fill="none" stroke={c.stroke} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                {/* Dots for non-zero points */}
                {points.map((p, i) => values[i] > 0 ? (
                    <circle key={i} cx={p.x} cy={p.y} r="1.5" fill={c.dot} opacity="0.8" />
                ) : null)}
                {/* Last point highlight */}
                {points.length > 0 && values[values.length - 1] > 0 && (
                    <>
                        <circle cx={points[points.length - 1].x} cy={points[points.length - 1].y} r="3" fill={c.dot} opacity="0.3" />
                        <circle cx={points[points.length - 1].x} cy={points[points.length - 1].y} r="2" fill={c.dot} />
                    </>
                )}
            </svg>
            {/* X-axis labels */}
            <div className="flex justify-between mt-1 px-1">
                <span className="text-[8px] text-neutral-600">{data[0]?.date?.slice(5) || ''}</span>
                <span className="text-[8px] text-neutral-600">{data[Math.floor(data.length / 2)]?.date?.slice(5) || ''}</span>
                <span className="text-[8px] text-neutral-500">{data[data.length - 1]?.date?.slice(5) || ''}</span>
            </div>
        </div>
    );
}