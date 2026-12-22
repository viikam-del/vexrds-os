"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export type ToastTone = "success" | "error" | "info";

export interface ToastInput {
  title: string;
  description?: string;
  tone?: ToastTone;
  href?: string;
  actionLabel?: string;
  durationMs?: number;
}

interface ToastItem extends ToastInput {
  id: string;
  tone: ToastTone;
}

interface ToastContextValue {
  toast: (input: ToastInput) => void;
}

const ToastContext = React.createContext<ToastContextValue>({
  toast: () => {},
});

export function useToast() {
  return React.useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);
  const timersRef = React.useRef<Map<string, number>>(new Map());

  const dismiss = React.useCallback((id: string) => {
    const t = timersRef.current.get(id);
    if (t) {
      window.clearTimeout(t);
      timersRef.current.delete(id);
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = React.useCallback(
    (input: ToastInput) => {
      const id =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`;
      const tone = input.tone ?? "info";
      const duration = input.durationMs ?? (tone === "error" ? 5500 : 3500);

      setItems((prev) => [...prev.slice(-3), { ...input, id, tone }]);

      const timer = window.setTimeout(() => {
        dismiss(id);
      }, duration);
      timersRef.current.set(id, timer);
    },
    [dismiss]
  );

  React.useEffect(() => {
    const map = timersRef.current;
    return () => {
      for (const t of map.values()) {
        window.clearTimeout(t);
      }
      map.clear();
    };
  }, []);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      {items.length > 0 ? (
        <div
          aria-live="polite"
          className="pointer-events-none fixed inset-x-3 top-16 z-50 flex flex-col gap-2 sm:inset-x-auto sm:bottom-5 sm:right-5 sm:top-auto sm:w-88"
        >
          {items.map((item) => {
            const Icon =
              item.tone === "success"
                ? CheckCircle2
                : item.tone === "error"
                  ? AlertCircle
                  : Info;
            const ringStyle =
              item.tone === "success"
                ? "border-emerald-200 bg-surface text-text-primary dark:border-emerald-900/60"
                : item.tone === "error"
                  ? "border-red-200 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/80 dark:text-red-200"
                  : "border-border-default bg-surface text-text-primary";
            const iconStyle =
              item.tone === "success"
                ? "text-emerald-600 dark:text-emerald-400"
                : item.tone === "error"
                  ? "text-red-600 dark:text-red-400"
                  : "text-brand-accent";

            return (
              <div
                key={item.id}
                role="status"
                className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border p-3 text-xs shadow-lg transition-[transform,opacity,background-color,border-color] duration-150 ease-out ${ringStyle}`}
              >
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconStyle}`} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{item.title}</p>
                  {item.description ? (
                    <p className="mt-0.5 text-[11px] opacity-85">
                      {item.description}
                    </p>
                  ) : null}
                  {item.href ? (
                    <Link
                      href={item.href}
                      onClick={() => dismiss(item.id)}
                      className="mt-1 inline-block font-semibold text-brand-accent hover:underline"
                    >
                      {item.actionLabel ?? "Open →"}
                    </Link>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(item.id)}
                  aria-label="Dismiss notification"
                  className="rounded p-1 opacity-60 hover:bg-subtle hover:opacity-100 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      ) : null}
    </ToastContext.Provider>
  );
}
