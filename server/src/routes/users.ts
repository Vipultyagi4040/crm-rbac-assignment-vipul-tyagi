import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db/pool';
import { requireOwner, requirePermission } from '../middleware/auth';
import { audit } from '../utils/audit';
import { badRequest, notFound } from '../utils/errors';
import { parseId } from '../utils/validation';

export const usersRouter = Router();

/** Minimal list (id + name) used to fill "Assign to" dropdowns and filters. */
usersRouter.get('/assignable', requirePermission('leads.view'), async (req, res) => {
  const { rows } = await query(
    `SELECT u.id, u.name, t.name AS team
       FROM users u LEFT JOIN teams t ON t.id = u.team_id
      WHERE u.org_id = $1 AND u.is_active
      ORDER BY u.name`,
    [req.ctx.orgId],
  );
  res.json(rows);
});

usersRouter.get('/', requireOwner, async (req, res) => {
  const { rows } = await query(
    `SELECT u.id, u.name, u.email, u.is_owner AS "isOwner", u.is_active AS "isActive", u.created_at AS "createdAt",
            CASE WHEN t.id IS NULL THEN NULL ELSE json_build_object('id', t.id, 'name', t.name) END AS template,
            CASE WHEN tm.id IS NULL THEN NULL ELSE json_build_object('id', tm.id, 'name', tm.name) END AS team,
            (SELECT count(*)::int FROM leads l WHERE l.assigned_to = u.id) AS "assignedLeads"
       FROM users u
       LEFT JOIN permission_templates t ON t.id = u.template_id
       LEFT JOIN teams tm ON tm.id = u.team_id
      WHERE u.org_id = $1
      ORDER BY u.is_owner DESC, u.name`,
    [req.ctx.orgId],
  );
  res.json(rows);
});

const createSchema = z
  .object({
    name: z.string().trim().min(1, 'Name is required').max(80),
    email: z.string().trim().toLowerCase().email('Enter a valid email'),
    password: z.string().min(8, 'Password must be at least 8 characters').max(100),
    templateId: z.string().uuid().nullable().optional(),
    teamId: z.string().uuid().nullable().optional(),
  })
  .strict();

usersRouter.post('/', requireOwner, async (req, res) => {
  const body = createSchema.parse(req.body);
  const passwordHash = await bcrypt.hash(body.password, 10);
  // template_id/team_id have composite FKs with org_id, so ids from another
  // organisation fail at the database level (mapped to a 400).
  const { rows: [user] } = await query<{ id: string }>(
    `INSERT INTO users (org_id, name, email, password_hash, template_id, team_id)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [req.ctx.orgId, body.name, body.email, passwordHash, body.templateId ?? null, body.teamId ?? null],
  );
  await audit(req.ctx, 'user.created', 'user', user.id, { member: body.name, email: body.email });
  res.status(201).json({ id: user.id });
});

const updateSchema = z
  .object({
    templateId: z.string().uuid().nullable().optional(),
    teamId: z.string().uuid().nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

usersRouter.patch('/:id', requireOwner, async (req, res) => {
  const id = parseId(req.params.id, 'User');
  const body = updateSchema.parse(req.body);

  await withTransaction(async (client) => {
    const { rows: [target] } = await client.query(
      `SELECT u.id, u.name, u.is_owner, u.is_active, t.name AS template_name, tm.name AS team_name
         FROM users u
         LEFT JOIN permission_templates t ON t.id = u.template_id
         LEFT JOIN teams tm ON tm.id = u.team_id
        WHERE u.id = $1 AND u.org_id = $2
        FOR UPDATE OF u`,
      [id, req.ctx.orgId],
    );
    if (!target) throw notFound('User');
    if (target.is_owner) {
      throw badRequest("The owner always has full access - their template, team or status can't be changed");
    }

    const details: Record<string, unknown> = { member: target.name };
    const sets: string[] = [];
    const params: unknown[] = [id, req.ctx.orgId];

    if (body.templateId !== undefined) {
      let newName: string | null = null;
      if (body.templateId) {
        const { rows } = await client.query('SELECT name FROM permission_templates WHERE id = $1 AND org_id = $2',
          [body.templateId, req.ctx.orgId]);
        if (!rows[0]) throw badRequest('Template not found in your organisation');
        newName = rows[0].name;
      }
      params.push(body.templateId);
      sets.push(`template_id = $${params.length}`);
      details.template = { from: target.template_name ?? 'No access', to: newName ?? 'No access' };
    }
    if (body.teamId !== undefined) {
      let newName: string | null = null;
      if (body.teamId) {
        const { rows } = await client.query('SELECT name FROM teams WHERE id = $1 AND org_id = $2',
          [body.teamId, req.ctx.orgId]);
        if (!rows[0]) throw badRequest('Team not found in your organisation');
        newName = rows[0].name;
      }
      params.push(body.teamId);
      sets.push(`team_id = $${params.length}`);
      details.team = { from: target.team_name ?? 'No team', to: newName ?? 'No team' };
    }
    if (body.isActive !== undefined) {
      params.push(body.isActive);
      sets.push(`is_active = $${params.length}`);
      details.active = body.isActive;
    }
    if (!sets.length) throw badRequest('Nothing to update');

    await client.query(`UPDATE users SET ${sets.join(', ')} WHERE id = $1 AND org_id = $2`, params);
    await audit(req.ctx, 'user.updated', 'user', id, details, client);
  });

  res.json({ ok: true });
});
