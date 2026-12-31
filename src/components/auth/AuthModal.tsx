'use client';

import React, { useState } from 'react';
import { useSignIn, useSignUp, useClerk } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';
import { X, Loader2, ArrowRight, Github, Mail } from 'lucide-react';
import { Button } from '../ui/Button';

interface AuthModalProps {
    isOpen: boolean;
    onClose: () => void;
    defaultTab?: 'signin' | 'signup';
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, defaultTab = 'signin' }) => {
    const [activeTab, setActiveTab] = useState<'signin' | 'signup'>(defaultTab);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [code, setCode] = useState('');
    const [verifying, setVerifying] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);

    const { isLoaded: isSignInLoaded, signIn, setActive: setSignInActive } = useSignIn();
    const { isLoaded: isSignUpLoaded, signUp, setActive: setSignUpActive } = useSignUp();
    const clerk = useClerk();
    const router = useRouter();

    if (!isOpen) return null;

    const handleSignIn = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!isSignInLoaded) return;

        setIsLoading(true);
        setError(null);

        try {
            const result = await signIn.create({
                identifier: email,
                password,
            });

            if (result.status === 'complete') {
                await setSignInActive({ session: result.createdSessionId });
                router.push('/app');
                onClose();
            } else {
                console.log(result);
                setError('Something went wrong. Please check your credentials.');
            }
        } catch (err: any) {
            console.error('Sign in error', err);
            setError(err.errors?.[0]?.message || 'Failed to sign in');
        } finally {
            setIsLoading(false);
        }
    };

    const handleSignUp = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!isSignUpLoaded) return;

        setIsLoading(true);
        setError(null);

        try {
            await signUp.create({
                emailAddress: email,
                password,
            });

            await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
            setVerifying(true);
        } catch (err: any) {
            console.error('Sign up error', err);
            setError(err.errors?.[0]?.message || 'Failed to sign up');
        } finally {
            setIsLoading(false);
        }
    };

    const handleVerification = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!isSignUpLoaded) return;

        setIsLoading(true);
        setError(null);

        try {
            const completeSignUp = await signUp.attemptEmailAddressVerification({
                code,
            });

            if (completeSignUp.status === 'complete') {
                await setSignUpActive({ session: completeSignUp.createdSessionId });
                router.push('/app');
                onClose();
            } else {
                console.log(JSON.stringify(completeSignUp, null, 2));
                setError('Verification failed. Please try again.');
            }
        } catch (err: any) {
            console.error('Verification error', err);
            setError(err.errors?.[0]?.message || 'Failed to verify email');
        } finally {
            setIsLoading(false);
        }
    };

    const handleGoogleLogin = async () => {
        console.log('Google login clicked', { 
            isSignInLoaded, 
            signIn: !!signIn,
            clerkLoaded: clerk.loaded,
            clerkClient: !!clerk.client
        });
        
        setIsLoading(true);
        setError(null);
        
        try {
            // Try using clerk.client.signIn directly (Clerk v7 way)
            if (clerk.loaded && clerk.client) {
                console.log('Using clerk.client.signIn...');
                await clerk.client.signIn.authenticateWithRedirect({
                    strategy: 'oauth_google',
                    redirectUrl: '/sso-callback',
                    redirectUrlComplete: '/app',
                });
                return;
            }
            
            // Fallback to useSignIn hook
            if (isSignInLoaded && signIn) {
                console.log('Using signIn hook...');
                await signIn.authenticateWithRedirect({
                    strategy: 'oauth_google',
                    redirectUrl: '/sso-callback',
                    redirectUrlComplete: '/app',
                });
                return;
            }
            
            // Neither worked
            console.error('Clerk not ready');
            setError('Authentication is still loading. Please try again.');
        } catch (err: any) {
            console.error('Google sign in error', err);
            
            const errorCode = err?.errors?.[0]?.code || err?.code;
            const errorMessage = err?.errors?.[0]?.message || err?.errors?.[0]?.longMessage || err?.message;
            
            console.log('Error details:', { errorCode, errorMessage, fullError: err });
            
            // If user doesn't exist, try sign up flow
            if (errorCode === 'external_account_not_found' || errorCode === 'strategy_for_user_invalid' || errorCode === 'form_identifier_not_found') {
                try {
                    console.log('Trying sign up flow...');
                    if (clerk.loaded && clerk.client) {
                        await clerk.client.signUp.authenticateWithRedirect({
                            strategy: 'oauth_google',
                            redirectUrl: '/sso-callback',
                            redirectUrlComplete: '/app',
                        });
                        return;
                    } else if (isSignUpLoaded && signUp) {
                        await signUp.authenticateWithRedirect({
                            strategy: 'oauth_google',
                            redirectUrl: '/sso-callback',
                            redirectUrlComplete: '/app',
                        });
                        return;
                    }
                } catch (signUpErr: any) {
                    console.error('Google sign up error', signUpErr);
                    setError(signUpErr.errors?.[0]?.message || 'Failed to sign up with Google');
                }
            } else if (errorMessage?.includes('not enabled') || errorMessage?.includes('OAuth')) {
                setError('Google login is not configured. Please contact support.');
            } else {
                setError(errorMessage || 'Failed to initiate Google login. Please try again.');
            }
        } finally {
            setIsLoading(false);
        }
    };

    // Reset state when switching tabs
    const switchTab = (tab: 'signin' | 'signup') => {
        setActiveTab(tab);
        setError(null);
        setVerifying(false);
        setEmail('');
        setPassword('');
        setCode('');
    };

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            {/* Backdrop */}
            <div
                className="absolute inset-0 bg-black/80 backdrop-blur-sm animate-fade-in"
                onClick={onClose}
            />

            {/* Modal Content */}
            <div className="relative w-full max-w-md bg-[#0a0a0a] border border-white/10 rounded-xl shadow-2xl overflow-hidden animate-scale-in">
                {/* Close Button */}
                <button
                    onClick={onClose}
                    className="absolute top-4 right-4 text-neutral-500 hover:text-white transition-colors z-10"
                >
                    <X className="w-5 h-5" />
                </button>

                <div className="p-8">
                    {/* Header */}
                    <div className="text-center mb-8">
                        <h2 className="text-2xl font-bold text-white tracking-tight mb-2">
                            {verifying ? 'Verify Email' : activeTab === 'signin' ? 'Welcome Back' : 'Create Account'}
                        </h2>
                        <p className="text-sm text-neutral-400">
                            {verifying
                                ? `We sent a code to ${email}`
                                : activeTab === 'signin'
                                    ? 'Enter your credentials to access your workspace.'
                                    : 'Start your journey with FlyPic today.'}
                        </p>
                    </div>

                    {/* Form */}
                    {verifying ? (
                        <form onSubmit={handleVerification} className="space-y-4">
                            <div className="space-y-2">
                                <label className="text-xs font-medium text-neutral-300 uppercase">Verification Code</label>
                                <input
                                    type="text"
                                    value={code}
                                    onChange={(e) => setCode(e.target.value)}
                                    className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-4 py-3 text-white placeholder-neutral-600 focus:outline-none focus:border-accent-500 focus:ring-1 focus:ring-accent-500 transition-all text-center tracking-widest text-lg"
                                    placeholder="000000"
                                    required
                                />
                            </div>
                            <Button
                                type="submit"
                                className="w-full py-3 text-sm font-semibold"
                                isLoading={isLoading}
                            >
                                Verify & Continue
                            </Button>
                        </form>
                    ) : (
                        <form onSubmit={activeTab === 'signin' ? handleSignIn : handleSignUp} className="space-y-4">
                            <div className="space-y-2">
                                <label className="text-xs font-medium text-neutral-300 uppercase">Email Address</label>
                                <div className="relative">
                                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500" />
                                    <input
                                        type="email"
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                        className="w-full bg-neutral-900 border border-neutral-800 rounded-lg pl-10 pr-4 py-3 text-white placeholder-neutral-600 focus:outline-none focus:border-accent-500 focus:ring-1 focus:ring-accent-500 transition-all"
                                        placeholder="name@example.com"
                                        required
                                    />
                                </div>
                            </div>

                            <div className="space-y-2">
                                <label className="text-xs font-medium text-neutral-300 uppercase">Password</label>
                                <input
                                    type="password"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="w-full bg-neutral-900 border border-neutral-800 rounded-lg px-4 py-3 text-white placeholder-neutral-600 focus:outline-none focus:border-accent-500 focus:ring-1 focus:ring-accent-500 transition-all"
                                    placeholder="••••••••"
                                    required
                                    minLength={8}
                                />
                            </div>

                            {error && (
                                <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-red-400 text-xs text-center">
                                    {error}
                                </div>
                            )}

                            <Button
                                type="submit"
                                className="w-full py-3 text-sm font-semibold"
                                isLoading={isLoading}
                            >
                                {activeTab === 'signin' ? 'Sign In' : 'Create Account'} <ArrowRight className="w-4 h-4 ml-2" />
                            </Button>
                        </form>
                    )}

                    {/* Divider */}
                    {!verifying && (
                        <div className="relative my-6">
                            <div className="absolute inset-0 flex items-center">
                                <div className="w-full border-t border-white/5"></div>
                            </div>
                            <div className="relative flex justify-center text-xs uppercase">
                                <span className="bg-[#0a0a0a] px-2 text-neutral-500">Or continue with</span>
                            </div>
                        </div>
                    )}

                    {/* Social Auth */}
                    <div className="grid grid-cols-1 gap-3">
                        <button
                            type="button"
                            onClick={handleGoogleLogin}
                            disabled={isLoading || !clerk.loaded}
                            className="flex items-center justify-center gap-2 py-2.5 bg-white/5 hover:bg-white/10 border border-white/5 rounded-lg text-sm font-medium text-white transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {isLoading ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                                <svg className="w-4 h-4" viewBox="0 0 24 24">
                                    <path
                                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                                        fill="#4285F4"
                                    />
                                    <path
                                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                                        fill="#34A853"
                                    />
                                    <path
                                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                                        fill="#FBBC05"
                                    />
                                    <path
                                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                                        fill="#EA4335"
                                    />
                                </svg>
                            )}
                            {isLoading ? 'Connecting...' : clerk.loaded ? 'Continue with Google' : 'Loading...'}
                        </button>
                    </div>

                    {/* Footer Switcher */}
                    {!verifying && (
                        <div className="mt-6 text-center text-sm text-neutral-400">
                            {activeTab === 'signin' ? (
                                <>
                                    Don't have an account?{' '}
                                    <button onClick={() => switchTab('signup')} className="text-accent-500 hover:text-accent-400 font-medium transition-colors">
                                        Sign up
                                    </button>
                                </>
                            ) : (
                                <>
                                    Already have an account?{' '}
                                    <button onClick={() => switchTab('signin')} className="text-accent-500 hover:text-accent-400 font-medium transition-colors">
                                        Sign in
                                    </button>
                                </>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};
