'use client';

import React from 'react';
import {
  FileText,
  Edit3,
  Save,
  X,
  Scissors,
  RefreshCw,
  Wand2,
  Loader2,
} from 'lucide-react';
import { Button } from '../ui/Button';
import { StoryboardProject } from '@/types/storyboard';
import type { StoryboardHook } from '@/hooks/useStoryboard';

// ═══════════════════════════════════════════════════════════════
// SCRIPT EDITOR COMPONENT
// ═══════════════════════════════════════════════════════════════

interface ScriptEditorProps {
  project: StoryboardProject;
  hook: StoryboardHook;
  onGenerateScript: () => void;
  onSplitScenes: () => void;
  isGenerating: boolean;
  isSplitting: boolean;
}

export const ScriptEditor: React.FC<ScriptEditorProps> = ({
  project,
  hook,
  onGenerateScript,
  onSplitScenes,
  isGenerating,
  isSplitting,
}) => {
  const {
    state,
    startEditingScript,
    cancelEditingScript,
    updateScriptDraft,
    saveScript,
  } = hook;

  const { isEditingScript, scriptDraft } = state;

  // No script yet state
  if (!project.script) {
    return (
      <div className="bg-neutral-900/50 rounded-xl border border-neutral-800 overflow-hidden">
        <div className="p-6 border-b border-neutral-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center">
              <FileText className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Script</h3>
              <p className="text-xs text-neutral-500">Generate a script from your premise</p>
            </div>
          </div>
        </div>

        <div className="p-8 flex flex-col items-center justify-center text-center">
          <div className="w-16 h-16 rounded-2xl bg-neutral-800/50 flex items-center justify-center mb-4">
            <Wand2 className="w-8 h-8 text-neutral-600" />
          </div>
          <h4 className="text-lg font-medium text-neutral-300 mb-2">No Script Yet</h4>
          <p className="text-sm text-neutral-500 max-w-md mb-6">
            Click the button below to generate a professional script based on your story premise.
          </p>
          <Button
            onClick={onGenerateScript}
            disabled={isGenerating || !project.prompt}
            className="bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white shadow-lg shadow-amber-500/20 gap-2"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Generating Script...
              </>
            ) : (
              <>
                <Wand2 className="w-4 h-4" />
                Generate Script
              </>
            )}
          </Button>
          {!project.prompt && (
            <p className="text-xs text-amber-400 mt-3">
              Please add a story premise in project settings first
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="bg-neutral-900/50 rounded-xl border border-neutral-800 overflow-hidden">
      {/* Header */}
      <div className="p-4 border-b border-neutral-800 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-amber-500/20 flex items-center justify-center">
            <FileText className="w-4 h-4 text-amber-400" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Script</h3>
            <p className="text-[10px] text-neutral-500">
              {project.script.split('\n').length} lines
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isEditingScript ? (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => startEditingScript(project.script || '')}
                className="text-neutral-400 hover:text-white gap-2"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Edit
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={onGenerateScript}
                disabled={isGenerating}
                className="text-neutral-400 hover:text-amber-400 gap-2"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
                Regenerate
              </Button>
              {project.scenes.length === 0 ? (
                <Button
                  size="sm"
                  onClick={onSplitScenes}
                  disabled={isSplitting}
                  className="bg-amber-500/20 text-amber-400 hover:bg-amber-500/30 border border-amber-500/30 gap-2"
                >
                  {isSplitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Splitting...
                    </>
                  ) : (
                    <>
                      <Scissors className="w-3.5 h-3.5" />
                      Split into Scenes
                    </>
                  )}
                </Button>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onSplitScenes}
                  disabled={isSplitting}
                  className="text-neutral-400 hover:text-amber-400 gap-2"
                >
                  <Scissors className={`w-3.5 h-3.5 ${isSplitting ? 'animate-spin' : ''}`} />
                  Re-split
                </Button>
              )}
            </>
          ) : (
            <>
              <Button
                size="sm"
                onClick={() => saveScript(project.id)}
                className="bg-green-500/20 text-green-400 hover:bg-green-500/30 border border-green-500/30 gap-2"
              >
                <Save className="w-3.5 h-3.5" />
                Save
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={cancelEditingScript}
                className="text-neutral-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Content */}
      <div className="p-4">
        {isEditingScript ? (
          <div className="space-y-4">
            <textarea
              value={scriptDraft}
              onChange={(e) => updateScriptDraft(e.target.value)}
              className="w-full bg-neutral-950 border border-neutral-700 rounded-xl p-4 text-neutral-200 text-sm focus:outline-none focus:border-amber-500 min-h-[400px] resize-y font-mono leading-relaxed"
              placeholder="Write your script here..."
            />
            <div className="bg-neutral-800/50 rounded-lg p-3 border border-neutral-700">
              <p className="text-xs text-neutral-400 mb-2">Formatting Guide:</p>
              <div className="text-[11px] text-neutral-500 font-mono space-y-1">
                <p>## Scene 1: [Title]</p>
                <p>**Visual:** Description of what appears</p>
                <p>**Voiceover:** "Narration text"</p>
                <p>**Duration:** X seconds</p>
              </div>
            </div>
          </div>
        ) : (
          <pre className="text-sm text-neutral-300 whitespace-pre-wrap leading-relaxed font-sans bg-neutral-950/50 rounded-xl p-4 border border-neutral-800 max-h-[500px] overflow-y-auto custom-scrollbar">
            {project.script}
          </pre>
        )}
      </div>
    </div>
  );
};

export default ScriptEditor;
