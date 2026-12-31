'use client';

import { useState } from 'react';
import { Image, FileImage, Palette, Camera, Trash2, Eye, Download } from 'lucide-react';

interface AssetCardProps {
    id: string;
    name: string;
    type: 'logo' | 'icon' | 'pattern' | 'photo';
    thumbnailUrl: string;
    createdAt: string;
    onDelete?: (id: string) => void;
    onView?: (id: string) => void;
    onDownload?: (id: string) => void;
}

const typeConfig = {
    logo: { icon: Image, color: 'purple', label: 'Logo' },
    icon: { icon: FileImage, color: 'blue', label: 'Icon' },
    pattern: { icon: Palette, color: 'pink', label: 'Pattern' },
    photo: { icon: Camera, color: 'green', label: 'Photo' },
};

export function AssetCard({
    id,
    name,
    type,
    thumbnailUrl,
    createdAt,
    onDelete,
    onView,
    onDownload,
}: AssetCardProps) {
    const [isHovered, setIsHovered] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);

    const config = typeConfig[type];
    const Icon = config.icon;

    const handleDelete = async (e: React.MouseEvent) => {
        e.stopPropagation();
        if (confirm('Are you sure you want to delete this asset?')) {
            setIsDeleting(true);
            await onDelete?.(id);
        }
    };

    const colorClasses = {
        purple: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
        blue: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
        pink: 'bg-pink-500/10 text-pink-400 border-pink-500/20',
        green: 'bg-green-500/10 text-green-400 border-green-500/20',
    };

    return (
        <div
            className={`group relative bg-neutral-800/50 border border-white/10 rounded-xl overflow-hidden transition-all duration-300 ${
                isHovered ? 'border-purple-500/30 shadow-lg shadow-purple-500/10' : ''
            } ${isDeleting ? 'opacity-50 pointer-events-none' : ''}`}
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            onClick={() => onView?.(id)}
        >
            {/* Thumbnail */}
            <div className="aspect-square relative bg-neutral-900/50">
                <img
                    src={thumbnailUrl}
                    alt={name}
                    className="w-full h-full object-cover"
                />
                
                {/* Hover Overlay */}
                <div className={`absolute inset-0 bg-black/60 flex items-center justify-center gap-2 transition-opacity duration-200 ${
                    isHovered ? 'opacity-100' : 'opacity-0'
                }`}>
                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            onView?.(id);
                        }}
                        className="p-2 bg-white/10 hover:bg-white/20 rounded-lg transition-colors"
                    >
                        <Eye className="w-5 h-5 text-white" />
                    </button>
                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            onDownload?.(id);
                        }}
                        className="p-2 bg-white/10 hover:bg-white/20 rounded-lg transition-colors"
                    >
                        <Download className="w-5 h-5 text-white" />
                    </button>
                    <button
                        onClick={handleDelete}
                        className="p-2 bg-red-500/20 hover:bg-red-500/30 rounded-lg transition-colors"
                    >
                        <Trash2 className="w-5 h-5 text-red-400" />
                    </button>
                </div>
            </div>

            {/* Info */}
            <div className="p-3">
                <div className="flex items-center justify-between mb-1">
                    <h4 className="text-sm font-medium text-white truncate flex-1 mr-2">
                        {name}
                    </h4>
                    <span className={`px-2 py-0.5 rounded text-xs font-medium border ${colorClasses[config.color as keyof typeof colorClasses]}`}>
                        {config.label}
                    </span>
                </div>
                <p className="text-xs text-neutral-500">
                    {new Date(createdAt).toLocaleDateString()}
                </p>
            </div>
        </div>
    );
}

export default AssetCard;
