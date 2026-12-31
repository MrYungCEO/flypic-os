'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';

interface CheckoutButtonProps {
    priceId: string; // 'pro' or 'creator' (kept as priceId for backward compat)
    children: React.ReactNode;
    className?: string;
}

export function CheckoutButton({ priceId, children, className }: CheckoutButtonProps) {
    const [loading, setLoading] = useState(false);

    const handleCheckout = async () => {
        setLoading(true);
        try {
            // Use unified payment checkout (Whop by default)
            const response = await fetch('/api/payments/checkout', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ planId: priceId }),
            });

            const data = await response.json();

            if (data.url) {
                window.location.href = data.url;
            } else {
                console.error('Checkout failed:', data.error);
                alert('Checkout failed. Please try again.');
            }
        } catch (error) {
            console.error('Checkout error:', error);
            alert('An error occurred. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <button
            onClick={handleCheckout}
            disabled={loading}
            className={className}
        >
            {loading ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : children}
        </button>
    );
}
