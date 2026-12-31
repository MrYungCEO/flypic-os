'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Settings, User, Bell, Shield, Palette, Loader2, Save, Check, ChevronRight, Moon, Sun, Zap, Lock, Trash2, AlertTriangle, LogOut, EyeOff, Camera, Pencil } from 'lucide-react';
import { useUser, useClerk } from '@clerk/nextjs';
import { dispatchOnboardingComplete } from '@/lib/onboarding-events';
import { ConnectedAppsSection } from './settings/ConnectedAppsSection';
import { LocalSetupCard } from '@/components/local/setup/LocalSetupCard';

export function SettingsPage() {
    const { user, isLoaded } = useUser();
    const { signOut } = useClerk();
    const [isSaving, setIsSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [defaultPrivate, setDefaultPrivate] = useState(false);
    const [isPaidUser, setIsPaidUser] = useState(false);
    const [privacySaving, setPrivacySaving] = useState(false);

    // Profile editing state
    const [displayName, setDisplayName] = useState('');
    const [bio, setBio] = useState('');
    const [avatarUrl, setAvatarUrl] = useState('');
    const [profileLoaded, setProfileLoaded] = useState(false);
    const [profileSaving, setProfileSaving] = useState(false);
    const [profileSaved, setProfileSaved] = useState(false);
    const [uploadingAvatar, setUploadingAvatar] = useState(false);
    const avatarInputRef = useRef<HTMLInputElement>(null);

    // Load profile from DB
    useEffect(() => {
        fetch('/api/user/profile')
            .then(r => r.ok ? r.json() : null)
            .then(data => {
                if (data?.user) {
                    setDisplayName(data.user.displayName || '');
                    setBio(data.user.bio || '');
                    setAvatarUrl(data.user.avatarUrl || data.user.imageUrl || '');
                    setProfileLoaded(true);
                }
            })
            .catch(() => {});
    }, []);

    const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (file.size > 5 * 1024 * 1024) { alert('Image must be under 5MB'); return; }
        if (!file.type.startsWith('image/')) { alert('Please select an image file'); return; }

        setUploadingAvatar(true);
        try {
            const formData = new FormData();
            formData.append('file', file);
            const res = await fetch('/api/upload', { method: 'POST', body: formData });
            if (res.ok) {
                const data = await res.json();
                const url = data.url || data.imageUrl;
                if (url) {
                    setAvatarUrl(url);
                    // Save immediately
                    await fetch('/api/user/profile', {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ avatarUrl: url }),
                    });
                }
            }
        } catch (err) { console.error('Avatar upload failed:', err); }
        finally { setUploadingAvatar(false); }
    };

    const handleProfileSave = async () => {
        setProfileSaving(true);
        try {
            const res = await fetch('/api/user/profile', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ displayName, bio }),
            });
            if (res.ok) {
                setProfileSaved(true);
                setTimeout(() => setProfileSaved(false), 2000);
            }
        } catch { }
        finally { setProfileSaving(false); }
    };

    // Fetch privacy setting
    useEffect(() => {
        fetch('/api/user/privacy')
            .then(r => r.ok ? r.json() : null)
            .then(data => {
                if (data) {
                    setDefaultPrivate(data.defaultPrivate);
                    setIsPaidUser(data.isPaidUser);
                }
            })
            .catch(() => {});
    }, []);

    const handlePrivacyToggle = async (value: boolean) => {
        setPrivacySaving(true);
        setDefaultPrivate(value);
        try {
            await fetch('/api/user/privacy', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ defaultPrivate: value }),
            });
        } catch { setDefaultPrivate(!value); }
        finally { setPrivacySaving(false); }
    };

    const [settings, setSettings] = useState({
        emailNotifications: true,
        marketingEmails: false,
        defaultQuality: 'standard',
        defaultModel: 'gemini',
        autoSave: true,
        darkMode: true,
    });

    const handleSave = async () => {
        setIsSaving(true);
        try {
            await fetch('/api/user/settings', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(settings),
            });
            setSaved(true);
            setTimeout(() => setSaved(false), 2000);
            dispatchOnboardingComplete('getting-started', 'explore-settings');
        } catch (error) {
            console.error('Failed to save settings:', error);
        } finally {
            setIsSaving(false);
        }
    };

    if (!isLoaded) {
        return (
            <div className="flex items-center justify-center h-full">
                <div className="relative">
                    <div className="absolute inset-0 rounded-full bg-gradient-to-r from-neutral-500 to-neutral-600 blur-xl opacity-50 animate-pulse" />
                    <Loader2 className="relative w-10 h-10 animate-spin text-neutral-400" />
                </div>
            </div>
        );
    }

    return (
        <div className="p-6 space-y-6 max-w-3xl mx-auto pb-20">
            {/* Header */}
            <div className="relative overflow-hidden rounded-2xl">
                <div className="absolute inset-0 rounded-2xl p-[1px] bg-gradient-to-r from-neutral-500/30 via-neutral-400/30 to-neutral-500/30" />
                <div className="relative rounded-2xl bg-[rgba(10,10,15,0.9)] backdrop-blur-xl border border-white/10 p-6">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                            <div className="p-3 rounded-2xl bg-gradient-to-br from-neutral-600 to-neutral-700 shadow-lg">
                                <Settings className="w-6 h-6 text-white" />
                            </div>
                            <div>
                                <h1 className="text-2xl font-bold text-white">Settings</h1>
                                <p className="text-sm text-neutral-500">Manage your account preferences</p>
                            </div>
                        </div>
                        <button
                            onClick={handleSave}
                            disabled={isSaving}
                            className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-semibold transition-all duration-300 ${
                                saved
                                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                    : 'bg-gradient-to-r from-purple-500 to-pink-500 text-white hover:opacity-90 shadow-lg shadow-purple-500/25'
                            }`}
                        >
                            {isSaving ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : saved ? (
                                <Check className="w-4 h-4" />
                            ) : (
                                <Save className="w-4 h-4" />
                            )}
                            {saved ? 'Saved!' : 'Save Changes'}
                        </button>
                    </div>
                </div>
            </div>

            {/* Profile Section — Editable */}
            <div className="relative group">
                <div className="absolute inset-0 rounded-2xl bg-gradient-to-r from-purple-500/10 to-pink-500/10 blur-xl opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
                <div data-tour="settings-profile" className="relative p-6 rounded-2xl bg-[rgba(10,10,15,0.8)] backdrop-blur-xl border border-white/10 hover:border-purple-500/30 transition-all">
                    <div className="flex items-center justify-between mb-6">
                        <div className="flex items-center gap-3">
                            <div className="p-2 rounded-xl bg-purple-500/20 border border-purple-500/30">
                                <User className="w-5 h-5 text-purple-400" />
                            </div>
                            <h2 className="text-lg font-semibold text-white">Profile</h2>
                        </div>
                        <button
                            onClick={handleProfileSave}
                            disabled={profileSaving}
                            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all ${profileSaved ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'bg-white/[0.06] hover:bg-white/[0.1] text-neutral-300 border border-white/[0.08]'}`}
                        >
                            {profileSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : profileSaved ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                            {profileSaved ? 'Saved' : 'Save Profile'}
                        </button>
                    </div>

                    <div className="flex items-start gap-6">
                        {/* Avatar */}
                        <div className="relative flex-shrink-0">
                            <div className="absolute inset-0 rounded-2xl bg-gradient-to-br from-purple-500/30 to-pink-500/30 blur-lg" />
                            {avatarUrl ? (
                                <img src={avatarUrl} alt="" className="relative w-20 h-20 rounded-2xl object-cover shadow-lg border border-white/10" />
                            ) : (
                                <div className="relative w-20 h-20 rounded-2xl bg-gradient-to-br from-purple-500 to-pink-500 flex items-center justify-center text-3xl font-bold text-white shadow-lg shadow-purple-500/30">
                                    {(displayName || user?.firstName || user?.emailAddresses[0]?.emailAddress || '?')[0]?.toUpperCase()}
                                </div>
                            )}
                            <button
                                onClick={() => avatarInputRef.current?.click()}
                                disabled={uploadingAvatar}
                                className="absolute -bottom-1 -right-1 p-1.5 rounded-lg bg-violet-600 border-2 border-[#0a0a0f] hover:bg-violet-500 transition-colors shadow-lg"
                            >
                                {uploadingAvatar ? <Loader2 className="w-3 h-3 text-white animate-spin" /> : <Camera className="w-3 h-3 text-white" />}
                            </button>
                            <input ref={avatarInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
                        </div>

                        {/* Fields */}
                        <div className="flex-1 space-y-4">
                            <div>
                                <label className="text-xs text-neutral-500 font-medium mb-1.5 block uppercase tracking-wider">Display Name</label>
                                <input
                                    type="text"
                                    value={displayName}
                                    onChange={(e) => setDisplayName(e.target.value)}
                                    placeholder={user?.fullName || 'Your name'}
                                    maxLength={50}
                                    className="w-full px-4 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-white text-sm placeholder-neutral-600 focus:outline-none focus:border-violet-500/40 transition-colors"
                                />
                            </div>
                            <div>
                                <label className="text-xs text-neutral-500 font-medium mb-1.5 block uppercase tracking-wider">Bio</label>
                                <textarea
                                    value={bio}
                                    onChange={(e) => setBio(e.target.value)}
                                    placeholder="Tell others about yourself..."
                                    maxLength={200}
                                    rows={2}
                                    className="w-full px-4 py-2.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-white text-sm placeholder-neutral-600 focus:outline-none focus:border-violet-500/40 resize-none transition-colors"
                                />
                                <span className="text-[10px] text-neutral-600 mt-1 block text-right">{bio.length}/200</span>
                            </div>
                            <div>
                                <label className="text-xs text-neutral-500 font-medium mb-1.5 block uppercase tracking-wider">Email</label>
                                <p className="text-sm text-neutral-400 px-4 py-2.5">{user?.emailAddresses[0]?.emailAddress}</p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Notifications */}
            <div className="relative group">
                <div className="absolute inset-0 rounded-2xl bg-gradient-to-r from-blue-500/10 to-cyan-500/10 blur-xl opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
                <div className="relative p-6 rounded-2xl bg-[rgba(10,10,15,0.8)] backdrop-blur-xl border border-white/10 hover:border-blue-500/30 transition-all">
                    <div className="flex items-center gap-3 mb-6">
                        <div className="p-2 rounded-xl bg-blue-500/20 border border-blue-500/30">
                            <Bell className="w-5 h-5 text-blue-400" />
                        </div>
                        <h2 className="text-lg font-semibold text-white">Notifications</h2>
                    </div>
                    
                    <div className="space-y-4">
                        <ToggleOption
                            label="Email Notifications"
                            description="Receive updates about your generations"
                            checked={settings.emailNotifications}
                            onChange={(checked) => setSettings({ ...settings, emailNotifications: checked })}
                            gradient="from-blue-500 to-cyan-500"
                        />
                        
                        <ToggleOption
                            label="Marketing Emails"
                            description="Receive news and special offers"
                            checked={settings.marketingEmails}
                            onChange={(checked) => setSettings({ ...settings, marketingEmails: checked })}
                            gradient="from-blue-500 to-cyan-500"
                        />
                    </div>
                </div>
            </div>

            {/* Preferences */}
            <div className="relative group">
                <div className="absolute inset-0 rounded-2xl bg-gradient-to-r from-amber-500/10 to-orange-500/10 blur-xl opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
                <div data-tour="settings-preferences" className="relative p-6 rounded-2xl bg-[rgba(10,10,15,0.8)] backdrop-blur-xl border border-white/10 hover:border-amber-500/30 transition-all">
                    <div className="flex items-center gap-3 mb-6">
                        <div className="p-2 rounded-xl bg-amber-500/20 border border-amber-500/30">
                            <Palette className="w-5 h-5 text-amber-400" />
                        </div>
                        <h2 className="text-lg font-semibold text-white">Preferences</h2>
                    </div>
                    
                    <div className="space-y-5">
                        <div>
                            <label className="block text-white font-medium mb-2">Default Quality</label>
                            <div className="relative">
                                <select
                                    value={settings.defaultQuality}
                                    onChange={(e) => setSettings({ ...settings, defaultQuality: e.target.value })}
                                    className="w-full px-4 py-3 rounded-xl bg-[rgba(15,15,20,0.9)] border border-white/10 text-white focus:border-amber-500/50 focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition-all appearance-none cursor-pointer"
                                >
                                    <option value="draft">Draft (Fast)</option>
                                    <option value="standard">Standard</option>
                                    <option value="high">High Quality</option>
                                </select>
                                <ChevronRight className="absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500 rotate-90 pointer-events-none" />
                            </div>
                        </div>
                        
                        <ToggleOption
                            label="Auto-save Generations"
                            description="Automatically save all generated images"
                            checked={settings.autoSave}
                            onChange={(checked) => setSettings({ ...settings, autoSave: checked })}
                            gradient="from-amber-500 to-orange-500"
                        />
                    </div>
                </div>
            </div>

            {/* Privacy */}
            {isPaidUser && (
                <div className="relative group">
                    <div className="absolute inset-0 rounded-2xl bg-gradient-to-r from-indigo-500/10 to-violet-500/10 blur-xl opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
                    <div className="relative p-6 rounded-2xl bg-[rgba(10,10,15,0.8)] backdrop-blur-xl border border-white/10 hover:border-indigo-500/30 transition-all">
                        <div className="flex items-center gap-3 mb-6">
                            <div className="p-2 rounded-xl bg-indigo-500/20 border border-indigo-500/30">
                                <EyeOff className="w-5 h-5 text-indigo-400" />
                            </div>
                            <h2 className="text-lg font-semibold text-white">Privacy</h2>
                            <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">Paid Feature</span>
                        </div>

                        <ToggleOption
                            label="Private Generations"
                            description="New generations won't appear on the community feed. You can still share individual images manually."
                            checked={defaultPrivate}
                            onChange={handlePrivacyToggle}
                            gradient="from-indigo-500 to-violet-500"
                        />
                        {privacySaving && (
                            <div className="mt-2 flex items-center gap-2 text-xs text-neutral-500">
                                <Loader2 className="w-3 h-3 animate-spin" /> Saving...
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Connected apps (OAuth, e.g. InfiniBot) */}
            <ConnectedAppsSection />

            {/* Danger Zone */}
            {/* Local models — only renders on the desktop app / a dev server */}
            <LocalSetupCard />

            <div className="relative group">
                <div className="absolute inset-0 rounded-2xl bg-gradient-to-r from-red-500/10 to-orange-500/10 blur-xl opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
                <div className="relative p-6 rounded-2xl bg-[rgba(10,10,15,0.8)] backdrop-blur-xl border border-red-500/20 hover:border-red-500/40 transition-all">
                    <div className="flex items-center gap-3 mb-6">
                        <div className="p-2 rounded-xl bg-red-500/20 border border-red-500/30">
                            <Shield className="w-5 h-5 text-red-400" />
                        </div>
                        <h2 className="text-lg font-semibold text-white">Danger Zone</h2>
                    </div>
                    
                    <div className="space-y-4">
                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-white font-medium">Sign Out</p>
                                <p className="text-sm text-neutral-500">Log out of your account on this device</p>
                            </div>
                            <button
                                onClick={() => signOut({ redirectUrl: '/' })}
                                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 text-neutral-300 hover:bg-white/15 hover:text-white transition-all border border-white/10 font-medium"
                            >
                                <LogOut className="w-4 h-4" />
                                Log Out
                            </button>
                        </div>

                        <div className="h-px bg-white/5" />

                        <div className="flex items-center justify-between">
                            <div>
                                <p className="text-white font-medium">Delete Account</p>
                                <p className="text-sm text-neutral-500">Permanently delete your account and all data</p>
                            </div>
                            <button
                                onClick={() => setShowDeleteConfirm(true)}
                                className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-all border border-red-500/30 font-medium"
                            >
                                <Trash2 className="w-4 h-4" />
                                Delete Account
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {/* Delete Confirmation Modal */}
            {showDeleteConfirm && (
                <div className="fixed inset-0 bg-black/90 backdrop-blur-xl z-50 flex items-center justify-center p-4">
                    <div className="relative max-w-md w-full">
                        <div className="absolute inset-0 rounded-3xl bg-gradient-to-br from-red-500/30 to-orange-500/30 blur-2xl" />
                        <div className="relative rounded-3xl bg-[rgba(10,10,15,0.98)] backdrop-blur-2xl border border-red-500/30 p-6 text-center">
                            <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-red-500/20 border border-red-500/30 flex items-center justify-center">
                                <AlertTriangle className="w-8 h-8 text-red-400" />
                            </div>
                            <h3 className="text-xl font-bold text-white mb-2">Delete Account?</h3>
                            <p className="text-neutral-400 mb-6">This action cannot be undone. All your data will be permanently deleted.</p>
                            <div className="flex gap-3">
                                <button
                                    onClick={() => setShowDeleteConfirm(false)}
                                    className="flex-1 py-3 rounded-xl bg-white/10 text-white font-medium hover:bg-white/20 transition-all border border-white/10"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={async () => {
                                        setIsDeleting(true);
                                        try {
                                            const res = await fetch('/api/user', { method: 'DELETE' });
                                            if (!res.ok) throw new Error('Failed');
                                            // Clear local storage and redirect
                                            localStorage.clear();
                                            window.location.href = '/';
                                        } catch {
                                            setIsDeleting(false);
                                            alert('Failed to delete account. Please try again.');
                                        }
                                    }}
                                    disabled={isDeleting}
                                    className="flex-1 py-3 rounded-xl bg-red-500 text-white font-medium hover:bg-red-600 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                                >
                                    {isDeleting ? <><Loader2 className="w-4 h-4 animate-spin" /> Deleting...</> : 'Delete Forever'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

// Toggle Option Component
function ToggleOption({ 
    label, 
    description, 
    checked, 
    onChange, 
    gradient 
}: { 
    label: string; 
    description: string; 
    checked: boolean; 
    onChange: (checked: boolean) => void;
    gradient: string;
}) {
    return (
        <label className="flex items-center justify-between cursor-pointer group">
            <div>
                <p className="text-white font-medium group-hover:text-neutral-200 transition-colors">{label}</p>
                <p className="text-sm text-neutral-500">{description}</p>
            </div>
            <button
                type="button"
                role="switch"
                aria-checked={checked}
                onClick={() => onChange(!checked)}
                className={`relative w-12 h-7 rounded-full transition-all duration-300 ${
                    checked 
                        ? `bg-gradient-to-r ${gradient} shadow-lg shadow-purple-500/20` 
                        : 'bg-neutral-700'
                }`}
            >
                <div className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow-md transition-transform duration-300 ${
                    checked ? 'translate-x-5' : 'translate-x-0'
                }`} />
            </button>
        </label>
    );
}

export default SettingsPage;
