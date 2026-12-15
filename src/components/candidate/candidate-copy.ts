export const candidateCopy = {
  home: {
    greeting: "Hey, I'm Aashik! 👋",
    role: "I work as a Software Engineer III at EA Sports.",
    introduction:
      "Looking for a referral at EA? Happy to take a look! I've built this little space to make things easier for both of us.",
    disclaimer:
      "Just to be clear, this is my personal website, not an official EA platform.",
    referralAction: "Looking for a referral?",
    referralSupport: "Share the role you're interested in.",
    statusAction: "Already shared your resume?",
    statusSupport: "Check where things stand.",
    careers: "Still exploring? Browse EA Careers.",
    storyIntro:
      "When I was looking for a job, some amazing people went out of their way to help me. I guess it's my turn to pass a little of that forward.",
  },
  disclaimerFooter:
    "This website is a personal initiative by Aashik and is not operated by or affiliated with EA's official recruitment platform.",
  lookup: {
    heading: "Which role are you looking at?",
    support: "Share the link from EA Careers. A job ID works too.",
    action: "Check role",
    reserved:
      "I’m preparing a referral for this role, so I’ve paused new requests for now.",
    referred:
      "I’ve already referred someone for this role. Feel free to reach out to someone else at EA on LinkedIn. All the best!",
  },
  status: {
    heading: "Let's find your request.",
    support: "Enter the email you shared with me.",
    labels: {
      submitted: "Your request is in",
      processing: "Your request is in",
      correction_required: "Resume update needed",
      eligibility_review: "Under review",
      needs_clarification: "Had a quick question",
      ready_for_review: "Under review",
      shortlisted: "Under review",
      selected_pending_submission: "Under review",
      referral_confirmed: "I’ve submitted your referral",
      not_selected: "I won’t be able to refer you for this role",
      slot_filled_other: "I’ve already referred someone for this role",
      withdrawn: "Your request was withdrawn",
    } as Record<string, string>,
    details: {
      submitted:
        "I’ve received your request. I’ll take a look and update you here.",
      processing:
        "I’ve received your request. I’ll take a look and update you here.",
      correction_required:
        "Please upload the updated resume I requested so I can continue reviewing your request.",
      eligibility_review:
        "I’m checking whether this role is a fit for a referral request.",
      needs_clarification:
        "I need a little more information before I can continue.",
      ready_for_review: "Your request is in my review queue.",
      shortlisted:
        "Your request is still being considered. A referral has not been submitted.",
      selected_pending_submission:
        "I’ve selected your request and still need to submit it through EA’s internal process.",
      referral_confirmed:
        "I’ve confirmed that your referral was submitted through EA’s internal process.",
      not_selected:
        "Thanks for reaching out. I won’t be able to refer you for this role.",
      slot_filled_other:
        "I’ve already referred someone for this role. All the best with your search.",
      withdrawn: "This request is no longer being reviewed.",
    } as Record<string, string>,
  },
} as const;

export const personalStoryContinuation = [
  "I didn't always have the confidence to reach out to someone I had never met.",
  "But along the way, I came across some amazing people who went well beyond what they needed to do.",
  "Some shared my resume with their HR teams. Some took the time to review my assignments and give me feedback. Others helped me understand what was missing from my profile, pointed out when a link wasn't working, or simply told me why a particular role might not be the right fit.",
  "Even when they couldn't refer me, they took the time to reply. A lot of that feedback helped me with the opportunities I pursued afterwards.",
  "Now that I'm on the other side, receiving referral requests myself, I understand how much effort that actually takes.",
  "Sometimes, there are dozens of messages for a role I've already referred someone to. Sometimes, a few details are missing, and it takes several conversations to get everything together. And sometimes, I just get to LinkedIn a little too late.",
  "I also genuinely appreciate seeing people reach out with the confidence that I didn't have when I was starting out.",
  "So I thought, why not make this a little easier for both of us?",
  "A little structure around what to share, a few quick checks, some useful feedback where possible, and a way to know where things stand without having to keep following up.",
  "I may not be able to refer everyone, but I'd rather give you a clear answer than leave you waiting for one.",
  "A lot of people helped me get here. This is my little way of passing some of that forward.",
  "Hopefully, it helps.",
];
