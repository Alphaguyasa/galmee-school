"use client";

import { useActionState, type ReactNode } from "react";
import { steady } from "@/lib/galmee/steady";

/** `error` is the sentence to show, in the reader's language already. */
export type TapAnswer = { error?: string } | undefined;

/**
 * A form that is only a button ("take back", "switch off"). A bare `<form action={serverAction}>` says nothing when the
 * database refuses, and a lost connection replaces the whole screen with the error page. This one names the reason below
 * the button and leaves the screen as it is. Self-contained: other Galmee apps copy it unchanged.
 */
export function TapForm({ action, className, children }: { action: (data: FormData) => Promise<TapAnswer>; className?: string; children: ReactNode }) {
  const [answer, formAction, pending] = useActionState(
    steady<TapAnswer>((_prev, data) => action(data)),
    undefined,
  );
  return (
    // A second tap while the first is on its way would be refused, and say so although it worked.
    <form action={formAction} onSubmit={(e) => pending && e.preventDefault()} aria-busy={pending} className={className}>
      {children}
      {answer?.error ? (
        <p role="alert" className="mt-1 text-sm font-semibold text-destructive">
          {answer.error}
        </p>
      ) : null}
    </form>
  );
}
