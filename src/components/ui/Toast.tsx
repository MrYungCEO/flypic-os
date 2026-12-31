import { useState, useEffect } from 'react';
import { X, CheckCircle, AlertCircle, Info } from 'lucide-react';

export interface ToastProps {
    id: string;
    type: 'success' | 'error' | 'info';
    message: string;
    duration?: number;
}

export function Toast({ id, type, message, duration = 3000, onClose }: ToastProps & { onClose: (id: string) => void }) {
    useEffect(() => {
        if (duration > 0) {
            const timer = setTimeout(() => {
                onClose(id);
            }, duration);
            return () => clearTimeout(timer);
        }
    }, [id, duration, onClose]);

    const icons = {
        success: <CheckCircle className="w-5 h-5 text-green-400" />,
        error: <AlertCircle className="w-5 h-5 text-red-400" />,
        info: <Info className="w-5 h-5 text-blue-400" />
    };

    const bgColors = {
        success: 'bg-green-500/10 border-green-500/20',
        error: 'bg-red-500/10 border-red-500/20',
        info: 'bg-blue-500/10 border-blue-500/20'
    };

    return (
        <div className={`flex items-center gap-3 px-4 py-3 rounded-xl border backdrop-blur-md shadow-lg transition-all animate-in slide-in-from-top-2 fade-in ${bgColors[type]}`}>
            {icons[type]}
            <p className="text-sm font-medium text-white">{message}</p>
            <button onClick={() => onClose(id)} className="ml-2 hover:bg-white/10 p-1 rounded-lg transition-colors">
                <X className="w-4 h-4 text-neutral-400" />
            </button>
        </div>
    );
}

export function ToastContainer() {
    // This is a placeholder for a global toast context provider if we were to build one.
    // For now, we'll manage toast state locally in components or via a simple event bus if needed.
    return null;
}
