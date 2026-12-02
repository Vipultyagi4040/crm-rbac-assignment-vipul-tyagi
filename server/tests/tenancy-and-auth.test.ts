import { describe, expect, it } from 'vitest';
import { DEMO_PASSWORD } from '../src/db/seed';
import { app, countLeads, leadIdsAssignedTo, loginAs, pool, request, seed, useTestDatabase } from './helpers';

useTestDatabase();

describe('authentication', () => {
  it('rejects API calls without a session', async () => {
    await request(app).get('/api/leads').expect(401);
    await request(app).get('/api/templates').expect(401);
  });

  it('logs in only within the right workspace', async () => {
    await request(app).post('/api/auth/login')
      .send({ workspace: 'globex', email: 'kavya@acme.test', password: DEMO_PASSWORD })
      .expect(401);
    await request(app).post('/api/auth/login')
      .send({ workspace: 'acme', email: 'kavya@acme.test', password: 'wrong-password' })
      .expect(401);
  });

  it('returns the effective access of the logged in user', async () => {
    const rohan = await loginAs('acme', 'rohan@acme.test');
    const { body } = await rohan.get('/api/auth/me').expect(200);
    expect(body.organization.slug).toBe('acme');
    expect(body.template.name).toBe('Junior Caller');
    expect(body.leadVisibility).toBe('assigned');
    expect(body.permissions).toContain('leads.view');
    expect(body.permissions).not.toContain('leads.delete');
  });

  it('kills an existing session as soon as the member is deactivated', async () => {
    const rohan = await loginAs('acme', 'rohan@acme.test');
    const owner = await loginAs('acme', 'kavya@acme.test');
    await rohan.get('/api/leads').expect(200);

    await owner.patch(`/api/users/${seed.orgs.acme.users.junior}`).send({ isActive: false }).expect(200);
    await rohan.get('/api/leads').expect(401);
  });

  it('a forged token is rejected', async () => {
    await request(app).get('/api/auth/me').set('Cookie', 'crm_session=not.a.jwt').expect(401);
  });
});

describe('tenant isolation', () => {
  it('never lists leads from another organisation', async () => {
    const isha = await loginAs('globex', 'isha@globex.test'); // Globex "all" visibility
    const { body } = await isha.get('/api/leads?pageSize=100').expect(200);
    expect(body.total).toBe(await countLeads(seed.orgs.globex.id));

    const acmeLeadIds = new Set(await leadIdsAssignedTo(seed.orgs.acme.users.manager));
    expect(body.items.some((l: { id: string }) => acmeLeadIds.has(l.id))).toBe(false);
  });

  it('returns 404 for another organisation\'s lead on every endpoint', async () => {
    const [acmeLead] = await leadIdsAssignedTo(seed.orgs.acme.users.manager);
    const isha = await loginAs('globex', 'isha@globex.test');

    await isha.get(`/api/leads/${acmeLead}`).expect(404);
    await isha.patch(`/api/leads/${acmeLead}`).send({ name: 'Hijacked' }).expect(404);
    await isha.post(`/api/leads/${acmeLead}/assign`).send({ assignedTo: seed.orgs.globex.users.exec }).expect(404);
    await isha.delete(`/api/leads/${acmeLead}`).expect(404);

    const { rows } = await pool.query('SELECT name FROM leads WHERE id = $1', [acmeLead]);
    expect(rows[0].name).not.toBe('Hijacked');
  });

  it('cannot assign a lead to a user from another organisation', async () => {
    const arjun = await loginAs('acme', 'arjun@acme.test');
    const [lead] = await leadIdsAssignedTo(seed.orgs.acme.users.manager);
    await arjun.post(`/api/leads/${lead}/assign`).send({ assignedTo: seed.orgs.globex.users.exec }).expect(400);
  });

  it('owners cannot see or use another organisation\'s templates', async () => {
    const meera = await loginAs('globex', 'meera@globex.test');
    const acmeManagerTemplate = seed.orgs.acme.templates.Manager;

    const { body } = await meera.get('/api/templates').expect(200);
    expect(body.map((t: { name: string }) => t.name)).toEqual(['Sales Executive', 'Sales Head']);

    await meera.put(`/api/templates/${acmeManagerTemplate}`)
      .send({ name: 'x', permissions: [], leadVisibility: 'all' }).expect(404);
    await meera.patch(`/api/users/${seed.orgs.globex.users.exec}`)
      .send({ templateId: acmeManagerTemplate }).expect(400);
    await meera.patch(`/api/users/${seed.orgs.acme.users.junior}`)
      .send({ templateId: seed.orgs.globex.templates['Sales Head'] }).expect(404);
  });

  it('the database itself refuses cross-organisation references', async () => {
    await expect(pool.query('UPDATE users SET template_id = $1 WHERE id = $2',
      [seed.orgs.acme.templates.Manager, seed.orgs.globex.users.exec])).rejects.toThrow(/foreign key/);
    await expect(pool.query('UPDATE leads SET assigned_to = $1 WHERE org_id = $2',
      [seed.orgs.globex.users.exec, seed.orgs.acme.id])).rejects.toThrow(/foreign key/);
  });
});
