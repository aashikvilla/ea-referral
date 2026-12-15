create index if not exists ea_referral_events_funnel_session_idx
  on public.ea_referral_events(kind, session_key, created_at desc)
  where session_key is not null;

create index if not exists ea_referral_events_funnel_job_idx
  on public.ea_referral_events(job_id, kind, created_at desc)
  where job_id is not null;