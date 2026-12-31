'use client'

import { useState } from 'react'
import { Coins, DollarSign, Check, X, Image, MessageSquare, Send, Repeat, LayoutList, Type, ImageIcon, TrendingUp, Settings, Film, Wand } from 'lucide-react'

interface NodeTypeCost {
  id: string
  nodeType: string
  displayName: string
  creditCost: number
  description: string | null
  isActive: boolean
  apiCostPerUnit: number | null
  apiCostPer1MTokens: number | null
  avgTokensPerRequest: number | null
}

interface ModelWithCost {
  id: string
  modelId: string
  name: string
  type: string
  creditCost: number | null
  isDefault: boolean
  apiCostPerImage: number | null
  apiCostPer1MTokens: number | null
  avgTokensPerRequest: number | null
  pricing?: any
}


export default function PricingManager({
  nodeCosts,
  modelCosts,
  creditValue: initialCreditValue,
  onUpdateNodeCost,
  onUpdateModelCost,
  onUpdateCreditValue
}: {
  nodeCosts: NodeTypeCost[]
  modelCosts: ModelWithCost[]
  creditValue: number
  onUpdateNodeCost: (id: string, data: any) => Promise<void>
  onUpdateModelCost: (id: string, data: any) => Promise<void>
  onUpdateCreditValue: (value: number) => Promise<void>
}) {
  const [editingCreditValue, setEditingCreditValue] = useState(false)
  const [creditValueInput, setCreditValueInput] = useState(initialCreditValue.toString())
  const [globalMargin, setGlobalMargin] = useState('50')
  const [applyingGlobal, setApplyingGlobal] = useState(false)

  const handleApplyGlobalMargin = async () => {
    const margin = parseFloat(globalMargin)
    if (isNaN(margin) || margin <= 0 || margin >= 100) {
      alert("Invalid margin percentage")
      return
    }

    if (!confirm(`Apply ${margin}% global margin to ALL image and video models?`)) return

    setApplyingGlobal(true)
    let updated = 0
    try {
      // Filter only image and video models
      const relevantModels = modelCosts.filter(m => m.type === 'image' || m.type === 'video')

      for (const model of relevantModels) {
        let apiCost = 0
        if (model.type === 'image') {
          apiCost = model.apiCostPerImage || 0.04
        } else if (model.type === 'video') {
          const p = model.pricing || {}
          apiCost = p.usd_per_second || p.last_known_usd_per_second || 0.01
        }

        if (apiCost <= 0) continue

        const revenueNeeded = apiCost / (1 - margin / 100)
        const credits = Math.ceil(revenueNeeded / initialCreditValue)

        if (credits !== model.creditCost) {
          await onUpdateModelCost(model.id, { creditCost: credits })
          updated++
        }
      }
      if (updated > 0) alert(`Updated ${updated} models`)
      else alert("All models are already up to date")
    } catch (e) {
      console.error(e)
      alert("Failed to update global margins")
    }
    setApplyingGlobal(false)
  }

  const handleSaveCreditValue = async () => {
    const value = parseFloat(creditValueInput)
    if (isNaN(value) || value <= 0) {
      alert('Invalid credit value')
      return
    }
    await onUpdateCreditValue(value)
    setEditingCreditValue(false)
  }

  const handleAutoSetMargins = async (type: 'image' | 'video') => {
    if (!confirm(`Auto-set 40-60% margins for all ${type} models? This will update their credit costs.`)) return;

    const relevantModels = modelCosts.filter(m => m.type === type);
    let updatedCount = 0;

    for (const model of relevantModels) {
      let apiCost = 0;
      if (type === 'image') {
        apiCost = model.apiCostPerImage || 0.04;
      } else {
        const p = model.pricing || {};
        apiCost = p.usd_per_second || p.last_known_usd_per_second || 0.01;
      }

      if (apiCost <= 0) continue;

      // Target margin 40-60%
      const targetMargin = 40 + Math.random() * 20;
      const revenueNeeded = apiCost / (1 - targetMargin / 100);
      const newCredits = Math.ceil(revenueNeeded / initialCreditValue);

      if (newCredits !== model.creditCost) {
        // Update
        await onUpdateModelCost(model.id, { creditCost: newCredits });
        updatedCount++;
      }
    }

    if (updatedCount > 0) alert(`Updated ${updatedCount} models.`);
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold text-white mb-2">Credit Pricing & Profit Margins</h2>
        <p className="text-neutral-400">
          Configure credit costs, track API costs, and monitor profit margins. All changes take effect immediately.
        </p>
      </div>

      {/* Global Pricing Configuration */}
      <div className="bg-gradient-to-br from-indigo-900/20 to-purple-900/20 rounded-xl border border-indigo-800/50 p-6">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="p-3 rounded-lg bg-indigo-500/20">
              <Settings className="w-6 h-6 text-indigo-400" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-white">Global Pricing Configuration</h3>
              <p className="text-sm text-neutral-400">Set the base credit value and global profit margin for all models.</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Credit Value */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Credit Value</label>
            <div className="flex items-center gap-4 p-4 bg-neutral-900/50 rounded-lg border border-neutral-800">
              <div className="flex-1">
                <div className="text-2xl font-bold text-white">${initialCreditValue.toFixed(3)}</div>
                <div className="text-xs text-neutral-500">per credit</div>
              </div>
              {editingCreditValue ? (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={creditValueInput}
                    onChange={(e) => setCreditValueInput(e.target.value)}
                    className="w-24 bg-neutral-800 border border-neutral-700 rounded px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                    autoFocus
                  />
                  <button onClick={handleSaveCreditValue} className="p-2 text-emerald-400 hover:bg-neutral-800 rounded"><Check size={20} /></button>
                  <button onClick={() => { setEditingCreditValue(false); setCreditValueInput(initialCreditValue.toString()) }} className="p-2 text-neutral-400 hover:bg-neutral-800 rounded"><X size={20} /></button>
                </div>
              ) : (
                <button onClick={() => setEditingCreditValue(true)} className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-white text-sm">Edit</button>
              )}
            </div>
          </div>

          {/* Global Margin */}
          <div className="space-y-2">
            <label className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Global Profit Margin</label>
            <div className="flex items-center gap-4 p-4 bg-neutral-900/50 rounded-lg border border-neutral-800">
              <div className="flex-1">
                <div className="flex items-baseline gap-1">
                  <input
                    type="number"
                    value={globalMargin}
                    onChange={(e) => setGlobalMargin(e.target.value)}
                    className="text-2xl font-bold text-white bg-transparent w-20 focus:outline-none border-b border-dashed border-neutral-600 focus:border-indigo-500"
                  />
                  <span className="text-lg font-bold text-white">%</span>
                </div>
                <div className="text-xs text-neutral-500">profit per generation</div>
              </div>
              <button
                onClick={handleApplyGlobalMargin}
                disabled={applyingGlobal}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 rounded-lg text-white text-sm font-medium transition-colors disabled:opacity-50 flex items-center gap-2"
              >
                {applyingGlobal ? <Wand className="animate-spin" size={16} /> : <Wand size={16} />}
                Apply to All
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Node Type Costs Section */}
      <div>
        <div className="flex items-center gap-2 mb-4">
          <DollarSign className="w-5 h-5 text-emerald-400" />
          <h3 className="text-lg font-semibold text-white">Node Type Costs & Margins</h3>
        </div>
        <div className="bg-neutral-900/50 rounded-xl border border-neutral-800 overflow-hidden">
          <div className="grid grid-cols-12 gap-4 p-4 border-b border-neutral-800 text-sm font-medium text-neutral-400">
            <div className="col-span-3">Node Type</div>
            <div className="col-span-2">API Cost</div>
            <div className="col-span-2">Credits</div>
            <div className="col-span-2">Revenue</div>
            <div className="col-span-2">Profit Margin</div>
            <div className="col-span-1">Actions</div>
          </div>

          {nodeCosts.filter(n => n.nodeType === 'ai-text' || n.nodeType === 'ai-image' || n.nodeType === 'face-swap').map(node => (
            <NodeCostRow
              key={node.id}
              node={node}
              creditValue={initialCreditValue}
              onUpdate={onUpdateNodeCost}
            />
          ))}
        </div>
        <p className="text-xs text-neutral-500 mt-2">
          API costs help calculate profit margins. For text models, cost = (tokens / 1M) × cost per 1M tokens.
        </p>
      </div>

      {/* AI Models Section */}
      <div>
        <div className="flex items-center gap-2 mb-4">
          <Coins className="w-5 h-5 text-indigo-400" />
          <h3 className="text-lg font-semibold text-white">AI Model Costs & Margins</h3>
        </div>
        <div className="bg-neutral-900/50 rounded-xl border border-neutral-800 overflow-hidden">
          <div className="grid grid-cols-12 gap-4 p-4 border-b border-neutral-800 text-sm font-medium text-neutral-400">
            <div className="col-span-3">Model</div>
            <div className="col-span-2">API Cost</div>
            <div className="col-span-2">Credits</div>
            <div className="col-span-2">Revenue</div>
            <div className="col-span-2">Profit Margin</div>
            <div className="col-span-1">Actions</div>
          </div>

          {modelCosts.filter(m => m.type === 'image').length > 0 && (
            <>
              <div className="px-4 py-2 bg-neutral-800/30 text-xs font-semibold text-neutral-500 flex items-center gap-2">
                <Image size={14} />
                Image Models
              </div>
              {modelCosts.filter(m => m.type === 'image').map(model => (
                <ModelCostRow
                  key={model.id}
                  model={model}
                  creditValue={initialCreditValue}
                  nodeTypeDefault={nodeCosts.find(n => n.nodeType === 'ai-image')}
                  onUpdate={onUpdateModelCost}
                />
              ))}
            </>
          )}

          {modelCosts.filter(m => m.type === 'text').length > 0 && (
            <>
              <div className="px-4 py-2 bg-neutral-800/30 text-xs font-semibold text-neutral-500 flex items-center gap-2">
                <MessageSquare size={14} />
                Text Models
              </div>
              {modelCosts.filter(m => m.type === 'text').map(model => (
                <ModelCostRow
                  key={model.id}
                  model={model}
                  creditValue={initialCreditValue}
                  nodeTypeDefault={nodeCosts.find(n => n.nodeType === 'ai-text')}
                  onUpdate={onUpdateModelCost}
                />
              ))}
            </>
          )}

          {modelCosts.filter(m => m.type === 'video').length > 0 && (
            <>
              <div className="px-4 py-2 bg-neutral-800/30 text-xs font-semibold text-neutral-500 flex items-center gap-2">
                <Film size={14} />
                Video Models
              </div>
              {modelCosts.filter(m => m.type === 'video').map(model => (
                <ModelCostRow
                  key={model.id}
                  model={model}
                  creditValue={initialCreditValue}
                  nodeTypeDefault={undefined}
                  onUpdate={onUpdateModelCost}
                />
              ))}
            </>
          )}
        </div>
        <p className="text-xs text-neutral-500 mt-2">
          Model-specific costs override node type defaults. Leave blank to use node type default.
        </p>
      </div>
    </div>
  )
}

