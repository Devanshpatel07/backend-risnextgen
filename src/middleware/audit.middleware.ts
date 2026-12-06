import { Request } from 'express';
import { AuditLogModel } from '../models/AuditLog.model.js';

export async function recordAuditLog(params: {
  req?: Request;
  actorId?: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  details?: Record<string, unknown>;
  status?: 'success' | 'failure';
}): Promise<void> {
  try {
    await AuditLogModel.create({
      actor: params.actorId || params.req?.user?.id,
      actorEmail: params.actorEmail,
      actorRole: params.actorRole,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId,
      details: params.details,
      ipAddress: params.req?.ip || params.req?.socket?.remoteAddress,
      userAgent: params.req?.headers['user-agent'],
      status: params.status || 'success'
    });
  } catch (err) {
    console.warn('[AUDIT LOG WARN]', (err as Error).message);
  }
}
