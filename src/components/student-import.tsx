"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { CircleAlert, CircleCheck, Download, FileUp } from "lucide-react";
import { importStudentsAction, type ImportResult } from "@/actions/students";
import { StatusBadge } from "@/components/galmee/status-badge";
import { Button } from "@/components/ui/button";
import {
  IMPORT_MAX_ROWS,
  checkRows,
  mapColumns,
  missingColumns,
  parseCsv,
  templateCsv,
  type CheckedRow,
  type MissingColumn,
} from "@/lib/student-import";
import { steadily } from "@/lib/galmee/steady";

type Loaded =
  | { kind: "none" }
  | { kind: "unreadable" }
  | { kind: "empty" }
  | { kind: "tooMany"; count: number }
  | { kind: "missing"; columns: MissingColumn[] }
  | { kind: "checked"; fileName: string; rows: CheckedRow[] };

const MAX_FILE_BYTES = 2 * 1024 * 1024;

export function StudentImport({
  classes,
  takenStudentNos,
}: {
  classes: { id: string; label: string }[];
  takenStudentNos: string[];
}) {
  const t = useTranslations("studentImport");
  const [loaded, setLoaded] = useState<Loaded>({ kind: "none" });
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, startTransition] = useTransition();

  const templateHref = useMemo(() => `data:text/csv;charset=utf-8,${encodeURIComponent(templateCsv())}`, []);

  async function onFile(file: File | undefined) {
    setResult(null);
    if (!file) return setLoaded({ kind: "none" });
    if (file.size > MAX_FILE_BYTES) return setLoaded({ kind: "unreadable" });
    let text: string;
    try {
      text = await file.text();
    } catch {
      return setLoaded({ kind: "unreadable" });
    }
    // An .xlsx file is a zip archive ("PK"): ask for CSV instead of showing garbage rows.
    if (text.startsWith("PK")) return setLoaded({ kind: "unreadable" });
    const [header, ...data] = parseCsv(text);
    if (!header || data.length === 0) return setLoaded({ kind: "empty" });
    if (data.length > IMPORT_MAX_ROWS) return setLoaded({ kind: "tooMany", count: data.length });
    const map = mapColumns(header);
    const missing = missingColumns(map);
    if (missing.length > 0) return setLoaded({ kind: "missing", columns: missing });
    setLoaded({ kind: "checked", fileName: file.name, rows: checkRows(data, map, classes, takenStudentNos) });
  }

  const good = loaded.kind === "checked" ? loaded.rows.filter((r) => r.student) : [];
  const bad = loaded.kind === "checked" ? loaded.rows.filter((r) => !r.student) : [];

  function onImport() {
    const students = good.flatMap((r) => (r.student ? [r.student] : []));
    startTransition(steadily(async () => {
      const res = await importStudentsAction(students);
      setResult(res);
      if (res.ok) setLoaded({ kind: "none" });
    }));
  }

  return (
    <div className="grid gap-4">
      <ol className="grid list-decimal gap-1 pl-5 text-sm text-muted-foreground">
        <li>{t("step1")}</li>
        <li>{t("step2")}</li>
        <li>{t("step3")}</li>
      </ol>
      <p className="text-sm">{t("classesHint", { classes: classes.map((c) => c.label).join(", ") })}</p>
      <a
        href={templateHref}
        download="students-template.csv"
        className="flex h-12 items-center gap-2 justify-self-start text-sm font-semibold text-primary"
      >
        <Download className="size-4" aria-hidden />
        {t("template")}
      </a>

      <label className="grid gap-2">
        <span className="text-sm font-semibold">{t("chooseFile")}</span>
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => onFile(e.currentTarget.files?.[0])}
          className="block w-full rounded-md border bg-background p-3 text-sm file:mr-3 file:rounded-sm file:border-0 file:bg-primary file:px-3 file:py-2 file:font-semibold file:text-primary-foreground"
        />
      </label>

      {loaded.kind === "unreadable" ? <Alert>{t("errorUnreadable")}</Alert> : null}
      {loaded.kind === "empty" ? <Alert>{t("errorEmpty")}</Alert> : null}
      {loaded.kind === "tooMany" ? <Alert>{t("errorTooMany", { count: loaded.count, max: IMPORT_MAX_ROWS })}</Alert> : null}
      {loaded.kind === "missing" ? (
        <Alert>{t("errorColumns", { columns: loaded.columns.map((c) => t(`column.${c}`)).join(", ") })}</Alert>
      ) : null}

      {loaded.kind === "checked" ? (
        <section aria-labelledby="import-preview" className="grid gap-3">
          <h2 id="import-preview" className="text-lg font-semibold">
            {t("previewTitle", { file: loaded.fileName })}
          </h2>
          <div className="flex flex-wrap gap-2">
            <StatusBadge tone="ok" icon={CircleCheck}>
              {t("readyCount", { count: good.length })}
            </StatusBadge>
            {bad.length > 0 ? (
              <StatusBadge tone="urgent" icon={CircleAlert}>
                {t("problemCount", { count: bad.length })}
              </StatusBadge>
            ) : null}
          </div>

          {bad.length > 0 ? (
            <div className="grid gap-2">
              <p className="text-sm">{t("problemHint")}</p>
              <ul className="grid divide-y rounded-md border text-sm">
                {bad.map((r) => (
                  <li key={r.line} className="grid gap-0.5 p-3">
                    <span className="font-semibold">
                      {t("line", { line: r.line })}
                      {r.fullName ? ` · ${r.fullName}` : ""}
                    </span>
                    <span className="text-urgent">{r.problems.map((p) => t(`problem.${p}`)).join(" · ")}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {good.length > 0 ? (
            <details className="rounded-md border text-sm">
              <summary className="flex h-12 cursor-pointer items-center px-3 font-semibold">{t("showReady")}</summary>
              <ul className="grid divide-y border-t">
                {good.map((r) => (
                  <li key={r.line} className="flex justify-between gap-3 p-3">
                    <span>{r.fullName}</span>
                    <span className="text-muted-foreground">{r.classLabel}</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}

          <Button type="button" size="lg" onClick={onImport} disabled={pending || good.length === 0} aria-busy={pending}>
            <FileUp aria-hidden />
            {pending ? t("importing") : t("importButton", { count: good.length })}
          </Button>
        </section>
      ) : null}

      {result ? (
        result.ok ? (
          <p role="status" className="grid gap-1 rounded-md bg-accent p-3 text-sm">
            <span className="font-semibold">{t("done", { count: result.added })}</span>
            {result.duplicates > 0 ? <span>{t("doneDuplicates", { count: result.duplicates })}</span> : null}
            {result.failed > 0 ? <span className="text-urgent">{t("doneFailed", { count: result.failed })}</span> : null}
          </p>
        ) : (
          <Alert>{t(result.error)}</Alert>
        )
      ) : null}
    </div>
  );
}

function Alert({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-md bg-urgent/10 p-3 text-sm text-urgent">
      {children}
    </p>
  );
}
