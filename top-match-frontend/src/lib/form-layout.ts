import type { FormField, StandardField, StandardFields } from "@/types/forms";

export type LayoutItem =
  | { kind: "standard"; key: StandardField }
  | { kind: "field"; field: FormField };

/** A stable id for drag and drop and for highlighting: the field id, or "email" / "resume". */
export function itemId(item: LayoutItem): string {
  return item.kind === "field" ? item.field.id : item.key;
}

/**
 * Every field with email and resume placed among them. A position is the field's index in the
 * whole form (all fields plus both standard fields). Past the end means last; on a tie email
 * goes first.
 */
export function layoutItems(fields: FormField[], standard: StandardFields): LayoutItem[] {
  const order: Array<{ key: StandardField; at: number }> = [
    { key: "email" as const, at: Math.max(standard.email.position, 0) },
    { key: "resume" as const, at: Math.max(standard.resume.position, 0) },
  ].sort((a, b) => a.at - b.at || (a.key === "email" ? -1 : 1));
  if (order[1].at <= order[0].at) {
    order[1] = { ...order[1], at: order[0].at + 1 };
  }
  const items: LayoutItem[] = fields.map((field) => ({ kind: "field", field }));
  for (const { key, at } of order) {
    items.splice(Math.min(at, items.length), 0, { kind: "standard", key });
  }
  return items;
}

/** Read the fields and standard-field positions back out of an ordered layout. Wording is kept. */
export function fromLayout(
  items: LayoutItem[],
  standard: StandardFields,
): { fields: FormField[]; standard: StandardFields } {
  const fields: FormField[] = [];
  const next: StandardFields = { email: { ...standard.email }, resume: { ...standard.resume } };
  items.forEach((item, index) => {
    if (item.kind === "field") {
      fields.push(item.field);
    } else {
      next[item.key] = { ...next[item.key], position: index };
    }
  });
  return { fields, standard: next };
}

/** Move the item at `from` to `to`. */
export function moveItem(items: LayoutItem[], from: number, to: number): LayoutItem[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) {
    return items;
  }
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
