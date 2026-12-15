"use client";

import { useState } from "react";
import Link from "next/link";
import { JobLookup } from "@/components/candidate/job-lookup";

export function ReferralHome() {
  const [showRoleLookup, setShowRoleLookup] = useState(false);

  return (
    <section className="mx-auto grid max-w-4xl gap-5 px-5 pt-5 pb-10 sm:px-8 sm:pt-10">
      <header className="rounded-[1.6rem] bg-gradient-to-br from-[#eef8ff] via-[#e5f2ff] to-[#dcecff] p-6 sm:p-9">
        <p className="text-xs font-bold tracking-[0.14em] text-[#5680b4] uppercase">
          Personal EA referral support
        </p>
        <h1 className="mt-3 font-serif text-4xl leading-tight text-[#142b4b] sm:text-5xl">
          Request a referral.
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-6 text-[#526174] sm:text-base sm:leading-7">
          Start with an EA job ID or official Careers link. We’ll confirm the
          live listing before asking for any personal details.
        </p>
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          aria-expanded={showRoleLookup}
          aria-controls="role-lookup-panel"
          onClick={() => setShowRoleLookup((open) => !open)}
          className="group flex min-h-16 items-center justify-between gap-4 rounded-2xl bg-[#2456c7] px-5 py-4 text-left text-white transition hover:bg-[#1b46aa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2456c7] sm:px-6"
        >
          <span className="text-base font-semibold">
            {showRoleLookup ? "Check an EA job ID" : "Request a referral"}
          </span>
          <span
            aria-hidden="true"
            className="grid size-10 shrink-0 place-items-center rounded-full bg-white/15 text-lg"
          >
            {showRoleLookup ? "−" : "→"}
          </span>
        </button>

        <Link
          href="/status"
          className="group flex min-h-16 items-center justify-between gap-4 rounded-2xl border border-[#d9e4f0] bg-[#f2f8ff] px-5 py-4 transition hover:border-[#a9c4e2] hover:bg-[#eaf4ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2456c7] sm:px-6"
        >
          <span className="text-base font-semibold text-[#1b3b61]">
            Check referral status
          </span>
          <span
            aria-hidden="true"
            className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-lg text-[#2456c7] shadow-sm transition group-hover:translate-x-0.5"
          >
            →
          </span>
        </Link>
      </div>

      {showRoleLookup && (
        <div
          id="role-lookup-panel"
          className="rounded-2xl border border-[#d9e4f0] bg-white p-4 sm:p-5"
        >
          <JobLookup />
        </div>
      )}

      <a
        href="https://jobs.ea.com/en_US/careers"
        target="_blank"
        rel="noreferrer"
        className="inline-flex min-h-11 w-fit items-center text-sm font-semibold text-[#2456c7] underline underline-offset-4"
      >
        Browse EA Careers ↗
      </a>
    </section>
  );
}
