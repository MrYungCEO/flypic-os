'use client';

import React, { createContext, useContext, useState, useCallback } from 'react';
import { useAuth } from '@clerk/nextjs';
import { AuthRequiredModal } from '@/components/auth/AuthRequiredModal';

interface AuthRequiredContextType {
    /**
     * Checks if user is authenticated. If not, shows the auth modal.
     * Returns true if authenticated, false if not (and modal was shown).
     */
    requireAuth: (action?: string) => boolean;
    
    /**
     * Shows the auth modal with optional action description
     */
    showAuthModal: (action?: string, defaultTab?: 'signin' | 'signup') => void;
    
    /**
     * Whether the auth modal is currently open
     */
    isAuthModalOpen: boolean;
    
    /**
     * Close the auth modal
     */
    closeAuthModal: () => void;
    
    /**
     * Whether user is currently signed in
     */
    isSignedIn: boolean;
    
    /**
     * Whether auth state is still loading
     */
    isLoaded: boolean;
}

const AuthRequiredContext = createContext<AuthRequiredContextType | null>(null);

export function AuthRequiredProvider({ children }: { children: React.ReactNode }) {
    const { isSignedIn, isLoaded } = useAuth();
    const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
    const [authAction, setAuthAction] = useState<string | undefined>(undefined);
    const [authDefaultTab, setAuthDefaultTab] = useState<'signin' | 'signup'>('signin');

    const showAuthModal = useCallback((action?: string, defaultTab: 'signin' | 'signup' = 'signin') => {
        setAuthAction(action);
        setAuthDefaultTab(defaultTab);
        setIsAuthModalOpen(true);
    }, []);

    const closeAuthModal = useCallback(() => {
        setIsAuthModalOpen(false);
        setAuthAction(undefined);
    }, []);

    const requireAuth = useCallback((action?: string): boolean => {
        if (isSignedIn) {
            return true;
        }
        showAuthModal(action);
        return false;
    }, [isSignedIn, showAuthModal]);

    return (
        <AuthRequiredContext.Provider
            value={{
                requireAuth,
                showAuthModal,
                isAuthModalOpen,
                closeAuthModal,
                isSignedIn: !!isSignedIn,
                isLoaded,
            }}
        >
            {children}
            <AuthRequiredModal
                isOpen={isAuthModalOpen}
                onClose={closeAuthModal}
                action={authAction}
                defaultTab={authDefaultTab}
            />
        </AuthRequiredContext.Provider>
    );
}

/**
 * Fixed auth state for surfaces that authenticate without a Clerk session
 * (the embedded studio inside a connected app). Never shows the sign-in modal.
 */
export function StaticAuthRequiredProvider({ signedIn, children }: { signedIn: boolean; children: React.ReactNode }) {
    const noop = useCallback(() => {}, []);
    const requireAuth = useCallback(() => signedIn, [signedIn]);
    return (
        <AuthRequiredContext.Provider
            value={{ requireAuth, showAuthModal: noop, isAuthModalOpen: false, closeAuthModal: noop, isSignedIn: signedIn, isLoaded: true }}
        >
            {children}
        </AuthRequiredContext.Provider>
    );
}

export function useAuthRequired() {
    const context = useContext(AuthRequiredContext);
    if (!context) {
        throw new Error('useAuthRequired must be used within an AuthRequiredProvider');
    }
    return context;
}
