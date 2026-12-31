'use client';

import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  X, DollarSign, Loader2, CheckCircle, AlertCircle,
  CreditCard, Wallet, Coins
} from 'lucide-react';
import { useReferral } from '@/hooks/useReferral';

interface PayoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  availableBalance: number;
  minPayout: number;
  onSuccess: () => void;
}

// Cash payouts only — the store-credit payout method is retired.
type PayoutMethod = 'paypal' | 'wise' | 'crypto';

export function PayoutModal({
  isOpen,
  onClose,
  availableBalance,
  minPayout,
  onSuccess,
}: PayoutModalProps) {
  const { requestPayout } = useReferral();
  
  const [method, setMethod] = useState<PayoutMethod>('paypal');
  const [paypalEmail, setPaypalEmail] = useState('');
  const [wiseEmail, setWiseEmail] = useState('');
  const [cryptoAddress, setCryptoAddress] = useState('');
  const [cryptoNetwork, setCryptoNetwork] = useState<'solana' | 'ethereum' | 'base'>('solana');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const canPayout = availableBalance >= minPayout;
  
  const handleSubmit = async () => {
    setError(null);
    setIsSubmitting(true);

    try {
      let details: {
        paypalEmail?: string;
        wiseEmail?: string;
        cryptoAddress?: string;
        cryptoNetwork?: string;
      } = {};

      if (method === 'paypal') {
        if (!paypalEmail || !paypalEmail.includes('@')) {
          throw new Error('Please enter a valid PayPal email');
        }
        details.paypalEmail = paypalEmail;
      } else if (method === 'wise') {
        if (!wiseEmail || !wiseEmail.includes('@')) {
          throw new Error('Please enter a valid Wise email');
        }
        details.wiseEmail = wiseEmail;
      } else if (method === 'crypto') {
        if (!cryptoAddress || cryptoAddress.length < 20) {
          throw new Error('Please enter a valid wallet address');
        }
        details.cryptoAddress = cryptoAddress;
        details.cryptoNetwork = cryptoNetwork;
      }

      const result = await requestPayout(method, details);

      if (!result.success) {
        throw new Error(result.error || 'Payout request failed');
      }

      setSuccess(true);
      setTimeout(() => {
        onSuccess();
      }, 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payout failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  if (success) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        onClick={onClose}
      >
        <motion.div
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="bg-neutral-900 border border-white/10 rounded-2xl p-8 max-w-md w-full text-center"
          onClick={e => e.stopPropagation()}
        >
          <div className="w-16 h-16 mx-auto mb-4 bg-green-500/20 rounded-full flex items-center justify-center">
            <CheckCircle className="w-8 h-8 text-green-400" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">Payout Requested!</h2>
          <p className="text-neutral-400 text-sm">
            Your payout will be processed within 3-5 business days.
          </p>
        </motion.div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="bg-neutral-900 border border-white/10 rounded-2xl w-full max-w-md overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-white/5">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-green-500/20 rounded-lg">
              <DollarSign className="w-5 h-5 text-green-400" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">Withdraw Funds</h2>
              <p className="text-sm text-neutral-400">
                Available: ${availableBalance.toFixed(2)}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-white/5 rounded-lg transition-colors"
          >
            <X className="w-5 h-5 text-neutral-400" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {!canPayout && (
            <div className="flex items-start gap-3 p-4 bg-amber-500/10 border border-amber-500/20 rounded-xl">
              <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm text-amber-200">Minimum payout is ${minPayout}</p>
                <p className="text-xs text-amber-200/60 mt-1">
                  You need ${(minPayout - availableBalance).toFixed(2)} more to withdraw
                </p>
              </div>
            </div>
          )}

          {/* Method Selection */}
          <div>
            <label className="block text-sm text-neutral-400 mb-3">Payment Method</label>
            <div className="grid grid-cols-3 gap-3">
              <MethodButton
                icon={<CreditCard className="w-5 h-5" />}
                label="PayPal"
                sublabel="1-3 days"
                selected={method === 'paypal'}
                onClick={() => setMethod('paypal')}
              />
              <MethodButton
                icon={<Wallet className="w-5 h-5" />}
                label="Wise"
                sublabel="2-5 days"
                selected={method === 'wise'}
                onClick={() => setMethod('wise')}
              />
              <MethodButton
                icon={<Coins className="w-5 h-5" />}
                label="Crypto"
                sublabel="Same day"
                selected={method === 'crypto'}
                onClick={() => setMethod('crypto')}
              />
            </div>
          </div>

          {/* Method-specific fields */}
          {method === 'paypal' && (
            <div>
              <label className="block text-sm text-neutral-400 mb-2">PayPal Email</label>
              <input
                type="email"
                value={paypalEmail}
                onChange={e => setPaypalEmail(e.target.value)}
                placeholder="your@email.com"
                className="w-full px-4 py-3 bg-black/40 border border-white/10 rounded-xl text-white placeholder:text-neutral-500 focus:outline-none focus:border-white/20"
              />
            </div>
          )}

          {method === 'wise' && (
            <div>
              <label className="block text-sm text-neutral-400 mb-2">Wise Email</label>
              <input
                type="email"
                value={wiseEmail}
                onChange={e => setWiseEmail(e.target.value)}
                placeholder="your@email.com"
                className="w-full px-4 py-3 bg-black/40 border border-white/10 rounded-xl text-white placeholder:text-neutral-500 focus:outline-none focus:border-white/20"
              />
            </div>
          )}

          {method === 'crypto' && (
            <>
              <div>
                <label className="block text-sm text-neutral-400 mb-2">Network</label>
                <div className="flex gap-2">
                  {(['solana', 'ethereum', 'base'] as const).map(net => (
                    <button
                      key={net}
                      onClick={() => setCryptoNetwork(net)}
                      className={`flex-1 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                        cryptoNetwork === net
                          ? 'bg-purple-600 text-white'
                          : 'bg-white/5 text-neutral-400 hover:bg-white/10'
                      }`}
                    >
                      {net.charAt(0).toUpperCase() + net.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-sm text-neutral-400 mb-2">Wallet Address (USDC)</label>
                <input
                  type="text"
                  value={cryptoAddress}
                  onChange={e => setCryptoAddress(e.target.value)}
                  placeholder="Your wallet address"
                  className="w-full px-4 py-3 bg-black/40 border border-white/10 rounded-xl text-white placeholder:text-neutral-500 focus:outline-none focus:border-white/20 font-mono text-sm"
                />
              </div>
            </>
          )}

          {/* Error */}
          {error && (
            <div className="flex items-center gap-2 p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400 text-sm">
              <AlertCircle className="w-4 h-4" />
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-6 border-t border-white/5 flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-3 border border-white/10 hover:bg-white/5 rounded-xl text-neutral-400 font-medium transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={!canPayout || isSubmitting}
            className="flex-1 py-3 bg-green-600 hover:bg-green-500 disabled:bg-neutral-700 disabled:cursor-not-allowed rounded-xl text-white font-medium transition-colors flex items-center justify-center gap-2"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Processing...
              </>
            ) : (
              <>
                Withdraw ${availableBalance.toFixed(2)}
              </>
            )}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

function MethodButton({
  icon,
  label,
  sublabel,
  selected,
  onClick,
  highlight,
}: {
  icon: React.ReactNode;
  label: string;
  sublabel: string;
  selected: boolean;
  onClick: () => void;
  highlight?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`p-4 rounded-xl border-2 transition-all text-left ${
        selected
          ? highlight
            ? 'border-purple-500 bg-purple-500/10'
            : 'border-green-500 bg-green-500/10'
          : 'border-white/10 hover:border-white/20 bg-white/5'
      }`}
    >
      <div className={`mb-2 ${selected ? (highlight ? 'text-purple-400' : 'text-green-400') : 'text-neutral-400'}`}>
        {icon}
      </div>
      <p className="text-sm font-medium text-white">{label}</p>
      <p className={`text-xs ${highlight && selected ? 'text-purple-400' : 'text-neutral-500'}`}>{sublabel}</p>
    </button>
  );
}

export default PayoutModal;
