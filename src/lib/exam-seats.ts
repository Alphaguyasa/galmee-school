/** Who sits where in an exam: the classes are mixed, so that the one in the next seat writes another paper. No screen here. */
export type Room = { name: string; seats: number };
export type Sitter = { id: string; name: string; rollNo: number | null; classId: string };
export type Seat = Sitter & { seat: number };
export type SeatedRoom = Room & { sitters: Seat[] };
export type SeatPlan = { rooms: SeatedRoom[]; /** Without a seat, because the rooms are too small. */ left: Sitter[]; /** Pairs of neighbours of one class that could not be avoided. */ sameNextTo: number };

export const MAX_ROOMS = 60;
export const MAX_SEATS = 500;

/**
 * One room a line, the seats at the end: "Library 40", "5 A = 30". Lines without a number of seats come back as
 * `bad`, also "Room 1", "Room 2": the same name twice means the number belongs to the name.
 */
export function readRooms(text: string): { rooms: Room[]; bad: string[] } {
  const rooms: Room[] = [];
  const bad: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/\s+/g, " ");
    if (!line) continue;
    const m = /^(.*?\S)\s*[=:,-]?\s+(\d{1,4})$|^(.*?\S)\s*[=:]\s*(\d{1,4})$/.exec(line);
    const name = (m?.[1] ?? m?.[3] ?? "").replace(/\s*[=:,-]$/, "").trim();
    const seats = Number(m?.[2] ?? m?.[4] ?? 0);
    if (!name || seats < 1 || seats > MAX_SEATS || rooms.length >= MAX_ROOMS) bad.push(line.slice(0, 60));
    else rooms.push({ name: name.slice(0, 40), seats });
  }
  const twice = new Set(rooms.map((r) => r.name).filter((n, i, all) => all.indexOf(n) !== i));
  return { rooms: rooms.filter((r) => !twice.has(r.name)), bad: [...bad, ...rooms.filter((r) => twice.has(r.name)).map((r) => `${r.name} ${r.seats}`)] };
}

/** Everybody in one line: always from the class with the most still waiting, unless that is the class just seated. */
export function mixed(classes: readonly (readonly Sitter[])[]): Sitter[] {
  const waiting = classes.map((c) => [...c]).filter((c) => c.length > 0);
  const line: Sitter[] = [];
  let last = "";
  while (waiting.some((c) => c.length > 0)) {
    const open = waiting.filter((c) => c.length > 0);
    const others = open.filter((c) => c[0].classId !== last);
    const from = (others.length > 0 ? others : open).reduce((a, b) => (b.length > a.length ? b : a));
    const next = from.shift()!;
    line.push(next);
    last = next.classId;
  }
  return line;
}

/**
 * Fills the rooms in their order. When there are more seats than students, every room gets its share, so that nobody is
 * squeezed into the first rooms while the last stays empty.
 */
export function seatPlan(rooms: readonly Room[], classes: readonly (readonly Sitter[])[]): SeatPlan {
  const line = mixed(classes);
  const seats = rooms.reduce((n, r) => n + r.seats, 0);
  const count = Math.min(line.length, seats);
  // Each room its share, rounded down; the ones still over go to the rooms with the most free seats.
  const take = rooms.map((r) => (seats > 0 ? Math.floor((r.seats * count) / seats) : 0));
  for (let over = count - take.reduce((a, b) => a + b, 0); over > 0; over--) {
    const at = rooms.reduce((best, r, i) => (r.seats - take[i] > rooms[best].seats - take[best] ? i : best), 0);
    take[at] += 1;
  }
  let at = 0;
  let sameNextTo = 0;
  const out = rooms.map((r, i) => {
    const sitters = line.slice(at, at + take[i]).map((s, n) => ({ ...s, seat: n + 1 }));
    at += take[i];
    sitters.forEach((s, n) => {
      if (n > 0 && sitters[n - 1].classId === s.classId) sameNextTo += 1;
    });
    return { ...r, sitters };
  });
  return { rooms: out, left: line.slice(at), sameNextTo };
}
