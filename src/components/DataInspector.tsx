import React, { useState } from 'react';
import { X, Clock, Database, ArrowRight, FileJson, Copy, Check } from 'lucide-react';

interface DataInspectorProps {
    isOpen: boolean;
    onClose: () => void;
    data: {
        nodeLabel: string;
        nodeType: string;
        startTime: number;
        endTime: number;
        duration: number;
        status: 'success' | 'error';
        error?: string;
        inputData: any;
        output: any;
    } | null;
}

export default function DataInspector({ isOpen, onClose, data }: DataInspectorProps) {
    const [activeTab, setActiveTab] = useState<'input' | 'output' | 'json'>('output');
    const [copied, setCopied] = useState(false);

    if (!isOpen || !data) return null;

    const copyToClipboard = (text: string) => {
        navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const renderJson = (obj: any) => (
        <pre className="text-[11px] font-mono whitespace-pre-wrap break-all text-neutral-300 overflow-x-auto">
            {JSON.stringify(obj, null, 2)}
        </pre>
    );

    const formatTime = (ts: number) => new Date(ts).toLocaleTimeString();

    return (
        <div className="fixed inset-y-0 right-0 w-full sm:w-[500px] bg-neutral-900/95 backdrop-blur-xl border-l border-white/10 shadow-2xl z-[100] transform transition-transform duration-300 ease-in-out flex flex-col">
            {/* Header */}
            <div className="p-4 border-b border-white/10 flex items-center justify-between bg-black/20">
                <div className="flex items-center gap-3">
                    <div className={`p-2 rounded-lg ${data.status === 'success' ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
                        {data.status === 'success' ? <Database className="w-5 h-5" /> : <X className="w-5 h-5" />}
                    </div>
                    <div>
                        <h2 className="text-sm font-bold text-white flex items-center gap-2">
                            {data.nodeLabel}
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-neutral-400 font-normal">{data.nodeType}</span>
                        </h2>
                        <div className="flex items-center gap-3 text-[10px] text-neutral-500 mt-0.5">
                            <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {data.duration}ms</span>
                            <span>{formatTime(data.startTime)}</span>
                        </div>
                    </div>
                </div>
                <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-lg text-neutral-400 hover:text-white transition-colors">
                    <X className="w-5 h-5" />
                </button>
            </div>

            {/* Error Banner */}
            {data.error && (
                <div className="p-4 bg-red-500/10 border-b border-red-500/20">
                    <div className="text-xs text-red-400 font-mono break-words">
                        <span className="font-bold">Error:</span> {data.error}
                    </div>
                </div>
            )}

            {/* Tabs */}
            <div className="flex border-b border-white/5 bg-black/10">
                <button
                    onClick={() => setActiveTab('input')}
                    className={`flex-1 py-3 text-xs font-bold uppercase tracking-wider transition-colors border-b-2 ${activeTab === 'input' ? 'border-purple-500 text-purple-400 bg-purple-500/5' : 'border-transparent text-neutral-500 hover:text-white hover:bg-white/5'}`}
                >
                    Input Data
                </button>
                <button
                    onClick={() => setActiveTab('output')}
                    className={`flex-1 py-3 text-xs font-bold uppercase tracking-wider transition-colors border-b-2 ${activeTab === 'output' ? 'border-purple-500 text-purple-400 bg-purple-500/5' : 'border-transparent text-neutral-500 hover:text-white hover:bg-white/5'}`}
                >
                    Output Data
                </button>
                <button
                    onClick={() => setActiveTab('json')}
                    className={`flex-1 py-3 text-xs font-bold uppercase tracking-wider transition-colors border-b-2 ${activeTab === 'json' ? 'border-purple-500 text-purple-400 bg-purple-500/5' : 'border-transparent text-neutral-500 hover:text-white hover:bg-white/5'}`}
                >
                    Raw JSON
                </button>
            </div>

            {/* Content using ScrollArea equivalent */}
            <div className="flex-1 overflow-y-auto custom-scrollbar p-4 cursor-text select-text bg-black/20">
                <div className="relative">
                    <button
                        onClick={() => copyToClipboard(JSON.stringify(activeTab === 'input' ? data.inputData : activeTab === 'output' ? data.output : data, null, 2))}
                        className="absolute top-0 right-0 p-1.5 bg-white/5 hover:bg-white/10 rounded text-neutral-400 hover:text-white"
                        title="Copy"
                    >
                        {copied ? <Check className="w-3 h-3 text-green-400" /> : <Copy className="w-3 h-3" />}
                    </button>

                    {activeTab === 'input' && (
                        <div className="space-y-4">
                            {Object.entries(data.inputData).length === 0 ? (
                                <div className="text-neutral-500 italic text-sm text-center py-10">No input data (Root node)</div>
                            ) : (
                                Object.entries(data.inputData).map(([key, value]) => (
                                    <div key={key} className="space-y-1">
                                        <div className="text-[10px] uppercase font-bold text-neutral-500">{key}</div>
                                        <div className="bg-neutral-900 border border-white/5 rounded-lg p-3 overflow-x-auto">
                                            {typeof value === 'object' ? renderJson(value) : <span className="text-sm text-neutral-200 font-mono whitespace-pre-wrap">{String(value)}</span>}
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    )}

                    {activeTab === 'output' && (
                        <div className="space-y-4">
                            {/* Visual Preview for Images */}
                            {data.output?.images && Array.isArray(data.output.images) && (
                                <div className="space-y-1">
                                    <div className="text-[10px] uppercase font-bold text-purple-400">Generated Images</div>
                                    <div className="grid grid-cols-2 gap-2">
                                        {data.output.images.map((img: string, i: number) => (
                                            <a key={i} href={img} target="_blank" rel="noopener noreferrer" className="block aspect-square rounded-lg overflow-hidden border border-white/10 hover:border-purple-500 transition-colors">
                                                <img src={img} className="w-full h-full object-cover" alt={`Output ${i}`} />
                                            </a>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Generic Output Fields */}
                            {Object.entries(data.output || {}).map(([key, value]) => {
                                if (key === 'images' || key === 'image') return null; // Handled above
                                return (
                                    <div key={key} className="space-y-1">
                                        <div className="text-[10px] uppercase font-bold text-neutral-500">{key}</div>
                                        <div className="bg-neutral-900 border border-white/5 rounded-lg p-3 overflow-x-auto">
                                            {typeof value === 'object' ? renderJson(value) : <span className="text-sm text-neutral-200 font-mono whitespace-pre-wrap">{String(value)}</span>}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {activeTab === 'json' && renderJson(data)}
                </div>
            </div>
        </div>
    );
}
