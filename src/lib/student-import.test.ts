import { describe, expect, it } from "vitest";
import { checkRows, importPayloadSchema, mapColumns, missingColumns, parseCsv, templateCsv } from "./student-import";

const classes = [
  { id: "11111111-1111-4111-8111-111111111111", label: "Grade 1 A" },
  { id: "22222222-2222-4222-8222-222222222222", label: "KG B" },
];

describe("parseCsv", () => {
  it("reads Excel CSV with BOM, quotes, doubled quotes and CRLF", () => {
    const rows = parseCsv('﻿Name,Class\r\n"Abebe, Jr",Grade 1 A\r\n"Say ""hi""",KG B\r\n');
    expect(rows).toEqual([
      ["Name", "Class"],
      ["Abebe, Jr", "Grade 1 A"],
      ['Say "hi"', "KG B"],
    ]);
  });

  it("detects semicolon and tab separators and drops blank lines", () => {
    expect(parseCsv("a;b\n1;2\n;\n")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
    expect(parseCsv("a\tb\n1\t2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("keeps a line break inside quotes and Ethiopic text", () => {
    expect(parseCsv('ስም,ክፍል\n"ሀና\nአበበ",KG B')).toEqual([
      ["ስም", "ክፍል"],
      ["ሀና\nአበበ", "KG B"],
    ]);
  });
});

describe("mapColumns", () => {
  it("maps English, Amharic and Oromo titles", () => {
    expect(mapColumns(["Full name", "Gender", "Student no", "Class", "Parent name", "Parent phone"])).toMatchObject({
      fullName: 0, gender: 1, studentNo: 2, class: 3, parentName: 4, parentPhone: 5,
    });
    const am = mapColumns(["የተማሪ ስም", "ጾታ", "ክፍል", "የወላጅ ስም", "ስልክ"]);
    expect(missingColumns(am)).toEqual([]);
    const om = mapColumns(["Maqaa", "Saala", "Kutaa", "Maqaa maatii", "Bilbila"]);
    expect(missingColumns(om)).toEqual([]);
  });

  it("accepts grade and section in two columns, and reports what is missing", () => {
    expect(missingColumns(mapColumns(["Name", "Sex", "Grade", "Section", "Parent", "Phone"]))).toEqual([]);
    expect(missingColumns(mapColumns(["Name", "Grade"]))).toEqual(["gender", "class", "parentName", "parentPhone"]);
  });

  it("the downloadable template maps every field", () => {
    const [header] = parseCsv(templateCsv());
    const map = mapColumns(header);
    expect(missingColumns(map)).toEqual([]);
    expect(map.studentNo).toBe(2);
    expect(map.relation).toBe(6);
  });
});

describe("checkRows", () => {
  const header = ["Full name", "Gender", "Student no", "Class", "Parent name", "Parent phone", "Relation"];
  const map = mapColumns(header);

  it("accepts good rows and normalises gender, class, phone and relation", () => {
    const [row] = checkRows([["  Hana  Tesfaye ", "ሴት", "S-1", "grade 1   a", "Tesfaye Bekele", "0911 234-567", "Father"]], map, classes, []);
    expect(row.problems).toEqual([]);
    expect(row.line).toBe(2);
    expect(row.student).toEqual({
      fullName: "Hana Tesfaye",
      gender: "f",
      studentNo: "S-1",
      classId: classes[0].id,
      guardianName: "Tesfaye Bekele",
      guardianPhone: "0911234567",
      relation: "father",
    });
    expect(importPayloadSchema.safeParse([row.student]).success).toBe(true);
  });

  it("defaults the relation to parent and allows an empty student number", () => {
    const [row] = checkRows([["Dawit Alemu", "dhiira", "", "KG B", "Alemu Kebede", "+251911234567", ""]], map, classes, []);
    expect(row.student?.relation).toBe("parent");
    expect(row.student?.gender).toBe("m");
    expect(row.student?.studentNo).toBe("");
  });

  it("reports every problem on a bad row and gives no student", () => {
    const [row] = checkRows([["A", "x", "", "Grade 9 Z", "", "12345", "cousin"]], map, classes, []);
    expect(row.problems).toEqual(["name", "gender", "class", "parentName", "phone", "relation"]);
    expect(row.student).toBeUndefined();
  });

  it("flags student numbers already used in the school or twice in the file", () => {
    const rows = checkRows(
      [
        ["Hana Tesfaye", "f", "s-1", "KG B", "Tesfaye Bekele", "0911234567", ""],
        ["Dawit Alemu", "m", "S-2", "KG B", "Alemu Kebede", "0911234568", ""],
        ["Sara Alemu", "f", "s-2", "KG B", "Alemu Kebede", "0911234568", ""],
      ],
      map,
      classes,
      ["S-1"],
    );
    expect(rows.map((r) => r.problems)).toEqual([["studentNoTaken"], [], ["studentNoTwice"]]);
  });

  it("matches grade and section given in two columns", () => {
    const m = mapColumns(["Name", "Sex", "Grade", "Section", "Parent", "Phone"]);
    const [row] = checkRows([["Hana Tesfaye", "F", "Grade 1", "A", "Tesfaye Bekele", "0911234567"]], m, classes, []);
    expect(row.student?.classId).toBe(classes[0].id);
  });
});
