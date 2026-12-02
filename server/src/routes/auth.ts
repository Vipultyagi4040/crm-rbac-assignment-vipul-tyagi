import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { config } from '../config';
import { query } from '../db/pool';
import { requireAuth, signSession } from '../middleware/auth';
import { serializeAccess } from '../permissions/access';
import { HttpError } from '../utils/errors';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.isTest ? 1000 : 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Try again in a few minutes.' },
});

const loginSchema = z.object({
  workspace: z.string().trim().toLowerCase().min(1, 'Workspace is required'),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});

// Compared against when the user doesn't exist so response time doesn't reveal valid emails.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

authRouter.post('/login', loginLimiter, async (req, res) => {
  const { workspace, email, password } = loginSchema.parse(req.body);

  const { rows } = await query<{ id: string; password_hash: string; is_active: boolean }>(
    `SELECT u.id, u.password_hash, u.is_active
       FROM users u JOIN organizations o ON o.id = u.org_id
      WHERE o.slug = $1 AND lower(u.email) = $2`,
    [workspace, email],
  );
  const user = rows[0];
  const passwordOk = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);

  if (!user || !passwordOk) {
    throw new HttpError(401, 'Invalid workspace, email or password', 'INVALID_CREDENTIALS');
  }
  if (!user.is_active) {
    throw new HttpError(403, 'This account has been deactivated by your organisation owner', 'INACTIVE');
  }

  res.cookie(config.cookieName, signSession(user.id), {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    maxAge: config.sessionTtlHours * 60 * 60 * 1000,
    path: '/',
  });
  res.json({ ok: true });
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie(config.cookieName, { path: '/' });
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json(serializeAccess(req.ctx));
});
