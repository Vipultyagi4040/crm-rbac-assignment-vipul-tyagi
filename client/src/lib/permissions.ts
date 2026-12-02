import type { PermissionDef, Template, TemplateInput } from './types';

// Keep permission prerequisites consistent when toggling (server validates the same rule).
export function togglePermission(current: string[], key: string, on: boolean, catalog: PermissionDef[]): string[] {
  const set = new Set(current);
  const byKey = new Map(catalog.map((p) => [p.key, p]));

  const enable = (k: string) => {
    if (set.has(k)) return;
    set.add(k);
    byKey.get(k)?.requires.forEach(enable);
  };
  const disable = (k: string) => {
    if (!set.has(k)) return;
    set.delete(k);
    catalog.filter((p) => p.requires.includes(k)).forEach((p) => disable(p.key));
  };

  if (on) enable(key);
  else disable(key);
  // keep catalogue order so diffs/readouts are stable
  return catalog.map((p) => p.key).filter((k) => set.has(k));
}

export function toInput(t: Template): TemplateInput {
  return {
    name: t.name,
    description: t.description,
    permissions: t.permissions,
    leadVisibility: t.leadVisibility,
    includeUnassigned: t.includeUnassigned,
  };
}
