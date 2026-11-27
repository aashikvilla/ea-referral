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

export function JobLookup() {
  const router = useRouter();
  const [value, setValue] = useState("");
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
    if (!canonicalJobId) {
      showMessage(
        "Enter an EA job ID or a valid EA Careers listing link.",
        "error",
      );
      return;
    }
    if (checking) return;

    setChecking(true);
    setTone("info");
    setMessage("Checking the listing…");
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
          "Requests aren’t available right now. Please try again later.",
          "info",
        );
        return;
      }
      if (result.status === "unknown" || result.source !== "official") {
        showMessage(
          "I couldn’t confirm whether this role is still listed. Retry the check or visit EA Careers.",
          "info",
        );
        return;
      }
      if (result.status === "closed") {
        showMessage(
          "This role may have closed or been removed from EA Careers. No request was created.",
          "info",
        );
        return;
      }
      if (result.referralState === "confirmed") {
        showMessage(
          "Hey! I’ve already referred someone for this position, and I’m only referring one person per role. Feel free to reach out to someone else at EA on LinkedIn. All the best!",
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

      router.push(`/referral/${encodeURIComponent(canonicalJobId)}`);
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
      <form
        onSubmit={resolve}
        className="flex flex-col gap-2 sm:flex-row"
        aria-busy={checking}
      >
        <label className="sr-only" htmlFor="job-lookup">
          EA Careers URL or job ID
        </label>
        <input
          id="job-lookup"
          className="min-h-12 min-w-0 flex-1 rounded-2xl border border-[#cfdae8] bg-white px-4 text-sm text-[#233a58] transition outline-none placeholder:text-[#8797aa] focus:border-[#4981d4] focus:ring-4 focus:ring-[#e8f1ff] sm:rounded-full sm:px-5"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setMessage("");
          }}
          placeholder="EA Careers link or job ID"
          inputMode="url"
        />
        <button
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[#2456c7] px-6 text-sm font-semibold text-white transition hover:bg-[#1b46aa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2456c7] disabled:cursor-wait disabled:opacity-70 sm:rounded-full"
          type="submit"
          disabled={checking}
        >
          {checking && (
            <span
              aria-hidden="true"
              className="size-3 rounded-full border-2 border-white/50 border-t-white motion-safe:animate-spin"
            />
          )}
          {checking ? "Checking…" : "Check role"}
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
      {(message.includes("Careers") ||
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
          Checking current listing availability.
        </span>
      )}
    </div>
  );
}
