"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { trackCandidateEvent } from "./candidate-analytics";
import { JobLookup } from "@/components/candidate/job-lookup";
import { candidateCopy, personalStoryContinuation } from "./candidate-copy";

export function ReferralHome() {
  const [showRoleLookup, setShowRoleLookup] = useState(false);
  useEffect(() => trackCandidateEvent("portal_visit"), []);

  return (
    <section className="mx-auto max-w-5xl px-5 pt-4 pb-16 sm:px-8 sm:pt-10 sm:pb-24">
      <div className="grid gap-10 rounded-[2rem] bg-[#eaf3ff] p-6 sm:gap-12 sm:p-12 md:grid-cols-[1.15fr_0.85fr] md:items-end">
        <div>
          <p className="text-xs font-bold tracking-[0.16em] text-[#32619c] uppercase">
            A little help, from one person to another
          </p>
          <h1 className="mt-5 max-w-2xl text-4xl leading-[1.08] font-semibold tracking-[-0.045em] text-[#142b4b] sm:text-6xl">
            {candidateCopy.home.greeting}
          </h1>
          <p className="mt-5 text-lg leading-7 text-[#29435f]">
            {candidateCopy.home.role}
          </p>
          <p className="mt-5 max-w-xl text-base leading-7 text-[#526174]">
            {candidateCopy.home.introduction}
          </p>
          <p className="mt-6 text-sm leading-6 font-medium text-[#29435f]">
            {candidateCopy.home.disclaimer}
          </p>
        </div>

        <div className="grid gap-3">
          <button
            type="button"
            aria-expanded={showRoleLookup}
            aria-controls="role-lookup-panel"
            onClick={() => {
              if (!showRoleLookup)
                trackCandidateEvent("referral_journey_started");
              setShowRoleLookup((open) => !open);
            }}
            className="group flex min-h-[72px] items-center justify-between gap-4 rounded-2xl bg-[#2456c7] px-5 py-4 text-left text-white transition hover:bg-[#1b46aa] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2456c7] sm:px-6"
          >
            <span>
              <span className="block text-base font-semibold">
                {candidateCopy.home.referralAction}
              </span>
              <span className="mt-1 block text-sm text-white/80">
                {candidateCopy.home.referralSupport}
              </span>
            </span>
            <span
              aria-hidden="true"
              className="text-2xl transition group-hover:translate-x-1"
            >
              →
            </span>
          </button>

          <Link
            href="/status"
            className="group flex min-h-[72px] items-center justify-between gap-4 rounded-2xl border border-[#d4e1ef] bg-white px-5 py-4 transition hover:border-[#a9c4e2] hover:bg-[#f8fbff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2456c7] sm:px-6"
          >
            <span>
              <span className="block text-base font-semibold text-[#1b3b61]">
                {candidateCopy.home.statusAction}
              </span>
              <span className="mt-1 block text-sm text-[#637287]">
                {candidateCopy.home.statusSupport}
              </span>
            </span>
            <span
              aria-hidden="true"
              className="text-2xl text-[#2456c7] transition group-hover:translate-x-1"
            >
              →
            </span>
          </Link>
          <a
            href="https://jobs.ea.com/en_US/careers"
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center text-sm font-semibold text-[#2456c7] underline decoration-[#a9bad0] underline-offset-4"
          >
            {candidateCopy.home.careers} ↗
          </a>
        </div>
      </div>

      {showRoleLookup && (
        <div
          id="role-lookup-panel"
          className="mt-5 rounded-2xl border border-[#d9e4f0] bg-white p-5 sm:p-7"
        >
          <JobLookup />
        </div>
      )}

      <section
        className="mx-auto mt-16 max-w-3xl sm:mt-24"
        aria-labelledby="story-heading"
      >
        <p className="text-xs font-bold tracking-[0.16em] text-[#32619c] uppercase">
          The story behind this
        </p>
        <h2
          id="story-heading"
          className="mt-3 text-3xl font-semibold tracking-[-0.035em] text-[#142b4b] sm:text-4xl"
        >
          I&apos;ve been on both sides.
        </h2>
        <p className="mt-5 max-w-2xl text-base leading-7 text-[#526174]">
          {candidateCopy.home.storyIntro}
        </p>
        <details className="group mt-5 max-w-2xl">
          <summary className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold text-[#2456c7] underline decoration-[#a9bad0] underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#2456c7]">
            Why I built this
            <span
              aria-hidden="true"
              className="transition group-open:rotate-45"
            >
              ＋
            </span>
          </summary>
          <div className="mt-5 space-y-4 border-l-2 border-[#c8dcf4] pl-5 text-[15px] leading-7 text-[#526174] sm:pl-6">
            {personalStoryContinuation.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
            <p className="pt-1 font-medium text-[#29435f]">— Aashik</p>
          </div>
        </details>
      </section>
    </section>
  );
}
