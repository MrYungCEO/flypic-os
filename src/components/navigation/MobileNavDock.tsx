'use client';

import { motion, useMotionValue, useSpring, useTransform, AnimatePresence } from 'framer-motion';
import { useState, useRef, useEffect, ReactNode } from 'react';
import {
    Workflow, Calendar, Bot, Palette, Image as ImageIcon, Settings, X, Menu,
    Sparkles, Zap, Clock, MessageSquare, FolderOpen, Plus, Home, Grid3X3,
    ChevronUp, Layers, Send, History, Star, Users, Briefcase, PenTool
} from 'lucide-react';
import './MobileNavDock.css';

// Types
export type NavSection = 'home' | 'workflows' | 'scheduler' | 'design-agent' | 'canvas' | 'assets' | 'characters' | 'projects' | 'settings';

interface NavItem {
    id: NavSection;
    icon: ReactNode;
    label: string;
    description: string;
    gradient: string;
    shortcuts?: { icon: ReactNode; label: string; action: string }[];
}

interface MobileNavDockProps {
    activeSection: NavSection;
    onNavigate: (section: NavSection) => void;
    onAction?: (action: string) => void;
}

const NAV_ITEMS: NavItem[] = [
    {
        id: 'home',
        icon: <Home className="w-5 h-5" />,
        label: 'Home',
        description: 'Dashboard overview',
        gradient: 'from-violet-500 to-purple-500',
    },
    {
        id: 'workflows',
        icon: <Workflow className="w-5 h-5" />,
        label: 'Workflows',
        description: 'Visual workflow builder',
        gradient: 'from-blue-500 to-cyan-500',
        shortcuts: [
            { icon: <Plus className="w-4 h-4" />, label: 'New', action: 'workflow:new' },
            { icon: <FolderOpen className="w-4 h-4" />, label: 'Open', action: 'workflow:open' },
            { icon: <History className="w-4 h-4" />, label: 'Recent', action: 'workflow:recent' },
        ]
    },
    {
        id: 'scheduler',
        icon: <Calendar className="w-5 h-5" />,
        label: 'Schedule',
        description: 'Automation scheduler',
        gradient: 'from-emerald-500 to-teal-500',
        shortcuts: [
            { icon: <Plus className="w-4 h-4" />, label: 'Schedule', action: 'schedule:new' },
            { icon: <Clock className="w-4 h-4" />, label: 'Upcoming', action: 'schedule:upcoming' },
        ]
    },
    {
        id: 'design-agent',
        icon: <Bot className="w-5 h-5" />,
        label: 'Design AI',
        description: 'Interactive design agent',
        gradient: 'from-pink-500 to-rose-500',
        shortcuts: [
            { icon: <MessageSquare className="w-4 h-4" />, label: 'Chat', action: 'agent:chat' },
            { icon: <Sparkles className="w-4 h-4" />, label: 'Generate', action: 'agent:generate' },
        ]
    },
    {
        id: 'canvas',
        icon: <PenTool className="w-5 h-5" />,
        label: 'Canvas',
        description: 'Vector editor & tracer',
        gradient: 'from-fuchsia-500 to-purple-500',
    },
    {
        id: 'assets',
        icon: <ImageIcon className="w-5 h-5" />,
        label: 'Assets',
        description: 'Brand assets library',
        gradient: 'from-amber-500 to-orange-500',
    },
    {
        id: 'characters',
        icon: <Users className="w-5 h-5" />,
        label: 'Characters',
        description: 'Manage AI characters',
        gradient: 'from-purple-500 to-violet-500',
        shortcuts: [
            { icon: <Plus className="w-4 h-4" />, label: 'New', action: 'character:new' },
            { icon: <FolderOpen className="w-4 h-4" />, label: 'Browse', action: 'character:browse' },
        ]
    },
    {
        id: 'projects',
        icon: <Briefcase className="w-5 h-5" />,
        label: 'Projects',
        description: 'Your creative projects',
        gradient: 'from-indigo-500 to-blue-500',
        shortcuts: [
            { icon: <Plus className="w-4 h-4" />, label: 'New', action: 'project:new' },
            { icon: <FolderOpen className="w-4 h-4" />, label: 'Browse', action: 'project:browse' },
        ]
    },
    {
        id: 'settings',
        icon: <Settings className="w-5 h-5" />,
        label: 'Settings',
        description: 'Brand & preferences',
        gradient: 'from-slate-500 to-zinc-500',
    },
];

