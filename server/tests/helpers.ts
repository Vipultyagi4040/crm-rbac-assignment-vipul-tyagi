import request from 'supertest';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { createApp } from '../src/app';
import { pool } from '../src/db/pool';
import { dropAll, runMigrations } from '../src/db/migrate';
import { DEMO_PASSWORD, SeedResult, seedDatabase } from '../src/db/seed';

export const app = createApp();
export let seed: SeedResult;

/** Fresh schema per test file, fresh demo data before every test. */
export function useTestDatabase() {
  beforeAll(async () => {
    await dropAll(pool);
    await runMigrations(pool, () => {});
  });
  beforeEach(async () => {
    seed = await seedDatabase(pool);
  });
  afterAll(async () => {
    await pool.end();
  });
}

export async function loginAs(workspace: string, email: string) {
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ workspace, email, password: DEMO_PASSWORD }).expect(200);
  return agent;
}

export async function leadIdsAssignedTo(userId: string): Promise<string[]> {
  const { rows } = await pool.query<{ id: string }>('SELECT id FROM leads WHERE assigned_to = $1', [userId]);
  return rows.map((r) => r.id);
}

export async function unassignedLeadIds(orgId: string): Promise<string[]> {
  const { rows } = await pool.query<{ id: string }>(
    'SELECT id FROM leads WHERE org_id = $1 AND assigned_to IS NULL', [orgId]);
  return rows.map((r) => r.id);
}

export async function countLeads(orgId: string): Promise<number> {
  const { rows } = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM leads WHERE org_id = $1', [orgId]);
  return rows[0].n;
}

export { pool, request };
