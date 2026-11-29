"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { normalizeCanonicalJobId } from "@/lib/domain/validation";

type ListingAvailability = {
  canonicalJobId: string;
  status: "open" | "closed" | "unknown";
  checkedAt: string | null;
  source: "official" | "unknown";
  reason: string;
  listing: { canonicalJobId: string } | null;
  referralState?: "available" | "reserved" | "confirmed";
};

const HANDOFF_KEY = "ea-referral-intake-start";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function JobLookup({ initialJobId = "" }: { initialJobId?: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initialJobId);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [tone, setTone] = useState<"error" | "info">("error");
  const [checking, setChecking] = useState(false);

  function showMessage(copy: string, nextTone: "error" | "info") {
    setTone(nextTone);
    setMessage(copy);
  }

  async function resolve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    const canonicalJobId = normalizeCanonicalJobId(value);
    const normalizedEmail = email.trim().toLowerCase();
    if (!canonicalJobId) {
      showMessage(
        "Enter an EA job ID or a valid EA Careers listing link.",
        "error",
      );
      return;
    }
    if (!EMAIL.test(normalizedEmail) || normalizedEmail.length > 254) {
      showMessage(
        "Enter the email address you want to use for this request.",
        "error",
      );
      return;
    }
    if (checking) return;

    setChecking(true);
    setTone("info");
    setMessage("Checking EA Careers…");
    try {
      const response = await fetch("/api/jobs/availability", {
        method: "POST",
        cache: "no-store",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ canonicalJobId }),
      });
      const result = (await response.json()) as ListingAvailability | null;
      if (
        !response.ok ||
        !result ||
        result.canonicalJobId !== canonicalJobId ||
        !["open", "closed", "unknown"].includes(result.status)
      ) {
        showMessage(
          "I couldn’t verify this opening right now. No request was created. Please try again or check EA Careers.",
          "info",
        );
        return;
      }
      if (result.status === "unknown" || result.source !== "official") {
        showMessage(
          "I couldn’t confirm whether this opening is still listed. No request was created. Retry the check or visit EA Careers.",
          "info",
        );
        return;
      }
      if (result.status === "closed") {
        showMessage(
          "This opening may have closed or been removed. Contact the person who shared this link for a current job ID, then come back. No request was created.",
          "info",
        );
        return;
      }
      if (result.referralState === "confirmed") {
        showMessage(
          "I’ve already referred someone for this role and can refer one person per role. Please contact another EA employee about a referral.",
          "info",
        );
        return;
      }
      if (result.referralState === "reserved") {
        showMessage(
          "A referral is being prepared for this role, so requests are temporarily paused.",
          "info",
        );
        return;
      }

      let codeRequested = false;
      let codeMessage = "";
      try {
        const codeResponse = await fetch("/api/profiles/code", {
          method: "POST",
          cache: "no-store",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: normalizedEmail }),
        });
        const codeResult = await codeResponse.json();
        if (codeResponse.ok) {
          codeRequested = true;
          codeMessage = codeResult.message;
        } else {
          codeMessage =
            codeResult.message ||
            "Profile prefill is unavailable. You can continue with the form.";
        }
      } catch {
        codeMessage =
          "Profile prefill is unavailable. You can continue with the form.";
      }

      sessionStorage.setItem(
        HANDOFF_KEY,
        JSON.stringify({
          canonicalJobId,
          email: normalizedEmail,
          codeRequested,
          codeMessage,
        }),
      );
      router.push(`/referral/${canonicalJobId.slice(3)}`);
    } catch {
      showMessage(
        "I couldn’t verify this listing. Please try again later.",
        "info",
      );
    } finally {
      setChecking(false);
    }
  }

  return (
    <div>
      <form onSubmit={resolve} className="grid gap-3" aria-busy={checking}>
        <label className="block text-sm font-semibold text-[#294c78]">
          EA job ID or Careers link
          <input
            className="mt-2 min-h-12 w-full rounded-2xl border border-[#cfdae8] bg-white px-4 text-sm font-normal text-[#233a58] transition outline-none placeholder:text-[#8797aa] focus:border-[#4981d4] focus:ring-4 focus:ring-[#e8f1ff]"
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setMessage("");
            }}
            placeholder="For example, 216652"
            inputMode="url"
            autoComplete="off"
            required
          />
        </label>
        <label className="block text-sm font-semibold text-[#294c78]">
          Email address
          <input
            className="mt-2 min-h-12 w-full rounded-2xl border border-[#cfdae8] bg-white px-4 text-sm font-normal text-[#233a58] transition outline-none placeholder:text-[#8797aa] focus:border-[#4981d4] focus:ring-4 focus:ring-[#e8f1ff]"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setMessage("");
            }}
            placeholder="you@example.com"
            required
          />
        </label>
        <button
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[#2456c7] px-6 text-sm font-semibold text-white transition hover:bg-[#1b46aa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2456c7] disabled:cursor-wait disabled:opacity-70 sm:w-fit sm:rounded-full"
          type="submit"
          disabled={checking}
        >
          {checking && (
            <span
              aria-hidden="true"
              className="size-3 rounded-full border-2 border-white/50 border-t-white motion-safe:animate-spin"
            />
          )}
          {checking ? "Checking…" : "Check role and continue"}
        </button>
      </form>
      {message && (
        <p
          className={`mt-3 rounded-xl px-4 py-3 text-xs leading-5 ${tone === "info" ? "border border-[#d7e8f8] bg-[#f1f8ff] text-[#496681]" : "border border-[#f2d7d0] bg-[#fff6f3] text-[#844936]"}`}
          role="status"
        >
          {message}
        </p>
      )}
      {(message.includes("EA Careers") ||
        message.includes("closed or been removed")) && (
        <a
          className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-[#2456c7] underline underline-offset-4"
          href="https://jobs.ea.com/en_US/careers"
          target="_blank"
          rel="noreferrer"
        >
          Open EA Careers
        </a>
      )}
      {checking && (
        <span className="sr-only" role="status">
          Checking the live EA listing.
        </span>
      )}
    </div>
  );
}