// Dock Item Component
function DockNavItem({ 
    item, 
    isActive, 
    isExpanded,
    mouseX,
    index,
    onSelect,
    onExpand,
    onAction
}: { 
    item: NavItem;
    isActive: boolean;
    isExpanded: boolean;
    mouseX: any;
    index: number;
    onSelect: () => void;
    onExpand: () => void;
    onAction?: (action: string) => void;
}) {
    const ref = useRef<HTMLDivElement>(null);
    const baseSize = 56;
    const magnification = 72;
    const distance = 150;

    const mouseDistance = useTransform(mouseX, (val: number) => {
        const rect = ref.current?.getBoundingClientRect() ?? { x: 0, width: baseSize };
        return val - rect.x - baseSize / 2;
    });

    const targetSize = useTransform(
        mouseDistance, 
        [-distance, 0, distance], 
        [baseSize, magnification, baseSize]
    );

    const size = useSpring(targetSize, { mass: 0.1, stiffness: 150, damping: 12 });

    return (
        <div className="dock-nav-item-wrapper">
            <motion.div
                ref={ref}
                style={{ width: size, height: size }}
                className={`dock-nav-item ${isActive ? 'active' : ''} ${isExpanded ? 'expanded' : ''}`}
                onClick={onSelect}
                onContextMenu={(e) => { e.preventDefault(); onExpand(); }}
                whileTap={{ scale: 0.95 }}
            >
                {/* Gradient background on active */}
                {isActive && (
                    <motion.div 
                        className={`absolute inset-0 rounded-2xl bg-gradient-to-br ${item.gradient} opacity-30`}
                        layoutId="activeBackground"
                    />
                )}
                
                {/* Icon */}
                <div className={`dock-nav-icon ${isActive ? 'text-white' : 'text-neutral-400'}`}>
                    {item.icon}
                </div>

                {/* Active indicator dot */}
                {isActive && (
                    <motion.div 
                        className="dock-active-dot"
                        layoutId="activeDot"
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                    />
                )}
            </motion.div>

            {/* Tooltip Label */}
            <AnimatePresence>
                {isExpanded && (
                    <motion.div
                        className="dock-nav-tooltip"
                        initial={{ opacity: 0, y: 10, scale: 0.9 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.9 }}
                        transition={{ duration: 0.15 }}
                    >
                        <div className={`tooltip-header bg-gradient-to-r ${item.gradient}`}>
                            <span className="tooltip-label">{item.label}</span>
                            <span className="tooltip-desc">{item.description}</span>
                        </div>
                        
                        {/* Quick action shortcuts */}
                        {item.shortcuts && item.shortcuts.length > 0 && (
                            <div className="tooltip-shortcuts">
                                {item.shortcuts.map((shortcut, i) => (
                                    <button
                                        key={i}
                                        className="tooltip-shortcut-btn"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onAction?.(shortcut.action);
                                        }}
                                    >
                                        {shortcut.icon}
                                        <span>{shortcut.label}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}

// Quick Action Button (floating above dock)
function QuickActionButton({ onClick }: { onClick: () => void }) {
    return (
        <motion.button
            className="quick-action-fab"
            onClick={onClick}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
        >
            <Sparkles className="w-5 h-5" />
            <span>Create</span>
        </motion.button>
    );
}

// Main Mobile Nav Dock Component
export default function MobileNavDock({ activeSection, onNavigate, onAction }: MobileNavDockProps) {
    const [expandedItem, setExpandedItem] = useState<string | null>(null);
    const [isMinimized, setIsMinimized] = useState(false);
    const [showQuickCreate, setShowQuickCreate] = useState(false);
    const mouseX = useMotionValue(Infinity);

    // Close expanded on outside click
    useEffect(() => {
        const handleClick = () => setExpandedItem(null);
        if (expandedItem) {
            window.addEventListener('click', handleClick);
            return () => window.removeEventListener('click', handleClick);
        }
    }, [expandedItem]);

    return (
        <>
            {/* Quick Create FAB */}
            <AnimatePresence>
                {!isMinimized && (
                    <motion.div
                        className="quick-create-container"
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 20 }}
                    >
                        <QuickActionButton onClick={() => setShowQuickCreate(true)} />
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Main Dock */}
            <motion.div 
                className={`mobile-nav-dock-container ${isMinimized ? 'minimized' : ''}`}
                initial={{ y: 100 }}
                animate={{ y: 0 }}
                transition={{ type: 'spring', damping: 20, stiffness: 300 }}
            >
                {/* Minimize toggle */}
                <button 
                    className="dock-minimize-toggle"
                    onClick={() => setIsMinimized(!isMinimized)}
                >
                    <ChevronUp className={`w-4 h-4 transition-transform ${isMinimized ? 'rotate-180' : ''}`} />
                </button>

                <AnimatePresence>
                    {!isMinimized && (
                        <motion.div
                            className="mobile-nav-dock"
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.9 }}
                            onMouseMove={(e) => mouseX.set(e.pageX)}
                            onMouseLeave={() => mouseX.set(Infinity)}
                        >
                            {/* Glass background */}
                            <div className="dock-glass-bg" />
                            
                            {/* Ambient glow */}
                            <div className="dock-ambient-glow" />

                            {/* Navigation items */}
                            <div className="dock-nav-items">
                                {NAV_ITEMS.map((item, index) => (
                                    <DockNavItem
                                        key={item.id}
                                        item={item}
                                        isActive={activeSection === item.id}
                                        isExpanded={expandedItem === item.id}
                                        mouseX={mouseX}
                                        index={index}
                                        onSelect={() => {
                                            onNavigate(item.id);
                                            setExpandedItem(null);
                                        }}
                                        onExpand={() => setExpandedItem(expandedItem === item.id ? null : item.id)}
                                        onAction={onAction}
                                    />
                                ))}
                            </div>

                            {/* Border glow animation */}
                            <div className="dock-border-glow" />
                        </motion.div>
                    )}
                </AnimatePresence>
            </motion.div>

            {/* Quick Create Modal */}
            <AnimatePresence>
                {showQuickCreate && (
                    <motion.div
                        className="quick-create-modal-overlay"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={() => setShowQuickCreate(false)}
                    >
                        <motion.div
                            className="quick-create-modal"
                            initial={{ y: 50, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={{ y: 50, opacity: 0 }}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="quick-create-header">
                                <Sparkles className="w-5 h-5 text-purple-400" />
                                <span>Quick Create</span>
                                <button onClick={() => setShowQuickCreate(false)} className="ml-auto">
                                    <X className="w-5 h-5 text-neutral-400" />
                                </button>
                            </div>
                            
                            <div className="quick-create-grid">
                                {[
                                    { icon: <Workflow />, label: 'New Workflow', action: 'workflow:new', gradient: 'from-blue-500 to-cyan-500' },
                                    { icon: <Calendar />, label: 'Schedule Run', action: 'schedule:new', gradient: 'from-emerald-500 to-teal-500' },
                                    { icon: <ImageIcon />, label: 'Generate Image', action: 'agent:generate', gradient: 'from-pink-500 to-rose-500' },
                                    { icon: <MessageSquare />, label: 'Chat with AI', action: 'agent:chat', gradient: 'from-violet-500 to-purple-500' },
                                ].map((item, i) => (
                                    <button
                                        key={i}
                                        className="quick-create-item"
                                        onClick={() => {
                                            onAction?.(item.action);
                                            setShowQuickCreate(false);
                                        }}
                                    >
                                        <div className={`quick-create-icon bg-gradient-to-br ${item.gradient}`}>
                                            {item.icon}
                                        </div>
                                        <span>{item.label}</span>
                                    </button>
                                ))}
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    );
}
