'use client';

import React, { useState } from 'react';
import { PricingModal } from '@/components/PricingModal';

interface UpgradeModalProps {
    isOpen: boolean;
    onClose: () => void;
    currentPlan?: string;
    /** @deprecated credits are retired (BYOK) — accepted for caller compatibility, never rendered. */
    credits?: number;
    /** 'low_credits' / 'insufficient_credits' are legacy values, treated as a generic upgrade prompt. */
    trigger?: 'low_credits' | 'feature_lock' | 'insufficient_credits' | 'upgrade_prompt';
    title?: string;
    subtitle?: string;
}

/** Upgrade prompt — the shared plan picker (PricingModal) with optional custom copy. */
export function UpgradeModal({ isOpen, onClose, currentPlan = 'free', trigger, title, subtitle }: UpgradeModalProps) {
    return (
        <PricingModal
            isOpen={isOpen}
            onClose={onClose}
            currentPlan={currentPlan}
            trigger={trigger === 'feature_lock' ? 'feature_lock' : undefined}
            title={title}
            subtitle={subtitle}
        />
    );
}

// Hook for easy usage
export function useUpgradeModal() {
    const [isOpen, setIsOpen] = useState(false);
    const [props, setProps] = useState<Partial<UpgradeModalProps>>({});

    const openUpgrade = (newProps?: Partial<UpgradeModalProps>) => {
        setProps(newProps || {});
        setIsOpen(true);
    };

    const closeUpgrade = () => setIsOpen(false);

    return {
        isOpen,
        openUpgrade,
        closeUpgrade,
        UpgradeModalComponent: (defaultProps: UpgradeModalProps) => (
            <UpgradeModal {...defaultProps} {...props} isOpen={isOpen} onClose={closeUpgrade} />
        )
    };
}

export default UpgradeModal;
