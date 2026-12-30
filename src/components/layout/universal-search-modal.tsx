"use client";

import * as React from "react";
import { ArrowRight, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import type { SearchResultItem } from "@/core/search/search-service";
import { Badge } from "@/components/ui/badge";

interface UniversalSearchModalProps {
  open: boolean;
  onClose: () => void;
}

export function UniversalSearchModal({
  open,
  onClose,
}: UniversalSearchModalProps) {
  const router = useRouter();
  const panelRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const previousFocusRef = React.useRef<HTMLElement | null>(null);
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<SearchResultItem[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(0);

  const handleClose = React.useCallback(() => {
    setQuery("");
    setResults([]);
    setActiveIndex(0);
    onClose();
  }, [onClose]);

  const handleSelect = React.useCallback(
    (href: string) => {
      handleClose();
      router.push(href);
    },
    [handleClose, router]
  );

  React.useEffect(() => {
    if (!open) return undefined;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const timer = setTimeout(() => inputRef.current?.focus(), 20);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleClose();
        return;
      }
      if (e.key === "Tab" && panelRef.current) {
        const focusables = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [open, handleClose]);

  React.useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          setResults(data.results ?? []);
        }
      } catch {
        // Ignore aborted searches
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, open]);

  if (!open) return null;

  const visibleResults = query.trim().length < 2 ? [] : results;
  const safeActiveIndex =
    visibleResults.length > 0
      ? Math.min(Math.max(activeIndex, 0), visibleResults.length - 1)
      : -1;
  const grouped = visibleResults.reduce<Record<string, SearchResultItem[]>>(
    (acc, item) => {
      acc[item.group] = acc[item.group] ?? [];
      acc[item.group].push(item);
      return acc;
    },
    {}
  );

  function handleInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (visibleResults.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % visibleResults.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        prev <= 0 ? visibleResults.length - 1 : prev - 1
      );
    } else if (e.key === "Enter" && safeActiveIndex >= 0) {
      e.preventDefault();
      const target = visibleResults[safeActiveIndex];
      if (target) {
        handleSelect(target.href);
      }
    }
  }

  let runningIndex = -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/50 px-3 pt-[8vh] sm:px-4 sm:pt-[12vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Universal Search"
    >
      <div className="fixed inset-0" onClick={handleClose} />
      <div
        ref={panelRef}
        className="relative z-10 w-full max-w-xl overflow-hidden rounded-xl border border-border-default bg-surface shadow-lg dark:shadow-none"
      >
        <div className="flex items-center gap-2 border-b border-border-default px-3.5 py-2.5 sm:gap-2.5 sm:px-4 sm:py-3">
          <Search className="h-4 w-4 shrink-0 text-text-muted" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Search customers, phones, TKT-, MCH-, serials..."
            className="w-full bg-transparent text-base text-text-primary placeholder:text-text-muted focus:outline-none sm:text-sm"
          />
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-subtle sm:h-8 sm:w-8 cursor-pointer"
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[56vh] overflow-y-auto p-2">
          {query.trim().length < 2 ? (
            <p className="px-3 py-8 text-center text-xs text-text-muted">
              Type at least 2 characters to search across Company OS records. Use ↑↓ and Enter to navigate.
            </p>
          ) : loading ? (
            <p className="px-3 py-8 text-center text-xs text-text-muted">
              Searching...
            </p>
          ) : visibleResults.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-text-muted">
              No matching records found for &ldquo;{query.trim()}&rdquo;.
            </p>
          ) : (
            Object.entries(grouped).map(([group, items]) => (
              <div key={group} className="mb-3 last:mb-0">
                <div className="px-3 py-1 text-xs font-medium text-text-muted">
                  {group}
                </div>
                <div className="space-y-0.5">
                  {items.map((item) => {
                    runningIndex += 1;
                    const isActive = runningIndex === safeActiveIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelect(item.href)}
                        onMouseEnter={() => {
                          const idx = visibleResults.findIndex(
                            (r) => r.id === item.id
                          );
                          if (idx >= 0) setActiveIndex(idx);
                        }}
                        className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left cursor-pointer ${
                          isActive ? "bg-subtle ring-1 ring-inset ring-brand-accent/40" : "hover:bg-subtle"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-text-primary">
                            {item.title}
                          </p>
                          <p className="truncate text-xs text-text-secondary">
                            {item.subtitle}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {item.badge ? (
                            <Badge tone="slate">{item.badge}</Badge>
                          ) : null}
                          <ArrowRight className="h-3.5 w-3.5 text-text-muted" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
