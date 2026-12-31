export interface Theme {
    id: string;
    name: string;
    type: 'dynamic' | 'static';
    variant?: 'dither' | 'liquid'; // Differentiates dynamic renderers
    className?: string; // CSS class for static background (e.g. 'bg-neutral-900' or gradient)
    isLight?: boolean; // True for light/white themes - affects text contrast
    colors: [number, number, number]; // RGB 0-1 (Used for Dither OR fallback/accent)
    waveSpeed: number;
    waveFrequency: number;
    waveAmplitude: number;
    colorNum: number;
    pixelSize: number;
    uiColors: {
        textPrimary: string;
        textSecondary: string;
        textHighlight: string;
        border: string;
        bgPrimary: string;
        bgSecondary: string;
        bgHighlight: string;
        buttonGradient: string;
        buttonHover: string;
        textGradient: string;
        ring: string;
        shadow: string;
        accent: string;
        icon: string;
        iconGroupHover: string;
    }
}

export const THEMES: Theme[] = [
    {
        id: 'default',
        name: 'Nano Purple',
        type: 'dynamic',
        colors: [0.443, 0.059, 0.702],
        waveSpeed: 0.05,
        waveFrequency: 3,
        waveAmplitude: 0.3,
        colorNum: 4,
        pixelSize: 1,
        uiColors: {
            textPrimary: 'text-purple-400',
            textSecondary: 'text-purple-300',
            textHighlight: 'text-purple-200',
            border: 'border-purple-500/50',
            bgPrimary: 'bg-purple-500',
            bgSecondary: 'bg-purple-900/20',
            bgHighlight: 'bg-purple-600',
            buttonGradient: 'from-purple-600 to-indigo-600',
            buttonHover: 'hover:from-purple-500 hover:to-indigo-500',
            textGradient: 'from-purple-200 to-indigo-200',
            ring: 'ring-purple-500',
            shadow: 'shadow-purple-500/25',
            accent: 'accent-purple-500',
            icon: 'text-purple-400',
            iconGroupHover: 'group-hover:text-purple-400'
        }
    },
    {
        id: 'neon-cyber',
        name: 'Neon Cyber',
        type: 'dynamic',
        colors: [0.0, 1.0, 1.0],
        waveSpeed: 0.1,
        waveFrequency: 5,
        waveAmplitude: 0.5,
        colorNum: 2,
        pixelSize: 3,
        uiColors: {
            textPrimary: 'text-cyan-400',
            textSecondary: 'text-cyan-300',
            textHighlight: 'text-cyan-200',
            border: 'border-cyan-500/50',
            bgPrimary: 'bg-cyan-500',
            bgSecondary: 'bg-cyan-900/20',
            bgHighlight: 'bg-cyan-600',
            buttonGradient: 'from-cyan-600 to-blue-600',
            buttonHover: 'hover:from-cyan-500 hover:to-blue-500',
            textGradient: 'from-cyan-200 to-blue-200',
            ring: 'ring-cyan-500',
            shadow: 'shadow-cyan-500/25',
            accent: 'accent-cyan-500',
            icon: 'text-cyan-400',
            iconGroupHover: 'group-hover:text-cyan-400'
        }
    },
    {
        id: 'deep-space',
        name: 'Deep Space',
        type: 'dynamic',
        colors: [0.05, 0.1, 0.2],
        waveSpeed: 0.02,
        waveFrequency: 1,
        waveAmplitude: 0.2,
        colorNum: 8,
        pixelSize: 1,
        uiColors: {
            textPrimary: 'text-blue-400',
            textSecondary: 'text-blue-300',
            textHighlight: 'text-blue-200',
            border: 'border-blue-500/50',
            bgPrimary: 'bg-blue-500',
            bgSecondary: 'bg-blue-900/20',
            bgHighlight: 'bg-blue-600',
            buttonGradient: 'from-blue-600 to-violet-600',
            buttonHover: 'hover:from-blue-500 hover:to-violet-500',
            textGradient: 'from-blue-200 to-violet-200',
            ring: 'ring-blue-500',
            shadow: 'shadow-blue-500/25',
            accent: 'accent-blue-500',
            icon: 'text-blue-400',
            iconGroupHover: 'group-hover:text-blue-400'
        }
    },
    {
        id: 'matrix',
        name: 'The Matrix',
        type: 'dynamic',
        colors: [0.0, 0.8, 0.1],
        waveSpeed: 0.08,
        waveFrequency: 8,
        waveAmplitude: 0.1,
        colorNum: 2,
        pixelSize: 4,
        uiColors: {
            textPrimary: 'text-green-400',
            textSecondary: 'text-green-300',
            textHighlight: 'text-green-200',
            border: 'border-green-500/50',
            bgPrimary: 'bg-green-500',
            bgSecondary: 'bg-green-900/20',
            bgHighlight: 'bg-green-600',
            buttonGradient: 'from-green-600 to-emerald-600',
            buttonHover: 'hover:from-green-500 hover:to-emerald-500',
            textGradient: 'from-green-200 to-emerald-200',
            ring: 'ring-green-500',
            shadow: 'shadow-green-500/25',
            accent: 'accent-green-500',
            icon: 'text-green-400',
            iconGroupHover: 'group-hover:text-green-400'
        }
    },
    {
        id: 'crimson-tide',
        name: 'Crimson Tide',
        type: 'dynamic',
        colors: [0.8, 0.1, 0.1],
        waveSpeed: 0.06,
        waveFrequency: 2,
        waveAmplitude: 0.4,
        colorNum: 3,
        pixelSize: 2,
        uiColors: {
            textPrimary: 'text-red-400',
            textSecondary: 'text-red-300',
            textHighlight: 'text-red-200',
            border: 'border-red-500/50',
            bgPrimary: 'bg-red-500',
            bgSecondary: 'bg-red-900/20',
            bgHighlight: 'bg-red-600',
            buttonGradient: 'from-red-600 to-orange-600',
            buttonHover: 'hover:from-red-500 hover:to-orange-500',
            textGradient: 'from-red-200 to-orange-200',
            ring: 'ring-red-500',
            shadow: 'shadow-red-500/25',
            accent: 'accent-red-500',
            icon: 'text-red-400',
            iconGroupHover: 'group-hover:text-red-400'
        }
    },
    {
        id: 'golden-hour',
        name: 'Golden Hour',
        type: 'dynamic',
        colors: [1.0, 0.7, 0.2],
        waveSpeed: 0.04,
        waveFrequency: 2,
        waveAmplitude: 0.2,
        colorNum: 5,
        pixelSize: 1,
        uiColors: {
            textPrimary: 'text-yellow-400',
            textSecondary: 'text-yellow-300',
            textHighlight: 'text-yellow-200',
            border: 'border-yellow-500/50',
            bgPrimary: 'bg-yellow-500',
            bgSecondary: 'bg-yellow-900/20',
            bgHighlight: 'bg-yellow-600',
            buttonGradient: 'from-yellow-600 to-orange-600',
            buttonHover: 'hover:from-yellow-500 hover:to-orange-500',
            textGradient: 'from-yellow-200 to-orange-200',
            ring: 'ring-yellow-500',
            shadow: 'shadow-yellow-500/25',
            accent: 'accent-yellow-500',
            icon: 'text-yellow-400',
            iconGroupHover: 'group-hover:text-yellow-400'
        }
    },
    {
        id: 'liquid-ether',
        name: 'Liquid Ether',
        type: 'dynamic',
        variant: 'liquid',
        colors: [0.322, 0.153, 1.0], // #5227FF equivalent RGB
        waveSpeed: 0.5,
        waveFrequency: 1,
        waveAmplitude: 1,
        colorNum: 3,
        pixelSize: 1,
        uiColors: {
            textPrimary: 'text-violet-300',
            textSecondary: 'text-violet-200',
            textHighlight: 'text-white',
            border: 'border-violet-500/50',
            bgPrimary: 'bg-[#5227FF]',
            bgSecondary: 'bg-violet-900/30',
            bgHighlight: 'bg-violet-600',
            buttonGradient: 'from-[#5227FF] to-[#B19EEF]',
            buttonHover: 'hover:from-[#4217EF] hover:to-[#A18EEF]',
            textGradient: 'from-[#FF9FFC] to-[#B19EEF]',
            ring: 'ring-[#FF9FFC]',
            shadow: 'shadow-violet-500/30',
            accent: 'accent-[#FF9FFC]',
            icon: 'text-[#B19EEF]',
            iconGroupHover: 'group-hover:text-white'
        }
    },
    // --- STATIC THEMES ---
    {
        id: 'void-gradient',
        name: 'Void',
        type: 'static',
        className: 'bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-neutral-900 via-[#0f0418] to-black',
        colors: [0.1, 0.0, 0.2], // Deep purple fallback
        waveSpeed: 0,
        waveFrequency: 0,
        waveAmplitude: 0,
        colorNum: 1,
        pixelSize: 1,
        uiColors: {
            textPrimary: 'text-purple-200',
            textSecondary: 'text-purple-400',
            textHighlight: 'text-white',
            border: 'border-purple-900/40',
            bgPrimary: 'bg-black/40',
            bgSecondary: 'bg-[#0f0418]',
            bgHighlight: 'bg-purple-900/20',
            buttonGradient: 'from-[#2d0b45] to-[#1a052b]',
            buttonHover: 'hover:from-[#3d0f5e] hover:to-[#2d0b45]',
            textGradient: 'from-purple-200 to-indigo-300',
            ring: 'ring-purple-800',
            shadow: 'shadow-purple-950/50',
            accent: 'accent-purple-500',
            icon: 'text-purple-400',
            iconGroupHover: 'group-hover:text-purple-200'
        }
    },
    {
        id: 'obsidian',
        name: 'Obsidian',
        type: 'static',
        className: 'bg-neutral-950',
        colors: [0.05, 0.05, 0.05], // Fallback
        waveSpeed: 0,
        waveFrequency: 0,
        waveAmplitude: 0,
        colorNum: 1,
        pixelSize: 1,
        uiColors: {
            textPrimary: 'text-neutral-200',
            textSecondary: 'text-neutral-400',
            textHighlight: 'text-white',
            border: 'border-neutral-800',
            bgPrimary: 'bg-neutral-800',
            bgSecondary: 'bg-neutral-900',
            bgHighlight: 'bg-neutral-700',
            buttonGradient: 'from-neutral-800 to-neutral-700',
            buttonHover: 'hover:from-neutral-700 hover:to-neutral-600',
            textGradient: 'from-white to-neutral-400',
            ring: 'ring-neutral-500',
            shadow: 'shadow-black/50',
            accent: 'accent-white',
            icon: 'text-neutral-400',
            iconGroupHover: 'group-hover:text-white'
        }
    },
    {
        id: 'midnight-blue',
        name: 'Midnight',
        type: 'static',
        className: 'bg-[#0f172a]', // Slate-950
        colors: [0.05, 0.1, 0.25],
        waveSpeed: 0,
        waveFrequency: 0,
        waveAmplitude: 0,
        colorNum: 1,
        pixelSize: 1,
        uiColors: {
            textPrimary: 'text-indigo-300',
            textSecondary: 'text-slate-400',
            textHighlight: 'text-indigo-100',
            border: 'border-indigo-900/30',
            bgPrimary: 'bg-indigo-900/50',
            bgSecondary: 'bg-slate-900',
            bgHighlight: 'bg-indigo-800/50',
            buttonGradient: 'from-indigo-900 to-slate-800',
            buttonHover: 'hover:from-indigo-800 hover:to-slate-700',
            textGradient: 'from-indigo-200 to-slate-200',
            ring: 'ring-indigo-500/50',
            shadow: 'shadow-indigo-900/20',
            accent: 'accent-indigo-500',
            icon: 'text-slate-400',
            iconGroupHover: 'group-hover:text-indigo-300'
        }
    },
    // ═══════════════════════ LIGHT THEMES ═══════════════════════
    {
        id: 'arctic-violet',
        name: 'Arctic Violet',
        type: 'static',
        isLight: true,
        className: 'bg-gradient-to-br from-[#F8F7FF] via-white to-violet-50/30',
        colors: [0.97, 0.96, 1.0],
        waveSpeed: 0, waveFrequency: 0, waveAmplitude: 0, colorNum: 1, pixelSize: 1,
        uiColors: {
            textPrimary: 'text-slate-900',
            textSecondary: 'text-slate-500',
            textHighlight: 'text-violet-700',
            border: 'border-violet-200/60',
            bgPrimary: 'bg-white',
            bgSecondary: 'bg-violet-50/40',
            bgHighlight: 'bg-violet-100/50',
            buttonGradient: 'from-violet-600 to-purple-700',
            buttonHover: 'hover:from-violet-700 hover:to-purple-800',
            textGradient: 'from-violet-700 to-purple-600',
            ring: 'ring-violet-500',
            shadow: 'shadow-violet-500/20',
            accent: 'accent-violet-600',
            icon: 'text-violet-600',
            iconGroupHover: 'group-hover:text-violet-700'
        }
    },
    {
        id: 'ocean-breeze',
        name: 'Ocean Breeze',
        type: 'static',
        isLight: true,
        className: 'bg-gradient-to-br from-[#F0F9FF] via-white to-cyan-50/20',
        colors: [0.94, 0.98, 1.0],
        waveSpeed: 0, waveFrequency: 0, waveAmplitude: 0, colorNum: 1, pixelSize: 1,
        uiColors: {
            textPrimary: 'text-slate-800',
            textSecondary: 'text-slate-500',
            textHighlight: 'text-cyan-700',
            border: 'border-cyan-200/50',
            bgPrimary: 'bg-white',
            bgSecondary: 'bg-sky-50/50',
            bgHighlight: 'bg-cyan-100/40',
            buttonGradient: 'from-cyan-600 to-blue-700',
            buttonHover: 'hover:from-cyan-700 hover:to-blue-800',
            textGradient: 'from-cyan-700 to-blue-600',
            ring: 'ring-cyan-500',
            shadow: 'shadow-cyan-500/20',
            accent: 'accent-cyan-600',
            icon: 'text-cyan-600',
            iconGroupHover: 'group-hover:text-cyan-700'
        }
    },
    {
        id: 'ivory-rose',
        name: 'Ivory Rose',
        type: 'static',
        isLight: true,
        className: 'bg-gradient-to-br from-[#FFF8F6] via-white to-rose-50/30',
        colors: [1.0, 0.97, 0.96],
        waveSpeed: 0, waveFrequency: 0, waveAmplitude: 0, colorNum: 1, pixelSize: 1,
        uiColors: {
            textPrimary: 'text-stone-800',
            textSecondary: 'text-stone-500',
            textHighlight: 'text-rose-700',
            border: 'border-rose-200/50',
            bgPrimary: 'bg-white',
            bgSecondary: 'bg-rose-50/40',
            bgHighlight: 'bg-rose-100/50',
            buttonGradient: 'from-rose-600 to-pink-700',
            buttonHover: 'hover:from-rose-700 hover:to-pink-800',
            textGradient: 'from-rose-700 to-pink-600',
            ring: 'ring-rose-500',
            shadow: 'shadow-rose-500/20',
            accent: 'accent-rose-600',
            icon: 'text-rose-600',
            iconGroupHover: 'group-hover:text-rose-700'
        }
    },
    {
        id: 'mint-fresh',
        name: 'Mint Fresh',
        type: 'static',
        isLight: true,
        className: 'bg-gradient-to-br from-[#F0FDF4] via-white to-emerald-50/20',
        colors: [0.94, 0.99, 0.96],
        waveSpeed: 0, waveFrequency: 0, waveAmplitude: 0, colorNum: 1, pixelSize: 1,
        uiColors: {
            textPrimary: 'text-slate-800',
            textSecondary: 'text-slate-500',
            textHighlight: 'text-emerald-700',
            border: 'border-emerald-200/50',
            bgPrimary: 'bg-white',
            bgSecondary: 'bg-emerald-50/40',
            bgHighlight: 'bg-emerald-100/40',
            buttonGradient: 'from-emerald-600 to-teal-700',
            buttonHover: 'hover:from-emerald-700 hover:to-teal-800',
            textGradient: 'from-emerald-700 to-teal-600',
            ring: 'ring-emerald-500',
            shadow: 'shadow-emerald-500/20',
            accent: 'accent-emerald-600',
            icon: 'text-emerald-600',
            iconGroupHover: 'group-hover:text-emerald-700'
        }
    },
    {
        id: 'golden-sand',
        name: 'Golden Sand',
        type: 'static',
        isLight: true,
        className: 'bg-gradient-to-br from-[#FFFBEB] via-white to-amber-50/20',
        colors: [1.0, 0.98, 0.92],
        waveSpeed: 0, waveFrequency: 0, waveAmplitude: 0, colorNum: 1, pixelSize: 1,
        uiColors: {
            textPrimary: 'text-stone-800',
            textSecondary: 'text-stone-500',
            textHighlight: 'text-amber-700',
            border: 'border-amber-200/50',
            bgPrimary: 'bg-white',
            bgSecondary: 'bg-amber-50/40',
            bgHighlight: 'bg-amber-100/40',
            buttonGradient: 'from-amber-600 to-orange-700',
            buttonHover: 'hover:from-amber-700 hover:to-orange-800',
            textGradient: 'from-amber-700 to-orange-600',
            ring: 'ring-amber-500',
            shadow: 'shadow-amber-500/20',
            accent: 'accent-amber-600',
            icon: 'text-amber-600',
            iconGroupHover: 'group-hover:text-amber-700'
        }
    },
    {
        id: 'executive',
        name: 'Executive',
        type: 'static',
        isLight: true,
        className: 'bg-gradient-to-b from-white to-slate-50',
        colors: [0.99, 0.99, 0.98],
        waveSpeed: 0, waveFrequency: 0, waveAmplitude: 0, colorNum: 1, pixelSize: 1,
        uiColors: {
            textPrimary: 'text-slate-900',
            textSecondary: 'text-slate-500',
            textHighlight: 'text-slate-950',
            border: 'border-slate-200/80',
            bgPrimary: 'bg-white',
            bgSecondary: 'bg-slate-50',
            bgHighlight: 'bg-slate-100',
            buttonGradient: 'from-slate-800 to-slate-900',
            buttonHover: 'hover:from-slate-900 hover:to-black',
            textGradient: 'from-slate-900 to-slate-700',
            ring: 'ring-slate-400',
            shadow: 'shadow-slate-300/50',
            accent: 'accent-slate-900',
            icon: 'text-slate-700',
            iconGroupHover: 'group-hover:text-slate-900'
        }
    },
    {
        id: 'crimson-edge',
        name: 'Crimson Edge',
        type: 'static',
        isLight: true,
        className: 'bg-gradient-to-br from-white via-[#FEFEFE] to-red-50/20',
        colors: [1.0, 0.98, 0.98],
        waveSpeed: 0, waveFrequency: 0, waveAmplitude: 0, colorNum: 1, pixelSize: 1,
        uiColors: {
            textPrimary: 'text-slate-900',
            textSecondary: 'text-slate-500',
            textHighlight: 'text-red-700',
            border: 'border-red-200/40',
            bgPrimary: 'bg-white',
            bgSecondary: 'bg-red-50/30',
            bgHighlight: 'bg-red-100/40',
            buttonGradient: 'from-red-600 to-rose-700',
            buttonHover: 'hover:from-red-700 hover:to-rose-800',
            textGradient: 'from-red-700 to-rose-600',
            ring: 'ring-red-500',
            shadow: 'shadow-red-500/20',
            accent: 'accent-red-600',
            icon: 'text-red-600',
            iconGroupHover: 'group-hover:text-red-700'
        }
    }
];

export const DEFAULT_THEME = THEMES.find(t => t.id === 'void-gradient') || THEMES[0];
