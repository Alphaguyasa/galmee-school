import { z } from "zod";
import { RELATIONS, phoneSchema } from "@/server/validation";

/** Most students one import may add. Larger schools import one file per grade. */
export const IMPORT_MAX_ROWS = 500;

export type ImportField = "fullName" | "gender" | "studentNo" | "class" | "grade" | "section" | "parentName" | "parentPhone" | "relation";

/**
 * Column titles accepted in the first row, in English, Amharic and Afaan Oromo.
 * Compared after lower-casing and removing spaces, dots, dashes and underscores.
 */
const HEADER_ALIASES: Record<ImportField, string[]> = {
  fullName: ["fullname", "studentname", "name", "student", "studentfullname", "የተማሪስም", "ስም", "ሙሉስም", "maqaa", "maqaabarataa", "maqaaguutuu"],
  gender: ["gender", "sex", "ጾታ", "ፆታ", "saala", "koorniyaa"],
  studentNo: ["studentno", "studentnumber", "no", "number", "id", "studentid", "የተማሪቁጥር", "ቁጥር", "lakkoofsabarataa", "lakkoofsa"],
  class: ["class", "classsection", "ክፍል", "kutaa"],
  grade: ["grade", "ክፍልደረጃ", "ደረጃ", "sadarkaa"],
  section: ["section", "ሴክሽን", "ምድብ", "kutaaxiqqaa", "garee"],
  parentName: ["parentname", "parent", "guardian", "guardianname", "parentfullname", "የወላጅስም", "ወላጅ", "maqaamaatii", "maatii", "maqaaguddisaa"],
  parentPhone: ["parentphone", "phone", "phonenumber", "mobile", "guardianphone", "telephone", "ስልክ", "ስልክቁጥር", "የወላጅስልክ", "bilbila", "lakkoofsabilbilaa"],
  relation: ["relation", "relationship", "ዝምድና", "hariiroo"],
};

const GENDER_VALUES: Record<string, "m" | "f"> = {
  m: "m", male: "m", boy: "m", ወ: "m", ወንድ: "m", dhiira: "m", dh: "m",
  f: "f", female: "f", girl: "f", ሴ: "f", ሴት: "f", dubartii: "f", dubara: "f", d: "f",
};

const RELATION_VALUES: Record<string, (typeof RELATIONS)[number]> = {
  parent: "parent", ወላጅ: "parent", maatii: "parent",
  mother: "mother", mom: "mother", እናት: "mother", haadha: "mother",
  father: "father", dad: "father", አባት: "father", abbaa: "father",
  guardian: "guardian", አሳዳጊ: "guardian", guddisaa: "guardian",
  other: "other", ሌላ: "other", kanbiraa: "other",
};

function headerKey(s: string): string {
  return s.toLowerCase().replace(/[\s._\-()/:]+/g, "");
}

function valueKey(s: string): string {
  return s.trim().toLowerCase().replace(/[\s.]+/g, "");
}

/** Spaces collapsed and case ignored, so "grade 1  a" finds the class "Grade 1 A". */
export function classKey(label: string): string {
  return label.trim().replace(/\s+/g, " ").toLowerCase();
}

function detectDelimiter(firstLine: string): string {
  const counts = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length - 1] as const);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ",";
}

/**
 * Parses CSV text as saved by Excel or Google Sheets: optional BOM, comma, semicolon or tab
 * separators, quoted fields with doubled quotes and line breaks inside quotes. Blank rows are dropped.
 */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const delim = detectDelimiter(firstLine);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"' && field === "") {
      quoted = true;
    } else if (c === delim) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += c;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

export type ColumnMap = Partial<Record<ImportField, number>>;

/** Finds which column holds which field. Unknown columns are ignored. */
export function mapColumns(header: string[]): ColumnMap {
  const map: ColumnMap = {};
  header.forEach((title, index) => {
    const key = headerKey(title);
    for (const field of Object.keys(HEADER_ALIASES) as ImportField[]) {
      if (map[field] === undefined && HEADER_ALIASES[field].includes(key)) {
        map[field] = index;
        return;
      }
    }
  });
  return map;
}

export type MissingColumn = "fullName" | "gender" | "class" | "parentName" | "parentPhone";

