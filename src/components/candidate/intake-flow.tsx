"use client";

import {
  startTransition,
  useState,
  useEffect,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import type { EligibilityAnswers, Job, Relationship } from "@/lib/domain/types";
import { normalizeCanonicalJobId } from "@/lib/domain/validation";
import { checkEligibility } from "@/lib/domain/eligibility";
import {
  CandidateGuide,
  type GuideMood,
} from "@/components/candidate/candidate-guide";
import { CandidateShell, Eyebrow } from "./candidate-shell";
import { trackCandidateEvent } from "./candidate-analytics";

type Step =
  | "identity"
  | "eligibility"
  | "details"
  | "resume"
  | "showcase"
  | "review"
  | "complete"
  | "stopped";
type StopReason =
  | "already_applied"
  | "already_referred"
  | "known_person"
  | "location_review"
  | "eligibility_review";
type LocalFile = { name: string; size: number; type: string };
const MAX_EXTRAS = 10 * 1024 * 1024;
const MAX_FILE_SIZE = 4 * 1024 * 1024;
const relationshipOptions = [
  { value: "current_ea_employee", label: "Current EA employee" },
  { value: "customer_client", label: "Customer or client" },
  { value: "family_member", label: "Family member" },
  { value: "former_colleague", label: "Former colleague" },
  { value: "friend", label: "Friend" },
  { value: "professional_network", label: "Professional network" },
  { value: "other", label: "Other" },
] as const;

export function IntakeFlow({ jobId }: { jobId: string }) {
  const canonicalJobId = normalizeCanonicalJobId(jobId);
  const [listingLoading, setListingLoading] = useState(Boolean(canonicalJobId));
  const [listingError, setListingError] = useState(
    canonicalJobId ? "" : "Enter a valid EA job ID or official Careers link.",
  );
  const [listing, setListing] = useState<{
    title: string;
    team: string;
    location: string;
    locations: string[];
    employmentType: string;
    officialUrl: string;
    description: string;
    status: "open" | "closed" | "unknown";
    referralState: "available" | "reserved" | "confirmed";
  } | null>(null);
  const [step, setStep] = useState<Step>("eligibility");
  const [error, setError] = useState("");
  const [stopReason, setStopReason] = useState<StopReason>("already_applied");
  const [localResume, setLocalResume] = useState<LocalFile | null>(null);
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [resumeReadiness, setResumeReadiness] = useState<{
    ready: boolean;
    missingFields: string[];
    parserStatus: string;
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [profileCode, setProfileCode] = useState("");
  const [profileCodeRequested, setProfileCodeRequested] = useState(false);
  const [profileCodeMessage, setProfileCodeMessage] = useState("");
  const [profileVerified, setProfileVerified] = useState(false);
  const [submissionVerificationRequired, setSubmissionVerificationRequired] =
    useState(false);
  const [showcaseChoice, setShowcaseChoice] = useState<"yes" | "no" | "">("no");
  const [resumePreviewError, setResumePreviewError] = useState("");
  const [returnToReview, setReturnToReview] = useState(false);
  const [note, setNote] = useState("");
  const [linksText, setLinksText] = useState("");
  const [extraFiles, setExtraFiles] = useState<(LocalFile & { id?: string })[]>(
    [],
  );
  const [extraFileObjects, setExtraFileObjects] = useState<File[]>([]);
  const [eligibilityAnswered, setEligibilityAnswered] = useState({
    previouslyApplied: false,
    previouslyReferred: false,
    knowsOwner: false,
    inListedLocation: false,
  });
  const [answers, setAnswers] = useState<EligibilityAnswers>({
    previouslyApplied: null,
    previouslyReferred: null,
    knowsOwner: false,
    inListedLocation: null,
  });
  const [candidate, setCandidate] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    country: "",
    currentCompany: "",
    currentTitle: "",
    relationship: "professional_network" as Relationship,
  });
  const heardFrom = "Personal referral link · source details are not collected";

  useEffect(() => {
    try {
      const handoff = sessionStorage.getItem("ea-referral-intake-start");
      if (!handoff) return;
      sessionStorage.removeItem("ea-referral-intake-start");
      const value = JSON.parse(handoff) as {
        canonicalJobId?: unknown;
        email?: unknown;
        codeRequested?: unknown;
        codeMessage?: unknown;
      };
      if (
        value.canonicalJobId !== canonicalJobId ||
        typeof value.email !== "string" ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)
      )
        return;
      startTransition(() => {
        setCandidate((current) => ({
          ...current,
          email: value.email as string,
        }));
        setProfileCodeRequested(value.codeRequested === true);
        setProfileCodeMessage(
          typeof value.codeMessage === "string" ? value.codeMessage : "",
        );
      });
    } catch {
      sessionStorage.removeItem("ea-referral-intake-start");
    }
  }, [canonicalJobId]);

  useEffect(() => {
    let active = true;
    if (!canonicalJobId) return;
    void fetch("/api/jobs/availability", {
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ canonicalJobId }),
    })
      .then(async (response) => {
        const value = await response.json();
        if (!response.ok || value?.canonicalJobId !== canonicalJobId)
          throw new Error("The current EA listing could not be confirmed.");
        if (!active) return;
        if (value.status !== "open" || !value.listing) {
          setListingError(
            value.status === "closed"
              ? "This role may have closed or been removed from EA Careers. Check the portal and try another current listing."
              : "I couldn’t confirm that this role is currently listed. Retry or visit EA Careers.",
          );
          return;
        }
        setListing({
          ...value.listing,
          status: value.status,
          referralState: value.referralState,
        });
      })
      .catch((cause: unknown) => {
        if (active)
          setListingError(
            cause instanceof Error
              ? cause.message
              : "The current EA listing could not be confirmed.",
          );
      })
      .finally(() => {
        if (active) setListingLoading(false);
      });
    return () => {
      active = false;
    };
  }, [canonicalJobId]);

  const job =
    listing && canonicalJobId
      ? ({
          id: canonicalJobId,
          canonicalJobId,
          title: listing.title,
          team: listing.team,
          location: listing.location,
          locations: listing.locations,
          employmentType: listing.employmentType,
          officialUrl: listing.officialUrl,
          description: listing.description,
          status: "open",
          availability: "open",
          availabilityCheckedAt: new Date().toISOString(),
          availabilitySource: "official",
          availabilityReason: "active_listing",
          createdAt: "",
          updatedAt: "",
        } as Job)
      : null;

  const totalExtras = extraFiles.reduce((sum, file) => sum + file.size, 0);
  if (listingLoading)
    return (
      <CandidateShell>
        <section
          className="mx-auto max-w-3xl px-5 py-16 sm:px-8"
          aria-busy="true"
        >
          <CandidateGuide
            mood="checking"
            layout="compact"
            title="Checking EA Careers."
            message="I’m confirming that this role is still listed before continuing."
          />
        </section>
      </CandidateShell>
    );
  if (!job)
    return (
      <CandidateShell>
        <div className="mx-auto max-w-3xl px-5 py-16 sm:px-8">
          <Eyebrow>Referral request</Eyebrow>
          <h1 className="mt-4 font-serif text-4xl text-[#142b4b]">
            I can’t check that role right now.
          </h1>
          <p className="mt-4 text-[#526174]">
            {listingError ||
              "Requests aren’t available yet. Please try again later. No request has been created."}
          </p>
          <Link
            className="mt-7 inline-flex rounded-full bg-[#142b4b] px-5 py-3 text-sm font-semibold text-white"
            href="/"
          >
            Back home
          </Link>
          <a
            className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-[#2456c7] underline underline-offset-4"
            href="https://jobs.ea.com/en_US/careers"
            target="_blank"
            rel="noreferrer"
          >
            Open EA Careers
          </a>
        </div>
      </CandidateShell>
    );

  const slot =
    listing?.referralState === "confirmed"
      ? { jobId: job.id, status: "confirmed" as const, updatedAt: "" }
      : listing?.referralState === "reserved"
        ? { jobId: job.id, status: "reserved" as const, updatedAt: "" }
        : null;
  const slotClosed = Boolean(slot);
  const unknown = false;
  const stopAtStart =
    (step === "identity" || step === "eligibility") && slotClosed;
  const stepIndex =
    step === "identity" || step === "eligibility"
      ? 0
      : step === "details" || step === "resume" || step === "showcase"
        ? 1
        : step === "review"
          ? 2
          : -1;
  const stageNames = ["A few quick checks", "Your resume", "Review and send"];
  const progress =
    step === "complete"
      ? 100
      : step === "stopped"
        ? 0
        : Math.max(10, Math.round(((stepIndex + 1) / 3) * 100));
  const guideMood: GuideMood =
    step === "complete"
      ? "submitted"
      : step === "stopped" || stopAtStart || unknown
        ? "unavailable"
        : (step === "identity" || step === "resume") && uploading
          ? "checking"
          : step === "review" ||
              (step === "resume" && resumeReadiness?.ready === true)
            ? "looks-good"
            : "reassuring";
  const guideContent: Record<Step, { title: string; message: string }> = {
    identity: {
      title: "Let’s start with your email.",
      message:
        "If you have used this form before, you can request a one-time code to prefill saved details. If no code arrives, continue with a blank form.",
    },
    eligibility: {
      title: "A few straightforward checks.",
      message:
        "No contact details or resume are needed until the role and basic checks are clear.",
    },
    details: {
      title: "Share only what the owner needs.",
      message:
        "The employee who shared this link reviews your request. Add your contact details so they know who it is from.",
    },
    resume: {
      title: "Your resume is the main thing.",
      message:
        "A clear resume helps the employee review your experience. Extra notes and work samples are optional.",
    },
    showcase: {
      title: "A little more, only if you want.",
      message:
        "You can skip this step without penalty. Optional material does not change the evidence score.",
    },
    review: {
      title: "Take a moment to check the details.",
      message:
        "Review your contact information and any optional material before you finish.",
    },
    complete: {
      title: "Your request is in.",
      message: "I’ll review your request and get back to you.",
    },
    stopped: {
      title: "It’s okay to pause here.",
      message:
        "I can’t confirm this eligibility answer. Ask the employee who shared the link before continuing.",
    },
  };

  function updateAnswer<K extends keyof EligibilityAnswers>(
    key: K,
    value: EligibilityAnswers[K],
  ) {
    setAnswers((current) => ({ ...current, [key]: value }));
    setEligibilityAnswered((current) => ({ ...current, [key]: true }));
  }
  async function previewResume(file: File) {
    setResumePreviewError("");
    setResumeReadiness(null);
    setUploading(true);
    const form = new FormData();
    form.set("file", file);
    form.set("canonicalJobId", canonicalJobId ?? jobId);
    form.set("eligibility", JSON.stringify(answers));
    try {
      const response = await fetch("/api/resumes/preview", {
        method: "POST",
        body: form,
      });
      const value = await response.json();
      if (!response.ok)
        throw new Error(value.message || "The resume could not be checked.");
      trackCandidateEvent(
        value.readiness?.ready ? "resume_ready" : "resume_validation_failed",
        canonicalJobId ?? undefined,
      );
      setResumeReadiness({
        ready:
          value.readiness?.ready === true && value.parserStatus === "ready",
        missingFields: value.readiness?.missingFields ?? [],
        parserStatus: value.parserStatus,
      });
      if (value.extracted && typeof value.extracted === "object") {
        const extracted = value.extracted as Record<string, unknown>;
        setCandidate((current) => ({
          ...current,
          firstName:
            typeof extracted.firstName === "string" && extracted.firstName
              ? extracted.firstName
              : current.firstName,
          lastName:
            typeof extracted.lastName === "string" && extracted.lastName
              ? extracted.lastName
              : current.lastName,
          email:
            typeof extracted.email === "string" && extracted.email
              ? extracted.email
              : current.email,
          phone:
            typeof extracted.phone === "string" && extracted.phone
              ? extracted.phone
              : current.phone,
        }));
      }
      setError("");
    } catch (reason) {
      trackCandidateEvent(
        "resume_validation_failed",
        canonicalJobId ?? undefined,
      );
      const message =
        reason instanceof TypeError
          ? "We couldn’t reach the resume-check service. Your selected file is still here. Retry the check or choose another file."
          : reason instanceof Error
            ? reason.message
            : "The resume check is unavailable. Your selected file is still here. Retry the check.";
      setResumePreviewError(message);
    } finally {
      setUploading(false);
    }
  }

  async function handleResume(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const extension = file.name.split(".").pop()?.toLowerCase();
    if (!["pdf", "docx"].includes(extension ?? "")) {
      setError("Choose a PDF or DOCX resume.");
      event.target.value = "";
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setError("Resume files must be 4 MiB or smaller.");
      event.target.value = "";
      return;
    }
    setLocalResume({
      name: file.name,
      size: file.size,
      type: file.type || "Unknown file type",
    });
    setResumeFile(file);
    trackCandidateEvent(
      localResume ? "resume_reuploaded" : "resume_uploaded",
      canonicalJobId ?? undefined,
    );
    void previewResume(file);
    setError("");
  }
  function handleExtraFiles(event: ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(event.target.files ?? []);
    const added = chosen.map((file) => ({
      name: file.name,
      size: file.size,
      type: file.type || "Unknown file type",
    }));
    const next = [...extraFiles, ...added];
    const hasUnsupported = added.some(
      (file) =>
        !["pdf", "docx"].includes(
          file.name.split(".").pop()?.toLowerCase() ?? "",
        ),
    );
    if (hasUnsupported) setError("Choose PDF or DOCX files only.");
    else if (chosen.some((file) => file.size > MAX_FILE_SIZE))
      setError("Each supporting file must be 4 MiB or smaller.");
    else if (next.reduce((sum, file) => sum + file.size, 0) > MAX_EXTRAS)
      setError(
        "Supporting files must total 10 MiB or less. Remove a file to continue.",
      );
    else {
      setExtraFiles(next);
      setExtraFileObjects((current) => [...current, ...chosen]);
      setError("");
    }
    event.target.value = "";
  }
  function canContinueEligibility() {
    return Object.values(eligibilityAnswered).every(Boolean);
  }
  function advanceEligibility() {
    if (!job) return;
    const email = candidate.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Enter a valid email address to continue.");
      return;
    }
    setCandidate((current) => ({ ...current, email }));
    if (!canContinueEligibility()) {
      setError("Please answer each question to continue.");
      return;
    }
    trackCandidateEvent("eligibility_completed", canonicalJobId ?? undefined);
    if (answers.previouslyReferred) {
      trackCandidateEvent("prior_referral_exit", canonicalJobId ?? undefined);
      setStopReason("already_referred");
      setStep("stopped");
      return;
    }
    if (answers.previouslyApplied) {
      trackCandidateEvent(
        "prior_application_exit",
        canonicalJobId ?? undefined,
      );
      setStopReason("already_applied");
      setStep("stopped");
      return;
    }
    if (
      answers.previouslyApplied === null ||
      answers.previouslyReferred === null
    ) {
      setStopReason("eligibility_review");
      setStep("stopped");
      return;
    }
    if (answers.knowsOwner) {
      trackCandidateEvent(
        "personally_known_bypass",
        canonicalJobId ?? undefined,
      );
      setStopReason("known_person");
      setStep("stopped");
      return;
    }
    if (answers.inListedLocation === false) {
      trackCandidateEvent("location_outcome", canonicalJobId ?? undefined);
      setStopReason("location_review");
      setStep("stopped");
      return;
    }
    if (job && checkEligibility(job, answers) === "eligible") {
      trackCandidateEvent(
        "quick_checks_passed",
        canonicalJobId ?? undefined,
        answers,
      );
    }
    setError("");
    setStep("resume");
  }
  function advanceIdentity() {
    const email = candidate.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Enter a valid email address to continue.");
      return;
    }
    setCandidate((current) => ({ ...current, email }));
    setError("");
    setStep("eligibility");
  }
  async function requestProfilePrefill() {
    const email = candidate.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setProfileCodeMessage("Enter a valid email address first.");
      return;
    }
    setUploading(true);
    setProfileCodeMessage("");
    try {
      const response = await fetch("/api/profiles/code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const value = await response.json();
      if (!response.ok)
        throw new Error(
          value.message || "The profile code could not be requested.",
        );
      setProfileCodeRequested(true);
      setProfileCodeMessage(
        "If a saved profile is available, we sent a code. You can continue without prefill.",
      );
    } catch (reason) {
      setProfileCodeMessage(
        reason instanceof TypeError
          ? "We couldn’t reach the email service. Your request details are unchanged. Retry in a moment or continue without profile prefill."
          : reason instanceof Error
            ? reason.message
            : "The profile code could not be requested.",
      );
    } finally {
      setUploading(false);
    }
  }
  async function verifyProfilePrefill() {
    const email = candidate.email.trim().toLowerCase();
    setUploading(true);
    setProfileCodeMessage("");
    try {
      const response = await fetch("/api/profiles/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code: profileCode }),
      });
      const value = await response.json();
      if (!response.ok)
        throw new Error(value.message || "That code could not be verified.");
      setCandidate((current) => ({ ...current, ...value.profile }));
      setProfileVerified(true);
      setProfileCode("");
      setProfileCodeMessage(value.message);
      setError("");
      setStep("eligibility");
    } catch (reason) {
      setProfileCodeMessage(
        reason instanceof TypeError
          ? "We couldn’t reach the email service. Your details are unchanged. Retry verification or continue without prefill."
          : reason instanceof Error
            ? reason.message
            : "That code could not be verified.",
      );
    } finally {
      setUploading(false);
    }
  }
  function updateCandidate(next: typeof candidate) {
    if (
      next.email.trim().toLowerCase() !== candidate.email.trim().toLowerCase()
    ) {
      setProfileVerified(false);
      setProfileCode("");
      setProfileCodeRequested(false);
      setProfileCodeMessage("");
    }
    setCandidate(next);
  }
  function advanceResume() {
    if (!localResume) {
      setError("Choose a resume file to continue.");
      return;
    }
    if (!resumeFile || !resumeReadiness?.ready) {
      setError(
        resumeReadiness?.missingFields.length
          ? `The resume needs readable ${resumeReadiness.missingFields.join(", ")}.`
          : uploading
            ? "Wait for the resume upload and check to finish."
            : "Upload a resume and wait for its server check before continuing.",
      );
      return;
    }
    if (
      !candidate.firstName.trim() ||
      !candidate.lastName.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate.email) ||
      !candidate.phone.trim() ||
      !candidate.country.trim()
    ) {
      setError(
        "Check the name, email, phone number, and country from your resume.",
      );
      return;
    }
    setError("");
    nextFromShowcase();
  }
  function nextFromShowcase() {
    if (showcaseChoice === "yes" && Array.from(note).length > 500) {
      setError("Keep your note to 500 characters or fewer.");
      return;
    }
    if (showcaseChoice === "yes" && linksText.trim()) {
      const invalid = linksText
        .split(/[\n,]/)
        .map((link) => link.trim())
        .filter(Boolean)
        .some((link) => {
          try {
            return new URL(link).protocol !== "https:";
          } catch {
            return true;
          }
        });
      if (invalid) {
        setError("Enter full links that begin with https://.");
        return;
      }
    }
    setError("");
    setReturnToReview(false);
    setStep("review");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (uploading) return;
    if (!resumeFile || !resumeReadiness?.ready) {
      setError(
        "Wait for all files to finish their server checks before submitting.",
      );
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.set(
        "application",
        JSON.stringify({
          canonicalJobId: canonicalJobId ?? jobId,
          candidate: {
            ...candidate,
          },
          eligibility: answers,
          relationship: candidate.relationship,
          showcase:
            showcaseChoice === "yes"
              ? {
                  note,
                  links: linksText
                    .split(/[\n,]/)
                    .map((link) => link.trim())
                    .filter(Boolean),
                }
              : undefined,
        }),
      );
      form.set("resume", resumeFile);
      if (showcaseChoice === "yes")
        extraFileObjects.forEach((file) =>
          form.append("supportingFiles", file),
        );
      const response = await fetch("/api/applications", {
        method: "POST",
        body: form,
      });
      const value = await response.json();
      if (!response.ok) {
        if (
          response.status === 409 &&
          value.reason === "profile_verification_required"
        ) {
          setSubmissionVerificationRequired(true);
          setError(
            "This email is already associated with another request. Verify the email to continue. Your form details and selected files are still here.",
          );
          return;
        }
        throw new Error(
          value.message || "Your request could not be submitted.",
        );
      }
      if (value?.ok !== true)
        throw new Error(
          "The request response could not be confirmed. Check your status before trying again.",
        );
      trackCandidateEvent("request_submitted", canonicalJobId ?? undefined);
      setStep("complete");
      setError("");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Your request could not be submitted.",
      );
    } finally {
      setUploading(false);
    }
  }

  async function verifySubmissionEmail() {
    const email = candidate.email.trim().toLowerCase();
    setUploading(true);
    setProfileCodeMessage("");
    try {
      const response = await fetch("/api/profiles/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code: profileCode }),
      });
      const value = await response.json();
      if (!response.ok)
        throw new Error(value.message || "That code could not be verified.");
      setProfileVerified(true);
      setProfileCode("");
      setProfileCodeMessage(
        "Email verified. Submit again to continue with this request.",
      );
      setError("");
    } catch (reason) {
      setProfileCodeMessage(
        reason instanceof TypeError
          ? "We couldn’t reach the email service. Your request details are unchanged. Retry verification."
          : reason instanceof Error
            ? reason.message
            : "That code could not be verified.",
      );
    } finally {
      setUploading(false);
    }
  }

  const showStepProgress =
    stepIndex >= 0 &&
    step !== "complete" &&
    step !== "stopped" &&
    !stopAtStart &&
    !unknown;
  return (
    <CandidateShell>
      <div className="mx-auto max-w-6xl px-5 pt-6 pb-10 sm:px-8 sm:pt-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 text-xs text-[#637287]">
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-medium hover:text-[#2456c7]"
          >
            <span aria-hidden="true">←</span> The Open Door
          </Link>
          <span className="rounded-full bg-[#edf6ff] px-3 py-1.5 font-bold tracking-wide text-[#32619c]">
            PERSONAL REQUEST
            {step === "complete"
              ? " · COMPLETE"
              : step === "stopped"
                ? " · PAUSED"
                : ""}
          </span>
        </div>
        {showStepProgress && (
          <div className="rounded-2xl border border-[#dce5ef] bg-white px-4 py-4 shadow-[0_12px_35px_-30px_rgba(18,48,84,0.32)] sm:px-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <p className="font-semibold text-[#294c78]">
                Step {stepIndex + 1} of 3{" "}
                <span className="mx-1 text-[#526174]">·</span>{" "}
                {stageNames[stepIndex]}
              </p>
              <p className="text-[#526174]">{progress}% complete</p>
            </div>
            <div
              className="h-1.5 overflow-hidden rounded-full bg-[#e5edf6]"
              role="progressbar"
              aria-label={`${stageNames[stepIndex]} progress`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
            >
              <div
                className="h-full rounded-full bg-[#3475d6] transition-[width] duration-500"
                style={{ width: `${progress}%` }}
              />
            </div>
            <ol className="mt-3 grid grid-cols-3 gap-2 sm:gap-4">
              {stageNames.map((name, index) => (
                <li
                  key={name}
                  aria-current={index === stepIndex ? "step" : undefined}
                  className={`min-w-0 text-[10px] leading-4 sm:text-xs ${index === stepIndex ? "font-bold text-[#2456c7]" : index < stepIndex ? "font-medium text-[#4f6d8d]" : "text-[#526174]"}`}
                >
                  <span className="flex items-center gap-1.5 sm:gap-2">
                    <span
                      className={`grid size-5 shrink-0 place-items-center rounded-full text-[9px] ${index < stepIndex ? "bg-[#e2efff] text-[#2456c7]" : index === stepIndex ? "bg-[#2456c7] text-white" : "bg-[#eef2f7] text-[#7b8da3]"}`}
                    >
                      {index < stepIndex ? "✓" : index + 1}
                    </span>
                    <span className="truncate">{name}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        )}
        {stopAtStart ? (
          <div className="mt-7 grid gap-5 lg:grid-cols-[0.78fr_1.22fr] lg:items-stretch">
            <CandidateGuide
              mood="unavailable"
              title="Let’s pause before personal details."
              message="This role is not accepting a new referral request right now."
            />
            <div className="rounded-[1.5rem] border border-[#dce5ef] bg-white p-6 sm:p-9">
              <Eyebrow>Intake unavailable</Eyebrow>
              <h1 className="mt-3 text-3xl leading-tight font-bold tracking-[-0.035em] text-[#142b4b] sm:text-4xl">
                This role can’t accept another request.
              </h1>
              <p className="mt-4 max-w-2xl leading-7 text-[#526174]">
                {slot?.status === "confirmed" || job.status === "referred"
                  ? "A referral has already been confirmed for this employee’s slot."
                  : slot?.status === "reserved" || job.status === "paused"
                    ? "This employee’s referral slot is currently reserved."
                    : "This role is not available for a new referral request."}{" "}
                You can check the listing directly for its current hiring
                status.
              </p>
              <a
                href={job.officialUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-6 inline-flex min-h-11 items-center rounded-full border border-[#c9d9ea] px-5 text-sm font-semibold text-[#2456c7] underline-offset-4 hover:bg-[#f3f8ff]"
              >
                View the EA Careers listing ↗
              </a>
            </div>
          </div>
        ) : unknown ? (
          <div className="mt-7 grid gap-5 lg:grid-cols-[0.78fr_1.22fr] lg:items-stretch">
            <CandidateGuide
              mood="unavailable"
              title="I can’t verify this listing."
              message="That doesn’t mean the role is closed. I’ll pause before asking for your details."
            />
            <div className="rounded-[1.5rem] border border-[#dce5ef] bg-white p-6 sm:p-9">
              <Eyebrow>Role status needs a check</Eyebrow>
              <h1 className="mt-3 text-3xl leading-tight font-bold tracking-[-0.035em] text-[#142b4b] sm:text-4xl">
                Check the listing directly before you continue.
              </h1>
              <p className="mt-4 max-w-2xl leading-7 text-[#526174]">
                The listing check didn’t return a current status. This does not
                mean the role is closed, so I won’t ask for your personal
                information yet.
              </p>
              <a
                className="mt-6 inline-flex min-h-11 items-center rounded-full bg-[#2456c7] px-5 text-sm font-semibold text-white transition hover:bg-[#1b46aa]"
                href={job.officialUrl}
                target="_blank"
                rel="noreferrer"
              >
                Check EA Careers ↗
              </a>
            </div>
          </div>
        ) : (
          <>
            <div className="mt-7 grid gap-5 lg:grid-cols-[minmax(0,1fr)_260px] lg:gap-7">
              <section className="order-2 lg:order-1">
                <div className="mb-5">
                  <Eyebrow>Personal referral request</Eyebrow>
                  <h1 className="mt-2 text-3xl leading-tight font-bold tracking-[-0.035em] text-[#142b4b] sm:text-[2.75rem]">
                    {stepHeading(step)}
                  </h1>
                </div>
                <div className="rounded-[1.5rem] border border-[#dce5ef] bg-white p-5 shadow-[0_20px_60px_-48px_rgba(18,48,84,0.3)] sm:p-8">
                  {step === "identity" && (
                    <IdentityStep
                      email={candidate.email}
                      setEmail={(email) =>
                        updateCandidate({ ...candidate, email })
                      }
                      code={profileCode}
                      setCode={setProfileCode}
                      codeRequested={profileCodeRequested}
                      message={profileCodeMessage}
                      busy={uploading}
                      onRequestCode={() => void requestProfilePrefill()}
                      onVerifyCode={() => void verifyProfilePrefill()}
                      onContinue={advanceIdentity}
                    />
                  )}
                  {step === "eligibility" && (
                    <EligibilityStep
                      answers={answers}
                      answered={eligibilityAnswered}
                      updateAnswer={updateAnswer}
                      job={job}
                      email={candidate.email}
                      setEmail={(email) =>
                        updateCandidate({ ...candidate, email })
                      }
                      relationship={candidate.relationship}
                      setRelationship={(relationship) =>
                        updateCandidate({ ...candidate, relationship })
                      }
                      relationshipOptions={relationshipOptions}
                      onNext={advanceEligibility}
                    />
                  )}
                  {step === "resume" && (
                    <div className="space-y-8">
                      <ResumeStep
                        localResume={localResume}
                        onChoose={handleResume}
                        onRetry={() => {
                          if (resumeFile) void previewResume(resumeFile);
                        }}
                        previewError={resumePreviewError}
                        onBack={() => setStep("eligibility")}
                        onNext={advanceResume}
                        readiness={resumeReadiness}
                        uploading={uploading}
                        showActions={false}
                      />
                      <div className="border-t border-[#edf2f7] pt-7">
                        <DetailsStep
                          candidate={candidate}
                          setCandidate={updateCandidate}
                          profileVerified={profileVerified}
                          startEditing={returnToReview}
                          onBack={() => setStep("eligibility")}
                          backLabel="Back to quick checks"
                          onNext={advanceResume}
                          showActions={false}
                        />
                      </div>
                      <div className="border-t border-[#edf2f7] pt-7">
                        <ShowcaseStep
                          choice={showcaseChoice}
                          setChoice={(choice) => {
                            setShowcaseChoice(choice);
                            if (choice === "yes") {
                              trackCandidateEvent(
                                "showcase_expanded",
                                canonicalJobId ?? undefined,
                              );
                            }
                          }}
                          note={note}
                          setNote={setNote}
                          links={linksText}
                          setLinks={setLinksText}
                          files={extraFiles}
                          onChoose={handleExtraFiles}
                          total={totalExtras}
                          uploading={uploading}
                          onRemove={(index) => {
                            setExtraFiles((files) =>
                              files.filter((_, i) => i !== index),
                            );
                            setExtraFileObjects((files) =>
                              files.filter((_, i) => i !== index),
                            );
                          }}
                          onBack={() => setStep("eligibility")}
                          backLabel="Back to quick checks"
                          onNext={nextFromShowcase}
                          showActions={false}
                        />
                      </div>
                      <ActionRow
                        back={() => setStep("eligibility")}
                        backLabel="Back to quick checks"
                        next={advanceResume}
                        nextLabel="Continue to review"
                      />
                    </div>
                  )}
                  {step === "review" && (
                    <ReviewStep
                      candidate={candidate}
                      answers={answers}
                      job={job}
                      resumeFileName={localResume?.name ?? ""}
                      choice={showcaseChoice}
                      note={note}
                      links={linksText}
                      files={extraFiles}
                      heardFrom={heardFrom}
                      submitting={uploading}
                      onEditDetails={() => {
                        setError("");
                        setReturnToReview(true);
                        setStep("resume");
                      }}
                      onEditShowcase={() => {
                        setError("");
                        setReturnToReview(true);
                        setStep("resume");
                      }}
                      onSubmit={submit}
                    />
                  )}
                  {step === "complete" && <CompleteStep />}
                  {step === "stopped" && <StoppedStep reason={stopReason} />}
                  {error && (
                    <p
                      className="mt-5 rounded-xl border border-[#ecd6ce] bg-[#fcf1ed] px-4 py-3 text-sm leading-6 text-[#844936]"
                      role="alert"
                    >
                      {error}
                    </p>
                  )}
                  {submissionVerificationRequired && (
                    <div className="mt-4 rounded-xl border border-[#d7e8f8] bg-[#f2f8ff] p-4">
                      <h2 className="font-semibold text-[#1b3b61]">
                        Verify this email to continue
                      </h2>
                      <p className="mt-1 text-sm leading-6 text-[#526174]">
                        We’ll verify the address only. Your saved profile will
                        not replace the details in this request.
                      </p>
                      {profileCodeMessage && (
                        <p
                          className="mt-2 text-sm leading-5 text-[#496681]"
                          role="status"
                        >
                          {profileCodeMessage}
                        </p>
                      )}
                      {!profileCodeRequested ? (
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => void requestProfilePrefill()}
                          className="mt-3 min-h-11 rounded-full border border-[#bfd3e9] px-5 text-sm font-semibold text-[#2456c7] disabled:opacity-60"
                        >
                          {uploading ? "Please wait…" : "Send a one-time code"}
                        </button>
                      ) : !profileVerified ? (
                        <div className="mt-3 flex flex-wrap items-end gap-3">
                          <label className="block text-sm font-semibold text-[#294c78]">
                            One-time code
                            <input
                              className="mt-1 min-h-11 w-40 rounded-xl border border-[#c9d6e4] px-3 text-sm font-normal"
                              inputMode="numeric"
                              autoComplete="one-time-code"
                              maxLength={6}
                              value={profileCode}
                              onChange={(event) =>
                                setProfileCode(
                                  event.target.value.replace(/\D/g, ""),
                                )
                              }
                            />
                          </label>
                          <button
                            type="button"
                            disabled={uploading || profileCode.length !== 6}
                            onClick={() => void verifySubmissionEmail()}
                            className="min-h-11 rounded-full bg-[#2456c7] px-5 text-sm font-semibold text-white disabled:opacity-60"
                          >
                            {uploading ? "Checking…" : "Verify email"}
                          </button>
                        </div>
                      ) : (
                        <p className="mt-3 text-sm font-semibold text-[#337553]">
                          Verified. Submit again to retry with your preserved
                          request details.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </section>
              <aside className="order-1 space-y-4 lg:order-2">
                <CandidateGuide
                  mood={guideMood}
                  layout="compact"
                  title={guideContent[step].title}
                  message={guideContent[step].message}
                />
                <div className="rounded-2xl border border-[#dce5ef] bg-white p-5">
                  <Eyebrow>The role</Eyebrow>
                  <h2 className="mt-3 leading-6 font-semibold text-[#1b3b61]">
                    {job.title}
                  </h2>
                  <p className="mt-1 text-sm text-[#60758b]">
                    {job.team} · {job.location}
                  </p>
                  <div className="mt-4 border-t border-[#edf2f7] pt-4 text-xs leading-5 text-[#526174]">
                    <p>{job.canonicalJobId}</p>
                    <p className="mt-1">
                      Listing availability:{" "}
                      {job.availability === "open"
                        ? "marked open"
                        : job.availability === "closed"
                          ? "marked closed"
                          : "unknown"}
                    </p>
                  </div>
                  <a
                    className="mt-3 inline-flex text-xs font-semibold text-[#2456c7] underline underline-offset-4"
                    href={job.officialUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open official listing ↗
                  </a>
                </div>
              </aside>
            </div>
          </>
        )}
      </div>
    </CandidateShell>
  );
}

function stepHeading(step: Step) {
  return (
    {
      identity: "Start with your email.",
      eligibility: "A few quick checks.",
      details: "A little about you.",
      resume: "Mind sharing your resume?",
      showcase: "Anything else you’d like to share?",
      review: "Looks good?",
      complete: "Your request is in.",
      stopped: "A quick note before you go.",
    } as Record<Step, string>
  )[step];
}

function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-medium text-[#2c4460]">
        {label}
      </span>
      {children}
      {hint && (
        <span className="mt-1.5 block text-xs leading-5 text-[#526174]">
          {hint}
        </span>
      )}
    </label>
  );
}
const inputClass =
  "min-h-11 w-full rounded-xl border border-[#cfdae8] bg-[#ffffff] px-3.5 text-sm outline-none transition focus:border-[#4981d4] focus:ring-4 focus:ring-[#e8f1ff]";
function Choice({
  label,
  selected,
  onClick,
  description,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
  description?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`w-full rounded-xl border px-4 py-3 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4981d4] ${selected ? "border-[#4a78cb] bg-[#eef5ff] ring-1 ring-[#4a78cb]" : "border-[#dce5ef] bg-white hover:border-[#97b5d2]"}`}
    >
      <span className="flex items-center gap-3">
        <span
          className={`grid size-4 shrink-0 place-items-center rounded-full border ${selected ? "border-[#315cb1]" : "border-[#97b0ca]"}`}
        >
          {selected && <span className="size-2 rounded-full bg-[#315cb1]" />}
        </span>
        <span className="text-sm font-medium text-[#2c4460]">{label}</span>
      </span>
      {description && (
        <span className="mt-1 ml-7 block text-xs leading-5 text-[#526174]">
          {description}
        </span>
      )}
    </button>
  );
}
function ActionRow({
  back,
  next,
  backLabel = "Back",
  nextLabel = "Continue",
}: {
  back?: () => void;
  next: () => void;
  backLabel?: string;
  nextLabel?: string;
}) {
  return (
    <div className="mt-7 flex flex-col-reverse gap-3 border-t border-[#edf2f7] pt-5 sm:flex-row sm:justify-between">
      {back ? (
        <button
          type="button"
          onClick={back}
          className="min-h-11 rounded-full px-5 text-sm font-semibold text-[#526174] hover:bg-[#f1f6fc]"
        >
          {backLabel}
        </button>
      ) : (
        <span />
      )}
      <button
        type="button"
        onClick={next}
        className="min-h-11 rounded-full bg-[#142b4b] px-6 text-sm font-semibold text-white transition hover:bg-[#1b46aa]"
      >
        {nextLabel} <span aria-hidden="true">→</span>
      </button>
    </div>
  );
}
function EligibilityStep({
  answers,
  answered,
  updateAnswer,
  job,
  email,
  setEmail,
  relationship,
  setRelationship,
  relationshipOptions,
  onNext,
}: {
  answers: EligibilityAnswers;
  answered: {
    previouslyApplied: boolean;
    previouslyReferred: boolean;
    knowsOwner: boolean;
    inListedLocation: boolean;
  };
  updateAnswer: <K extends keyof EligibilityAnswers>(
    key: K,
    value: EligibilityAnswers[K],
  ) => void;
  job: Job;
  email: string;
  setEmail: (value: string) => void;
  relationship: Relationship;
  setRelationship: (value: Relationship) => void;
  relationshipOptions: ReadonlyArray<{ value: Relationship; label: string }>;
  onNext: () => void;
}) {
  return (
    <div className="space-y-6">
      <label className="block text-sm font-semibold text-[#2c4460]">
        Email address
        <input
          className={`${inputClass} mt-2`}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </label>
      <p className="rounded-xl border border-[#d7e8f8] bg-[#eef7ff] px-4 py-3 text-sm leading-6 text-[#3e5d7c]">
        These quick questions help me work out whether we should continue. They
        do not determine EA hiring decisions, and a few answers may need my
        review.
      </p>
      <fieldset>
        <legend className="mb-3 text-sm font-semibold text-[#2c4460]">
          Have you already applied to EA for this role?
        </legend>
        <div className="grid gap-2 sm:grid-cols-3">
          <Choice
            label="No"
            selected={
              answered.previouslyApplied && answers.previouslyApplied === false
            }
            onClick={() => updateAnswer("previouslyApplied", false)}
          />
          <Choice
            label="Yes"
            selected={answers.previouslyApplied === true}
            onClick={() => updateAnswer("previouslyApplied", true)}
          />
          <Choice
            label="I’m not sure"
            selected={
              answered.previouslyApplied && answers.previouslyApplied === null
            }
            onClick={() => updateAnswer("previouslyApplied", null)}
          />
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-3 text-sm font-semibold text-[#2c4460]">
          Have you already been referred for this role?
        </legend>
        <div className="grid gap-2 sm:grid-cols-3">
          <Choice
            label="No"
            selected={
              answered.previouslyReferred &&
              answers.previouslyReferred === false
            }
            onClick={() => updateAnswer("previouslyReferred", false)}
          />
          <Choice
            label="Yes"
            selected={answers.previouslyReferred === true}
            onClick={() => updateAnswer("previouslyReferred", true)}
          />
          <Choice
            label="I’m not sure"
            selected={
              answered.previouslyReferred && answers.previouslyReferred === null
            }
            onClick={() => updateAnswer("previouslyReferred", null)}
          />
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-3 text-sm font-semibold text-[#2c4460]">
          Are you located in one of the role’s listed locations?
        </legend>
        <p className="mb-3 text-xs leading-5 text-[#526174]">
          {job.locations.join(" · ")}
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Choice
            label="Yes"
            selected={answers.inListedLocation === true}
            onClick={() => updateAnswer("inListedLocation", true)}
          />
          <Choice
            label="No"
            selected={answers.inListedLocation === false}
            onClick={() => updateAnswer("inListedLocation", false)}
          />
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-3 text-sm font-semibold text-[#2c4460]">
          Have you met or worked with the employee who shared this link?
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <Choice
            label="No"
            selected={answered.knowsOwner && !answers.knowsOwner}
            onClick={() => updateAnswer("knowsOwner", false)}
          />
          <Choice
            label="Yes"
            selected={answers.knowsOwner}
            onClick={() => updateAnswer("knowsOwner", true)}
          />
        </div>
      </fieldset>
      <label className="block text-sm font-semibold text-[#2c4460]">
        How are we related?
        <span className="mt-1 block text-xs leading-5 font-normal text-[#526174]">
          Choose the option that best describes your connection to the employee
          who shared this link.
        </span>
        <select
          className={`${inputClass} mt-2`}
          value={relationship}
          onChange={(event) =>
            setRelationship(event.target.value as Relationship)
          }
        >
          {relationshipOptions.map(({ value, label }) => (
            <option value={value} key={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="rounded-xl border border-[#dce5ef] bg-[#f7faff] px-4 py-3 text-sm leading-6 text-[#526174]">
        How did you hear about this opportunity? This request starts from
        Aashik&apos;s personal referral link, so there isn&apos;t another source
        to select here.
      </div>
      <ActionRow next={onNext} />
    </div>
  );
}
function IdentityStep({
  email,
  setEmail,
  code,
  setCode,
  codeRequested,
  message,
  busy,
  onRequestCode,
  onVerifyCode,
  onContinue,
}: {
  email: string;
  setEmail: (value: string) => void;
  code: string;
  setCode: (value: string) => void;
  codeRequested: boolean;
  message: string;
  busy: boolean;
  onRequestCode: () => void;
  onVerifyCode: () => void;
  onContinue: () => void;
}) {
  return (
    <div>
      <p className="rounded-xl border border-[#d7e8f8] bg-[#f2f8ff] px-4 py-3 text-sm leading-6 text-[#405a76]">
        To use saved details, request a one-time code. If a saved profile is
        available, it will arrive by email. If not, continue with a blank form.
      </p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Field label="Email address">
          <input
            className={inputClass}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </Field>
        {codeRequested && (
          <Field label="One-time code">
            <input
              className={inputClass}
              value={code}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              onChange={(event) =>
                setCode(event.target.value.replace(/\D/g, ""))
              }
            />
          </Field>
        )}
      </div>
      {message && (
        <p
          className="mt-3 rounded-xl bg-[#f7faff] px-4 py-3 text-sm leading-6 text-[#526174]"
          role="status"
        >
          {message}
        </p>
      )}
      <div className="mt-6 flex flex-col-reverse gap-3 border-t border-[#edf2f7] pt-5 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={onContinue}
          className="min-h-11 rounded-full px-5 text-sm font-semibold text-[#526174] hover:bg-[#f1f6fc]"
        >
          Continue without prefill
        </button>
        <div className="flex flex-col gap-2 sm:flex-row">
          {!codeRequested ? (
            <button
              type="button"
              disabled={busy || !email.trim()}
              onClick={onRequestCode}
              className="min-h-11 rounded-full border border-[#bfd3e9] px-5 text-sm font-semibold text-[#2456c7] disabled:opacity-60"
            >
              {busy ? "Please wait…" : "Send a prefill code"}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || code.length !== 6}
              onClick={onVerifyCode}
              className="min-h-11 rounded-full bg-[#2456c7] px-5 text-sm font-semibold text-white disabled:opacity-60"
            >
              {busy ? "Checking…" : "Verify and prefill"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function DetailsStep({
  candidate,
  setCandidate,
  profileVerified,
  startEditing,
  onBack,
  backLabel,
  onNext,
  showActions = true,
}: {
  candidate: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    country: string;
    currentCompany: string;
    currentTitle: string;
    relationship: Relationship;
  };
  setCandidate: (next: typeof candidate) => void;
  profileVerified: boolean;
  startEditing: boolean;
  onBack: () => void;
  backLabel: string;
  onNext: () => void;
  showActions?: boolean;
}) {
  const [editing, setEditing] = useState(startEditing);
  function field(key: keyof typeof candidate, value: string) {
    setCandidate({ ...candidate, [key]: value });
  }
  return (
    <div>
      <p className="mb-4 text-sm leading-6 text-[#526174]">
        I picked up these details from your resume. Please check they look
        right. The resume check doesn&apos;t verify their accuracy.
      </p>
      {!editing && (
        <div className="rounded-2xl bg-[#f5f8fc] p-4 sm:p-5">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            {[
              ["Name", `${candidate.firstName} ${candidate.lastName}`.trim()],
              ["Email", candidate.email],
              ["Phone", candidate.phone],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs font-medium text-[#637287]">{label}</dt>
                <dd className="mt-1 font-semibold break-words text-[#1b3b61]">
                  {value || "Not found in the resume"}
                </dd>
              </div>
            ))}
          </dl>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-[#2456c7] underline underline-offset-4"
          >
            Edit details
          </button>
        </div>
      )}
      <p className="rounded-xl border border-[#d7e8f8] bg-[#f2f8ff] px-4 py-3 text-sm leading-6 text-[#405a76]">
        If you submit, the employee who shared this link can review these
        details and your resume. This does not apply to EA.{" "}
        <Link
          className="font-semibold text-[#2456c7] underline underline-offset-4"
          href="/privacy"
        >
          Privacy details
        </Link>
      </p>
      {editing && (
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <Field label="First name">
            <input
              className={inputClass}
              value={candidate.firstName}
              onChange={(event) => field("firstName", event.target.value)}
              autoComplete="given-name"
            />
          </Field>
          <Field label="Last name">
            <input
              className={inputClass}
              value={candidate.lastName}
              onChange={(event) => field("lastName", event.target.value)}
              autoComplete="family-name"
            />
          </Field>
          <Field label="Email address">
            <input
              className={inputClass}
              type="email"
              value={candidate.email}
              onChange={(event) => field("email", event.target.value)}
              autoComplete="email"
            />
          </Field>
          {profileVerified && (
            <p
              className="rounded-xl border border-[#dce5ef] bg-[#f7faff] p-4 text-sm leading-6 text-[#315274] sm:col-span-2"
              role="status"
            >
              We found your saved details. Please check that they are up to
              date, and edit anything that has changed.
            </p>
          )}
          <Field label="Phone number">
            <input
              className={inputClass}
              type="tel"
              value={candidate.phone}
              onChange={(event) => field("phone", event.target.value)}
              autoComplete="tel"
            />
          </Field>
          <Field label="Country">
            <input
              className={inputClass}
              value={candidate.country}
              onChange={(event) => field("country", event.target.value)}
              autoComplete="country-name"
            />
          </Field>
          <Field
            label="How are we related?"
            hint="Choose the option that best describes your connection to the employee who shared this referral link."
          >
            <select
              className={inputClass}
              value={candidate.relationship}
              onChange={(event) => field("relationship", event.target.value)}
            >
              {relationshipOptions.map(({ value, label }) => (
                <option value={value} key={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Current employer (optional)">
            <input
              className={inputClass}
              value={candidate.currentCompany}
              onChange={(event) => field("currentCompany", event.target.value)}
            />
          </Field>
          <Field label="Current title (optional)">
            <input
              className={inputClass}
              value={candidate.currentTitle}
              onChange={(event) => field("currentTitle", event.target.value)}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field
              label="Opportunity source"
              hint="This flow starts from a personal referral link and does not collect referral source details."
            >
              <div
                className={`${inputClass} flex items-center text-sm text-[#526174]`}
              >
                Personal referral link · no source selection collected
              </div>
            </Field>
          </div>
        </div>
      )}
      {!candidate.country && !editing && (
        <div className="mt-5">
          <Field label="Country">
            <input
              className={inputClass}
              value={candidate.country}
              onChange={(event) => field("country", event.target.value)}
              autoComplete="country-name"
            />
          </Field>
        </div>
      )}
      {!candidate.country && !editing && (
        <p className="mt-2 text-xs text-[#637287]">
          Add the country you currently live in to continue.
        </p>
      )}
      {showActions && (
        <ActionRow back={onBack} backLabel={backLabel} next={onNext} />
      )}
    </div>
  );
}
function ResumeStep({
  localResume,
  onChoose,
  onRetry,
  previewError,
  onBack,
  onNext,
  readiness,
  uploading,
  showActions = true,
}: {
  localResume: LocalFile | null;
  onChoose: (event: ChangeEvent<HTMLInputElement>) => void;
  onRetry: () => void;
  previewError: string;
  onBack: () => void;
  onNext: () => void;
  readiness: {
    ready: boolean;
    missingFields: string[];
    parserStatus: string;
  } | null;
  uploading: boolean;
  showActions?: boolean;
}) {
  return (
    <div>
      <p className="text-sm leading-6 text-[#526174]">
        I&apos;ll pick up the details from there. Your resume needs readable
        name, email and phone details for the referral form.
      </p>
      <label className="mt-5 block cursor-pointer rounded-xl border border-dashed border-[#a9c2dc] p-4 transition hover:bg-[#f6faff]">
        <span className="block text-sm font-semibold text-[#2c4460]">
          Choose a resume file from this device
        </span>
        <span className="mt-1 block text-xs leading-5 text-[#526174]">
          PDF or DOCX · up to 4 MiB
        </span>
        <input
          className="mt-3 block w-full text-sm text-[#526174] file:mr-3 file:rounded-full file:border-0 file:bg-[#e8f1ff] file:px-4 file:py-2 file:text-xs file:font-semibold file:text-[#2456c7]"
          type="file"
          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          onChange={onChoose}
        />
      </label>
      {localResume && (
        <p
          className={`mt-4 rounded-xl px-4 py-3 text-sm leading-6 ${readiness?.ready ? "border border-[#d7e8f8] bg-[#eef7ff] text-[#3e5d7c]" : "border border-[#efdfbe] bg-[#fbf5e8] text-[#735b2c]"}`}
          role="status"
          aria-live="polite"
        >
          {uploading
            ? "Checking the resume…"
            : readiness?.ready
              ? `${localResume.name} is ready. Required contact fields were found in the document.`
              : readiness
                ? `The document needs readable ${readiness.missingFields.join(", ") || "contact fields"}. Update the file and upload it again.`
                : "Waiting for the server resume check."}
        </p>
      )}
      {previewError && !uploading && (
        <div
          className="mt-3 rounded-xl border border-[#d7e8f8] bg-[#f2f8ff] px-4 py-3 text-sm leading-6 text-[#405a76]"
          role="status"
        >
          <p>{previewError}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-1 inline-flex min-h-11 items-center font-semibold text-[#2456c7] underline underline-offset-4"
          >
            Retry resume check
          </button>
        </div>
      )}
      <p className="mt-2 text-xs leading-5 text-[#526174]">
        Server checks the file type, structure, active features, and parsing
        limits. These checks are not a full antivirus scan and cannot detect
        every malware threat.
      </p>
      {showActions && (
        <div className="mt-6">
          <ActionRow back={onBack} next={onNext} />
        </div>
      )}
    </div>
  );
}
function ShowcaseStep({
  choice,
  setChoice,
  note,
  setNote,
  links,
  setLinks,
  files,
  onChoose,
  total,
  onRemove,
  onBack,
  backLabel,
  onNext,
  uploading,
  showActions = true,
}: {
  choice: "yes" | "no" | "";
  setChoice: (choice: "yes" | "no") => void;
  note: string;
  setNote: (value: string) => void;
  links: string;
  setLinks: (value: string) => void;
  files: LocalFile[];
  onChoose: (event: ChangeEvent<HTMLInputElement>) => void;
  total: number;
  onRemove: (index: number) => void;
  onBack: () => void;
  backLabel: string;
  onNext: () => void;
  uploading: boolean;
  showActions?: boolean;
}) {
  return (
    <div>
      <p className="max-w-xl text-sm leading-6 text-[#526174]">
        Optional. A relevant project, something you&apos;ve built, or anything
        that helps me understand your fit for the role.
      </p>
      <button
        type="button"
        onClick={() => setChoice(choice === "yes" ? "no" : "yes")}
        className="mt-4 min-h-11 rounded-full border border-[#bfd3e9] px-5 text-sm font-semibold text-[#2456c7] hover:bg-[#f2f8ff]"
      >
        {choice === "yes" ? "Skip optional material" : "Add optional material"}
      </button>
      {choice === "yes" && (
        <div className="mt-6 space-y-5 border-t border-[#edf2f7] pt-5">
          <Field
            label="What would you like the employee to know?"
            hint="Optional · up to 500 characters"
          >
            <textarea
              className={`${inputClass} min-h-32 resize-y py-3`}
              maxLength={500}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="A project, your contribution, or a result you’re proud of…"
            />
            <span className="mt-1 block text-right text-xs text-[#526174]">
              {Array.from(note).length}/500
            </span>
          </Field>
          <Field
            label="Project or portfolio links"
            hint="Optional · one URL per line"
          >
            <textarea
              className={`${inputClass} min-h-20 resize-y py-3`}
              value={links}
              onChange={(event) => setLinks(event.target.value)}
              placeholder="https://…"
            />
          </Field>
          <Field
            label="Supporting files"
            hint="Optional · PDF or DOCX · each file up to 4 MiB, total up to 10 MiB"
          >
            <input
              className="block w-full text-sm text-[#526174] file:mr-3 file:rounded-full file:border-0 file:bg-[#e8f1ff] file:px-4 file:py-2 file:text-xs file:font-semibold file:text-[#2456c7]"
              type="file"
              multiple
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={onChoose}
            />
          </Field>
          {uploading && (
            <p className="text-xs text-[#526174]" role="status">
              Uploading and checking selected files…
            </p>
          )}
          <div className="rounded-xl bg-[#f1f6fc] p-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#526174]">
                Supporting files selected
              </span>
              <span
                className={
                  total > MAX_EXTRAS
                    ? "font-semibold text-red-700"
                    : "text-[#526174]"
                }
              >
                {formatBytes(total)} / 10 MiB
              </span>
            </div>
            {files.length > 0 ? (
              <ul className="mt-3 space-y-2">
                {files.map((file, index) => (
                  <li
                    key={`${file.name}-${index}`}
                    className="flex items-center justify-between gap-3 text-xs text-[#526174]"
                  >
                    <span className="truncate">
                      {file.name} · {formatBytes(file.size)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemove(index)}
                      className="shrink-0 font-semibold text-[#3f719d] underline underline-offset-2"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-[#526174]">No files chosen.</p>
            )}
          </div>
        </div>
      )}
      {showActions && (
        <ActionRow back={onBack} backLabel={backLabel} next={onNext} />
      )}
    </div>
  );
}
function ReviewStep({
  candidate,
  answers,
  job,
  choice,
  note,
  links,
  files,
  heardFrom,
  onEditDetails,
  onEditShowcase,
  onSubmit,
  submitting,
  resumeFileName,
}: {
  candidate: {
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    country: string;
    currentCompany: string;
    currentTitle: string;
    relationship: Relationship;
  };
  answers: EligibilityAnswers;
  job: Job;
  choice: "yes" | "no" | "";
  note: string;
  links: string;
  files: LocalFile[];
  heardFrom: string;
  onEditDetails: () => void;
  onEditShowcase: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  submitting: boolean;
  resumeFileName: string;
}) {
  const relationship =
    relationshipOptions.find(({ value }) => value === candidate.relationship)
      ?.label ?? candidate.relationship;
  const showcaseLinks = links
    .split(/[\n,]/)
    .map((link) => link.trim())
    .filter(Boolean);
  return (
    <form onSubmit={onSubmit}>
      <div className="mt-5 space-y-4">
        <section className="rounded-2xl border border-[#e1e9f2] px-4 py-2 sm:px-5">
          <div className="flex items-center justify-between gap-3 border-b border-[#edf2f7] py-3">
            <h2 className="text-sm font-semibold text-[#1b3b61]">
              Role and eligibility
            </h2>
          </div>
          <dl className="divide-y divide-[#edf2f7]">
            <ReviewRow
              label="Role"
              value={`${job.title} · ${job.canonicalJobId}`}
            />
            <ReviewRow
              label="Previous activity"
              value={`Applied: ${answers.previouslyApplied ? "Yes" : "No"} · Referred: ${answers.previouslyReferred ? "Yes" : "No"}`}
            />
            <ReviewRow
              label="Location"
              value={`${answers.inListedLocation ? "Within" : "Outside"} the listed locations`}
            />
            <ReviewRow
              label="Prior connection"
              value={
                answers.knowsOwner
                  ? "Have met or worked with the employee"
                  : "No prior personal connection"
              }
            />
            <ReviewRow
              label="Resume"
              value={`${resumeFileName || "Uploaded resume"} · server checked and ready`}
            />
          </dl>
        </section>
        <section className="rounded-2xl border border-[#e1e9f2] px-4 py-2 sm:px-5">
          <div className="flex items-center justify-between gap-3 border-b border-[#edf2f7] py-3">
            <h2 className="text-sm font-semibold text-[#1b3b61]">
              Contact details
            </h2>
            <button
              type="button"
              onClick={onEditDetails}
              className="shrink-0 text-xs font-semibold text-[#2456c7] underline underline-offset-4"
            >
              Edit details
            </button>
          </div>
          <dl className="divide-y divide-[#edf2f7]">
            <ReviewRow
              label="Name and email"
              value={`${candidate.firstName || "—"} ${candidate.lastName || ""} · ${candidate.email || "—"}`}
            />
            <ReviewRow
              label="Phone"
              value={candidate.phone || "Not provided"}
            />
            <ReviewRow
              label="Country"
              value={candidate.country || "Not provided"}
            />
            <ReviewRow label="Relationship" value={relationship} />
            <ReviewRow
              label="Current work"
              value={
                [candidate.currentTitle, candidate.currentCompany]
                  .filter(Boolean)
                  .join(" at ") || "Not provided"
              }
            />
            <ReviewRow label="Opportunity source" value={heardFrom} />
          </dl>
        </section>
        <section className="rounded-2xl border border-[#e1e9f2] px-4 py-2 sm:px-5">
          <div className="flex items-center justify-between gap-3 border-b border-[#edf2f7] py-3">
            <h2 className="text-sm font-semibold text-[#1b3b61]">
              Optional material
            </h2>
            <button
              type="button"
              onClick={onEditShowcase}
              className="shrink-0 text-xs font-semibold text-[#2456c7] underline underline-offset-4"
            >
              Edit optional material
            </button>
          </div>
          <dl className="divide-y divide-[#edf2f7]">
            <ReviewRow
              label="Choice"
              value={choice === "yes" ? "Optional material added" : "Skipped"}
            />
          </dl>
          {choice === "yes" && (
            <div className="space-y-3 border-t border-[#edf2f7] py-4 text-sm leading-6 text-[#405773]">
              {note && <p className="whitespace-pre-wrap">{note}</p>}
              {showcaseLinks.length > 0 && (
                <ul className="list-inside list-disc space-y-1 break-all">
                  {showcaseLinks.map((link) => (
                    <li key={link}>{link}</li>
                  ))}
                </ul>
              )}
              {files.length > 0 && (
                <ul className="space-y-1">
                  {files.map((file, index) => (
                    <li key={`${file.name}-${index}`}>
                      {file.name} · {formatBytes(file.size)}
                    </li>
                  ))}
                </ul>
              )}
              {!note && showcaseLinks.length === 0 && files.length === 0 && (
                <p>No note, links, or files added.</p>
              )}
              <p className="text-xs text-[#526174]">
                Optional material does not change the evidence coverage score.
              </p>
            </div>
          )}
        </section>
      </div>
      <p className="mt-5 text-xs leading-5 text-[#526174]">
        The employee who shared the link reviews this request. A referral is
        never guaranteed. Your contact details and resume are stored for that
        review. This is not an EA job application.
      </p>
      <div className="mt-7 flex flex-col-reverse gap-3 border-t border-[#edf2f7] pt-5 sm:flex-row sm:justify-between">
        <span />
        <button
          type="submit"
          disabled={submitting}
          className="min-h-11 rounded-full bg-[#2456c7] px-6 text-sm font-semibold text-white transition hover:bg-[#1b46aa] disabled:cursor-wait disabled:opacity-60"
        >
          {submitting ? "Sending…" : "Send my request"}{" "}
          <span aria-hidden="true">→</span>
        </button>
      </div>
    </form>
  );
}
function ReviewRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[150px_1fr] sm:gap-3">
      <dt className="text-xs font-medium text-[#526174]">{label}</dt>
      <dd className="text-sm text-[#2c4460]">{value}</dd>
    </div>
  );
}
function CompleteStep() {
  return (
    <div>
      <span className="grid size-12 place-items-center rounded-full bg-[#e8f4ff] text-xl text-[#2867bb]">
        ✓
      </span>
      <p className="mt-5 text-sm leading-6 text-[#526174]">
        We’ve received your referral request. I’ll review it and get back to
        you. This is not an EA job application, and no referral has been
        submitted yet.
      </p>
      <Link
        href="/status"
        className="mt-5 inline-flex min-h-11 items-center rounded-full border border-[#c9d9ea] px-5 text-sm font-semibold text-[#2456c7]"
      >
        Check request status
      </Link>
    </div>
  );
}
function StoppedStep({ reason }: { reason: StopReason }) {
  const messages: Record<StopReason, { title: string; body: string }> = {
    already_applied: {
      title: "You’ve already applied for this role.",
      body: "Please contact the employee who shared this link to confirm whether a referral request is appropriate. No request was submitted.",
    },
    already_referred: {
      title: "You’ve already been referred for this role.",
      body: "Please contact the employee who shared this link to confirm the next step. No request was submitted.",
    },
    eligibility_review: {
      title: "This needs an owner check.",
      body: "You selected “I’m not sure” about a prior application or referral. Please confirm next steps with the employee who shared this link before sharing personal information.",
    },
    known_person: {
      title: "You already know the employee.",
      body: "Please contact the employee using a method you already have to discuss next steps. No personal information was requested or saved.",
    },
    location_review: {
      title: "This needs an owner check.",
      body: "Your location may not match the listed locations. Please confirm next steps with the employee who shared this link before sharing personal information.",
    },
  };
  return (
    <div>
      <span className="grid size-12 place-items-center rounded-full bg-[#eef6ff] text-xl text-[#3f719d]">
        i
      </span>
      <h2 className="mt-5 text-xl font-semibold text-[#1b3b61]">
        {messages[reason].title}
      </h2>
      <p className="mt-3 text-sm leading-6 text-[#526174]">
        {messages[reason].body}
      </p>
      {reason === "known_person" && (
        <p className="mt-3 text-sm leading-6 text-[#526174]">
          No resume or contact information was requested or saved.
        </p>
      )}
    </div>
  );
}
function formatBytes(bytes: number) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB"];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  return `${(bytes / Math.pow(1024, index)).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}
