'use client';

import React, { useState } from 'react';
import {
  X,
  Download,
  Video,
  Settings,
  Play,
  FileText,
  Image as ImageIcon,
  Loader2,
  CheckCircle,
  AlertCircle,
} from 'lucide-react';
import { Button } from '../ui/Button';
import {
  StoryboardProject,
  ExportSettings,
  DEFAULT_EXPORT_SETTINGS,
  getTotalDuration,
  formatDuration,
} from '@/types/storyboard';
import type { StoryboardHook } from '@/hooks/useStoryboard';

// ═══════════════════════════════════════════════════════════════
// EXPORT DIALOG
// ═══════════════════════════════════════════════════════════════

interface ExportDialogProps {
  project: StoryboardProject;
  hook: StoryboardHook;
}

export const ExportDialog: React.FC<ExportDialogProps> = ({
  project,
  hook,
}) => {
  const { state, closeExportDialog } = hook;
  const { showExportDialog } = state;

  const [settings, setSettings] = useState<ExportSettings>(DEFAULT_EXPORT_SETTINGS);
  const [isExporting, setIsExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [exportMessage, setExportMessage] = useState('');

  if (!showExportDialog) return null;

  const totalDuration = getTotalDuration(project.scenes);
  const completedScenes = project.scenes.filter(s => s.imageStatus === 'complete').length;
  const hasAllImages = completedScenes === project.scenes.length;

  const handleExportImages = async () => {
    setIsExporting(true);
    setExportStatus('idle');
    
    try {
      // Create a zip file with all images
      const images = project.scenes
        .filter(s => s.imageUrl)
        .map((s, i) => ({
          url: s.imageUrl!,
          name: `scene_${String(i + 1).padStart(3, '0')}_${s.title.replace(/[^a-z0-9]/gi, '_')}.png`,
        }));

      if (images.length === 0) {
        throw new Error('No images to export');
      }

      // For now, just download images one by one
      for (const img of images) {
        const response = await fetch(img.url);
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = img.name;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        await new Promise(r => setTimeout(r, 300)); // Small delay between downloads
      }

      setExportStatus('success');
      setExportMessage(`Downloaded ${images.length} images`);
    } catch (error: any) {
      setExportStatus('error');
      setExportMessage(error.message || 'Export failed');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportScript = () => {
    if (!project.script) return;
    
    const blob = new Blob([project.script], { type: 'text/markdown' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.replace(/[^a-z0-9]/gi, '_')}_script.md`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  };

  return (
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={closeExportDialog}
    >
      <div
        className="bg-neutral-950 border border-neutral-800 rounded-2xl w-full max-w-xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-neutral-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center">
              <Download className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Export Storyboard</h2>
              <p className="text-xs text-neutral-500">{project.name}</p>
            </div>
          </div>
          <button
            onClick={closeExportDialog}
            className="p-2 hover:bg-neutral-800 rounded-lg transition-colors"
          >
            <X className="w-5 h-5 text-neutral-400" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {/* Project Summary */}
          <div className="bg-neutral-900/50 rounded-xl border border-neutral-800 p-4">
            <h4 className="text-xs font-bold text-neutral-400 uppercase tracking-wider mb-3">
              Project Summary
            </h4>
            <div className="grid grid-cols-3 gap-4 text-center">
              <div>
                <div className="text-2xl font-bold text-white">{project.scenes.length}</div>
                <div className="text-[10px] text-neutral-500 uppercase">Scenes</div>
              </div>
              <div>
                <div className={`text-2xl font-bold ${hasAllImages ? 'text-green-400' : 'text-amber-400'}`}>
                  {completedScenes}/{project.scenes.length}
                </div>
                <div className="text-[10px] text-neutral-500 uppercase">Images Ready</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-white">{formatDuration(totalDuration)}</div>
                <div className="text-[10px] text-neutral-500 uppercase">Runtime</div>
              </div>
            </div>
          </div>

          {/* Export Options */}
          <div className="grid grid-cols-2 gap-4">
            {/* Download Images */}
            <button
              onClick={handleExportImages}
              disabled={isExporting || completedScenes === 0}
              className={`
                p-6 rounded-xl border text-left transition-all group
                ${completedScenes > 0
                  ? 'border-neutral-700 bg-neutral-900 hover:border-amber-500/50 hover:bg-amber-500/5'
                  : 'border-neutral-800 bg-neutral-900/50 opacity-50 cursor-not-allowed'
                }
              `}
            >
              <ImageIcon className="w-8 h-8 text-amber-400 mb-3 group-hover:scale-110 transition-transform" />
              <h3 className="text-sm font-bold text-white mb-1">Download Images</h3>
              <p className="text-[11px] text-neutral-500">
                {completedScenes > 0
                  ? `Get ${completedScenes} scene images`
                  : 'No images generated yet'
                }
              </p>
            </button>

            {/* Download Script */}
            <button
              onClick={handleExportScript}
              disabled={!project.script}
              className={`
                p-6 rounded-xl border text-left transition-all group
                ${project.script
                  ? 'border-neutral-700 bg-neutral-900 hover:border-amber-500/50 hover:bg-amber-500/5'
                  : 'border-neutral-800 bg-neutral-900/50 opacity-50 cursor-not-allowed'
                }
              `}
            >
              <FileText className="w-8 h-8 text-amber-400 mb-3 group-hover:scale-110 transition-transform" />
              <h3 className="text-sm font-bold text-white mb-1">Export Script</h3>
              <p className="text-[11px] text-neutral-500">
                {project.script
                  ? 'Download as Markdown'
                  : 'No script generated yet'
                }
              </p>
            </button>
          </div>

          {/* Video Export (Coming Soon) */}
          <div className="bg-neutral-900/30 rounded-xl border border-dashed border-neutral-700 p-6 text-center">
            <Video className="w-10 h-10 text-neutral-600 mx-auto mb-3" />
            <h3 className="text-sm font-medium text-neutral-400 mb-1">Video Export</h3>
            <p className="text-xs text-neutral-600">
              Full video rendering with effects and voiceover coming soon
            </p>
          </div>

          {/* Status Message */}
          {exportStatus !== 'idle' && (
            <div className={`
              flex items-center gap-2 p-3 rounded-lg
              ${exportStatus === 'success' ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'}
            `}>
              {exportStatus === 'success' ? (
                <CheckCircle className="w-4 h-4" />
              ) : (
                <AlertCircle className="w-4 h-4" />
              )}
              <span className="text-sm">{exportMessage}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 p-6 border-t border-neutral-800 bg-neutral-900/50">
          <Button variant="ghost" onClick={closeExportDialog}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
};

export default ExportDialog;
