import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { ReferralService } from '@/lib/referral/service';
import { rateLimit } from '@/lib/rate-limit';

/**
 * GET /api/referral/payout - Get pending balance and payout history
 */
export async function GET() {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const stats = await ReferralService.getStats(userId);
    const payouts = await ReferralService.getPayoutHistory(userId);
    const config = await ReferralService.getConfig();

    return NextResponse.json({
      pendingBalance: stats.pendingCommission,      // Still maturing (< 7 days)
      availableBalance: stats.availableBalance,     // Ready for payout
      totalEarned: stats.totalEarnings,
      totalPaid: stats.paidOut,
      minPayoutThreshold: config.minPayoutUsd,
      canRequestPayout: stats.availableBalance >= config.minPayoutUsd,
      payoutHistory: payouts.map(p => ({
        id: p.id,
        amount: p.amountUsd,
        method: p.method,
        status: p.status,
        createdAt: p.createdAt,
        processedAt: p.processedAt,
        transactionId: p.transactionId,
      })),
    });
  } catch (error) {
    console.error('Get payout info error:', error);
    return NextResponse.json({ error: 'Failed to get payout info' }, { status: 500 });
  }
}

/**
 * POST /api/referral/payout - Request a payout
 * Body: {
 *   method: 'paypal' | 'wise' | 'crypto',
 *   paypalEmail?: string,
 *   wiseEmail?: string,
 *   cryptoAddress?: string,
 *   cryptoNetwork?: string
 * }
 */
export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Rate limit: 3 payout requests per hour per user
    const rl = rateLimit(`payout:${userId}`, 3, 60 * 60_000);
    if (!rl.success) {
      return NextResponse.json({ error: 'Too many payout requests. Try again later.' }, { status: 429 });
    }

    const body = await req.json();
    const { method, paypalEmail, wiseEmail, cryptoAddress, cryptoNetwork } = body;

    // Validate method
    const validMethods = ['paypal', 'wise', 'crypto', 'credits'];
    if (!method || !validMethods.includes(method)) {
      return NextResponse.json({
        error: 'Invalid payment method. Choose: paypal, wise, crypto, or credits',
      }, { status: 400 });
    }

    const result = await ReferralService.requestPayout(userId, method, {
      paypalEmail,
      wiseEmail,
      cryptoAddress,
      cryptoNetwork,
    });

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      payout: {
        id: result.payout?.id,
        amount: result.payout?.amountUsd,
        method: result.payout?.method,
        status: result.payout?.status,
        createdAt: result.payout?.createdAt,
      },
      message: 'Payout request submitted successfully. Processing typically takes 3-5 business days.',
    });
  } catch (error) {
    console.error('Request payout error:', error);
    return NextResponse.json({ error: 'Failed to request payout' }, { status: 500 });
  }
}
