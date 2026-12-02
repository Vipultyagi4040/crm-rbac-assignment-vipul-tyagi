import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool';
import { requireOwner } from '../middleware/auth';
import { audit } from '../utils/audit';

export const teamsRouter = Router();
teamsRouter.use(requireOwner);

teamsRouter.get('/', async (req, res) => {
  const { rows } = await query(
    `SELECT t.id, t.name, (SELECT count(*)::int FROM users u WHERE u.team_id = t.id) AS "memberCount"
       FROM teams t WHERE t.org_id = $1 ORDER BY t.name`,
    [req.ctx.orgId],
  );
  res.json(rows);
});

teamsRouter.post('/', async (req, res) => {
  const { name } = z.object({ name: z.string().trim().min(1, 'Team name is required').max(60) }).strict().parse(req.body);
  const { rows: [team] } = await query<{ id: string; name: string }>(
    'INSERT INTO teams (org_id, name) VALUES ($1, $2) RETURNING id, name',
    [req.ctx.orgId, name],
  );
  await audit(req.ctx, 'team.created', 'team', team.id, { team: name });
  res.status(201).json({ ...team, memberCount: 0 });
});
