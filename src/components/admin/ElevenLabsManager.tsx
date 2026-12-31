'use client';

import { useState, useEffect } from 'react';
import {
  Volume2, Key, Check, X, RefreshCw, Loader2, AlertCircle,
  DollarSign, Percent, Mic, Play, Pause, Settings2
} from 'lucide-react';
import {
  getElevenLabsConfig,
  updateElevenLabsConfig,
  testElevenLabsConnection,
  fetchElevenLabsVoices
} from '@/app/admin/creditControlActions';

interface ElevenLabsModel {
  modelId: string;
  displayName: string;
  apiCostPer1KChars: number;
  costWithMarkup: number;
  creditsPerKChars: number;
}

interface Voice {
  id: string;
  name: string;
  category: string;
  previewUrl?: string;
}

interface ElevenLabsConfig {
  hasApiKey: boolean;
  apiKeyMasked: string | null;
  profitMarkup: number;
  creditValueUsd: number;
  models: ElevenLabsModel[];
  savedModels: any[];
}

export default function ElevenLabsManager() {
  const [config, setConfig] = useState<ElevenLabsConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<any>(null);
  const [voices, setVoices] = useState<Voice[]>([]);
  const [loadingVoices, setLoadingVoices] = useState(false);
  const [playingVoice, setPlayingVoice] = useState<string | null>(null);
  
  // Form state
  const [newApiKey, setNewApiKey] = useState('');
  const [profitMarkup, setProfitMarkup] = useState(100);

  useEffect(() => {
    loadConfig();
  }, []);

  const loadConfig = async () => {
    try {
      const data = await getElevenLabsConfig();
      setConfig(data);
      setProfitMarkup(data.profitMarkup);
    } catch (error) {
      console.error('Failed to load ElevenLabs config:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveConfig = async () => {
    setSaving(true);
    try {
      await updateElevenLabsConfig({
        apiKey: newApiKey || undefined,
        profitMarkup,
      });
      setNewApiKey('');
      await loadConfig();
      setTestResult(null);
    } catch (error) {
      console.error('Failed to save config:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await testElevenLabsConnection();
      setTestResult(result);
    } catch (error: any) {
      setTestResult({ success: false, error: error.message });
    } finally {
      setTesting(false);
    }
  };

  const handleLoadVoices = async () => {
    setLoadingVoices(true);
    try {
      const result = await fetchElevenLabsVoices();
      if (result.success) {
        setVoices(result.voices);
      }
    } catch (error) {
      console.error('Failed to load voices:', error);
    } finally {
      setLoadingVoices(false);
    }
  };

  const playPreview = (voiceId: string, previewUrl?: string) => {
    if (!previewUrl) return;
    
    if (playingVoice === voiceId) {
      setPlayingVoice(null);
      return;
    }
    
    const audio = new Audio(previewUrl);
    audio.onended = () => setPlayingVoice(null);
    audio.play();
    setPlayingVoice(voiceId);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Loader2 className="w-6 h-6 animate-spin text-purple-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="p-2 bg-purple-500/20 rounded-lg">
          <Volume2 className="w-5 h-5 text-purple-400" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-white">ElevenLabs TTS</h2>
          <p className="text-sm text-neutral-400">
            Configure voice generation with 100% markup pricing
          </p>
        </div>
      </div>

      {/* API Key Configuration */}
      <div className="bg-neutral-900/50 rounded-lg border border-neutral-800 p-4">
        <h3 className="text-sm font-medium text-white mb-4 flex items-center gap-2">
          <Key className="w-4 h-4" />
          API Key Configuration
        </h3>
        
        <div className="space-y-4">
          {config?.hasApiKey ? (
            <div className="flex items-center gap-2 text-green-400 text-sm">
              <Check className="w-4 h-4" />
              <span>API Key configured: {config.apiKeyMasked}</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-amber-400 text-sm">
              <AlertCircle className="w-4 h-4" />
              <span>No API key configured</span>
            </div>
          )}
          
          <div className="flex gap-2">
            <input
              type="password"
              value={newApiKey}
              onChange={(e) => setNewApiKey(e.target.value)}
              placeholder={config?.hasApiKey ? 'Enter new API key to replace...' : 'Enter ElevenLabs API key...'}
              className="flex-1 px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-lg text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-purple-500"
            />
            <button
              onClick={handleTestConnection}
              disabled={testing || !config?.hasApiKey}
              className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-lg text-sm text-white disabled:opacity-50 flex items-center gap-2"
            >
              {testing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              Test
            </button>
          </div>
          
          {testResult && (
            <div className={`p-3 rounded-lg text-sm ${
              testResult.success 
                ? 'bg-green-500/10 border border-green-500/30 text-green-400'
                : 'bg-red-500/10 border border-red-500/30 text-red-400'
            }`}>
              {testResult.success ? (
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Check className="w-4 h-4" />
                    <span>Connection successful!</span>
                  </div>
                  {testResult.data && (
                    <div className="text-xs text-neutral-400 ml-6">
                      Tier: {testResult.data.subscription} | 
                      Characters: {testResult.data.characterCount?.toLocaleString()} / {testResult.data.characterLimit?.toLocaleString()}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <X className="w-4 h-4" />
                  <span>{testResult.error}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Pricing Configuration */}
      <div className="bg-neutral-900/50 rounded-lg border border-neutral-800 p-4">
        <h3 className="text-sm font-medium text-white mb-4 flex items-center gap-2">
          <DollarSign className="w-4 h-4" />
          Pricing Configuration (100% Markup = 2x API cost)
        </h3>
        
        <div className="space-y-4">
          <div>
            <label className="block text-xs text-neutral-400 mb-2">
              Profit Markup Percentage
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                value={profitMarkup}
                onChange={(e) => setProfitMarkup(Number(e.target.value))}
                min={0}
                max={500}
                step={10}
                className="w-24 px-3 py-2 bg-neutral-800 border border-neutral-700 rounded-lg text-sm text-white focus:outline-none focus:border-purple-500"
              />
              <Percent className="w-4 h-4 text-neutral-500" />
              <span className="text-xs text-neutral-500">
                (Users pay {100 + profitMarkup}% of API cost)
              </span>
            </div>
          </div>
          
          <div className="text-xs text-neutral-400">
            Credit Value: ${config?.creditValueUsd.toFixed(2)} per credit
          </div>
        </div>
      </div>

      {/* Model Pricing Table */}
      <div className="bg-neutral-900/50 rounded-lg border border-neutral-800 p-4">
        <h3 className="text-sm font-medium text-white mb-4 flex items-center gap-2">
          <Settings2 className="w-4 h-4" />
          Model Pricing (per 1K characters)
        </h3>
        
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-neutral-800">
                <th className="text-left py-2 text-neutral-400 font-medium">Model</th>
                <th className="text-right py-2 text-neutral-400 font-medium">API Cost</th>
                <th className="text-right py-2 text-neutral-400 font-medium">With Markup</th>
                <th className="text-right py-2 text-neutral-400 font-medium">Credits</th>
              </tr>
            </thead>
            <tbody>
              {config?.models.map((model) => (
                <tr key={model.modelId} className="border-b border-neutral-800/50">
                  <td className="py-3 text-white">{model.displayName}</td>
                  <td className="py-3 text-right text-neutral-400">
                    ${model.apiCostPer1KChars.toFixed(2)}
                  </td>
                  <td className="py-3 text-right text-amber-400">
                    ${model.costWithMarkup.toFixed(2)}
                  </td>
                  <td className="py-3 text-right text-purple-400 font-medium">
                    {model.creditsPerKChars.toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Save Button */}
      <div className="flex justify-end">
        <button
          onClick={handleSaveConfig}
          disabled={saving}
          className="px-6 py-2 bg-purple-600 hover:bg-purple-500 rounded-lg text-sm font-medium text-white disabled:opacity-50 flex items-center gap-2"
        >
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Check className="w-4 h-4" />
          )}
          Save Configuration
        </button>
      </div>

      {/* Available Voices */}
      <div className="bg-neutral-900/50 rounded-lg border border-neutral-800 p-4">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-medium text-white flex items-center gap-2">
            <Mic className="w-4 h-4" />
            Available Voices
          </h3>
          <button
            onClick={handleLoadVoices}
            disabled={loadingVoices || !config?.hasApiKey}
            className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 rounded text-xs text-white disabled:opacity-50 flex items-center gap-1.5"
          >
            {loadingVoices ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <RefreshCw className="w-3 h-3" />
            )}
            Load Voices
          </button>
        </div>
        
        {voices.length > 0 ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 max-h-64 overflow-y-auto">
            {voices.map((voice) => (
              <div
                key={voice.id}
                className="p-2 bg-neutral-800/50 rounded-lg border border-neutral-700 hover:border-purple-500/50 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <div className="truncate">
                    <div className="text-xs font-medium text-white truncate">{voice.name}</div>
                    <div className="text-[10px] text-neutral-500">{voice.category}</div>
                  </div>
                  {voice.previewUrl && (
                    <button
                      onClick={() => playPreview(voice.id, voice.previewUrl)}
                      className="p-1 hover:bg-neutral-700 rounded"
                    >
                      {playingVoice === voice.id ? (
                        <Pause className="w-3 h-3 text-purple-400" />
                      ) : (
                        <Play className="w-3 h-3 text-neutral-400" />
                      )}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-6 text-neutral-500 text-sm">
            {config?.hasApiKey 
              ? 'Click "Load Voices" to see available voices'
              : 'Configure API key first to load voices'
            }
          </div>
        )}
      </div>
    </div>
  );
}
