"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bot,
  CreditCard,
  ExternalLink,
  Mic,
  MicOff,
  Send,
  Upload,
} from "lucide-react";
import {
  createFollowUpAction,
  createLeadAction,
  logInteractionAction,
} from "@/modules/crm/actions";
import {
  askAssistantAction,
  extractBusinessCardAction,
  extractVoiceCrmAction,
} from "@/modules/intelligence/actions";
import type { GroundedAssistantReply } from "@/modules/intelligence/assistant";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Tabs } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

interface Props {
  currentEmployeeId: string;
  geminiConfigured: boolean;
  canCreateCrm: boolean;
  customers: Array<{ id: string; business_name: string; customer_code: string }>;
  leads: Array<{
    id: string;
    lead_name: string;
    lead_code: string;
    business_name: string | null;
  }>;
  machines: Array<{
    id: string;
    machine_code: string;
    model_name: string;
    serial_number: string | null;
  }>;
  recentLogs: Array<{
    id: string;
    mode: string;
    provider: string;
    prompt_summary: string;
    created_at: string;
  }>;
  initialTab: string;
  initialMachineId: string;
  initialQuestion: string;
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

export function AssistantClient({
  currentEmployeeId,
  geminiConfigured,
  canCreateCrm,
  customers,
  leads,
  machines,
  recentLogs,
  initialTab,
  initialMachineId,
  initialQuestion,
}: Props) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState(initialTab);

  // Tab 1: Grounded Assistant
  const [question, setQuestion] = React.useState(initialQuestion);
  const [machineId, setMachineId] = React.useState(initialMachineId);
  const [asking, setAsking] = React.useState(false);
  const [reply, setReply] = React.useState<GroundedAssistantReply | null>(null);
  const [askError, setAskError] = React.useState<string | null>(null);

  // Tab 2: Business Card OCR
  const [cardText, setCardText] = React.useState("");
  const [cardImageBase64, setCardImageBase64] = React.useState("");
  const [cardMimeType, setCardMimeType] = React.useState("");
  const [cardFileName, setCardFileName] = React.useState("");
  const [extractingCard, setExtractingCard] = React.useState(false);
  const [cardError, setCardError] = React.useState<string | null>(null);
  const [leadName, setLeadName] = React.useState("");
  const [businessName, setBusinessName] = React.useState("");
  const [contactPerson, setContactPerson] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [city, setCity] = React.useState("");
  const [address, setAddress] = React.useState("");
  const [productInterest, setProductInterest] = React.useState("");
  const [cardProvider, setCardProvider] = React.useState("");
  const [savingLead, setSavingLead] = React.useState(false);
  const [leadSavedId, setLeadSavedId] = React.useState<string | null>(null);

  // Tab 3: Voice-to-CRM
  const [voiceTranscript, setVoiceTranscript] = React.useState("");
  const [voiceTargetType, setVoiceTargetType] = React.useState<
    "customer" | "lead"
  >("customer");
  const [voiceCustomerId, setVoiceCustomerId] = React.useState(
    customers[0]?.id ?? ""
  );
  const [voiceLeadId, setVoiceLeadId] = React.useState(leads[0]?.id ?? "");
  const [extractingVoice, setExtractingVoice] = React.useState(false);
  const [voiceError, setVoiceError] = React.useState<string | null>(null);
  const [interactionType, setInteractionType] = React.useState("call");
  const [voiceSummary, setVoiceSummary] = React.useState("");
  const [followUpTitle, setFollowUpTitle] = React.useState("");
  const [voicePriority, setVoicePriority] = React.useState("medium");
  const [dueDays, setDueDays] = React.useState(2);
  const [savingVoiceCrm, setSavingVoiceCrm] = React.useState(false);
  const [voiceSuccess, setVoiceSuccess] = React.useState<string | null>(null);
  const [listeningTarget, setListeningTarget] = React.useState<
    "assistant" | "voice" | null
  >(null);
  const recognitionRef = React.useRef<SpeechRecognitionMinimal | null>(null);

