"use client";

import { useState } from "react";
import { Label } from "@/components/ui/label";

/** A line the office types before printing, such as why the student leaves. It is printed, not saved. */
export function LetterNote({ label, hint }: { label: string; hint: string }) {
  const [note, setNote] = useState("");
  return (
    <>
      <div className="grid gap-2 print:hidden">
        <Label htmlFor="letter-note">{label}</Label>
        <textarea
          id="letter-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={600}
          rows={3}
          aria-describedby="letter-note-hint"
          className="w-full rounded-md border border-input bg-card px-3 py-2 text-base outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
        <p id="letter-note-hint" className="text-sm text-muted-foreground">
          {hint}
        </p>
      </div>
      {note.trim() ? <p className="hidden break-words whitespace-pre-line print:block">{note.trim()}</p> : null}
    </>
  );
}
