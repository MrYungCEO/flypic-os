import React, { useState } from 'react';
import { Film, Plus, Trash2, Loader2, Play, RefreshCw, MoreHorizontal, Wand2, Clock } from 'lucide-react';
import { generateImageFromText, enhancePrompt, generateStoryboardScenarios, generateNextScene } from '../services/geminiService';
import { GeneratedImage, StoryboardFrame } from '../types';
import { Button } from './ui/Button';
import { Switch } from './ui/Switch';
import { PhotoViewer, PhotoViewerImage } from './ui/PhotoViewer';

import { Theme, DEFAULT_THEME } from '@/lib/themes';

interface StoryboardTabProps {
    onImageGenerated: (image: GeneratedImage) => void;
    theme?: Theme;
}

export const StoryboardTab: React.FC<StoryboardTabProps> = ({ onImageGenerated, theme = DEFAULT_THEME }) => {
    const [storyPremise, setStoryPremise] = useState('');
    const [artStyle, setArtStyle] = useState('Cinematic, 35mm, Realistic Lighting, 8k');
    const [sceneCount, setSceneCount] = useState(4);
    const [scenes, setScenes] = useState<StoryboardFrame[]>([]);
    const [isPlanning, setIsPlanning] = useState(false);
    const [isGeneratingBatch, setIsGeneratingBatch] = useState(false);
    const [useEnhancement, setUseEnhancement] = useState(false);

    // PhotoViewer State
    const [viewerOpen, setViewerOpen] = useState(false);
    const [viewerIndex, setViewerIndex] = useState(0);

    // --- Workflow Logic ---

    const handleRunWorkflow = async () => {
        if (!storyPremise.trim()) return;

        // 1. Plan the scenes
        setIsPlanning(true);
        setScenes([]); // Clear previous

        try {
            const scenarios = await generateStoryboardScenarios(storyPremise, sceneCount);

            // Initialize placeholders with pending state
            const newScenes: StoryboardFrame[] = scenarios.map((desc, index) => ({
                id: Date.now() + '-' + index,
                sceneDescription: desc,
                isLoading: false
            }));

            setScenes(newScenes);
            setIsPlanning(false);
            setIsGeneratingBatch(true);

            // 2. Generate Images Sequentially (Meticulous Order) with temporal reference
            let previousImageUrl: string | undefined = undefined;

            for (const scene of newScenes) {
                const url = await generateFrame(scene, previousImageUrl);
                // Update the previousImageUrl to the newly generated one if successful
                if (url) {
                    previousImageUrl = url;
                }
            }

        } catch (error) {
            console.error("Workflow failed", error);
            setIsPlanning(false);
        } finally {
            setIsGeneratingBatch(false);
        }
    };

    const generateFrame = async (scene: StoryboardFrame, previousImageUrl?: string): Promise<string | undefined> => {
        // Update local state to loading
        setScenes(prev => prev.map(s => s.id === scene.id ? { ...s, isLoading: true } : s));

        try {
            let finalPrompt = '';

            // Step 1: Enhance the descriptive part of the scene
            let actionDescription = scene.sceneDescription;
            if (useEnhancement) {
                const enhanceRequest = `
           Rewrite this scene action into a detailed photorealistic description.
           Context: ${storyPremise}.
           Action: ${scene.sceneDescription}.
           Style: ${artStyle}.
         `;
                actionDescription = await enhancePrompt(enhanceRequest);
            }

            // Step 2: Construct the final prompt based on whether we have a reference image
            if (previousImageUrl) {
                finalPrompt = `
          Generate the next sequential scene approximately 5-10 seconds after the provided reference image.
          Maintain strict consistency in character appearance, lighting, and environment.
          
          Current Scene Action: ${actionDescription}
          
          Technical Specs: ${artStyle}, photorealistic, 8k.
        `;
            } else {
                finalPrompt = `
          ${actionDescription}
          
          Context: ${storyPremise}
          Technical Specs: ${artStyle}, photorealistic, 8k.
        `;
            }

            // Step 3: Call the appropriate API method
            let url: string;
            if (previousImageUrl) {
                url = await generateNextScene(previousImageUrl, finalPrompt);
            } else {
                url = await generateImageFromText(finalPrompt);
            }

            const generatedImg = {
                id: `storyboard-${scene.id}-${Date.now()}`,
                url,
                prompt: finalPrompt,
                timestamp: Date.now(),
                type: 'storyboard' as const
            };

            onImageGenerated(generatedImg);

            setScenes(prev => prev.map(s => s.id === scene.id ? { ...s, isLoading: false, imageUrl: url } : s));
            return url;

        } catch (error) {
            console.error("Frame generation failed", error);
            setScenes(prev => prev.map(s => s.id === scene.id ? { ...s, isLoading: false } : s));
            return undefined;
        }
    };

    const handleRetryFrame = (id: string) => {
        const sceneIndex = scenes.findIndex(s => s.id === id);
        if (sceneIndex !== -1) {
            // Try to find the previous image for reference
            const prevImage = sceneIndex > 0 ? scenes[sceneIndex - 1].imageUrl : undefined;
            generateFrame(scenes[sceneIndex], prevImage);
        }
    };

    const updateSceneDescription = (id: string, text: string) => {
        setScenes(prev => prev.map(s => s.id === id ? { ...s, sceneDescription: text } : s));
    };

    const removeScene = (id: string) => {
        setScenes(prev => prev.filter(s => s.id !== id));
    };

    // Prepare images for PhotoViewer
    const viewerImages: PhotoViewerImage[] = scenes
        .filter(s => s.imageUrl)
        .map(s => ({
            url: s.imageUrl!,
            prompt: s.sceneDescription,
        }));

    return (
        <div className="flex w-full h-full">
            {/* CENTER: Light Table (Grid) */}
            <div className="flex-grow bg-neutral-850 flex flex-col overflow-hidden relative">
                <div className="h-10 bg-neutral-900 border-b border-neutral-800 flex items-center justify-between px-4 shrink-0 z-20 shadow-sm">
                    <div className="flex items-center gap-2">
                        <Film className="w-4 h-4 text-accent-500" />
                        <div className="text-xs text-neutral-300 font-semibold tracking-wide uppercase">Sequence Editor</div>
                    </div>
                    <div className="flex items-center gap-3">
                        <span className="text-[10px] text-neutral-500 font-mono">
                            {scenes.length > 0 ? `${scenes.length} SCENES GENERATED` : 'WAITING FOR INPUT'}
                        </span>
                        <div className="h-3 w-px bg-neutral-700"></div>
                        <span className="text-[10px] text-neutral-500 font-mono">16:9 ASPECT</span>
                    </div>
                </div>

                {/* Grid Background Pattern */}
                <div className="absolute inset-0 opacity-[0.02] pointer-events-none bg-[radial-gradient(#fff_1px,transparent_1px)] [background-size:16px_16px]"></div>

                <div className="flex-grow overflow-y-auto p-8 relative z-10">
                    {scenes.length === 0 && !isPlanning ? (
                        <div className="h-full flex flex-col items-center justify-center opacity-40 select-none">
                            <Film className="w-16 h-16 text-neutral-600 mb-4" />
                            <h3 className="text-lg font-medium text-neutral-400">Start a Story</h3>
                            <p className="text-sm text-neutral-500 max-w-xs text-center mt-2">
                                Enter a prompt in the panel to generate a storyboard sequence automatically.
                            </p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4 gap-6 pb-20">
                            {scenes.map((scene, index) => (
                                <div key={scene.id} className="bg-neutral-900 group rounded-sm border border-neutral-800 shadow-lg hover:border-neutral-600 transition-all flex flex-col h-full relative overflow-hidden ring-0 focus-within:ring-1 focus-within:ring-accent-500/50 animate-fade-in-up" style={{ animationDelay: `${index * 0.1}s` }}>

                                    {/* Header Slate */}
                                    <div className="h-8 px-3 border-b border-neutral-800 flex justify-between items-center bg-neutral-950/50 backdrop-blur-sm">
                                        <div className="flex items-center gap-2">
                                            <span className="text-[10px] font-black text-neutral-600 bg-neutral-900 px-1.5 py-0.5 rounded border border-neutral-800">
                                                #{String(index + 1).padStart(2, '0')}
                                            </span>
                                            <span className="text-[10px] text-neutral-500 flex items-center gap-1">
                                                <Clock className="w-3 h-3" /> +{index * 5}s
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                            <button
                                                onClick={() => handleRetryFrame(scene.id)}
                                                disabled={scene.isLoading}
                                                className="p-1 hover:bg-neutral-800 rounded text-neutral-400 hover:text-accent-500 disabled:opacity-30"
                                                title="Regenerate Frame"
                                            >
                                                <RefreshCw className={`w-3 h-3 ${scene.isLoading ? 'animate-spin' : ''}`} />
                                            </button>
                                            <button
                                                onClick={() => removeScene(scene.id)}
                                                className="p-1 hover:bg-red-900/30 rounded text-neutral-600 hover:text-red-500"
                                                title="Delete Frame"
                                            >
                                                <Trash2 className="w-3 h-3" />
                                            </button>
                                        </div>
                                    </div>

                                    {/* Image Preview */}
                                    <div className="aspect-video bg-neutral-950 relative group/image border-b border-neutral-800 overflow-hidden">
                                        {scene.imageUrl ? (
                                            <>
                                                <img src={scene.imageUrl} className="w-full h-full object-cover transition-transform duration-700 group-hover/image:scale-105" alt="scene" />
                                                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover/image:opacity-100 transition-opacity flex items-center justify-center gap-2">
                                                    <Button size="sm" variant="secondary" onClick={() => {
                                                        const imageIndex = scenes.filter(s => s.imageUrl).findIndex(s => s.id === scene.id);
                                                        setViewerIndex(imageIndex);
                                                        setViewerOpen(true);
                                                    }}>View</Button>
                                                    <Button size="sm" onClick={() => handleRetryFrame(scene.id)}>Refine</Button>
                                                </div>
                                            </>
                                        ) : (
                                            <div className="absolute inset-0 flex flex-col items-center justify-center opacity-20 select-none">
                                                <Film className="w-8 h-8 text-neutral-500 mb-2" />
                                                {!scene.isLoading && (
                                                    <span className="text-[10px] font-medium text-neutral-600 tracking-widest uppercase">Pending</span>
                                                )}
                                            </div>
                                        )}

                                        {/* Loading Overlay */}
                                        {(scene.isLoading || isPlanning) && (
                                            <div className="absolute inset-0 bg-neutral-900/80 z-10 flex items-center justify-center backdrop-blur-sm">
                                                <div className="flex flex-col items-center">
                                                    <Loader2 className="w-6 h-6 text-accent-500 animate-spin mb-2" />
                                                    <span className="text-[10px] text-neutral-400 tracking-widest uppercase">
                                                        {isPlanning ? 'Planning...' : 'Rendering'}
                                                    </span>
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    {/* Script Input */}
                                    <div className="p-3 flex-grow flex flex-col bg-neutral-900">
                                        <label className="text-[10px] font-bold text-neutral-600 uppercase mb-1.5 block">Scene Action</label>
                                        <textarea
                                            value={scene.sceneDescription}
                                            onChange={(e) => updateSceneDescription(scene.id, e.target.value)}
                                            className="w-full bg-neutral-950/50 border border-neutral-800 hover:border-neutral-700 rounded-sm p-2 text-xs text-neutral-300 placeholder-neutral-700 resize-none focus:outline-none focus:border-accent-500/50 focus:bg-neutral-950 transition-all leading-relaxed flex-grow min-h-[60px]"
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* RIGHT: Director Panel */}
            <div className="w-80 bg-neutral-900 border-l border-neutral-800 flex flex-col shrink-0 z-30 shadow-2xl">
                <div className="p-4 border-b border-neutral-800 bg-neutral-900">
                    <h2 className="text-xs font-bold text-neutral-400 uppercase tracking-wider flex items-center gap-2">
                        <MoreHorizontal className="w-3 h-3" />
                        Director's Workflow
                    </h2>
                </div>

                <div className="p-5 space-y-8 overflow-y-auto flex-grow custom-scrollbar">
                    {/* Master Prompt Section */}
                    <div className="space-y-3">
                        <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-neutral-300">Story Premise</label>
                            <span className="text-[10px] text-accent-500 opacity-80">Required</span>
                        </div>
                        <textarea
                            value={storyPremise}
                            onChange={(e) => setStoryPremise(e.target.value)}
                            placeholder="Describe the full scene sequence (e.g. 'A cyberpunk detective walks into a bar, orders a drink, and notices a mysterious figure')..."
                            className="w-full bg-neutral-950 border border-neutral-700 rounded-sm p-3 text-xs text-white focus:border-accent-500 focus:ring-1 focus:ring-accent-500 h-32 resize-none leading-relaxed"
                        />
                    </div>

                    {/* Scene Count Slider */}
                    <div className="space-y-3">
                        <div className="flex justify-between items-center">
                            <label className="text-xs font-bold text-neutral-300">Scene Count</label>
                            <span className="text-xs font-mono text-accent-500">{sceneCount} Shots</span>
                        </div>
                        <input
                            type="range"
                            min="3"
                            max="12"
                            step="1"
                            value={sceneCount}
                            onChange={(e) => setSceneCount(parseInt(e.target.value))}
                            className="w-full h-1 bg-neutral-700 rounded-lg appearance-none cursor-pointer accent-accent-500"
                        />
                        <p className="text-[10px] text-neutral-500">
                            Simulating approx. {(sceneCount * 5)} - {(sceneCount * 10)} seconds of runtime.
                        </p>
                    </div>

                    <div className="h-px bg-neutral-800" />

                    {/* Style Settings */}
                    <div className="space-y-3">
                        <label className="text-xs font-bold text-neutral-300">Art Direction</label>
                        <input
                            type="text"
                            value={artStyle}
                            onChange={(e) => setArtStyle(e.target.value)}
                            className="w-full bg-neutral-950 border border-neutral-700 rounded-sm p-2 text-xs text-neutral-300"
                        />

                        <div className="bg-neutral-800/50 p-3 rounded-sm border border-neutral-800 space-y-2">
                            <Switch
                                checked={useEnhancement}
                                onChange={setUseEnhancement}
                                label="Auto-Enhance Details"
                            />
                            <p className="text-[10px] text-neutral-500">
                                Automatically adds lens specs (85mm, f/1.8) and lighting details to every shot.
                            </p>
                        </div>
                    </div>

                    <Button
                        onClick={handleRunWorkflow}
                        disabled={!storyPremise.trim() || isPlanning || isGeneratingBatch}
                        isLoading={isPlanning || isGeneratingBatch}
                        className="w-full py-3 shadow-lg shadow-accent-500/10"
                        size="lg"
                        icon={<Play className="w-4 h-4" />}
                    >
                        {isPlanning ? 'Writing Script...' : isGeneratingBatch ? 'Filming...' : 'Generate Sequence'}
                    </Button>
                </div>
            </div>

            {/* PhotoViewer Modal */}
            <PhotoViewer
                images={viewerImages}
                initialIndex={viewerIndex}
                isOpen={viewerOpen}
                onClose={() => setViewerOpen(false)}
            />
        </div>
    );
};
