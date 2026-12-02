import type { PoolClient } from 'pg';
import { pool } from '../db/pool';
import type { AccessContext } from '../permissions/access';

type Executor = Pick<PoolClient, 'query'>;

export async function audit(
  ctx: AccessContext,
  action: string,
  entityType: string,
  entityId: string | null,
  details: Record<string, unknown> = {},
  db: Executor = pool,
): Promise<void> {
  await db.query(
    `INSERT INTO audit_logs (org_id, actor_id, action, entity_type, entity_id, details)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [ctx.orgId, ctx.userId, action, entityType, entityId, JSON.stringify(details)],
  );
}
