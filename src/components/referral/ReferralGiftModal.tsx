'use client';

import { useEffect } from 'react';
import type { Theme } from '@/lib/themes';

interface ReferralGiftModalProps {
  isOpen: boolean;
  /** @deprecated credits are retired (BYOK) — accepted for caller compatibility, never rendered. */
  credits?: number;
  onClose: () => void;
  theme?: Theme;
}

/**
 * Retired. This modal only ever announced "you got N bonus credits", and there
 * are no credits anymore (every model runs on the user's own AI keys). It is
 * kept so existing callers compile; it renders nothing and immediately clears
 * the caller's "open" state.
 */
export function ReferralGiftModal({ isOpen, onClose }: ReferralGiftModalProps) {
  useEffect(() => {
    if (isOpen) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  return null;
}