export function missingColumns(map: ColumnMap): MissingColumn[] {
  const missing: MissingColumn[] = [];
  if (map.fullName === undefined) missing.push("fullName");
  if (map.gender === undefined) missing.push("gender");
  if (map.class === undefined && (map.grade === undefined || map.section === undefined)) missing.push("class");
  if (map.parentName === undefined) missing.push("parentName");
  if (map.parentPhone === undefined) missing.push("parentPhone");
  return missing;
}

export type ImportStudent = {
  fullName: string;
  gender: "m" | "f";
  studentNo: string;
  classId: string;
  guardianName: string;
  guardianPhone: string;
  relation: (typeof RELATIONS)[number];
};

export type RowProblem = "name" | "gender" | "class" | "parentName" | "phone" | "studentNoTaken" | "studentNoTwice" | "relation";

export type CheckedRow = {
  /** Line number in the file (the header is line 1). */
  line: number;
  fullName: string;
  classLabel: string;
  problems: RowProblem[];
  student?: ImportStudent;
};

/**
 * Checks each data row against the school's classes and the student numbers already in use.
 * Rows with problems are reported, never silently changed.
 */
export function checkRows(
  rows: string[][],
  map: ColumnMap,
  classes: { id: string; label: string }[],
  takenStudentNos: Iterable<string>,
): CheckedRow[] {
  const classByKey = new Map(classes.map((c) => [classKey(c.label), c]));
  const taken = new Set([...takenStudentNos].map((n) => n.trim().toLowerCase()));
  const seen = new Set<string>();
  const cell = (r: string[], f: ImportField) => (map[f] === undefined ? "" : (r[map[f]!] ?? "").trim());

  return rows.map((r, i) => {
    const problems: RowProblem[] = [];
    const fullName = cell(r, "fullName").replace(/\s+/g, " ");
    if (fullName.length < 2 || fullName.length > 120) problems.push("name");

    const gender = GENDER_VALUES[valueKey(cell(r, "gender"))];
    if (!gender) problems.push("gender");

    const classText = map.class !== undefined ? cell(r, "class") : `${cell(r, "grade")} ${cell(r, "section")}`;
    const klass = classByKey.get(classKey(classText));
    if (!klass) problems.push("class");

    const guardianName = cell(r, "parentName").replace(/\s+/g, " ");
    if (guardianName.length < 2 || guardianName.length > 120) problems.push("parentName");

    const phone = phoneSchema.safeParse(cell(r, "parentPhone"));
    if (!phone.success) problems.push("phone");

    const relationText = cell(r, "relation");
    const relation = relationText ? RELATION_VALUES[valueKey(relationText)] : "parent";
    if (!relation) problems.push("relation");

    const studentNo = cell(r, "studentNo").slice(0, 30);
    const noKey = studentNo.toLowerCase();
    if (noKey) {
      if (taken.has(noKey)) problems.push("studentNoTaken");
      else if (seen.has(noKey)) problems.push("studentNoTwice");
      seen.add(noKey);
    }

    const checked: CheckedRow = { line: i + 2, fullName, classLabel: klass?.label ?? classText.trim(), problems };
    if (problems.length === 0 && klass && gender && phone.success && relation) {
      checked.student = { fullName, gender, studentNo, classId: klass.id, guardianName, guardianPhone: phone.data, relation };
    }
    return checked;
  });
}

/** What the browser sends to the server: only rows that passed the check. Checked again there. */
export const importPayloadSchema = z
  .array(
    z.object({
      fullName: z.string().trim().min(2).max(120),
      gender: z.enum(["m", "f"]),
      studentNo: z.string().trim().max(30),
      classId: z.uuid(),
      guardianName: z.string().trim().min(2).max(120),
      guardianPhone: phoneSchema,
      relation: z.enum(RELATIONS),
    }),
  )
  .min(1)
  .max(IMPORT_MAX_ROWS);

/** First row of the blank file offered for download. Amharic and Oromo titles are accepted too. */
export const TEMPLATE_HEADER = ["Full name", "Gender", "Student no", "Class", "Parent name", "Parent phone", "Relation"];

/** The blank file as CSV text, with a BOM so Excel opens it as UTF-8 (Ethiopic names stay readable). */
export function templateCsv(): string {
  return `﻿${TEMPLATE_HEADER.join(",")}\r\n`;
}
