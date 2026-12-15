"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { normalizeCanonicalJobId } from "@/lib/domain/validation";
import { candidateCopy } from "./candidate-copy";
import { trackCandidateEvent } from "./candidate-analytics";

type ListingAvailability = {
  canonicalJobId: string;
  status: "open" | "closed" | "unknown";
  checkedAt: string | null;
  source: "official" | "unknown";
  reason: string;
  listing: {
    canonicalJobId: string;
    title: string;
    team: string;
    location: string;
    officialUrl: string;
  } | null;
  referralState?: "available" | "reserved" | "confirmed";
};

const HANDOFF_KEY = "ea-referral-intake-start";
const CAREERS_URL = "https://jobs.ea.com/en_US/careers";

export function JobLookup({ initialJobId = "" }: { initialJobId?: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initialJobId);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<ListingAvailability | null>(null);
  const [checking, setChecking] = useState(false);

  async function resolve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setResult(null);
    const canonicalJobId = normalizeCanonicalJobId(value);
    if (!canonicalJobId) {
      trackCandidateEvent("invalid_job");
      setMessage(
        "Enter an EA job ID or a supported official EA Careers job link.",
      );
      return;
    }
    if (checking) return;

    setChecking(true);
    trackCandidateEvent("job_lookup");
    try {
      const response = await fetch("/api/jobs/availability", {
        method: "POST",
        cache: "no-store",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ canonicalJobId }),
      });
      const payload = (await response.json()) as ListingAvailability | null;
      if (
        !response.ok ||
        !payload ||
        payload.canonicalJobId !== canonicalJobId ||
        !["open", "closed", "unknown"].includes(payload.status)
      ) {
        setMessage(
          "EA’s listing could not be verified. No request was created. Retry or browse EA Careers.",
        );
        return;
      }
      setResult(payload);
      trackCandidateEvent(
        payload.status === "open"
          ? "role_verified_open"
          : payload.status === "closed"
            ? "role_closed"
            : "role_availability_unknown",
        payload.status === "open" ? canonicalJobId : undefined,
      );
    } catch {
      setMessage(
        "EA’s listing could not be verified. No request was created. Retry or browse EA Careers.",
      );
    } finally {
      setChecking(false);
    }
  }

  function continueToIntake() {
    if (
      !result?.listing ||
      result.status !== "open" ||
      result.source !== "official" ||
      result.referralState !== "available"
    )
      return;
    sessionStorage.setItem(
      HANDOFF_KEY,
      JSON.stringify({ canonicalJobId: result.canonicalJobId }),
    );
    trackCandidateEvent("intake_started", result.canonicalJobId);
    router.push(`/referral/${result.canonicalJobId.slice(3)}`);
  }

  const open =
    result?.status === "open" && result.source === "official" && result.listing;
  const closed = result?.status === "closed" && result.source === "official";
  const slotBusy =
    result?.referralState === "reserved" ||
    result?.referralState === "confirmed";

  return (
    <div>
      <form
        id="role-lookup-form"
        onSubmit={resolve}
        className="grid gap-3"
        aria-busy={checking}
      >
        <label className="block text-sm font-semibold text-[#294c78]">
          {candidateCopy.lookup.heading}
          <span className="mt-1 block font-normal text-[#637287]">
            {candidateCopy.lookup.support}
          </span>
          <input
            className="mt-2 min-h-12 w-full rounded-2xl border border-[#cfdae8] bg-white px-4 text-sm font-normal text-[#233a58] outline-none placeholder:text-[#8797aa] focus:border-[#4981d4] focus:ring-4 focus:ring-[#e8f1ff]"
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setMessage("");
              setResult(null);
            }}
            placeholder="For example, 216652"
            inputMode="url"
            autoComplete="off"
            required
          />
        </label>
        <button
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[#2456c7] px-6 text-sm font-semibold text-white hover:bg-[#1b46aa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2456c7] disabled:cursor-wait disabled:opacity-70 sm:w-fit sm:rounded-full"
          type="submit"
          disabled={checking}
        >
          {checking ? "Checking EA Careers…" : candidateCopy.lookup.action}
        </button>
      </form>
      {checking && (
        <p className="mt-3 text-sm text-[#496681]" role="status">
          Checking the live EA listing. No email or personal details are needed
          yet.
        </p>
      )}
      {message && (
        <div
          className="mt-3 rounded-xl border border-[#d7e8f8] bg-[#f1f8ff] px-4 py-3 text-sm leading-5 text-[#496681]"
          role="status"
        >
          <p>{message}</p>
          <button
            type="submit"
            form="role-lookup-form"
            className="mt-1 mr-4 inline-flex min-h-11 items-center font-semibold text-[#2456c7] underline underline-offset-4"
          >
            Retry lookup
          </button>
          <a
            className="inline-flex min-h-11 items-center font-semibold text-[#2456c7] underline underline-offset-4"
            href={CAREERS_URL}
            target="_blank"
            rel="noreferrer"
          >
            Browse EA Careers ↗
          </a>
        </div>
      )}
      {result && (
        <div
          className="mt-4 rounded-2xl border border-[#d9e4f0] bg-[#f8fbff] p-4"
          role="status"
          aria-live="polite"
        >
          {open ? (
            <>
              <p className="text-xs font-bold tracking-wide text-[#337553] uppercase">
                Currently listed on EA Careers
              </p>
              <h2 className="mt-2 text-lg font-semibold text-[#142b4b]">
                {result.listing?.title}
              </h2>
              <p className="mt-1 text-sm text-[#526174]">
                {[result.listing?.team, result.listing?.location]
                  .filter(Boolean)
                  .join(" · ") || "EA Careers"}
              </p>
              <a
                className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-[#2456c7] underline underline-offset-4"
                href={result.listing!.officialUrl}
                target="_blank"
                rel="noreferrer"
              >
                View official listing ↗
              </a>
              {result.referralState === "available" ? (
                <button
                  type="button"
                  onClick={continueToIntake}
                  className="mt-3 flex min-h-12 w-full items-center justify-center rounded-full bg-[#2456c7] px-5 text-sm font-semibold text-white hover:bg-[#1b46aa] sm:w-fit"
                >
                  Continue with this role
                </button>
              ) : slotBusy ? (
                <p className="mt-3 text-sm leading-6 text-[#526174]">
                  {result.referralState === "reserved"
                    ? candidateCopy.lookup.reserved
                    : candidateCopy.lookup.referred}
                </p>
              ) : null}
            </>
          ) : closed ? (
            <>
              <p className="font-semibold text-[#844936]">
                This role is closed or no longer listed.
              </p>
              <p className="mt-1 text-sm text-[#526174]">
                No request was created. Ask for a current job ID or browse EA
                Careers.
              </p>
            </>
          ) : (
            <>
              <p className="font-semibold text-[#496681]">
                We couldn’t confirm whether this role is open.
              </p>
              <p className="mt-1 text-sm text-[#526174]">
                Availability is unknown, so no request was created. Retry the
                check or browse EA Careers.
              </p>
            </>
          )}
          {!open && (
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setMessage("");
              }}
              className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-[#2456c7] underline underline-offset-4"
            >
              Retry lookup
            </button>
          )}
          {(!open || slotBusy) && (
            <a
              className="mt-2 ml-4 inline-flex min-h-11 items-center text-sm font-semibold text-[#2456c7] underline underline-offset-4"
              href={CAREERS_URL}
              target="_blank"
              rel="noreferrer"
            >
              Browse EA Careers ↗
            </a>
          )}
        </div>
      )}
    </div>
  );
}
