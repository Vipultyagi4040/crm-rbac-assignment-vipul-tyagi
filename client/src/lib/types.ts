export type LeadVisibility = 'assigned' | 'team' | 'all';
export type MaskableField = 'phone' | 'email';

export interface Me {
  user: { id: string; name: string; email: string };
  organization: { id: string; name: string; slug: string };
  isOwner: boolean;
  team: { id: string; name: string } | null;
  template: { id: string; name: string } | null;
  permissions: string[];
  leadVisibility: LeadVisibility;
  includeUnassigned: boolean;
}

export interface PermissionDef {
  key: string;
  label: string;
  description: string;
  category: string;
  requires: string[];
}

export interface Catalog {
  permissions: PermissionDef[];
  leadVisibility: { value: LeadVisibility; label: string; description: string }[];
  leadStatuses: string[];
}

export interface Lead {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  status: string;
  source: string | null;
  dealValue: number | null;
  notes: string;
  assignedTo: { id: string; name: string } | null;
  createdBy: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
  maskedFields: MaskableField[];
}

export interface LeadPage {
  items: Lead[];
  total: number;
  page: number;
  pageSize: number;
}

export interface Template {
  id: string;
  name: string;
  description: string;
  permissions: string[];
  leadVisibility: LeadVisibility;
  includeUnassigned: boolean;
  memberCount: number;
  members: { id: string; name: string }[];
  updatedAt: string;
}

export interface TemplateInput {
  name: string;
  description: string;
  permissions: string[];
  leadVisibility: LeadVisibility;
  includeUnassigned: boolean;
}

export interface Member {
  id: string;
  name: string;
  email: string;
  isOwner: boolean;
  isActive: boolean;
  template: { id: string; name: string } | null;
  team: { id: string; name: string } | null;
  assignedLeads: number;
}

export interface Team {
  id: string;
  name: string;
  memberCount: number;
}

export interface Assignee {
  id: string;
  name: string;
  team: string | null;
}

export interface AuditEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
  actorName: string | null;
}
