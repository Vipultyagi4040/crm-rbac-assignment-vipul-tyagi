-- Organisations (tenants), teams, the permission catalogue, permission templates and users.
--
-- Tenant isolation is enforced in two places:
--   1. Every query in the API is scoped by org_id taken from the server-side session.
--   2. Composite foreign keys (x_id, org_id) below make it impossible - even with a buggy
--      query - to point a user at another organisation's template or team.

CREATE TABLE organizations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  slug        text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,40}$'),
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Global catalogue of capabilities. Rows are synced from src/permissions/catalog.ts.
CREATE TABLE permissions (
  key         text PRIMARY KEY,
  label       text NOT NULL,
  description text NOT NULL,
  category    text NOT NULL,
  sort_order  int  NOT NULL DEFAULT 0
);

CREATE TABLE teams (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, org_id)
);
CREATE UNIQUE INDEX teams_org_name_uq ON teams (org_id, lower(name));

-- A reusable, organisation-defined bundle of permissions + a record visibility rule.
CREATE TABLE permission_templates (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id             uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name               text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  description        text NOT NULL DEFAULT '' CHECK (length(description) <= 240),
  lead_visibility    text NOT NULL DEFAULT 'assigned' CHECK (lead_visibility IN ('assigned', 'team', 'all')),
  include_unassigned boolean NOT NULL DEFAULT false,
  -- clock_timestamp() (not now()) so templates created in one transaction keep their order
  created_at         timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, org_id)
);
CREATE UNIQUE INDEX permission_templates_org_name_uq ON permission_templates (org_id, lower(name));

CREATE TABLE template_permissions (
  template_id    uuid NOT NULL REFERENCES permission_templates(id) ON DELETE CASCADE,
  permission_key text NOT NULL REFERENCES permissions(key) ON UPDATE CASCADE,
  PRIMARY KEY (template_id, permission_key)
);

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name          text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  email         text NOT NULL CHECK (position('@' IN email) > 1),
  password_hash text NOT NULL,
  -- The owner is the organisation's super admin: full access, cannot be given a template,
  -- and the flag itself is never writable through the API.
  is_owner      boolean NOT NULL DEFAULT false,
  template_id   uuid,
  team_id       uuid,
  is_active     boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, org_id),
  FOREIGN KEY (template_id, org_id) REFERENCES permission_templates (id, org_id),
  FOREIGN KEY (team_id, org_id)     REFERENCES teams (id, org_id),
  CHECK (NOT (is_owner AND template_id IS NOT NULL))
);
-- Same email may exist in two different organisations, but only once per organisation.
CREATE UNIQUE INDEX users_org_email_uq ON users (org_id, lower(email));
CREATE UNIQUE INDEX users_one_owner_per_org ON users (org_id) WHERE is_owner;
CREATE INDEX users_template_idx ON users (template_id);
