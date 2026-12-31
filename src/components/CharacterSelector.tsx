'use client';

import React, { useState, useEffect } from 'react';
import {
  Users, Plus, X, Check, ChevronDown, Search, User2, Sparkles, ExternalLink
} from 'lucide-react';
import { Button } from './ui/Button';
import { Character, getPrimaryImageUrl } from '@/types/characters';

// ═══════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════

interface CharacterSelectorProps {
  selectedCharacters: Character[];
  onSelect: (characters: Character[]) => void;
  maxSelection?: number;
  onOpenManager?: () => void;
}

// ═══════════════════════════════════════════════════════════════
// COMPACT CHARACTER CHIP
// ═══════════════════════════════════════════════════════════════

const CharacterChip: React.FC<{
  character: Character;
  onRemove: () => void;
}> = ({ character, onRemove }) => {
  const img = getPrimaryImageUrl(character);
  
  return (
    <div
      className="inline-flex items-center gap-2 px-2 py-1 bg-neutral-800 border border-neutral-700 rounded-full group hover:border-neutral-600 transition-colors"
      style={{ borderColor: `${character.color}40` }}
    >
      <div
        className="w-5 h-5 rounded-full overflow-hidden flex-shrink-0"
        style={{ backgroundColor: character.color }}
      >
        {img ? (
          <img src={img} alt={character.name} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <User2 className="w-3 h-3 text-white/60" />
          </div>
        )}
      </div>
      <span className="text-xs text-neutral-200 font-medium">{character.name}</span>
      <button
        onClick={(e) => { e.stopPropagation(); onRemove(); }}
        className="w-4 h-4 rounded-full bg-neutral-700 hover:bg-red-500/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
      >
        <X className="w-2.5 h-2.5 text-neutral-300" />
      </button>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════════
// CHARACTER OPTION IN DROPDOWN
// ═══════════════════════════════════════════════════════════════

const CharacterOption: React.FC<{
  character: Character;
  isSelected: boolean;
  onToggle: () => void;
}> = ({ character, isSelected, onToggle }) => {
  const img = getPrimaryImageUrl(character);
  
  return (
    <button
      onClick={onToggle}
      className={`w-full flex items-center gap-3 p-2 rounded-lg transition-colors ${
        isSelected
          ? 'bg-purple-500/20 border border-purple-500/30'
          : 'hover:bg-neutral-800 border border-transparent'
      }`}
    >
      <div
        className="w-10 h-10 rounded-lg overflow-hidden flex-shrink-0"
        style={{ backgroundColor: character.color }}
      >
        {img ? (
          <img src={img} alt={character.name} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <User2 className="w-5 h-5 text-white/60" />
          </div>
        )}
      </div>
      <div className="flex-1 text-left min-w-0">
        <div className="text-sm font-medium text-white truncate">{character.name}</div>
        {character.description && (
          <div className="text-[10px] text-neutral-500 truncate">{character.description}</div>
        )}
      </div>
      <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
        isSelected
          ? 'border-purple-500 bg-purple-500'
          : 'border-neutral-600'
      }`}>
        {isSelected && <Check className="w-3 h-3 text-white" />}
      </div>
    </button>
  );
};

// ═══════════════════════════════════════════════════════════════
// MAIN COMPONENT
// ═══════════════════════════════════════════════════════════════

export const CharacterSelector: React.FC<CharacterSelectorProps> = ({
  selectedCharacters,
  onSelect,
  maxSelection = 5,
  onOpenManager,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  // Load characters
  useEffect(() => {
    loadCharacters();
  }, []);

  const loadCharacters = async () => {
    setIsLoading(true);
    
    // Try localStorage first
    const cached = localStorage.getItem('flypic_characters');
    if (cached) {
      try {
        setCharacters(JSON.parse(cached));
      } catch (e) {}
    }

    // Then API
    try {
      const res = await fetch('/api/characters');
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.characters) {
          setCharacters(data.characters);
          localStorage.setItem('flypic_characters', JSON.stringify(data.characters));
        }
      }
    } catch (e) {}

    setIsLoading(false);
  };

  const toggleCharacter = (character: Character) => {
    const isSelected = selectedCharacters.some(c => c.id === character.id);
    
    if (isSelected) {
      onSelect(selectedCharacters.filter(c => c.id !== character.id));
    } else if (selectedCharacters.length < maxSelection) {
      onSelect([...selectedCharacters, character]);
    }
  };

  const removeCharacter = (characterId: string) => {
    onSelect(selectedCharacters.filter(c => c.id !== characterId));
  };

  // Filter
  const filteredCharacters = characters.filter(c => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return c.name.toLowerCase().includes(q) || c.tags.some(t => t.includes(q));
  });

  return (
    <div className="space-y-3">
      {/* Label */}
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold text-neutral-400 uppercase tracking-wider flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-purple-400" />
          Characters
          {selectedCharacters.length > 0 && (
            <span className="text-purple-400">({selectedCharacters.length})</span>
          )}
        </label>
        {onOpenManager && (
          <button
            onClick={onOpenManager}
            className="text-[10px] text-purple-400 hover:text-purple-300 flex items-center gap-1"
          >
            Manage <ExternalLink className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Selected characters */}
      {selectedCharacters.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedCharacters.map(char => (
            <CharacterChip
              key={char.id}
              character={char}
              onRemove={() => removeCharacter(char.id)}
            />
          ))}
        </div>
      )}

      {/* Add button / Dropdown trigger */}
      <div className="relative">
        <button
          onClick={() => setIsOpen(!isOpen)}
          className={`w-full flex items-center justify-between px-3 py-2.5 bg-neutral-900 border rounded-lg transition-colors ${
            isOpen ? 'border-purple-500' : 'border-neutral-700 hover:border-neutral-600'
          }`}
        >
          <div className="flex items-center gap-2 text-neutral-400">
            <Plus className="w-4 h-4" />
            <span className="text-sm">
              {selectedCharacters.length === 0
                ? 'Add characters for consistency'
                : `Add more (${selectedCharacters.length}/${maxSelection})`}
            </span>
          </div>
          <ChevronDown className={`w-4 h-4 text-neutral-500 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
        </button>

        {/* Dropdown */}
        {isOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
            <div className="absolute left-0 right-0 top-full mt-2 bg-neutral-900 border border-neutral-700 rounded-xl shadow-2xl z-50 overflow-hidden">
              {/* Search */}
              <div className="p-2 border-b border-neutral-800">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-neutral-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search characters..."
                    className="w-full bg-neutral-950 border border-neutral-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-neutral-200 focus:outline-none focus:border-purple-500"
                    autoFocus
                  />
                </div>
              </div>

              {/* Character list */}
              <div className="max-h-64 overflow-y-auto p-2 space-y-1">
                {isLoading ? (
                  <div className="py-8 text-center text-neutral-500 text-xs">
                    Loading...
                  </div>
                ) : filteredCharacters.length === 0 ? (
                  <div className="py-8 text-center">
                    <User2 className="w-8 h-8 text-neutral-700 mx-auto mb-2" />
                    <p className="text-xs text-neutral-500">
                      {characters.length === 0 ? 'No characters created yet' : 'No matches found'}
                    </p>
                    {characters.length === 0 && onOpenManager && (
                      <button
                        onClick={() => { setIsOpen(false); onOpenManager(); }}
                        className="mt-2 text-xs text-purple-400 hover:text-purple-300"
                      >
                        Create your first character →
                      </button>
                    )}
                  </div>
                ) : (
                  filteredCharacters.map(character => (
                    <CharacterOption
                      key={character.id}
                      character={character}
                      isSelected={selectedCharacters.some(c => c.id === character.id)}
                      onToggle={() => toggleCharacter(character)}
                    />
                  ))
                )}
              </div>

              {/* Footer */}
              {characters.length > 0 && (
                <div className="p-2 border-t border-neutral-800 flex items-center justify-between">
                  <span className="text-[10px] text-neutral-500">
                    {selectedCharacters.length}/{maxSelection} selected
                  </span>
                  <Button size="sm" variant="secondary" onClick={() => setIsOpen(false)}>
                    Done
                  </Button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Tip */}
      {selectedCharacters.length > 0 && (
        <div className="flex items-start gap-2 p-2 bg-purple-500/10 border border-purple-500/20 rounded-lg">
          <Sparkles className="w-3.5 h-3.5 text-purple-400 mt-0.5 flex-shrink-0" />
          <p className="text-[10px] text-purple-300 leading-relaxed">
            Characters will be automatically included in image prompts for visual consistency.
          </p>
        </div>
      )}
    </div>
  );
};

export default CharacterSelector;
