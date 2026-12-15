"use client";

import { useState } from "react";
import {
  CandidateShell,
  Eyebrow,
} from "@/components/candidate/candidate-shell";
import { candidateCopy } from "@/components/candidate/candidate-copy";

type Status = {
  id: string;
  jobTitle: string;
  status: string;
  submittedAt: string;
  actionRequired?: "clarification" | "resume_correction";
  message?: string;
};

export default function StatusPage() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [requested, setRequested] = useState(false);
  const [verified, setVerified] = useState(false);
  const [statuses, setStatuses] = useState<Status[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyRequestId, setBusyRequestId] = useState("");
  const [replies, setReplies] = useState<Record<string, string>>({});

  async function requestCode() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/profiles/code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const value = await response.json();
      if (!response.ok)
        throw new Error(value.message || "A code could not be requested.");
      setRequested(true);
      setMessage(
        "If a saved profile is available, we may send a one-time code. If no code arrives, continue with your details.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "A code could not be requested.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/profiles/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code }),
      });
      const value = await response.json();
      if (!response.ok)
        throw new Error(value.message || "That code could not be verified.");
      setStatuses(value.statuses ?? []);
      setVerified(true);
      setCode("");
      setMessage(
        "Email verified. Here are the referral requests associated with this address.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "That code could not be verified.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function updateRequest(
    item: Status,
    action: "clarification_response" | "withdraw",
  ) {
    if (
      action === "withdraw" &&
      !window.confirm(
        "Withdraw this referral request? This can’t be undone here.",
      )
    )
      return;
    setBusyRequestId(item.id);
    setMessage("");
    try {
      const response = await fetch(
        `/api/status/${encodeURIComponent(item.id)}`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            ...(action === "clarification_response"
              ? { message: replies[item.id] ?? "" }
              : {}),
          }),
        },
      );
      const value = await response.json();
      if (!response.ok)
        throw new Error(value.message || "That update could not be saved.");
      setStatuses((current) =>
        current.map((status) =>
          status.id === item.id ? { ...status, ...value.status } : status,
        ),
      );
      setReplies((current) => ({ ...current, [item.id]: "" }));
      setMessage(
        action === "withdraw"
          ? "Your request was withdrawn."
          : "Thanks, your reply is in.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "That update could not be saved.",
      );
    } finally {
      setBusyRequestId("");
    }
  }

  async function replaceResume(item: Status, file: File) {
    setBusyRequestId(item.id);
    setMessage("");
    const form = new FormData();
    form.set("file", file);
    try {
      const response = await fetch(
        `/api/status/${encodeURIComponent(item.id)}/resume`,
        {
          method: "POST",
          credentials: "same-origin",
          body: form,
        },
      );
      const value = await response.json();
      if (!response.ok)
        throw new Error(value.message || "The resume could not be updated.");
      setStatuses((current) =>
        current.map((status) =>
          status.id === item.id ? { ...status, ...value.status } : status,
        ),
      );
      setMessage(
        value.readiness?.ready
          ? "Your updated resume is in."
          : "The resume needs readable name, email, and phone details. Please check the file and try again.",
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "The resume could not be updated.",
      );
    } finally {
      setBusyRequestId("");
    }
  }

  return (
    <CandidateShell>
      <section className="mx-auto max-w-3xl px-5 pt-10 pb-10 sm:px-8 sm:pt-16">
        <Eyebrow>Check my status</Eyebrow>
        <h1 className="mt-4 font-serif text-5xl leading-tight tracking-[-0.04em] text-[#142b4b]">
          {candidateCopy.status.heading}
        </h1>
        {!verified ? (
          <div className="mt-8 rounded-2xl border border-[#dce5ef] bg-white p-6">
            <p className="leading-7 text-[#526174]">
              {candidateCopy.status.support} I&apos;ll send a one-time code to
              confirm it&apos;s yours before showing your requests.
            </p>
            <label className="mt-5 block text-sm font-semibold text-[#294c78]">
              Email address
              <input
                className="mt-2 min-h-11 w-full rounded-xl border border-[#c9d6e4] bg-white px-3 text-sm font-normal text-[#172338] outline-none focus:border-[#2456c7] focus:ring-2 focus:ring-[#2456c7]/15"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            {!requested ? (
              <button
                type="button"
                disabled={busy || !email.trim()}
                onClick={() => void requestCode()}
                className="mt-4 min-h-11 rounded-full bg-[#2456c7] px-5 text-sm font-semibold text-white disabled:opacity-60"
              >
                {busy ? "Sending…" : "Send a one-time code"}
              </button>
            ) : (
              <div className="mt-4 flex flex-wrap items-end gap-3">
                <label className="block text-sm font-semibold text-[#294c78]">
                  One-time code
                  <input
                    className="mt-2 min-h-11 w-44 rounded-xl border border-[#c9d6e4] bg-white px-3 text-sm font-normal text-[#172338] outline-none focus:border-[#2456c7] focus:ring-2 focus:ring-[#2456c7]/15"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={code}
                    onChange={(event) =>
                      setCode(event.target.value.replace(/\D/g, ""))
                    }
                  />
                </label>
                <button
                  type="button"
                  disabled={busy || code.length !== 6}
                  onClick={() => void verifyCode()}
                  className="min-h-11 rounded-full bg-[#2456c7] px-5 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {busy ? "Checking…" : "Verify email"}
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            {statuses.length ? (
              statuses.map((item) => (
                <article
                  key={item.id}
                  className="rounded-2xl border border-[#dce5ef] bg-white p-5"
                >
                  <h2 className="font-semibold text-[#142b4b]">
                    {item.jobTitle}
                  </h2>
                  <p className="mt-2 text-sm text-[#526174]">
                    {candidateCopy.status.labels[item.status] ?? "Under review"}
                  </p>
                  <p className="mt-2 text-sm leading-6 text-[#637287]">
                    {candidateCopy.status.details[item.status] ??
                      "I’ll update you here when there’s news."}
                  </p>
                  {item.message && (
                    <p className="mt-3 rounded-xl bg-[#f2f8ff] px-4 py-3 text-sm leading-6 text-[#405a76]">
                      {item.message}
                    </p>
                  )}
                  <p className="mt-3 text-xs text-[#637287]">
                    Updated {new Date(item.submittedAt).toLocaleDateString()}
                  </p>
                  {item.actionRequired === "clarification" && (
                    <div className="mt-4 border-t border-[#edf2f7] pt-4">
                      <label className="block text-sm font-semibold text-[#294c78]">
                        Reply to my question
                        <textarea
                          className="mt-2 min-h-24 w-full rounded-xl border border-[#c9d6e4] bg-white px-3 py-2 text-sm font-normal text-[#172338] outline-none focus:border-[#2456c7] focus:ring-2 focus:ring-[#2456c7]/15"
                          maxLength={2000}
                          value={replies[item.id] ?? ""}
                          onChange={(event) =>
                            setReplies((current) => ({
                              ...current,
                              [item.id]: event.target.value,
                            }))
                          }
                        />
                      </label>
                      <button
                        type="button"
                        disabled={
                          busyRequestId === item.id ||
                          !(replies[item.id] ?? "").trim()
                        }
                        onClick={() =>
                          void updateRequest(item, "clarification_response")
                        }
                        className="mt-3 min-h-11 rounded-full bg-[#2456c7] px-5 text-sm font-semibold text-white disabled:opacity-60"
                      >
                        {busyRequestId === item.id
                          ? "Sending…"
                          : "Send my reply"}
                      </button>
                    </div>
                  )}
                  {item.actionRequired === "resume_correction" && (
                    <label className="mt-4 inline-flex min-h-11 cursor-pointer items-center rounded-full bg-[#2456c7] px-5 text-sm font-semibold text-white">
                      {busyRequestId === item.id
                        ? "Updating…"
                        : "Upload updated resume"}
                      <input
                        className="sr-only"
                        type="file"
                        accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        disabled={busyRequestId === item.id}
                        onChange={(event) => {
                          const file = event.currentTarget.files?.[0];
                          if (file) void replaceResume(item, file);
                          event.currentTarget.value = "";
                        }}
                      />
                    </label>
                  )}
                  {[
                    "submitted",
                    "processing",
                    "correction_required",
                    "eligibility_review",
                    "needs_clarification",
                    "ready_for_review",
                  ].includes(item.status) && (
                    <button
                      type="button"
                      disabled={busyRequestId === item.id}
                      onClick={() => void updateRequest(item, "withdraw")}
                      className="mt-4 ml-3 min-h-11 text-sm font-semibold text-[#526174] underline underline-offset-4 disabled:opacity-60"
                    >
                      Withdraw request
                    </button>
                  )}
                </article>
              ))
            ) : (
              <div className="rounded-2xl border border-[#dce5ef] bg-white p-6 text-sm leading-6 text-[#526174]">
                No referral requests are associated with this email yet.
              </div>
            )}
            <p className="rounded-xl bg-[#f2f8ff] px-4 py-3 text-sm leading-6 text-[#526174]">
              Need to correct or remove a request? Contact the employee who
              shared the referral link.
            </p>
          </div>
        )}
        {message && (
          <p
            role="status"
            className="mt-4 rounded-xl bg-[#f2f8ff] px-4 py-3 text-sm leading-6 text-[#526174]"
          >
            {message}
          </p>
        )}
      </section>
    </CandidateShell>
  );
}
