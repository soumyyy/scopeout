import audit from "@/content/audit.json";

/** A separate check of the library guides against the live provider pages, done after they were written. */
export type AuditRow = {
  slug: string;
  point: string;
  /** "incomplete" means a condition or step was left out. "open" means the sources do not settle it. */
  result: "right" | "incomplete" | "wrong" | "open";
  guideSaid: string;
  sourceSays: string;
  url: string;
};
export const auditRows = audit.rows as AuditRow[];
export const auditedOn = audit.checkedOn;
export const auditFor = (slug: string) => auditRows.filter((r) => r.slug === slug);
