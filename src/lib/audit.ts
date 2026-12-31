import { prisma } from './db';

/**
 * Log any platform activity to the AdminAuditLog table.
 * Used for admin actions, user events, system events, etc.
 */
export async function logAdminAction(params: {
    adminId: string;
    adminEmail: string;
    action: string;
    entityType: string;
    entityId?: string;
    oldValue?: any;
    newValue?: any;
    metadata?: any;
}) {
    try {
        await prisma.adminAuditLog.create({
            data: {
                adminId: params.adminId,
                adminEmail: params.adminEmail,
                action: params.action,
                entityType: params.entityType,
                entityId: params.entityId,
                oldValue: params.oldValue ?? undefined,
                newValue: params.newValue ?? undefined,
                metadata: params.metadata ?? undefined,
            },
        });
    } catch (err) {
        console.error('[audit] Failed to log action:', err);
    }
}

/**
 * Log a platform event (user signup, generation, payment, etc.)
 * Uses "system" as the admin identity for automated events.
 */
export async function logPlatformEvent(params: {
    action: string;
    entityType: string;
    entityId?: string;
    userId?: string;
    userEmail?: string;
    newValue?: any;
    metadata?: any;
}) {
    try {
        await prisma.adminAuditLog.create({
            data: {
                adminId: params.userId || 'system',
                adminEmail: params.userEmail || 'system',
                action: params.action,
                entityType: params.entityType,
                entityId: params.entityId,
                newValue: params.newValue ?? undefined,
                metadata: params.metadata ?? undefined,
            },
        });
    } catch (err) {
        console.error('[audit] Failed to log platform event:', err);
    }
}
