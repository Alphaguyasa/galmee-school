import { describe, expect, it } from "vitest";
import { mixed, readRooms, seatPlan, type Sitter } from "./exam-seats";

const group = (classId: string, n: number): Sitter[] => Array.from({ length: n }, (_, i) => ({ id: `${classId}${i + 1}`, name: `${classId} ${i + 1}`, rollNo: i + 1, classId }));

describe("rooms as they are typed", () => {
  it("takes the last number as the seats", () => {
    expect(readRooms("5 A 30\n Library = 40\r\n\nHall:120\nቤተ መጻሕፍት 25\nRoom 2 - 12")).toEqual({
      rooms: [{ name: "5 A", seats: 30 }, { name: "Library", seats: 40 }, { name: "Hall", seats: 120 }, { name: "ቤተ መጻሕፍት", seats: 25 }, { name: "Room 2", seats: 12 }],
      bad: [],
    });
  });
  it("gives back what it cannot read", () => {
    expect(readRooms("Library\n30\nHall 0\nField 9999").bad).toEqual(["Library", "30", "Hall 0", "Field 9999"]);
    expect(readRooms("Room 1\nRoom 2\nHall 40")).toEqual({ rooms: [{ name: "Hall", seats: 40 }], bad: ["Room 1", "Room 2"] });
  });
});

describe("seats in an exam", () => {
  it("never puts one class next to itself while another is waiting", () => {
    for (const sizes of [[30, 30], [40, 25, 20], [10, 9, 1], [12, 11]]) {
      const line = mixed(sizes.map((n, i) => group(`c${i}`, n)));
      expect(line).toHaveLength(sizes.reduce((a, b) => a + b, 0));
      expect(new Set(line.map((s) => s.id)).size).toBe(line.length);
      expect(line.some((s, i) => i > 0 && s.classId === line[i - 1].classId)).toBe(false);
    }
  });
  it("counts the neighbours it could not avoid", () => {
    const plan = seatPlan([{ name: "A", seats: 10 }], [group("x", 5), group("y", 1)]);
    expect(plan.rooms[0].sitters.map((s) => s.classId).join("")).toBe("xyxxxx");
    expect(plan.sameNextTo).toBe(3);
  });
  it("shares the students out over all the rooms and numbers the seats", () => {
    const plan = seatPlan([{ name: "A", seats: 30 }, { name: "B", seats: 30 }, { name: "C", seats: 15 }], [group("x", 25), group("y", 25)]);
    expect(plan.rooms.map((r) => r.sitters.length)).toEqual([20, 20, 10]);
    expect(plan.rooms[1].sitters.map((s) => s.seat)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(plan.left).toEqual([]);
  });
  it("fills every seat and says who has none", () => {
    const plan = seatPlan([{ name: "A", seats: 7 }, { name: "B", seats: 2 }], [group("x", 6), group("y", 5)]);
    expect(plan.rooms.map((r) => r.sitters.length)).toEqual([7, 2]);
    expect(plan.left).toHaveLength(2);
    expect(seatPlan([], [group("x", 2)]).left).toHaveLength(2);
  });
});
