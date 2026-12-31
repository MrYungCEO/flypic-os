'use client';

import React, { useState } from 'react';
import { Layers, Users, MapPin, Package } from 'lucide-react';
import { AssetsModal } from './AssetsModal';
import type { Asset, AssetType } from '@/types/assets';

interface AssetsButtonProps {
  onSelectAsset?: (asset: Asset) => void;
  onSelectMultiple?: (assets: Asset[]) => void;
  multiSelect?: boolean;
  filterType?: AssetType;
  selectedAssetIds?: string[];
  variant?: 'default' | 'mini' | 'icon';
  className?: string;
  label?: string;
}

export function AssetsButton({
  onSelectAsset,
  onSelectMultiple,
  multiSelect = false,
  filterType,
  selectedAssetIds = [],
  variant = 'default',
  className = '',
  label,
}: AssetsButtonProps) {
  const [isOpen, setIsOpen] = useState(false);

  const getIcon = () => {
    if (filterType === 'character') return <Users size={16} />;
    if (filterType === 'location') return <MapPin size={16} />;
    if (filterType === 'prop') return <Package size={16} />;
    return <Layers size={16} />;
  };

  const getLabel = () => {
    if (label) return label;
    if (filterType === 'character') return 'Characters';
    if (filterType === 'location') return 'Locations';
    if (filterType === 'prop') return 'Props';
    return 'Assets';
  };

  if (variant === 'icon') {
    return (
      <>
        <button
          onClick={() => setIsOpen(true)}
          className={`p-2 hover:bg-white/10 rounded-lg transition-colors ${className}`}
          title={getLabel()}
        >
          {getIcon()}
        </button>
        
        <AssetsModal
          isOpen={isOpen}
          onClose={() => setIsOpen(false)}
          onSelectAsset={onSelectAsset}
          onSelectMultiple={onSelectMultiple}
          multiSelect={multiSelect}
          filterType={filterType}
          selectedAssetIds={selectedAssetIds}
        />
      </>
    );
  }

  if (variant === 'mini') {
    return (
      <>
        <button
          onClick={() => setIsOpen(true)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-xs text-neutral-300 hover:text-white transition-colors ${className}`}
        >
          {getIcon()}
          <span>{getLabel()}</span>
        </button>
        
        <AssetsModal
          isOpen={isOpen}
          onClose={() => setIsOpen(false)}
          onSelectAsset={onSelectAsset}
          onSelectMultiple={onSelectMultiple}
          multiSelect={multiSelect}
          filterType={filterType}
          selectedAssetIds={selectedAssetIds}
        />
      </>
    );
  }

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        className={`inline-flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 rounded-xl text-sm text-neutral-300 hover:text-white transition-all ${className}`}
      >
        {getIcon()}
        <span>{getLabel()}</span>
      </button>
      
      <AssetsModal
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        onSelectAsset={onSelectAsset}
        onSelectMultiple={onSelectMultiple}
        multiSelect={multiSelect}
        filterType={filterType}
        selectedAssetIds={selectedAssetIds}
      />
    </>
  );
}

export default AssetsButton;