  function toggleDictation(target: "assistant" | "voice") {
    if (listeningTarget) {
      recognitionRef.current?.stop();
      setListeningTarget(null);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionMinimal;
      webkitSpeechRecognition?: new () => SpeechRecognitionMinimal;
    };
    const SpeechCtor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!SpeechCtor) {
      const msg =
        "Browser speech recognition is unavailable here — type or paste notes directly.";
      if (target === "assistant") setAskError(msg);
      else setVoiceError(msg);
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
        if (target === "assistant") {
          setQuestion((prev) => (prev ? `${prev} ${spoken}` : spoken));
        } else {
          setVoiceTranscript((prev) => (prev ? `${prev} ${spoken}` : spoken));
        }
      }
    };
    rec.onerror = () => setListeningTarget(null);
    rec.onend = () => setListeningTarget(null);
    recognitionRef.current = rec;
    setListeningTarget(target);
    rec.start();
  }

  async function handleAsk(e: React.FormEvent) {
    e.preventDefault();
    setAsking(true);
    setAskError(null);
    const res = await askAssistantAction({
      question,
      machineId: machineId || null,
    });
    setAsking(false);
    if (!res.ok) {
      setAskError(res.error);
      return;
    }
    setReply(res.data);
    router.refresh();
  }

  function handleCardFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCardFileName(file.name);
    setCardMimeType(file.type || "image/jpeg");
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCardImageBase64(reader.result);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleExtractCard(e: React.FormEvent) {
    e.preventDefault();
    setExtractingCard(true);
    setCardError(null);
    setLeadSavedId(null);
    const res = await extractBusinessCardAction({
      rawText: cardText,
      imageBase64: cardImageBase64,
      mimeType: cardMimeType,
    });
    setExtractingCard(false);
    if (!res.ok) {
      setCardError(res.error);
      return;
    }
    const d = res.data.draft;
    setLeadName(d.leadName);
    setBusinessName(d.businessName);
    setContactPerson(d.contactPerson);
    setPhone(d.phone);
    setEmail(d.email);
    setCity(d.city);
    setAddress(d.address);
    setProductInterest(d.productInterest);
    setCardProvider(res.data.provider);
  }

  async function handleSaveExtractedLead(e: React.FormEvent) {
    e.preventDefault();
    setSavingLead(true);
    setCardError(null);
    const res = await createLeadAction({
      leadName: leadName || businessName || "Business Card Enquiry",
      businessName,
      contactPerson,
      phone,
      email,
      city,
      address,
      productInterest,
      sourceCode: "customer_visit",
      priority: "medium",
      assignedTo: currentEmployeeId,
      notes: cardText,
    });
    setSavingLead(false);
    if (!res.ok) {
      setCardError(res.error);
      return;
    }
    setLeadSavedId(res.data.id);
    router.refresh();
  }

  async function handleExtractVoice(e: React.FormEvent) {
    e.preventDefault();
    setExtractingVoice(true);
    setVoiceError(null);
    setVoiceSuccess(null);
    const res = await extractVoiceCrmAction({ transcript: voiceTranscript });
    setExtractingVoice(false);
    if (!res.ok) {
      setVoiceError(res.error);
      return;
    }
    setInteractionType(res.data.extracted.interactionType);
    setVoiceSummary(res.data.extracted.summary);
    setFollowUpTitle(res.data.extracted.followUpTitle);
    setVoicePriority(res.data.extracted.priority);
    setDueDays(res.data.extracted.dueDays);
  }

  async function handleCommitVoiceCrm(e: React.FormEvent) {
    e.preventDefault();
    setSavingVoiceCrm(true);
    setVoiceError(null);
    setVoiceSuccess(null);

    const customerId =
      voiceTargetType === "customer" ? voiceCustomerId || null : null;
    const leadId = voiceTargetType === "lead" ? voiceLeadId || null : null;

    const intRes = await logInteractionAction({
      customerId,
      leadId,
      interactionType,
      summary: voiceSummary || voiceTranscript.slice(0, 140),
      details: voiceTranscript,
    });

    if (!intRes.ok) {
      setSavingVoiceCrm(false);
      setVoiceError(intRes.error);
      return;
    }

    const dueAt = new Date(Date.now() + dueDays * 24 * 60 * 60 * 1000).toISOString();
    const fuRes = await createFollowUpAction({
      title: followUpTitle || voiceSummary || "Follow up",
      description: voiceTranscript,
      customerId,
      leadId,
      assignedTo: currentEmployeeId,
      dueAt,
      priority: voicePriority,
    });

    setSavingVoiceCrm(false);
    if (!fuRes.ok) {
      setVoiceError(fuRes.error);
      return;
    }

    setVoiceSuccess(
      "Logged customer interaction and scheduled follow-up task in CRM."
    );
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Copilot & Smart Intake"
        description="Grounded technical troubleshooting with cited KB/machine records, Business Card OCR lead capture, and Voice-to-CRM logging."
        actions={
          <div className="flex items-center gap-2">
            <Badge tone={geminiConfigured ? "emerald" : "amber"}>
              <Bot className="mr-1 h-3.5 w-3.5" strokeWidth={1.5} />
              {geminiConfigured
                ? "Gemini 4 Hydrogen Active"
                : "Local Grounded Mode (set GEMINI_API_KEY for LLM)"}
            </Badge>
            <Link
              href="/intelligence/predictive"
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border-default bg-surface px-3 text-xs font-medium text-text-primary hover:bg-subtle"
            >
              Predictive Maintenance
            </Link>
          </div>
        }
      />

      <Tabs
        activeTab={activeTab}
        onChange={setActiveTab}
        items={[
          { id: "assistant", label: "Technical & Business Q&A" },
          { id: "card_ocr", label: "Business Card -> Lead" },
          { id: "voice_crm", label: "Voice / Notes -> CRM" },
        ]}
      />

      {activeTab === "assistant" ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Bot className="h-4 w-4 text-brand-accent" />
                  Ask Grounded Company Copilot
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={handleAsk} className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-text-secondary">
                        Question, Error Code, or Symptom *
                      </label>
                      <Input
                        value={question}
                        onChange={(e) => setQuestion(e.target.value)}
                        placeholder="e.g. How to troubleshoot ERR-014 white ink dropout on DTF TX-600?"
                        required
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-text-secondary">
                        Machine Context (Optional)
                      </label>
                      <Select
                        value={machineId}
                        onChange={(e) => setMachineId(e.target.value)}
                      >
                        <option value="">All Company Records</option>
                        {machines.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.machine_code} · {m.model_name}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" size="sm" disabled={asking}>
                      <Send className="h-3.5 w-3.5" />
                      {asking ? "Searching Company Records..." : "Ask Assistant"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => toggleDictation("assistant")}
                    >
                      {listeningTarget === "assistant" ? (
                        <>
                          <MicOff className="h-3.5 w-3.5 text-red-600" />
                          Stop Listening
                        </>
                      ) : (
                        <>
                          <Mic className="h-3.5 w-3.5" />
                          Dictate
                        </>
                      )}
                    </Button>
                  </div>
                </form>

                {askError ? (
                  <p className="rounded bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/50 dark:text-red-300">
                    {askError}
                  </p>
                ) : null}

                {reply ? (
                  <div className="space-y-4 rounded-lg border border-border-default bg-canvas p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-text-primary">
                        Grounded Response
                      </span>
                      <Badge tone="blue">{reply.provider}</Badge>
                    </div>
                    {reply.fallbackReason ? (
                      <p className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300">
                        {reply.fallbackReason}
                      </p>
                    ) : null}
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-text-secondary">
                      {reply.answer}
                    </p>

                    {reply.citations.length > 0 ? (
                      <div className="space-y-2 border-t border-border-default pt-3">
                        <p className="text-xs font-semibold text-text-muted">
                          Referenced Company Records ({reply.citations.length})
                        </p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {reply.citations.map((c) => (
                            <Link
                              key={`${c.kind}-${c.code}`}
                              href={c.href}
                              className="flex items-start justify-between gap-2 rounded-md border border-border-default bg-surface p-2.5 text-xs hover:border-border-strong"
                            >
                              <div className="min-w-0">
                                <p className="font-mono text-[11px] text-brand-accent">
                                  {c.code} · {c.kind.replace(/_/g, " ")}
                                </p>
                                <p className="truncate font-semibold text-text-primary">
                                  {c.title}
                                </p>
                                <p className="line-clamp-1 text-text-muted">
                                  {c.snippet}
                                </p>
                              </div>
                              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-text-muted" />
                            </Link>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Recent Queries (Audit Log)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {recentLogs.length === 0 ? (
                <p className="text-text-muted">
                  Your assistant queries and citations are logged here automatically.
                </p>
              ) : (
                recentLogs.map((l) => (
                  <div
                    key={l.id}
                    className="rounded-md border border-border-default p-2.5"
                  >
                    <p className="font-medium text-text-primary">
                      {l.prompt_summary}
                    </p>
                    <p className="mt-0.5 text-[11px] text-text-muted">
                      {l.provider} · {new Date(l.created_at).toLocaleString()}
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {activeTab === "card_ocr" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-text-muted" />
                Step 1 · Scan or Paste Business Card
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleExtractCard} className="space-y-3 text-xs">
                <div>
                  <label className="mb-1 block font-medium text-text-secondary">
                    Upload Card Photo (Optional; uses Gemini Multimodal OCR if configured)
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-border-strong bg-canvas px-3 py-3 hover:bg-subtle/60">
                    <Upload className="h-4 w-4 text-text-muted" />
                    <span className="text-text-secondary">
                      {cardFileName || "Choose JPG / PNG / WebP card photo"}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleCardFileChange}
                      className="hidden"
                    />
                  </label>
                </div>

                <div>
                  <label className="mb-1 block font-medium text-text-secondary">
                    Card Text / OCR Paste
                  </label>
                  <Textarea
                    rows={5}
                    value={cardText}
                    onChange={(e) => setCardText(e.target.value)}
                    placeholder={"Rohan Mehta\nDirector, Spectrum Apparel Prints Pvt Ltd\n+91 98201 44510 · rohan@spectrumprints.in\nTirupur, Tamil Nadu\nInterested in 60cm DTF Printer"}
                  />
                </div>

                {cardError ? (
                  <p className="rounded bg-red-50 px-3 py-2 text-red-700 dark:bg-red-950/50 dark:text-red-300">
                    {cardError}
                  </p>
                ) : null}

                <Button type="submit" size="sm" disabled={extractingCard}>
                  <Bot className="h-4 w-4" strokeWidth={1.5} />
                  {extractingCard ? "Extracting..." : "Extract Lead Fields"}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Step 2 · Review &amp; Save Lead to CRM</CardTitle>
              {cardProvider ? <Badge tone="blue">{cardProvider}</Badge> : null}
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleSaveExtractedLead}
                className="space-y-3 text-xs"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-text-secondary">
                      Lead Title *
                    </label>
                    <Input
                      value={leadName}
                      onChange={(e) => setLeadName(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-text-secondary">
                      Business Name
                    </label>
                    <Input
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-text-secondary">
                      Contact Person
                    </label>
                    <Input
                      value={contactPerson}
                      onChange={(e) => setContactPerson(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-text-secondary">Phone</label>
                    <Input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-text-secondary">Email</label>
                    <Input
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-text-secondary">City</label>
                    <Input
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-text-secondary">
                    Machine / Product Interest
                  </label>
                  <Input
                    value={productInterest}
                    onChange={(e) => setProductInterest(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-text-secondary">
                    Address
                  </label>
                  <Input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </div>

                {leadSavedId ? (
                  <div className="flex items-center justify-between rounded bg-emerald-50 px-3 py-2 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                    <span>Lead created in Sales CRM!</span>
                    <Link
                      href={`/crm/leads?lead=${leadSavedId}`}
                      className="font-semibold underline"
                    >
                      Open Lead
                    </Link>
                  </div>
                ) : null}

                <Button
                  type="submit"
                  size="sm"
                  disabled={!canCreateCrm || savingLead}
                >
                  {savingLead ? "Saving Lead..." : "Create Lead in CRM"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {activeTab === "voice_crm" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Mic className="h-4 w-4 text-text-muted" />
                Step 1 · Dictate or Paste Call / Visit Notes
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleExtractVoice} className="space-y-3 text-xs">
                <Textarea
                  rows={6}
                  value={voiceTranscript}
                  onChange={(e) => setVoiceTranscript(e.target.value)}
                  placeholder="Example: Visited Spectrum Apparel plant today to inspect fabric roll workflow. They want a live sample demo on the 60cm DTF machine tomorrow at 3 PM and asked us to send a formal quotation."
                  required
                />
                {voiceError ? (
                  <p className="rounded bg-red-50 px-3 py-2 text-red-700 dark:bg-red-950/50 dark:text-red-300">
                    {voiceError}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" size="sm" disabled={extractingVoice}>
                    <Bot className="h-4 w-4" strokeWidth={1.5} />
                    {extractingVoice
                      ? "Structuring..."
                      : "Structure into Interaction & Follow-up"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => toggleDictation("voice")}
                  >
                    {listeningTarget === "voice" ? (
                      <>
                        <MicOff className="h-3.5 w-3.5 text-red-600" />
                        Stop Recording
                      </>
                    ) : (
                      <>
                        <Mic className="h-3.5 w-3.5" />
                        Record Voice
                      </>
                    )}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Step 2 · Link Record &amp; Save to CRM</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCommitVoiceCrm} className="space-y-3 text-xs">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-text-secondary">
                      Link To
                    </label>
                    <Select
                      value={voiceTargetType}
                      onChange={(e) =>
                        setVoiceTargetType(
                          e.target.value as "customer" | "lead"
                        )
                      }
                    >
                      <option value="customer">Customer Account</option>
                      <option value="lead">Sales Lead</option>
                    </Select>
                  </div>
                  <div>
                    <label className="mb-1 block text-text-secondary">
                      {voiceTargetType === "customer" ? "Customer" : "Lead"}
                    </label>
                    {voiceTargetType === "customer" ? (
                      <Select
                        value={voiceCustomerId}
                        onChange={(e) => setVoiceCustomerId(e.target.value)}
                      >
                        <option value="">Unlinked</option>
                        {customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.business_name} ({c.customer_code})
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Select
                        value={voiceLeadId}
                        onChange={(e) => setVoiceLeadId(e.target.value)}
                      >
                        <option value="">Unlinked</option>
                        {leads.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.lead_code} · {l.lead_name}
                          </option>
                        ))}
                      </Select>
                    )}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-text-secondary">
                      Interaction Type
                    </label>
                    <Select
                      value={interactionType}
                      onChange={(e) => setInteractionType(e.target.value)}
                    >
                      <option value="call">Phone Call</option>
                      <option value="meeting">Meeting</option>
                      <option value="visit">Site Visit</option>
                      <option value="demo">Product Demo</option>
                      <option value="discussion">Technical Discussion</option>
                      <option value="note">Note</option>
                    </Select>
                  </div>
                  <div>
                    <label className="mb-1 block text-text-secondary">
                      Follow-up Priority / Due (Days)
                    </label>
                    <div className="flex gap-2">
                      <Select
                        value={voicePriority}
                        onChange={(e) => setVoicePriority(e.target.value)}
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                        <option value="urgent">Urgent</option>
                      </Select>
                      <Input
                        type="number"
                        min={0}
                        max={90}
                        value={dueDays}
                        onChange={(e) =>
                          setDueDays(Math.max(0, Number(e.target.value) || 0))
                        }
                        className="w-20"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-text-secondary">
                    Interaction Summary *
                  </label>
                  <Input
                    value={voiceSummary}
                    onChange={(e) => setVoiceSummary(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-text-secondary">
                    Next Follow-up Title *
                  </label>
                  <Input
                    value={followUpTitle}
                    onChange={(e) => setFollowUpTitle(e.target.value)}
                    required
                  />
                </div>

                {voiceSuccess ? (
                  <p className="rounded bg-emerald-50 px-3 py-2 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                    {voiceSuccess}
                  </p>
                ) : null}

                <Button
                  type="submit"
                  size="sm"
                  disabled={!canCreateCrm || savingVoiceCrm}
                >
                  {savingVoiceCrm
                    ? "Saving..."
                    : "Log Interaction & Schedule Follow-up"}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
