'use client';

import { useState } from 'react';
import { Image as ImageIcon, X, Clock, ExternalLink } from 'lucide-react';

export interface HistoryImage {
    url: string;
    prompt?: string;
    createdAt?: string;
}

interface HistoryImageGridProps {
    images: HistoryImage[];
    onImageClick?: (imageUrl: string) => void;
}

export function HistoryImageGrid({ images, onImageClick }: HistoryImageGridProps) {
    const [selectedImage, setSelectedImage] = useState<HistoryImage | null>(null);

    const handleImageClick = (image: HistoryImage) => {
        setSelectedImage(image);
        onImageClick?.(image.url);
    };

    const handleCloseModal = () => {
        setSelectedImage(null);
    };

    const formatDate = (dateString?: string) => {
        if (!dateString) return '';
        try {
            const date = new Date(dateString);
            return date.toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
            }) + ' at ' + date.toLocaleTimeString('en-US', {
                hour: '2-digit',
                minute: '2-digit',
            });
        } catch {
            return dateString;
        }
    };

    const truncatePrompt = (prompt?: string, maxLength: number = 80) => {
        if (!prompt) return 'No description';
        if (prompt.length <= maxLength) return prompt;
        return prompt.slice(0, maxLength) + '...';
    };

    return (
        <>
            {/* Image Grid */}
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 w-full">
                {images.map((image, index) => (
                    <div
                        key={`${image.url}-${index}`}
                        className="group relative aspect-square bg-neutral-900/50 rounded-xl overflow-hidden cursor-pointer border border-white/5 hover:border-purple-500/30 transition-all duration-300"
                        onClick={() => handleImageClick(image)}
                    >
                        {/* Image Thumbnail */}
                        <img
                            src={image.url}
                            alt={image.prompt || 'History image'}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            loading="lazy"
                        />

                        {/* Hover Overlay */}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-end p-3">
                            <div className="flex items-center gap-2 text-white">
                                <ImageIcon className="w-4 h-4 flex-shrink-0" />
                                <span className="text-xs font-medium">View</span>
                            </div>
                        </div>

                        {/* Corner Decoration */}
                        <div className="absolute top-2 right-2 w-6 h-6 bg-black/50 backdrop-blur-sm rounded-md flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                            <ExternalLink className="w-3 h-3 text-white" />
                        </div>
                    </div>
                ))}
            </div>

            {/* Full-size Modal */}
            {selectedImage && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-4"
                    onClick={handleCloseModal}
                >
                    {/* Backdrop */}
                    <div className="absolute inset-0 bg-neutral-950/95 backdrop-blur-sm" />

                    {/* Modal Content */}
                    <div
                        className="relative z-10 max-w-5xl w-full max-h-[90vh] flex flex-col bg-neutral-900/90 rounded-2xl border border-white/10 overflow-hidden shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Header */}
                        <div className="flex items-center justify-between p-4 border-b border-white/10">
                            <div className="flex items-center gap-2">
                                <ImageIcon className="w-5 h-5 text-purple-400" />
                                <span className="text-white font-medium">Image Detail</span>
                            </div>
                            <button
                                onClick={handleCloseModal}
                                className="p-2 hover:bg-white/10 rounded-lg transition-colors"
                                aria-label="Close modal"
                            >
                                <X className="w-5 h-5 text-neutral-400 hover:text-white" />
                            </button>
                        </div>

                        {/* Full Image */}
                        <div className="flex-1 overflow-auto p-4 flex items-center justify-center bg-neutral-950/50">
                            <img
                                src={selectedImage.url}
                                alt={selectedImage.prompt || 'Full size image'}
                                className="max-w-full max-h-[60vh] object-contain rounded-lg"
                            />
                        </div>

                        {/* Metadata Footer */}
                        <div className="p-4 border-t border-white/10 bg-neutral-900/80">
                            {selectedImage.prompt && (
                                <div className="mb-3">
                                    <h3 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-1.5">
                                        Prompt
                                    </h3>
                                    <p className="text-sm text-neutral-200 leading-relaxed">
                                        {selectedImage.prompt}
                                    </p>
                                </div>
                            )}
                            <div className="flex items-center gap-4">
                                {selectedImage.createdAt && (
                                    <div className="flex items-center gap-1.5 text-xs text-neutral-400">
                                        <Clock className="w-3.5 h-3.5" />
                                        <span>{formatDate(selectedImage.createdAt)}</span>
                                    </div>
                                )}
                                <a
                                    href={selectedImage.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex items-center gap-1.5 text-xs text-purple-400 hover:text-purple-300 transition-colors"
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                    <span>Open in new tab</span>
                                </a>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}

export default HistoryImageGrid;
