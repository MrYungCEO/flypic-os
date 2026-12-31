'use client';

import React from 'react';
import {
  X,
  Download,
  RefreshCw,
  ZoomIn,
  ZoomOut,
  ExternalLink,
} from 'lucide-react';
import { Button } from '../ui/Button';
import type { StoryboardHook } from '@/hooks/useStoryboard';

// ═══════════════════════════════════════════════════════════════
// IMAGE PREVIEW MODAL
// ═══════════════════════════════════════════════════════════════

interface ImagePreviewModalProps {
  hook: StoryboardHook;
  onRegenerate?: () => void;
}

export const ImagePreviewModal: React.FC<ImagePreviewModalProps> = ({
  hook,
  onRegenerate,
}) => {
  const { state, closeImagePreview } = hook;
  const { showImagePreview, previewImageUrl, previewSceneId } = state;

  if (!showImagePreview || !previewImageUrl) return null;

  const handleDownload = async () => {
    try {
      const response = await fetch(previewImageUrl);
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `scene-${previewSceneId || 'image'}.png`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (error) {
      console.error('Failed to download image:', error);
    }
  };

  const handleOpenInNewTab = () => {
    window.open(previewImageUrl, '_blank');
  };

  return (
    <div
      className="fixed inset-0 bg-black/90 backdrop-blur-md z-50 flex items-center justify-center p-4"
      onClick={closeImagePreview}
    >
      {/* Close Button */}
      <button
        onClick={closeImagePreview}
        className="absolute top-4 right-4 p-3 bg-neutral-900/80 hover:bg-neutral-800 rounded-xl text-neutral-400 hover:text-white transition-colors z-10"
      >
        <X className="w-6 h-6" />
      </button>

      {/* Toolbar */}
      <div className="absolute top-4 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-neutral-900/80 rounded-xl p-2 z-10">
        <Button
          variant="ghost"
          size="sm"
          onClick={handleDownload}
          className="text-neutral-400 hover:text-white gap-2"
        >
          <Download className="w-4 h-4" />
          Download
        </Button>
        <div className="w-px h-6 bg-neutral-700" />
        <Button
          variant="ghost"
          size="sm"
          onClick={handleOpenInNewTab}
          className="text-neutral-400 hover:text-white gap-2"
        >
          <ExternalLink className="w-4 h-4" />
          Open
        </Button>
        {onRegenerate && (
          <>
            <div className="w-px h-6 bg-neutral-700" />
            <Button
              variant="ghost"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                closeImagePreview();
                onRegenerate();
              }}
              className="text-amber-400 hover:text-amber-300 gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              Regenerate
            </Button>
          </>
        )}
      </div>

      {/* Image */}
      <div
        className="max-w-[90vw] max-h-[85vh] relative"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={previewImageUrl}
          alt="Scene Preview"
          className="max-w-full max-h-[85vh] rounded-xl shadow-2xl object-contain"
        />
      </div>
    </div>
  );
};

export default ImagePreviewModal;
