"use client";

import * as React from "react";
import Link from "next/link";
import {
  Bot,
  ExternalLink,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Sparkles,
} from "lucide-react";
import { askAssistantAction } from "@/modules/intelligence/actions";
import type { GroundedCitation } from "@/modules/intelligence/assistant";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MarkdownContent } from "@/components/shared/markdown-content";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export interface CopilotMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  provider?: string;
  fallbackReason?: string;
  citations?: GroundedCitation[];
}

interface SpeechRecognitionMinimal {
  lang: string;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const STARTER_PROMPTS = [
  "Show previously resolved issues & fixes",
  "Which machine brochures & videos are in KB?",
  "How to fix white ink dropout or printhead issues?",
  "Summarize open service tickets & active deals",
];

interface CopilotChatPanelProps {
  machines?: Array<{
    id: string;
    machine_code: string;
    model_name: string;
    serial_number: string | null;
  }>;
  initialMachineId?: string;
  initialQuestion?: string;
  compact?: boolean;
  onNavigate?: () => void;
  onResponseSuccess?: () => void;
}

export function CopilotChatPanel({
  machines = [],
  initialMachineId = "",
  initialQuestion = "",
  compact = false,
  onNavigate,
  onResponseSuccess,
}: CopilotChatPanelProps) {
  const [messages, setMessages] = React.useState<CopilotMessage[]>([]);
  const [input, setInput] = React.useState(initialQuestion);
  const [machineId, setMachineId] = React.useState(initialMachineId);
  const [asking, setAsking] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [listening, setListening] = React.useState(false);
  const recognitionRef = React.useRef<SpeechRecognitionMinimal | null>(null);
  const endRef = React.useRef<HTMLDivElement>(null);
  const msgCounterRef = React.useRef(0);
  const requestEpochRef = React.useRef(0);

  function nextMsgId(prefix: "u" | "a") {
    msgCounterRef.current += 1;
    return `${prefix}-${msgCounterRef.current}`;
  }

  React.useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, asking]);

  function toggleDictation() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionMinimal;
      webkitSpeechRecognition?: new () => SpeechRecognitionMinimal;
    };
    const SpeechCtor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!SpeechCtor) {
      setError(
        "Browser speech recognition is unavailable here — type your question directly."
      );
      return;
    }

    const rec = new SpeechCtor();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const spoken = Array.from(ev.results)
        .map((r) => r[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (spoken) {
        setInput((prev) => (prev ? `${prev} ${spoken}` : spoken));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }

  async function submitQuestion(textToAsk: string) {
    const clean = textToAsk.trim();
    if (clean.length < 2 || asking) return;

    setError(null);
    const userMsg: CopilotMessage = {
      id: nextMsgId("u"),
      role: "user",
      text: clean,
    };
    const historyPayload = messages.slice(-8).map((m) => ({
      role: m.role,
      text: m.text.slice(0, 1500),
    }));

    const epoch = requestEpochRef.current;
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setAsking(true);

    try {
      const res = await askAssistantAction({
        question: clean,
        machineId: machineId || null,
        history: historyPayload,
      });

      if (requestEpochRef.current !== epoch) return;

      if (!res.ok) {
        setError(res.error);
        return;
      }

      const botMsg: CopilotMessage = {
        id: nextMsgId("a"),
        role: "assistant",
        text: res.data.answer,
        provider: res.data.provider,
        fallbackReason: res.data.fallbackReason,
        citations: res.data.citations,
      };
      setMessages((prev) => [...prev, botMsg]);
      onResponseSuccess?.();
    } catch (err) {
      if (requestEpochRef.current !== epoch) return;
      setError(
        err instanceof Error
          ? err.message
          : "Unable to reach assistant right now. Please try again."
      );
    } finally {
      if (requestEpochRef.current === epoch) {
        setAsking(false);
      }
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    void submitQuestion(input);
  }

  return (
    <div className="flex h-full flex-col gap-3">
      {machines.length > 0 || messages.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {machines.length > 0 ? (
            <Select
              value={machineId}
              onChange={(e) => setMachineId(e.target.value)}
              className={compact ? "w-full text-xs sm:max-w-xs" : "w-full sm:max-w-xs"}
            >
              <option value="">All KB, Tickets &amp; Machines</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.machine_code} · {m.model_name}
                </option>
              ))}
            </Select>
          ) : (
            <span className="text-[11px] text-text-muted">
              Searches KB docs, brochures, resolved issues &amp; machines
            </span>
          )}
          {messages.length > 0 ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                requestEpochRef.current += 1;
                setMessages([]);
                setAsking(false);
                setError(null);
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              New Chat
            </Button>
          ) : null}
        </div>
      ) : null}

      <div
        className={`flex-1 space-y-3 overflow-y-auto rounded-lg border border-border-default bg-canvas p-3 ${
          compact ? "min-h-[280px]" : "min-h-[340px] max-h-[540px]"
        }`}
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col justify-center gap-3 py-4">
            <div className="flex items-start gap-2.5 rounded-lg border border-border-default bg-surface p-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-brand-accent/10 text-brand-accent">
                <Bot className="h-4 w-4" />
              </div>
              <div className="text-xs leading-relaxed text-text-secondary">
                <p className="font-semibold text-text-primary">
                  Ask anything across KB manuals, brochures &amp; previously resolved issues
                </p>
                <p className="mt-0.5 text-text-muted">
                  I check Knowledge Base SOPs, attached PDFs/videos, past service diagnoses, parts replaced, and machine installation notes — with direct source links.
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-text-muted">
                Quick prompts:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void submitQuestion(prompt)}
                    className="inline-flex items-center gap-1 rounded-full border border-border-default bg-surface px-3 py-1.5 text-left text-[11px] font-medium text-text-secondary hover:border-brand-accent hover:text-text-primary cursor-pointer"
                  >
                    <Sparkles className="h-3 w-3 shrink-0 text-brand-accent" />
                    <span>{prompt}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          messages.map((msg) =>
            msg.role === "user" ? (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[85%] rounded-lg bg-brand-primary px-3.5 py-2 text-xs text-white">
                  <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                </div>
              </div>
            ) : (
              <div key={msg.id} className="space-y-2">
                <div className="rounded-lg border border-border-default bg-surface p-3 text-xs">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-text-primary">
                      <Bot className="h-3.5 w-3.5 text-brand-accent" />
                      Company OS Copilot
                    </span>
                    {msg.provider ? (
                      <Badge tone="blue" className="text-[10px]">
                        {msg.provider}
                      </Badge>
                    ) : null}
                  </div>
                  {msg.fallbackReason ? (
                    <p className="mb-2 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300">
                      {msg.fallbackReason}
                    </p>
                  ) : null}
                  <MarkdownContent
                    content={msg.text}
                    className="text-[13px] leading-relaxed"
                  />

                  {msg.citations && msg.citations.length > 0 ? (
                    <div className="mt-3 space-y-1.5 border-t border-border-default pt-2.5">
                      <p className="text-[11px] font-semibold text-text-muted">
                        Sources ({msg.citations.length})
                      </p>
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {msg.citations.map((c) => (
                          <Link
                            key={`${c.kind}-${c.code}`}
                            href={c.href}
                            onClick={() => onNavigate?.()}
                            className="flex items-start justify-between gap-2 rounded border border-border-default bg-canvas p-2 text-[11px] hover:border-border-strong"
                          >
                            <div className="min-w-0">
                              <p className="font-mono text-[10px] text-brand-accent">
                                {c.code} · {c.kind.replace(/_/g, " ")}
                              </p>
                              <p className="truncate font-semibold text-text-primary">
                                {c.title}
                              </p>
                              <p className="line-clamp-1 text-text-muted">
                                {c.snippet}
                              </p>
                            </div>
                            <ExternalLink className="h-3 w-3 shrink-0 text-text-muted" />
                          </Link>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            )
          )
        )}

        {asking ? (
          <div className="rounded-lg border border-border-default bg-surface p-3 text-xs text-text-muted">
            Searching Knowledge Base, brochures, and resolved service history...
          </div>
        ) : null}
        <div ref={endRef} />
      </div>

      {error ? (
        <p className="rounded bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </p>
      ) : null}

      <form onSubmit={handleFormSubmit} className="flex items-center gap-2">
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about an error code, resolved issue, or machine brochure..."
          className="flex-1"
          disabled={asking}
        />
        <Button
          type="button"
          size="icon"
          variant="secondary"
          onClick={toggleDictation}
          aria-label={listening ? "Stop voice input" : "Start voice input"}
          title={listening ? "Stop listening" : "Dictate question"}
        >
          {listening ? (
            <MicOff className="h-4 w-4 text-red-600" />
          ) : (
            <Mic className="h-4 w-4" />
          )}
        </Button>
        <Button type="submit" size="sm" disabled={asking || input.trim().length < 2}>
          <Send className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Ask</span>
        </Button>
      </form>
    </div>
  );
}