function NodeCostRow({ node, creditValue, onUpdate }: {
  node: NodeTypeCost
  creditValue: number
  onUpdate: (id: string, data: any) => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [creditCost, setCreditCost] = useState(node.creditCost.toString())
  const [apiCost, setApiCost] = useState(node.apiCostPerUnit?.toString() || node.apiCostPer1MTokens?.toString() || '')
  const [avgTokens, setAvgTokens] = useState(node.avgTokensPerRequest?.toString() || '')
  const [saving, setSaving] = useState(false)

  const getIcon = () => {
    switch (node.nodeType) {
      case 'ai-text': return <MessageSquare size={16} className="text-emerald-400" />
      case 'ai-image': return <Image size={16} className="text-purple-400" />
      case 'face-swap': return <Repeat size={16} className="text-pink-400" />
      default: return <Coins size={16} className="text-neutral-400" />
    }
  }

  const calculateActualApiCost = () => {
    if (node.nodeType === 'ai-text' && node.apiCostPer1MTokens && node.avgTokensPerRequest) {
      return (node.avgTokensPerRequest / 1_000_000) * node.apiCostPer1MTokens
    }
    return node.apiCostPerUnit || 0
  }

  const actualApiCost = calculateActualApiCost()
  const revenue = node.creditCost * creditValue
  const profit = revenue - actualApiCost
  const profitMargin = revenue > 0 ? (profit / revenue * 100) : 0

  const handleSave = async () => {
    const newCreditCost = parseFloat(creditCost)
    if (isNaN(newCreditCost) || newCreditCost < 0) {
      alert('Invalid credit cost')
      return
    }

    setSaving(true)
    try {
      const data: any = { creditCost: newCreditCost }

      if (node.nodeType === 'ai-text') {
        const newApiCost = parseFloat(apiCost)
        const newAvgTokens = parseInt(avgTokens)
        if (!isNaN(newApiCost) && newApiCost >= 0) {
          data.apiCostPer1MTokens = newApiCost
        }
        if (!isNaN(newAvgTokens) && newAvgTokens > 0) {
          data.avgTokensPerRequest = newAvgTokens
        }
      } else {
        const newApiCost = parseFloat(apiCost)
        if (!isNaN(newApiCost) && newApiCost >= 0) {
          data.apiCostPerUnit = newApiCost
        }
      }

      await onUpdate(node.id, data)
      setEditing(false)
    } catch (error) {
      alert('Failed to update cost')
    }
    setSaving(false)
  }

  return (
    <div className="grid grid-cols-12 gap-4 p-4 border-b border-neutral-800 hover:bg-neutral-800/20 transition-colors">
      <div className="col-span-3 flex items-center gap-2">
        {getIcon()}
        <div>
          <div className="font-medium text-white">{node.displayName}</div>
          <div className="text-xs text-neutral-500">{node.nodeType}</div>
        </div>
      </div>

      <div className="col-span-2 flex items-center">
        {editing ? (
          <div className="w-full">
            {node.nodeType === 'ai-text' ? (
              <div className="space-y-1">
                <div className="flex items-center gap-1">
                  <span className="text-xs text-neutral-500">$</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={apiCost}
                    onChange={(e) => setApiCost(e.target.value)}
                    placeholder="0.50"
                    className="w-full bg-neutral-800 border border-neutral-700 rounded px-2 py-1 text-xs text-neutral-200 focus:outline-none focus:border-indigo-500"
                  />
                  <span className="text-xs text-neutral-500">/1M</span>
                </div>
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={avgTokens}
                  onChange={(e) => setAvgTokens(e.target.value)}
                  placeholder="750"
                  className="w-full bg-neutral-800 border border-neutral-700 rounded px-2 py-1 text-xs text-neutral-200 focus:outline-none focus:border-indigo-500"
                />
                <span className="text-[10px] text-neutral-600">avg tokens</span>
              </div>
            ) : (
              <div className="flex items-center gap-1">
                <span className="text-xs text-neutral-500">$</span>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  value={apiCost}
                  onChange={(e) => setApiCost(e.target.value)}
                  placeholder="0.003"
                  className="w-full bg-neutral-800 border border-neutral-700 rounded px-2 py-1 text-xs text-neutral-200 focus:outline-none focus:border-indigo-500"
                />
              </div>
            )}
          </div>
        ) : (
          <div className="text-sm">
            {node.nodeType === 'ai-text' && node.apiCostPer1MTokens ? (
              <div>
                <div className="text-neutral-200">${actualApiCost.toFixed(6)}</div>
                <div className="text-xs text-neutral-500">${node.apiCostPer1MTokens}/1M × {node.avgTokensPerRequest}t</div>
              </div>
            ) : actualApiCost > 0 ? (
              <span className="text-neutral-200">${actualApiCost.toFixed(6)}</span>
            ) : (
              <span className="text-neutral-500 italic">Not set</span>
            )}
          </div>
        )}
      </div>

      <div className="col-span-2 flex items-center">
        {editing ? (
          <input
            type="number"
            step="0.1"
            min="0"
            value={creditCost}
            onChange={(e) => setCreditCost(e.target.value)}
            className="w-full bg-neutral-800 border border-neutral-700 rounded px-2 py-1 text-sm text-neutral-200 focus:outline-none focus:border-indigo-500"
          />
        ) : (
          <span className="text-sm text-neutral-200">{node.creditCost} credits</span>
        )}
      </div>

      <div className="col-span-2 flex items-center">
        <span className="text-sm text-neutral-200">${revenue.toFixed(4)}</span>
      </div>

      <div className="col-span-2 flex items-center">
        <div className="flex items-center gap-2">
          <span className={`text-sm font-semibold ${profitMargin >= 50 ? 'text-emerald-400' : profitMargin >= 0 ? 'text-yellow-400' : 'text-red-400'}`}>
            {profitMargin.toFixed(1)}%
          </span>
          {profitMargin >= 50 && <TrendingUp size={14} className="text-emerald-400" />}
        </div>
      </div>

      <div className="col-span-1 flex items-center gap-2">
        {editing ? (
          <>
            <button
              onClick={handleSave}
              disabled={saving}
              className="p-1 text-emerald-400 hover:bg-neutral-800 rounded disabled:opacity-50"
            >
              <Check size={16} />
            </button>
            <button
              onClick={() => {
                setEditing(false)
                setCreditCost(node.creditCost.toString())
                setApiCost(node.apiCostPerUnit?.toString() || node.apiCostPer1MTokens?.toString() || '')
                setAvgTokens(node.avgTokensPerRequest?.toString() || '')
              }}
              disabled={saving}
              className="p-1 text-neutral-400 hover:bg-neutral-800 rounded disabled:opacity-50"
            >
              <X size={16} />
            </button>
          </>
        ) : (
          <button
            onClick={() => setEditing(true)}
            className="text-xs px-3 py-1 bg-neutral-800 hover:bg-neutral-700 rounded text-neutral-200 transition-colors"
          >
            Edit
          </button>
        )}
      </div>
    </div>
  )
}

function ModelCostRow({ model, creditValue, nodeTypeDefault, onUpdate }: {
  model: ModelWithCost
  creditValue: number
  nodeTypeDefault: NodeTypeCost | undefined
  onUpdate: (id: string, data: any) => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [creditCost, setCreditCost] = useState(model.creditCost?.toString() || '')
  const [apiCost, setApiCost] = useState(
    model.type === 'image'
      ? (model.apiCostPerImage?.toString() || '')
      : (model.apiCostPer1MTokens?.toString() || '')
  )
  const [avgTokens, setAvgTokens] = useState(model.avgTokensPerRequest?.toString() || '')
  const [saving, setSaving] = useState(false)

  const getActualCreditCost = () => {
    if (model.creditCost !== null && model.creditCost !== undefined) {
      return model.creditCost
    }
    return nodeTypeDefault?.creditCost || 0
  }

  const calculateActualApiCost = () => {
    if (model.type === 'text') {
      const tokensPerReq = model.avgTokensPerRequest || nodeTypeDefault?.avgTokensPerRequest || 750
      const costPer1M = model.apiCostPer1MTokens || nodeTypeDefault?.apiCostPer1MTokens || 0
      return (tokensPerReq / 1_000_000) * costPer1M
    }
    if (model.type === 'video') {
      // Check pricing JSON
      const p = model.pricing || {};
      // Default to 0.01 if unknown or use last known
      return p.usd_per_second || p.last_known_usd_per_second || 0.01;
    }
    return model.apiCostPerImage || nodeTypeDefault?.apiCostPerUnit || 0
  }

  const actualCreditCost = getActualCreditCost()
  const actualApiCost = calculateActualApiCost()
  const revenue = actualCreditCost * creditValue
  const profit = revenue - actualApiCost
  const profitMargin = revenue > 0 ? (profit / revenue * 100) : 0

  const handleAutoSet60 = async () => {
    let currentCost = parseFloat(apiCost)
    if (isNaN(currentCost) || currentCost <= 0) {
      const actual = calculateActualApiCost()
      if (actual > 0) currentCost = actual;
      else {
        alert("Please enter a valid API Cost first.");
        return;
      }
    } else {
      if (model.type === 'text') {
        const tokens = parseFloat(avgTokens) || model.avgTokensPerRequest || 750;
        currentCost = (tokens / 1_000_000) * currentCost;
      }
    }

    const targetMargin = 60
    const rev = currentCost / (1 - targetMargin / 100)
    const credits = Math.ceil(rev / creditValue)

    if (!confirm(`Auto-set to 60% margin?
    
API Cost: $${currentCost.toFixed(6)}
Target Revenue: $${rev.toFixed(6)}
Credit Value: $${creditValue}

Calculated: ${credits} credits`)) return

    setSaving(true)
    try {
      await onUpdate(model.id, { creditCost: credits })
    } catch (e) {
      alert("Failed to update")
    }
    setSaving(false)
  }

  const handleSave = async () => {
    const newCreditCost = creditCost === '' ? null : parseFloat(creditCost)
    if (newCreditCost !== null && (isNaN(newCreditCost) || newCreditCost < 0)) {
      alert('Invalid credit cost')
      return
    }

    setSaving(true)
    try {
      const data: any = { creditCost: newCreditCost }

      if (model.type === 'text') {
        const newApiCost = apiCost === '' ? null : parseFloat(apiCost)
        const newAvgTokens = avgTokens === '' ? null : parseInt(avgTokens)
        if (newApiCost !== null && !isNaN(newApiCost) && newApiCost >= 0) {
          data.apiCostPer1MTokens = newApiCost
        }
        if (newAvgTokens !== null && !isNaN(newAvgTokens) && newAvgTokens > 0) {
          data.avgTokensPerRequest = newAvgTokens
        }
      } else if (model.type === 'image') {
        const newApiCost = apiCost === '' ? null : parseFloat(apiCost)
        if (newApiCost !== null && !isNaN(newApiCost) && newApiCost >= 0) {
          data.apiCostPerImage = newApiCost
        }
      } else if (model.type === 'video') {
        const newApiCost = apiCost === '' ? null : parseFloat(apiCost)
        if (newApiCost !== null && !isNaN(newApiCost) && newApiCost >= 0) {
          data.pricing = { ...(model.pricing || {}), usd_per_second: newApiCost }
        }
      }

      await onUpdate(model.id, data)
      setEditing(false)
    } catch (error) {
      alert('Failed to update cost')
    }
    setSaving(false)
  }

  return (
    <div className="grid grid-cols-12 gap-4 p-4 border-b border-neutral-800 hover:bg-neutral-800/20 transition-colors">
      <div className="col-span-3">
        <div className="flex items-center gap-2">
          <div className="font-medium text-white">{model.name}</div>
          {model.isDefault && (
            <span className="text-[10px] bg-indigo-500/20 text-indigo-400 px-1.5 py-0.5 rounded-full">
              Default
            </span>
          )}
        </div>
        <div className="text-xs text-neutral-500 font-mono">{model.modelId}</div>
      </div>

      <div className="col-span-2 flex items-center">
        {editing ? (
          <div className="w-full">
            {model.type === 'text' ? (
              <div className="space-y-1">
                <div className="flex items-center gap-1">
                  <span className="text-xs text-neutral-500">$</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={apiCost}
                    onChange={(e) => setApiCost(e.target.value)}
                    placeholder="Use default"
                    className="w-full bg-neutral-800 border border-neutral-700 rounded px-2 py-1 text-xs text-neutral-200 focus:outline-none focus:border-indigo-500"
                  />
                  <span className="text-xs text-neutral-500">/1M</span>
                </div>
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={avgTokens}
                  onChange={(e) => setAvgTokens(e.target.value)}
                  placeholder="Avg tokens"
                  className="w-full bg-neutral-800 border border-neutral-700 rounded px-2 py-1 text-xs text-neutral-200 focus:outline-none focus:border-indigo-500"
                />
              </div>
            ) : model.type === 'video' ? (
              <div className="flex items-center gap-1">
                <span className="text-xs text-neutral-500">$</span>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  value={apiCost}
                  onChange={(e) => setApiCost(e.target.value)}
                  placeholder="0.01"
                  className="w-full bg-neutral-800 border border-neutral-700 rounded px-2 py-1 text-xs text-neutral-200 focus:outline-none focus:border-indigo-500"
                />
                <span className="text-xs text-neutral-500">/sec</span>
              </div>
            ) : (
              <div className="flex items-center gap-1">
                <span className="text-xs text-neutral-500">$</span>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  value={apiCost}
                  onChange={(e) => setApiCost(e.target.value)}
                  placeholder="Use default"
                  className="w-full bg-neutral-800 border border-neutral-700 rounded px-2 py-1 text-xs text-neutral-200 focus:outline-none focus:border-indigo-500"
                />
              </div>
            )}
          </div>
        ) : (
          <div className="text-sm">
            {actualApiCost > 0 ? (
              <span className="text-neutral-200">${actualApiCost.toFixed(6)}</span>
            ) : (
              <span className="text-neutral-500 italic">Use default</span>
            )}
          </div>
        )}
      </div>

      <div className="col-span-2 flex items-center">
        {editing ? (
          <div className="space-y-2">
            <input
              type="number"
              step="0.1"
              min="0"
              value={creditCost}
              onChange={(e) => setCreditCost(e.target.value)}
              placeholder="Use default"
              className="w-full bg-neutral-800 border border-neutral-700 rounded px-2 py-1 text-sm text-neutral-200 focus:outline-none focus:border-indigo-500"
            />
            <div className="flex flex-col gap-1 mt-1">
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-neutral-500 w-14">Margin %</span>
                <input
                  type="number"
                  placeholder="30"
                  className="w-16 bg-neutral-800 border border-neutral-700 rounded px-1 py-0.5 text-[10px] text-neutral-200 focus:outline-none focus:border-indigo-500"
                  onChange={(e) => {
                    const margin = parseFloat(e.target.value)
                    if (isNaN(margin) || margin >= 100) return

                    let currentApiCost = parseFloat(apiCost)
                    if (isNaN(currentApiCost)) return;

                    if (model.type === 'text') {
                      // For text, apiCost is per 1M. Need per request for margin calc?
                      // Actually simplistic view: Price per 1M vs Cost per 1M.
                      // Rev per 1M = Cost / (1-M).
                      // Credits per 1M? No, Credits are per request.
                      // Let's stick to Image/Video logic mostly.
                      const tokens = parseFloat(avgTokens) || 750;
                      const costPerReq = (tokens / 1_000_000) * currentApiCost;
                      const revNeeded = costPerReq / (1 - margin / 100);
                      const credits = Math.ceil(revNeeded / creditValue);
                      setCreditCost(credits.toString());
                      return;
                    }

                    const revenueNeeded = currentApiCost / (1 - margin / 100)
                    const credits = Math.ceil(revenueNeeded / creditValue)
                    setCreditCost(credits.toString())
                  }}
                />
              </div>
              {model.type !== 'text' && (
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-neutral-500 w-14">Profit {model.type === 'video' ? '$/s' : '$'}</span>
                  <input
                    type="number"
                    placeholder="0.05"
                    step="0.01"
                    className="w-16 bg-neutral-800 border border-neutral-700 rounded px-1 py-0.5 text-[10px] text-neutral-200 focus:outline-none focus:border-indigo-500"
                    onChange={(e) => {
                      const profit = parseFloat(e.target.value)
                      if (isNaN(profit)) return

                      let currentApiCost = parseFloat(apiCost)
                      if (isNaN(currentApiCost)) return;

                      const revenueNeeded = currentApiCost + profit
                      const credits = Math.ceil(revenueNeeded / creditValue)
                      setCreditCost(credits.toString())
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        ) : (
          <span className="text-sm text-neutral-200">
            {model.creditCost !== null ? `${model.creditCost} credits${model.type === 'video' ? '/s' : ''}` :
              <span className="text-neutral-500 italic">Use default ({nodeTypeDefault?.creditCost}${model.type === 'video' ? '/s' : ''})</span>
            }
          </span>
        )}
      </div>

      <div className="col-span-2 flex items-center">
        <span className="text-sm text-neutral-200">${revenue.toFixed(4)}</span>
      </div>

      <div className="col-span-2 flex items-center">
        <div className="flex items-center gap-2">
          <span className={`text-sm font-semibold ${profitMargin >= 50 ? 'text-emerald-400' : profitMargin >= 0 ? 'text-yellow-400' : 'text-red-400'}`}>
            {profitMargin.toFixed(1)}%
          </span>
          {profitMargin >= 50 && <TrendingUp size={14} className="text-emerald-400" />}
        </div>
      </div>

      <div className="col-span-1 flex items-center gap-2">
        {editing ? (
          <>
            <button
              onClick={handleSave}
              disabled={saving}
              className="p-1 text-emerald-400 hover:bg-neutral-800 rounded disabled:opacity-50"
            >
              <Check size={16} />
            </button>
            <button
              onClick={() => {
                setEditing(false)
                setCreditCost(model.creditCost?.toString() || '')
                setApiCost(
                  model.type === 'image'
                    ? (model.apiCostPerImage?.toString() || '')
                    : (model.apiCostPer1MTokens?.toString() || '')
                )
                setAvgTokens(model.avgTokensPerRequest?.toString() || '')
              }}
              disabled={saving}
              className="p-1 text-neutral-400 hover:bg-neutral-800 rounded disabled:opacity-50"
            >
              <X size={16} />
            </button>
          </>
        ) : (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setEditing(true)}
              className="text-xs px-3 py-1 bg-neutral-800 hover:bg-neutral-700 rounded text-neutral-200 transition-colors"
            >
              Edit
            </button>
            <button
              onClick={handleAutoSet60}
              disabled={saving}
              className="text-xs p-1.5 bg-neutral-800 hover:bg-neutral-700 rounded text-indigo-400 transition-colors"
              title="Auto Set 60% Margin"
            >
              <Wand size={12} />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
