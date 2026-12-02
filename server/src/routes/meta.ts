import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool';
import { requireOwner } from '../middleware/auth';
import { LEAD_VISIBILITY, PERMISSIONS } from '../permissions/catalog';
import { LEAD_STATUSES } from './leads';

export const metaRouter = Router();

/** The building blocks the template editor renders - the UI has no hardcoded permission list. */
metaRouter.get('/catalog', (_req, res) => {
  res.json({
    permissions: PERMISSIONS.map(({ key, label, description, category, requires }) => ({
      key, label, description, category, requires,
    })),
    leadVisibility: LEAD_VISIBILITY,
    leadStatuses: LEAD_STATUSES,
  });
});

metaRouter.get('/audit', requireOwner, async (req, res) => {
  const { limit } = z.object({ limit: z.coerce.number().int().min(1).max(500).default(100) }).parse(req.query);
  const { rows } = await query(
    `SELECT a.id, a.action, a.entity_type AS "entityType", a.entity_id AS "entityId", a.details,
            a.created_at AS "createdAt", u.name AS "actorName"
       FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_id
      WHERE a.org_id = $1
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT $2`,
    [req.ctx.orgId, limit],
  );
  res.json(rows);
});
