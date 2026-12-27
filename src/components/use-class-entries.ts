"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { FormState } from "@/actions/auth";
import { ATTENDANCE_LOCKED, changedEntries, MARKS_LOCKED, type ClassEntries } from "@/lib/class-offline";
import type { QueueEntry } from "@/lib/galmee/offline-queue";
import { QueueClosedError } from "@/lib/galmee/offline-sync";
import { isConnectionLoss, isOldPage } from "@/lib/galmee/steady";
import { getOffline, type QUEUEABLE_RPCS } from "@/lib/offline";

/**
 * One value per student (attendance status, mark) for a class. Without network the entries wait on this phone and are
 * sent later; coming back to the class shows what waits, not the older values of the saved page. Only what changed is
 * sent, so an old copy of the page never overwrites newer entries. Give the component a new key per class and day or
 * subject: the starting values are read once.
 */
export function useClassEntries({
  start,
  saved,
  waiting,
  rpc,
  args,
  send,
}: {
  start: ClassEntries;
  /** What the database holds, as the page was given it. */
  saved: ClassEntries;
  waiting: (entries: QueueEntry[]) => ClassEntries;
  rpc: (typeof QUEUEABLE_RPCS)[number];
  args: (entries: ClassEntries) => Record<string, unknown>;
  /** Saves with network, through the server. */
  send: (entries: ClassEntries) => Promise<FormState>;
}) {
  const router = useRouter();
  const [entries, setEntries] = useState(start);
  const [state, setState] = useState<FormState>(undefined);
  const [pending, startTransition] = useTransition();
  /** Sent or waiting since the page was opened; newer than `saved`. */
  const sent = useRef<ClassEntries>({});

  useEffect(() => {
    let gone = false;
    getOffline()
      .queue.list("pending")
      .then((list) => {
        const found = waiting(list);
        if (gone || Object.keys(found).length === 0) return;
        sent.current = found;
        setEntries((e) => ({ ...e, ...found }));
        setState({ info: "waitingHere" });
      })
      .catch(() => {}); // no storage on this browser: nothing can be waiting
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Keeps the entries on the phone, or sends them when the network is there after all. */
  async function queueIt(changed: ClassEntries): Promise<FormState> {
    try {
      const r = await getOffline().engine.callOrQueue(rpc, args(changed));
      if (r.status === "queued") return { info: "savedOnPhone" };
      if (r.status === "ok") return { info: "saved" };
      if (r.error.message === ATTENDANCE_LOCKED || r.error.message === MARKS_LOCKED) return { info: "savedSomeLocked" };
      return { error: r.error.message.includes("not_your_subject") ? "errorNotYourSubject" : "errorSave" };
    } catch (e) {
      return { error: e instanceof QueueClosedError ? "errorLocked" : "errorSave" };
    }
  }

  async function deliver(changed: ClassEntries): Promise<FormState> {
    const older = await getOffline()
      .queue.counts()
      .then((c) => c.pending > 0)
      .catch(() => false);
    // Older entries go first, or they would overwrite these when they are sent.
    if (!navigator.onLine || older) return queueIt(changed);
    try {
      return await send(changed);
    } catch (e) {
      // The connection broke, or this page is older than the app: the entries go straight to the database, or wait.
      if (isConnectionLoss(e) || isOldPage(e) || !navigator.onLine) return queueIt(changed);
      throw e;
    }
  }

  function save(now: ClassEntries = entries) {
    const changed = changedEntries(now, { ...saved, ...sent.current });
    startTransition(async () => {
      const result = Object.keys(changed).length === 0 ? { info: "saved" } : await deliver(changed);
      if (result?.info && result.info !== "savedSomeLocked") sent.current = { ...sent.current, ...changed };
      startTransition(() => {
        setState(result);
        if (navigator.onLine) router.refresh();
      });
    });
  }

  return { entries, set: (id: string, value: string) => setEntries((e) => ({ ...e, [id]: value })), state, setState, pending, save };
}
