"use client";

import { useEffect, useRef, useState } from "react";

type TicketResult = {
  branchName: string;
  commitMessage: string;
  prTitle: string;
  prDescription: string;
};

const FIELDS: {
  key: keyof TicketResult;
  label: string;
  description: string;
  mono?: boolean;
  rows?: number;
}[] = [
  {
    key: "branchName",
    label: "Branch name",
    description: "Git branch for your ticket (no prefix)",
    mono: true,
    rows: 1,
  },
  {
    key: "commitMessage",
    label: "Commit message",
    description: "Direct commit message (no prefix)",
    mono: true,
    rows: 2,
  },
  {
    key: "prTitle",
    label: "PR title",
    description: "Concise summary for review",
    rows: 1,
  },
  {
    key: "prDescription",
    label: "PR description",
    description: "Markdown overview and test plan",
    rows: 7,
  },
];

// Single-quote for POSIX shells so AI-generated text can't run `$(...)` or backticks when pasted.
const shellQuote = (s: string) => `'${s.replace(/'/g, "'\\''")}'`;

function Icon({ children }: { children: React.ReactNode }) {
  return (
    <svg
      className="h-4 w-4 shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const CopyIcon = () => (
  <Icon>
    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </Icon>
);
const CheckIcon = () => (
  <Icon>
    <polyline points="20 6 9 17 4 12" />
  </Icon>
);
const MicIcon = () => (
  <Icon>
    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
    <line x1="12" y1="19" x2="12" y2="22" />
  </Icon>
);
const UploadIcon = () => (
  <Icon>
    <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" />
    <path d="M12 12v9" />
    <path d="m16 16-4-4-4 4" />
  </Icon>
);
const TerminalIcon = () => (
  <Icon>
    <polyline points="4 17 10 11 4 5" />
    <line x1="12" y1="19" x2="20" y2="19" />
  </Icon>
);
const SpinnerIcon = () => (
  <svg className="h-4 w-4 shrink-0 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
  </svg>
);

const CARD = "rounded-xl border border-line bg-card p-5";
const FIELD =
  "w-full rounded-lg border border-line bg-page p-3 text-sm text-fg outline-none placeholder:text-fg3 focus:border-fg3 resize-y";
const BTN_PRIMARY =
  "inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-fg px-4 text-sm font-medium text-page hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";
const BTN_SMALL =
  "inline-flex h-8 items-center gap-2 rounded-lg border border-line bg-raised px-3 text-xs font-medium text-fg hover:border-fg3 disabled:cursor-not-allowed disabled:opacity-50";
const BTN_TERMINAL =
  "inline-flex h-8 items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 text-xs font-medium text-[#ededed] hover:bg-white/10";

export default function Home() {
  // File and its preview URL live in one state so the URL is created/revoked in handlers, not effects.
  const [picked, setPicked] = useState<{ file: File; url: string } | null>(null);
  const image = picked?.file ?? null;
  const preview = picked?.url ?? null;
  function setImage(file: File | null) {
    if (picked) URL.revokeObjectURL(picked.url);
    setPicked(file ? { file, url: URL.createObjectURL(file) } : null);
  }
  const [description, setDescription] = useState("");
  const [result, setResult] = useState<TicketResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const descTextareaRef = useRef<HTMLTextAreaElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingRef = useRef(false); // true from click until the recorder has fully stopped
  const sessionRef = useRef(0); // bumped by Clear so late recorder results are ignored
  const scanRef = useRef(0); // bumped to invalidate an in-flight scan
  // Latched on Generate so editing the description afterwards doesn't flip back to one column.
  const [hasScanned, setHasScanned] = useState(false);

  const isTwoColumn = Boolean(image || loading || result || isTranscribing || hasScanned);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  async function startRecording() {
    if (recordingRef.current) return; // ignore double-clicks while the permission prompt is open
    recordingRef.current = true;
    setError("");
    const session = sessionRef.current;
    let stream: MediaStream | undefined;
    const stopTracks = () => stream?.getTracks().forEach((track) => track.stop());
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (session !== sessionRef.current) {
        // Cleared while the permission prompt was open.
        stopTracks();
        recordingRef.current = false;
        return;
      }
      audioChunksRef.current = [];

      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onerror = () => {
        stopTracks();
        recordingRef.current = false;
        setIsRecording(false);
        setError("Recording failed. Please try again.");
      };

      recorder.onstop = async () => {
        stopTracks();
        recordingRef.current = false;
        if (session !== sessionRef.current) return;

        const audioBlob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });

        if (audioBlob.size === 0) {
          setError("No audio captured.");
          return;
        }

        setIsTranscribing(true);
        try {
          const fd = new FormData();
          fd.append("audio", audioBlob, "recording.webm");

          const res = await fetch("/api/transcribe", {
            method: "POST",
            body: fd,
          });
          const data = await res.json();
          if (session !== sessionRef.current) return;
          if (!res.ok) throw new Error(data.error || "Failed to transcribe audio.");

          if (data.text) {
            setDescription((prev) => (prev ? `${prev.trim()} ${data.text} ` : `${data.text} `));
          }
        } catch (err) {
          if (session !== sessionRef.current) return;
          setError(err instanceof Error ? err.message : "Voice transcription failed.");
        } finally {
          if (session === sessionRef.current) setIsTranscribing(false);
        }
      };

      recorder.start();
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
    } catch {
      stopTracks();
      recordingRef.current = false;
      setError("Microphone permission denied or not supported.");
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  }

  function toggleVoice() {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  }

  useEffect(() => {
    if (isTwoColumn && !image && descTextareaRef.current) {
      const el = descTextareaRef.current;
      if (document.activeElement !== el) {
        el.focus();
        const len = el.value.length;
        el.setSelectionRange(len, len);
      }
    }
  }, [isTwoColumn, image]);

  function cancelScan() {
    scanRef.current++;
    setLoading(false);
  }

  function validateAndSetFile(file?: File) {
    // Cancelled file dialog or non-file drag: keep the current image.
    if (!file) return;

    cancelScan();
    setError("");
    setResult(null);
    setCopiedKey(null);

    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(file.type)) {
      setError("Please select a JPEG, PNG, or WebP image.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError("File exceeds 5 MB limit.");
      return;
    }

    setDescription("");
    setImage(file);
  }

  function handleDescriptionChange(value: string) {
    cancelScan();
    setError("");
    setResult(null);
    setCopiedKey(null);
    setDescription(value);
    if (value.trim()) setImage(null);
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    validateAndSetFile(e.target.files?.[0]);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
    validateAndSetFile(e.dataTransfer.files?.[0]);
  }

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(true);
  }

  function handleDragLeave(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
  }

  async function handleScan() {
    if (!image && !description.trim()) {
      setError("Please upload a ticket screenshot or enter a description first.");
      return;
    }

    const scanId = ++scanRef.current;
    setHasScanned(true);
    setLoading(true);
    setError("");
    setResult(null);
    setCopiedKey(null);

    try {
      const formData = new FormData();
      if (image) formData.append("image", image);
      else formData.append("description", description.trim());

      const res = await fetch("/api/scan-ticket", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (scanId !== scanRef.current) return; // cleared or edited while scanning
      if (!res.ok) {
        throw new Error(data.error || "Unable to analyze ticket.");
      }

      const cleanBranch = (data.branchName || "").replace(/^(feat|fix|chore|bug|refactor|docs|test)\//i, "");
      const cleanCommit = (data.commitMessage || "").replace(/^(feat|fix|chore|bug|refactor|docs|test)(\([^)]*\))?:\s*/i, "");

      setResult({
        ...data,
        branchName: cleanBranch,
        commitMessage: cleanCommit,
      });
    } catch (err) {
      if (scanId !== scanRef.current) return;
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      if (scanId === scanRef.current) setLoading(false);
    }
  }

  function updateField(key: keyof TicketResult, val: string) {
    setResult((prev) => (prev ? { ...prev, [key]: val } : prev));
  }

  async function copyText(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2000);
    } catch {
      setError("Copy failed. Please copy manually.");
    }
  }

  async function copyAll() {
    if (!result) return;
    const full = FIELDS.map((f) => `### ${f.label}\n${result[f.key]}`).join("\n\n");
    await copyText(full, "all");
  }

  function resetAll() {
    sessionRef.current++;
    cancelScan();
    setHasScanned(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    setIsTranscribing(false);
    setImage(null);
    setDescription("");
    setResult(null);
    setError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  const voiceButton = (
    <button type="button" onClick={toggleVoice} disabled={isTranscribing} className={BTN_SMALL}>
      {isRecording ? <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-danger" /> : <MicIcon />}
      {isRecording ? "Stop recording" : isTranscribing ? "Transcribing" : "Speak"}
    </button>
  );

  const copyButton = (copied: boolean, onClick: () => void, label: string, className = BTN_SMALL) => (
    <button type="button" onClick={onClick} className={`${className} ${copied ? "text-accent!" : ""}`}>
      {copied ? <CheckIcon /> : <CopyIcon />}
      <span>{copied ? "Copied" : label}</span>
    </button>
  );

  const errorBox = error && (
    <div className="mt-4 rounded-lg border border-danger/30 bg-danger/10 p-3 text-xs text-danger">{error}</div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-page text-fg">
      <header className="sticky top-0 z-20 border-b border-line bg-page">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-6">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-fg text-page">
              <Icon>
                <circle cx="18" cy="18" r="3" />
                <circle cx="6" cy="6" r="3" />
                <path d="M13 6h3a2 2 0 0 1 2 2v7" />
                <line x1="6" y1="9" x2="6" y2="21" />
              </Icon>
            </div>
            <span className="text-base font-medium">AI Ticket-to-PR</span>
          </div>

          <span className="inline-flex items-center gap-2 font-mono text-xs text-fg3">
            <span className="h-2 w-2 rounded-full bg-accent" />
            Gemini 2.5 Flash
          </span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-8">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleFileChange}
          className="hidden"
          id="ticket-upload"
        />

        {!isTwoColumn ? (
          <div className="mx-auto max-w-xl pb-12 pt-8">
            <div className="mb-8">
              <h1 className="text-3xl font-medium tracking-tight sm:text-4xl">From ticket to ready-to-merge PR</h1>
              <p className="mt-3 max-w-md text-sm leading-5 text-fg2">
                Upload a ticket from Jira, Linear or GitHub, or describe it. You get a branch name, a commit message and a PR description.
              </p>
            </div>

            <div className={CARD}>
              <label
                htmlFor="ticket-upload"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDrop={handleDrop}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed p-10 ${
                  isDragging ? "border-fg3 bg-raised" : "border-fg3/50 bg-page hover:border-fg3"
                }`}
              >
                <span className="mb-3 text-fg3">
                  <UploadIcon />
                </span>
                <p className="text-sm font-medium">Upload or drop a ticket screenshot</p>
                <p className="mt-1 text-xs text-fg3">PNG, JPG or WebP, up to 5 MB</p>
              </label>

              <div className="my-5 flex items-center gap-3 text-xs text-fg3">
                <span className="h-px flex-1 bg-line" />
                Or describe it
                <span className="h-px flex-1 bg-line" />
              </div>

              <div className="flex items-center justify-between">
                <label htmlFor="ticket-description" className="text-sm font-medium">
                  Ticket description
                </label>
                {voiceButton}
              </div>
              <textarea
                id="ticket-description"
                value={description}
                onChange={(e) => handleDescriptionChange(e.target.value)}
                placeholder="What needs to be built or fixed"
                rows={5}
                maxLength={10000}
                className={`mt-2 ${FIELD}`}
              />
              <button
                type="button"
                onClick={handleScan}
                disabled={!description.trim() || loading}
                className={`mt-4 ${BTN_PRIMARY}`}
              >
                Generate PR details
              </button>

              {errorBox}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:sticky lg:top-20 lg:col-span-5">
              <div className={CARD}>
                <div className="flex items-center justify-between border-b border-line pb-4">
                  <h2 className="text-sm font-medium">{image ? "Ticket screenshot" : "Ticket description"}</h2>
                  <div className="flex items-center gap-4 text-xs">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-fg2 hover:text-fg"
                    >
                      Change
                    </button>
                    <button type="button" onClick={resetAll} className="text-fg2 hover:text-danger">
                      Clear
                    </button>
                  </div>
                </div>

                {image ? (
                  <>
                    {preview && (
                      <div className="mt-4 flex max-h-[460px] items-center justify-center overflow-hidden rounded-lg border border-line bg-page p-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={preview}
                          alt="Ticket screenshot preview"
                          className="max-h-[440px] w-full rounded object-contain"
                        />
                      </div>
                    )}
                    <div className="mt-3 flex items-center justify-between text-xs text-fg3">
                      <span className="max-w-[220px] truncate font-mono">{image.name}</span>
                      <span className="font-mono tabular-nums">{(image.size / (1024 * 1024)).toFixed(2)} MB</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="mt-4 flex items-center justify-between">
                      <span className="text-xs text-fg3">Type or dictate</span>
                      {voiceButton}
                    </div>
                    <textarea
                      ref={descTextareaRef}
                      aria-label="Ticket description"
                      value={description}
                      onChange={(e) => handleDescriptionChange(e.target.value)}
                      rows={10}
                      maxLength={10000}
                      className={`mt-2 ${FIELD}`}
                    />
                  </>
                )}

                <button type="button" onClick={handleScan} disabled={loading} className={`mt-4 ${BTN_PRIMARY}`}>
                  {loading ? (
                    <>
                      <SpinnerIcon />
                      <span>Reading ticket</span>
                    </>
                  ) : (
                    <span>{result ? "Regenerate PR details" : "Generate PR details"}</span>
                  )}
                </button>

                {error && (
                  <div className="mt-4 rounded-lg border border-danger/30 bg-danger/10 p-3 text-xs text-danger">
                    {error}
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-4 lg:col-span-7">
              {loading && (
                <div className={`${CARD} flex items-center gap-3 p-8`}>
                  <span className="text-fg3">
                    <SpinnerIcon />
                  </span>
                  <div>
                    <h3 className="text-sm font-medium">Reading ticket</h3>
                    <p className="mt-1 text-xs text-fg3">Writing the branch name, commit message and PR description</p>
                  </div>
                </div>
              )}

              {!loading && !result && (
                <div className="rounded-xl border border-dashed border-fg3/50 p-12 text-center">
                  <span className="mb-3 inline-block text-fg3">
                    <TerminalIcon />
                  </span>
                  <h3 className="text-sm font-medium">Nothing generated yet</h3>
                  <p className="mx-auto mt-1 max-w-sm text-xs leading-4 text-fg3">
                    Select Generate PR details to get a branch name, a commit message and a PR description for this ticket.
                  </p>
                </div>
              )}

              {result && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-2 text-xs text-accent">
                        <span className="h-2 w-2 rounded-full bg-accent" />
                        Ready
                      </span>
                      <h2 className="text-sm font-medium">Review and copy</h2>
                    </div>
                    {copyButton(copiedKey === "all", copyAll, "Copy all")}
                  </div>

                  {/* The one rich moment: the commands, colored like a terminal. */}
                  <div className="rounded-xl border border-line bg-[#0f0f10] p-4">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <span className="font-mono text-xs text-[#85858b]">Git commands</span>
                      {copyButton(
                        copiedKey === "git-commands",
                        () =>
                          copyText(
                            [
                              `git checkout -b ${shellQuote(result.branchName)}`,
                              `git add .`,
                              `git commit -m ${shellQuote(result.commitMessage)}`,
                              `git push -u origin ${shellQuote(result.branchName)}`,
                            ].join("\n"),
                            "git-commands"
                          ),
                        "Copy commands",
                        BTN_TERMINAL
                      )}
                    </div>

                    <pre className="overflow-x-auto font-mono text-sm leading-6 text-[#a1a1a6]">
                      <code>
                        <span className="text-[#85858b]">$ </span>
                        <span className="text-[#ededed]">git</span> checkout -b{" "}
                        <span className="text-[#4cc38a]">{result.branchName}</span>
                        {"\n"}
                        <span className="text-[#85858b]">$ </span>
                        <span className="text-[#ededed]">git</span> add .{"\n"}
                        <span className="text-[#85858b]">$ </span>
                        <span className="text-[#ededed]">git</span> commit -m{" "}
                        <span className="text-[#4cc38a]">&quot;{result.commitMessage}&quot;</span>
                        {"\n"}
                        <span className="text-[#85858b]">$ </span>
                        <span className="text-[#ededed]">git</span> push -u origin{" "}
                        <span className="text-[#4cc38a]">{result.branchName}</span>
                      </code>
                    </pre>
                  </div>

                  <div className="grid gap-4">
                    {FIELDS.map((field) => (
                      <div key={field.key} className={CARD}>
                        <div className="mb-3 flex items-center justify-between gap-3">
                          <div>
                            <label htmlFor={field.key} className="text-sm font-medium">
                              {field.label}
                            </label>
                            <p className="text-xs text-fg3">{field.description}</p>
                          </div>
                          {copyButton(copiedKey === field.key, () => copyText(result[field.key], field.key), "Copy")}
                        </div>

                        <textarea
                          id={field.key}
                          value={result[field.key]}
                          onChange={(e) => updateField(field.key, e.target.value)}
                          rows={field.rows || 2}
                          className={`${FIELD} leading-5 ${field.mono ? "font-mono" : ""}`}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-line py-4 text-center text-xs text-fg3">Powered by Google Gemini</footer>
    </div>
  );
}
