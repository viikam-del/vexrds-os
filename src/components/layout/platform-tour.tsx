"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Compass, ExternalLink, Sparkles, X } from "lucide-react";
import type { AuthContext } from "@/core/auth/context";
import { buildPlatformTourSteps } from "@/lib/tour-steps";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const TOUR_EVENT = "company-os:tour-change";

function getStorageKey(employeeId: string): string {
  return `company_os_tour_done_v1_${employeeId}`;
}

export function triggerPlatformTour() {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem("company_os_tour_open", "1");
  window.dispatchEvent(new Event(TOUR_EVENT));
}

export function PlatformTour({ auth }: { auth: AuthContext }) {
  const storageKey = getStorageKey(auth.employee.id);
  const steps = React.useMemo(() => buildPlatformTourSteps(auth), [auth]);

  const isOpen = React.useSyncExternalStore(
    (onStoreChange) => {
      window.addEventListener(TOUR_EVENT, onStoreChange);
      window.addEventListener("storage", onStoreChange);
      return () => {
        window.removeEventListener(TOUR_EVENT, onStoreChange);
        window.removeEventListener("storage", onStoreChange);
      };
    },
    () => {
      if (typeof window === "undefined") return false;
      if (window.sessionStorage.getItem("company_os_tour_open") === "1") {
        return true;
      }
      return !window.localStorage.getItem(storageKey);
    },
    () => false
  );

  const [stepIndex, setStepIndex] = React.useState(0);
  const [targetRect, setTargetRect] = React.useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);
  const [viewport, setViewport] = React.useState<{ w: number; h: number }>({
    w: 1280,
    h: 800,
  });

  const safeIndex = Math.min(Math.max(0, stepIndex), steps.length - 1);
  const currentStep = steps[safeIndex];

  const closeTour = React.useCallback(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(storageKey, "1");
      window.sessionStorage.removeItem("company_os_tour_open");
      window.dispatchEvent(new Event(TOUR_EVENT));
    }
    setStepIndex(0);
  }, [storageKey]);

  React.useEffect(() => {
    if (!isOpen) return;

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeTour();
      } else if (e.key === "ArrowRight") {
        setStepIndex((prev) => Math.min(steps.length - 1, prev + 1));
      } else if (e.key === "ArrowLeft") {
        setStepIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, closeTour, steps.length]);

  React.useEffect(() => {
    if (!isOpen || !currentStep) return;

    const measure = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setViewport({ w: vw, h: vh });

      const selector =
        vw < 1024 && currentStep.mobileTargetSelector
          ? currentStep.mobileTargetSelector
          : currentStep.targetSelector;

      if (!selector) {
        setTargetRect(null);
        return;
      }

      const candidates = Array.from(document.querySelectorAll(selector));
      const visible = candidates.find((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });

      if (!visible) {
        setTargetRect(null);
        return;
      }

      const rect = visible.getBoundingClientRect();
      setTargetRect({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      });
    };

    const raf = window.requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [isOpen, currentStep]);

  if (!isOpen || !currentStep) return null;

  const isMobile = viewport.w < 640;
  const cardWidth = Math.min(360, viewport.w - 32);

  let cardStyle: React.CSSProperties;
  if (!targetRect || isMobile) {
    // Centered bottom-safe sheet on mobile or welcome step on desktop
    cardStyle = isMobile
      ? {
          left: "50%",
          bottom: targetRect && targetRect.top > viewport.h * 0.5 ? "auto" : "20px",
          top: targetRect && targetRect.top > viewport.h * 0.5 ? "20px" : "auto",
          transform: "translateX(-50%)",
          width: `${cardWidth}px`,
        }
      : {
          left: "50%",
          top: "50%",
          transform: "translate(-50%, -50%)",
          width: "420px",
        };
  } else {
    // Position cleanly near the highlighted element within viewport bounds
    const pad = 14;
    const placeRight =
      targetRect.left < 280 &&
      targetRect.left + targetRect.width + pad + cardWidth < viewport.w - 16;

    if (placeRight) {
      const top = Math.min(
        Math.max(16, targetRect.top - 12),
        viewport.h - 280
      );
      cardStyle = {
        left: `${targetRect.left + targetRect.width + pad}px`,
        top: `${top}px`,
        width: `${cardWidth}px`,
      };
    } else {
      const placeBelow = targetRect.top + targetRect.height + 240 < viewport.h;
      const top = placeBelow
        ? targetRect.top + targetRect.height + pad
        : Math.max(16, targetRect.top - 230);
      const left = Math.min(
        Math.max(16, targetRect.left + targetRect.width / 2 - cardWidth / 2),
        viewport.w - cardWidth - 16
      );
      cardStyle = {
        left: `${left}px`,
        top: `${top}px`,
        width: `${cardWidth}px`,
      };
    }
  }

  const isLast = safeIndex === steps.length - 1;
  const progressPct = Math.round(((safeIndex + 1) / steps.length) * 100);

  return (
    <div
      className="fixed inset-0 z-50"
      role="dialog"
      aria-modal="true"
      aria-label={`Platform Tour: ${currentStep.title}`}
    >
      {/* Dimmed Overlay / Spotlight Cutout */}
      {targetRect ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-lg ring-2 ring-brand-accent transition-all duration-200"
          style={{
            top: targetRect.top - 4,
            left: targetRect.left - 4,
            width: targetRect.width + 8,
            height: targetRect.height + 8,
            boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.58)",
          }}
        />
      ) : (
        <div
          aria-hidden="true"
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
          onClick={closeTour}
        />
      )}

      {/* Click-blocker outside card */}
      {targetRect ? (
        <div
          aria-hidden="true"
          className="fixed inset-0"
          onClick={closeTour}
        />
      ) : null}

      {/* Popover Card */}
      <div
        className="fixed z-10 rounded-xl border border-border-default bg-surface p-4 shadow-2xl transition-all duration-200 sm:p-5"
        style={cardStyle}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-50 text-brand-accent">
              {safeIndex === 0 ? (
                <Sparkles className="h-3.5 w-3.5" />
              ) : (
                <Compass className="h-3.5 w-3.5" />
              )}
            </span>
            <Badge tone="blue">{currentStep.badge}</Badge>
            <span className="text-[11px] font-medium text-text-muted">
              {safeIndex + 1} / {steps.length}
            </span>
          </div>
          <button
            type="button"
            onClick={closeTour}
            aria-label="Skip platform tour"
            className="rounded-md p-1 text-text-muted hover:bg-subtle hover:text-text-primary cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Progress Bar */}
        <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-subtle">
          <div
            className="h-full rounded-full bg-brand-accent transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <h3 className="mt-3 text-sm font-semibold text-text-primary">
          {currentStep.title}
        </h3>
        <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">
          {currentStep.description}
        </p>

        {currentStep.href ? (
          <div className="mt-3">
            <Link
              href={currentStep.href}
              onClick={closeTour}
              className="inline-flex items-center gap-1 text-xs font-medium text-brand-accent hover:underline"
            >
              {currentStep.actionLabel ?? "Open page"}
              <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        ) : null}

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-border-default pt-3">
          <button
            type="button"
            onClick={closeTour}
            className="text-xs font-medium text-text-muted hover:text-text-primary cursor-pointer"
          >
            Skip tour
          </button>

          <div className="flex items-center gap-1.5">
            {safeIndex > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={() => {
                if (isLast) {
                  closeTour();
                } else {
                  setStepIndex((prev) => Math.min(steps.length - 1, prev + 1));
                }
              }}
            >
              {isLast ? "Finish" : "Next"}
              {!isLast ? <ArrowRight className="h-3.5 w-3.5" /> : null}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
