"use client";

import { useState } from "react";
import {
  CandidateShell,
  Eyebrow,
} from "@/components/candidate/candidate-shell";

type Status = {
  id: string;
  jobId: string;
  jobTitle: string;
  status: string;
  submittedAt: string;
};

const labels: Record<string, string> = {
  submitted: "Received",
  processing: "Received",
  correction_required: "Action needed",
  eligibility_review: "Eligibility check",
  needs_clarification: "Eligibility check",
  ready_for_review: "Under review",
  shortlisted: "Under review",
  selected_pending_submission: "Under review",
  referral_confirmed: "Referral submitted",
  not_selected: "Referral not available",
  slot_filled_other: "Referral not available",
};

export default function StatusPage() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [requested, setRequested] = useState(false);
  const [verified, setVerified] = useState(false);
  const [statuses, setStatuses] = useState<Status[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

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

  return (
    <CandidateShell>
      <section className="mx-auto max-w-3xl px-5 pt-10 pb-10 sm:px-8 sm:pt-16">
        <Eyebrow>Request status</Eyebrow>
        <h1 className="mt-4 font-serif text-5xl leading-tight tracking-[-0.04em] text-[#142b4b]">
          A clear update, when you need it.
        </h1>
        {!verified ? (
          <div className="mt-8 rounded-2xl border border-[#dce5ef] bg-white p-6">
            <p className="leading-7 text-[#526174]">
              Enter the email address on your request. A one-time code confirms
              it’s yours before we show your saved details and status. No
              candidate account is needed.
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
                    {labels[item.status] ?? "Under review"}
                  </p>
                  <p className="mt-1 text-xs text-[#637287]">
                    Received {new Date(item.submittedAt).toLocaleDateString()} ·{" "}
                    {item.jobId.replace("EA:", "")}
                  </p>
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
