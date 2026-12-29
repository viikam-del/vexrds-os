"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowUpRight, Bot, X } from "lucide-react";
import { CopilotChatPanel } from "@/components/modules/intelligence/copilot-chat-panel";

interface CopilotDrawerProps {
  open: boolean;
  onClose: () => void;
}

export function CopilotDrawer({ open, onClose }: CopilotDrawerProps) {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]">
      <div className="fixed inset-0" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-lg flex-col border-l border-border-default bg-surface shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-border-default px-4 py-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-brand-accent/10 text-brand-accent">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-text-primary">
                Company OS Knowledge Chatbot
              </h2>
              <p className="text-[11px] text-text-muted">
                Instant answers from KB, brochures &amp; resolved service fixes
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <Link
              href="/assistant"
              onClick={onClose}
              className="inline-flex h-8 items-center gap-1 rounded-md border border-border-default px-2 text-[11px] font-medium text-text-secondary hover:bg-subtle hover:text-text-primary"
            >
              Full View
              <ArrowUpRight className="h-3 w-3" />
            </Link>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Knowledge Chatbot"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-text-muted hover:bg-subtle hover:text-text-primary cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 p-4">
          <CopilotChatPanel compact onNavigate={onClose} />
        </div>
      </aside>
    </div>
  );
}
