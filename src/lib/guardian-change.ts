/**
 * What to do with the parent record when the office changes a student's parent details. A parent is one
 * record per phone number, shared by brothers and sisters, so the phone decides:
 *   - the same phone: the record is corrected (name, relation) for all their children here;
 *   - a new phone nobody has: the record gets the new number, for all their children here;
 *   - a phone another parent here has: the student moves to that parent, and neither record is rewritten.
 */
export type Guardian = { id: string; name: string; phone: string; relation: string };
export type GuardianInput = { name: string; phone: string; relation: string };

export type GuardianChange =
  | { kind: "none" }
  | { kind: "create"; values: GuardianInput }
  | { kind: "move"; guardianId: string }
  | {
      kind: "update";
      guardianId: string;
      values: GuardianInput;
      /** A Telegram chat connected on the old number must not go on getting this family's messages. */
      dropTelegram: boolean;
    };

/** 0911…, 911…, 251911… and +251911… are one number. */
export function samePhone(a: string, b: string): boolean {
  const key = (p: string) => p.replace(/\D/g, "").slice(-9);
  return key(a).length === 9 && key(a) === key(b);
}

export function guardianChange(current: Guardian | null, input: GuardianInput, ownerOfPhone: string | null): GuardianChange {
  if (ownerOfPhone && ownerOfPhone !== current?.id) return { kind: "move", guardianId: ownerOfPhone };
  if (!current) return { kind: "create", values: input };
  const phoneChanged = !samePhone(current.phone, input.phone);
  if (!phoneChanged && current.name === input.name && current.relation === input.relation) return { kind: "none" };
  return { kind: "update", guardianId: current.id, values: phoneChanged ? input : { ...input, phone: current.phone }, dropTelegram: phoneChanged };
}
