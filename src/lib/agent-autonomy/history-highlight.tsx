'use client';

/**
 * useHistoryHighlight
 *
 * Shared subscriber for Autopilot-driven history UI commands.
 * Any component that renders a grid of generation cards with
 * `data-gen-id="<generationId>"` markers can drop this in to:
 *
 *   - Respond to `highlightHistory` with a pulsing gradient outline +
 *     slight scale-up on matching cards, plus an overlay alias chip
 *     ("TRUMP 2", etc.) so the user can reference them by name.
 *   - Clear previous highlights when a new run starts or on command.
 *   - Scroll the first highlighted card into view.
 *
 * Preview is handled separately by the grid owner because the
 * viewer-open callback is local to each grid.
 */

import { useEffect, useRef } from 'react';
import { useAutonomySubscribe, autonomyBus } from './bus';

interface Options {
    source: string; // e.g. "history-page", "masonry-preview"
    /** Called when a preview command arrives so the grid can open its
     *  viewer for the targeted id. */
    onPreview?: (generationId: string) => boolean | void;
}

export function useHistoryHighlight({ source, onPreview }: Options) {
    // Keep a reference to the aliases we've tagged so we can tear them down
    // cleanly when a new highlight command arrives.
    const aliasNodesRef = useRef<HTMLElement[]>([]);
    const highlightedCardsRef = useRef<HTMLElement[]>([]);

    const clear = () => {
        for (const node of aliasNodesRef.current) {
            try { node.remove(); } catch { /* noop */ }
        }
        aliasNodesRef.current = [];
        for (const card of highlightedCardsRef.current) {
            card.classList.remove('autopilot-highlight');
        }
        highlightedCardsRef.current = [];
    };

    useEffect(() => () => clear(), []);

    useAutonomySubscribe(
        ['highlightHistory', 'clearHighlights', 'previewHistory'],
        ({ command, ack }) => {
            if (command.kind === 'clearHighlights') {
                clear();
                ack(true);
                return;
            }

            if (command.kind === 'highlightHistory') {
                clear();
                let matched = 0;
                let firstCard: HTMLElement | null = null;

                for (const item of command.items) {
                    const card = document.querySelector<HTMLElement>(`[data-gen-id="${CSS.escape(item.id)}"]`);
                    if (!card) continue;
                    matched++;
                    if (!firstCard) firstCard = card;

                    card.classList.add('autopilot-highlight');
                    highlightedCardsRef.current.push(card);

                    const chip = document.createElement('span');
                    chip.className = 'autopilot-alias';
                    chip.textContent = item.alias;
                    card.appendChild(chip);
                    aliasNodesRef.current.push(chip);
                }

                if (firstCard) {
                    try { firstCard.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch { /* noop */ }
                }

                if (matched === 0) {
                    ack(false, 'No matching cards on screen to highlight');
                } else {
                    ack(true);
                    autonomyBus.narrate({ message: `Highlighted ${matched} match${matched === 1 ? '' : 'es'}.`, tone: 'info' });
                }
                return;
            }

            if (command.kind === 'previewHistory') {
                const ok = onPreview?.(command.generationId);
                ack(ok !== false);
                return;
            }
        },
        source,
    );
}
