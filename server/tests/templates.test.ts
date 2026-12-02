import { describe, expect, it } from 'vitest';
import { leadIdsAssignedTo, loginAs, seed, useTestDatabase } from './helpers';

useTestDatabase();

const juniorPayload = (overrides: Record<string, unknown> = {}) => ({
  name: 'Junior Caller',
  description: 'New callers',
  permissions: ['leads.view', 'leads.edit', 'fields.phone.view', 'fields.email.view'],
  leadVisibility: 'assigned',
  includeUnassigned: false,
  ...overrides,
});

describe('permission templates', () => {
  it('owner can create, edit, duplicate and delete templates', async () => {
    const owner = await loginAs('acme', 'kavya@acme.test');

    const { body: created } = await owner.post('/api/templates').send({
      name: 'Field Agent', permissions: ['leads.view', 'leads.edit'], leadVisibility: 'assigned',
    }).expect(201);
    expect(created.permissions).toEqual(['leads.view', 'leads.edit']);

    const { body: updated } = await owner.put(`/api/templates/${created.id}`).send({
      name: 'Field Agent', permissions: ['leads.view'], leadVisibility: 'team',
    }).expect(200);
    expect(updated.leadVisibility).toBe('team');

    const { body: copy } = await owner.post(`/api/templates/${created.id}/duplicate`).expect(201);
    expect(copy.name).toBe('Field Agent (copy)');

    await owner.delete(`/api/templates/${created.id}`).expect(204);
  });

  it('rejects unknown permissions and missing prerequisites', async () => {
    const owner = await loginAs('acme', 'kavya@acme.test');
    await owner.post('/api/templates')
      .send({ name: 'Bad', permissions: ['leads.superpower'], leadVisibility: 'all' }).expect(400);
    const res = await owner.post('/api/templates')
      .send({ name: 'Bad', permissions: ['leads.delete'], leadVisibility: 'all' }).expect(400);
    expect(res.body.error).toContain('requires "View leads"');
  });

  it('template names are unique per organisation (case-insensitive)', async () => {
    const owner = await loginAs('acme', 'kavya@acme.test');
    await owner.post('/api/templates').send({ name: 'manager', permissions: [], leadVisibility: 'all' }).expect(409);
    // ...but another organisation may use the same name
    const meera = await loginAs('globex', 'meera@globex.test');
    await meera.post('/api/templates').send({ name: 'Manager', permissions: [], leadVisibility: 'all' }).expect(201);
  });

  it('a template that is in use cannot be deleted', async () => {
    const owner = await loginAs('acme', 'kavya@acme.test');
    await owner.delete(`/api/templates/${seed.orgs.acme.templates['Junior Caller']}`).expect(409);
  });

  it('changes apply to logged-in users on their next request', async () => {
    const owner = await loginAs('acme', 'kavya@acme.test');
    const rohan = await loginAs('acme', 'rohan@acme.test');
    const [ownLead] = await leadIdsAssignedTo(seed.orgs.acme.users.junior);
    const junior = seed.orgs.acme.templates['Junior Caller'];

    await rohan.delete(`/api/leads/${ownLead}`).expect(403);
    const before = await rohan.get('/api/leads?pageSize=1').expect(200);

    await owner.put(`/api/templates/${junior}`).send(juniorPayload({
      permissions: ['leads.view', 'leads.edit', 'leads.delete', 'fields.phone.view', 'fields.email.view'],
      leadVisibility: 'all',
    })).expect(200);

    // same session, no re-login
    const after = await rohan.get('/api/leads?pageSize=1').expect(200);
    expect(after.body.total).toBeGreaterThan(before.body.total);
    await rohan.delete(`/api/leads/${ownLead}`).expect(204);

    // and the change affects every member on the template (Sneha too)
    const sneha = await loginAs('acme', 'sneha@acme.test');
    const me = await sneha.get('/api/auth/me').expect(200);
    expect(me.body.permissions).toContain('leads.delete');
  });

  it('switching a member to another template changes their access immediately', async () => {
    const owner = await loginAs('acme', 'kavya@acme.test');
    const neha = await loginAs('acme', 'neha@acme.test');
    await neha.get('/api/leads').expect(403);

    await owner.patch(`/api/users/${seed.orgs.acme.users.newbie}`)
      .send({ templateId: seed.orgs.acme.templates.Auditor }).expect(200);
    await neha.get('/api/leads').expect(200);
  });
});

describe('privilege escalation', () => {
  it('non-owners cannot touch templates, even with full lead permissions', async () => {
    const arjun = await loginAs('acme', 'arjun@acme.test'); // Manager
    const managerTemplate = seed.orgs.acme.templates.Manager;

    await arjun.get('/api/templates').expect(403);
    await arjun.post('/api/templates').send(juniorPayload({ name: 'God mode' })).expect(403);
    await arjun.put(`/api/templates/${managerTemplate}`).send(juniorPayload({ name: 'Manager' })).expect(403);
    await arjun.delete(`/api/templates/${managerTemplate}`).expect(403);
  });

  it('users cannot change their own (or anyone\'s) template or team', async () => {
    const rohan = await loginAs('acme', 'rohan@acme.test');
    const { users, templates } = seed.orgs.acme;
    await rohan.patch(`/api/users/${users.junior}`).send({ templateId: templates.Manager }).expect(403);
    await rohan.patch(`/api/users/${users.junior2}`).send({ isActive: false }).expect(403);
    await rohan.post('/api/users').send({ name: 'Me 2', email: 'me2@acme.test', password: 'password123' }).expect(403);
  });

  it('owner flag cannot be set or removed through the API', async () => {
    const owner = await loginAs('acme', 'kavya@acme.test');
    const { users, templates } = seed.orgs.acme;
    await owner.patch(`/api/users/${users.junior}`).send({ isOwner: true }).expect(400);
    await owner.patch(`/api/users/${users.owner}`).send({ templateId: templates['Junior Caller'] }).expect(400);
    await owner.patch(`/api/users/${users.owner}`).send({ isActive: false }).expect(400);
  });
});
