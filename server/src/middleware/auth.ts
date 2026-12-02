import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { AccessContext, can, loadAccessContext } from '../permissions/access';
import { PermissionKey, permissionLabel } from '../permissions/catalog';
import { audit } from '../utils/audit';
import { HttpError, forbidden } from '../utils/errors';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      ctx: AccessContext;
    }
  }
}

interface SessionToken {
  sub: string;
}

export function signSession(userId: string): string {
  // Token holds only userId; permissions are loaded from DB per request for immediate updates.
  return jwt.sign({ sub: userId } satisfies SessionToken, config.jwtSecret, {
    expiresIn: `${config.sessionTtlHours}h`,
  });
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token: string | undefined = req.cookies?.[config.cookieName];
  if (!token) throw new HttpError(401, 'Please log in', 'UNAUTHENTICATED');

  let payload: SessionToken;
  try {
    payload = jwt.verify(token, config.jwtSecret) as SessionToken;
  } catch {
    throw new HttpError(401, 'Your session has expired, please log in again', 'UNAUTHENTICATED');
  }

  const ctx = await loadAccessContext(payload.sub);
  if (!ctx) throw new HttpError(401, 'Your account is no longer active', 'UNAUTHENTICATED');

  req.ctx = ctx;
  next();
}

export async function deny(req: Request, reason: string, required: string): Promise<never> {
  await audit(req.ctx, 'access.denied', 'request', null, {
    method: req.method,
    path: req.originalUrl.split('?')[0],
    required,
  });
  throw forbidden(reason);
}

export function requirePermission(...permissions: PermissionKey[]) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const missing = permissions.find((p) => !can(req.ctx, p));
    if (missing) {
      await deny(req, `You don't have the "${permissionLabel(missing)}" permission`, missing);
    }
    next();
  };
}

export async function requireOwner(req: Request, _res: Response, next: NextFunction) {
  if (!req.ctx.isOwner) {
    await deny(req, 'Only the organisation owner can manage templates and team members', 'owner');
  }
  next();
}
