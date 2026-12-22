/** Empty columns a printed class list can have: none, a few, or a month of school days (printed sideways). */
export const COLUMN_CHOICES = [0, 5, 10, 25] as const;

export function listColumns(value: unknown): number {
  return COLUMN_CHOICES.find((n) => String(n) === value) ?? 10;
}
