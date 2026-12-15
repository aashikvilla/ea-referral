-- Persist only server-verified open roles and add account-free candidate recovery.
alter table public.ea_referral_applications
  drop constraint if exists ea_referral_applications_status_check;
alter table public.ea_referral_applications
  add constraint ea_referral_applications_status_check
  check (status in ('submitted','processing','correction_required','eligibility_review','needs_clarification','ready_for_review','shortlisted','selected_pending_submission','referral_confirmed','not_selected','slot_filled_other','withdrawn'));
alter table public.ea_referral_applications
  add column if not exists candidate_message text,
  add column if not exists candidate_response text,
  add column if not exists withdrawn_at timestamptz;

-- A withdrawal is terminal and must stay visible as a withdrawal after a
-- different candidate's manual referral is confirmed.
do $$
declare
  function_definition text;
  old_filter text := $filter$status not in ('referral_confirmed','not_selected','slot_filled_other')$filter$;
  new_filter text := $filter$status not in ('referral_confirmed','not_selected','slot_filled_other','withdrawn')$filter$;
begin
  select pg_get_functiondef('public.ea_referral_confirm(uuid,uuid,uuid)'::regprocedure)
    into function_definition;
  if position(old_filter in function_definition)=0 then
    raise exception 'Expected referral confirmation status guard was not found';
  end if;
  function_definition := replace(function_definition,old_filter,new_filter);
  execute function_definition;
end $$;

create table if not exists public.ea_referral_outside_referrals (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.ea_referral_jobs(id) on delete restrict,
  canonical_job_id text not null check (canonical_job_id ~ '^EA:[0-9]{1,32}$'),
  note text not null default '',
  created_by uuid not null references auth.users(id) on delete restrict,
  confirmed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (job_id)
);
alter table public.ea_referral_outside_referrals enable row level security;
alter table public.ea_referral_outside_referrals force row level security;
revoke all on public.ea_referral_outside_referrals from public, anon, authenticated;
grant all on public.ea_referral_outside_referrals to service_role;

alter table public.ea_referral_slots alter column application_id drop not null;
alter table public.ea_referral_slots
  add column if not exists outside_referral_id uuid references public.ea_referral_outside_referrals(id) on delete restrict;
alter table public.ea_referral_slots
  add constraint ea_referral_slot_owner_xor check ((application_id is null) <> (outside_referral_id is null));

create or replace function public.ea_referral_upsert_verified_open_job(p_listing jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
  v_job public.ea_referral_jobs;
  v_canonical text:=p_listing->>'canonicalJobId';
  v_slot text;
begin
  if jsonb_typeof(p_listing) is distinct from 'object'
    or v_canonical !~ '^EA:[0-9]{1,32}$'
    or p_listing->>'title' is null or length(p_listing->>'title') not between 1 and 240
    or p_listing->>'officialUrl' !~ '^https://jobs\.ea\.com/([a-z]{2}_[A-Z]{2}/)?careers/JobDetail/([A-Za-z0-9-]+/)?[0-9]+/?$'
    or substring(p_listing->>'officialUrl' from '/([0-9]+)/?$') is distinct from substring(v_canonical from '^EA:([0-9]+)$')
    or jsonb_typeof(p_listing->'locations') is distinct from 'array'
    or length(coalesce(p_listing->>'description','')) > 50000 then
    raise exception using errcode='22023',message='Verified EA listing details are invalid';
  end if;

  select * into v_job from public.ea_referral_jobs where canonical_job_id=v_canonical for update;
  if not found then
    insert into public.ea_referral_jobs(canonical_job_id,title,team,location,locations,employment_type,official_url,description,status,availability,availability_checked_at,availability_source,availability_reason)
    values(v_canonical,p_listing->>'title',coalesce(p_listing->>'team',''),coalesce(p_listing->>'location',''),
      array(select jsonb_array_elements_text(p_listing->'locations')),coalesce(p_listing->>'employmentType',''),
      p_listing->>'officialUrl',p_listing->>'description','open','open',now(),'official','active_listing') returning * into v_job;
  else
    select status into v_slot from public.ea_referral_slots where job_id=v_job.id;
    if v_slot is null then
      update public.ea_referral_jobs set title=p_listing->>'title',team=coalesce(p_listing->>'team',''),location=coalesce(p_listing->>'location',''),
        locations=array(select jsonb_array_elements_text(p_listing->'locations')),employment_type=coalesce(p_listing->>'employmentType',''),
        official_url=p_listing->>'officialUrl',description=p_listing->>'description',status='open',availability='open',
        availability_checked_at=now(),availability_source='official',availability_reason='active_listing',updated_at=now()
      where id=v_job.id returning * into v_job;
    end if;
  end if;
  select status into v_slot from public.ea_referral_slots where job_id=v_job.id;
  return jsonb_build_object('job',to_jsonb(v_job),'slotStatus',coalesce(v_slot,'available'));
end $$;
revoke all on function public.ea_referral_upsert_verified_open_job(jsonb) from public,anon,authenticated;
grant execute on function public.ea_referral_upsert_verified_open_job(jsonb) to service_role;

create or replace function public.ea_referral_record_outside_referral(p_actor_id uuid,p_canonical_job_id text,p_note text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
  v_job public.ea_referral_jobs;
  v_referral public.ea_referral_outside_referrals;
  v_slot public.ea_referral_slots;
  v_number text;
begin
  if p_actor_id is null or p_canonical_job_id !~ '^EA:[0-9]{1,32}$' or length(coalesce(p_note,''))>2000 then
    raise exception using errcode='22023',message='Outside referral details are invalid';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_canonical_job_id,1));
  select * into v_job from public.ea_referral_jobs where canonical_job_id=p_canonical_job_id for update;
  if not found then
    v_number:=substring(p_canonical_job_id from '^EA:([0-9]+)$');
    insert into public.ea_referral_jobs(canonical_job_id,title,official_url,status,availability,availability_source,availability_reason)
      values(p_canonical_job_id,'EA role '||p_canonical_job_id,
        'https://jobs.ea.com/en_US/careers/JobDetail/'||v_number,'referred','unknown','unknown','historical_referral') returning * into v_job;
  end if;
  if exists(select 1 from public.ea_referral_slots where job_id=v_job.id) then
    raise exception using errcode='23505',message='A referral has already been recorded for this role';
  end if;
  insert into public.ea_referral_outside_referrals(job_id,canonical_job_id,note,created_by)
    values(v_job.id,p_canonical_job_id,coalesce(p_note,''),p_actor_id) returning * into v_referral;
  insert into public.ea_referral_slots(job_id,application_id,outside_referral_id,status)
    values(v_job.id,null,v_referral.id,'confirmed') returning * into v_slot;
  update public.ea_referral_jobs set status='referred',updated_at=now() where id=v_job.id;
  update public.ea_referral_applications set status='slot_filled_other',updated_at=now()
    where job_id=v_job.id and status not in ('referral_confirmed','not_selected','slot_filled_other','withdrawn');
  insert into public.ea_referral_events(kind,label,detail,tone,job_id)
    values('referral_confirmed','Outside referral recorded','An existing referral was recorded by the owner.','positive',v_job.id);
  insert into public.ea_referral_audit(actor_user_id,action,job_id,detail)
    values(p_actor_id,'outside_referral_recorded',v_job.id,jsonb_build_object('outside_referral_id',v_referral.id,'note',coalesce(p_note,'')));
  return jsonb_build_object('job_id',v_slot.job_id,'status',v_slot.status,'updated_at',v_slot.updated_at);
end $$;
revoke all on function public.ea_referral_record_outside_referral(uuid,text,text) from public,anon,authenticated;
grant execute on function public.ea_referral_record_outside_referral(uuid,text,text) to service_role;

create or replace function public.ea_referral_candidate_status_action(p_email text,p_application_id uuid,p_action text,p_message text default null)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
  v_app public.ea_referral_applications;
  v_job public.ea_referral_jobs;
begin
  if p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or length(p_email)>254
    or p_action not in ('clarification_response','withdraw') or length(coalesce(p_message,''))>2000 then
    raise exception using errcode='22023',message='Candidate update is invalid';
  end if;
  select a.* into v_app from public.ea_referral_applications a
    join public.ea_referral_candidates c on c.id=a.candidate_id
    where a.id=p_application_id and lower(btrim(c.email))=lower(btrim(p_email)) for update of a;
  if not found then raise exception using errcode='P0002',message='Request not found'; end if;
  select * into v_job from public.ea_referral_jobs where id=v_app.job_id for update;
  if p_action='clarification_response' then
    if v_app.status<>'needs_clarification' or length(btrim(coalesce(p_message,'')))<1 then
      raise exception using errcode='23505',message='This request is not waiting for a response';
    end if;
    update public.ea_referral_applications set candidate_response=btrim(p_message),status='ready_for_review',updated_at=now()
      where id=v_app.id returning * into v_app;
    insert into public.ea_referral_events(kind,label,detail,tone,job_id,application_id)
      values('candidate_clarification_received','Candidate replied','Candidate sent a clarification response.','neutral',v_app.job_id,v_app.id);
  else
    if v_app.status in ('referral_confirmed','not_selected','slot_filled_other','withdrawn','selected_pending_submission')
      or exists(select 1 from public.ea_referral_slots where application_id=v_app.id) then
      raise exception using errcode='23505',message='This request can no longer be withdrawn';
    end if;
    update public.ea_referral_applications set status='withdrawn',withdrawn_at=now(),updated_at=now()
      where id=v_app.id returning * into v_app;
    insert into public.ea_referral_events(kind,label,detail,tone,job_id,application_id)
      values('candidate_withdrew','Candidate withdrew request','Candidate withdrew their referral request.','neutral',v_app.job_id,v_app.id);
  end if;
  return jsonb_build_object('id',v_app.id,'status',v_app.status,'submittedAt',v_app.submitted_at,'jobTitle',v_job.title);
end $$;
revoke all on function public.ea_referral_candidate_status_action(text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.ea_referral_candidate_status_action(text,uuid,text,text) to service_role;

create or replace function public.ea_referral_replace_candidate_resume(p_email text,p_application_id uuid,p_resume jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
  v_app public.ea_referral_applications;
  v_candidate public.ea_referral_candidates;
  v_job public.ea_referral_jobs;
  v_old public.ea_referral_resumes;
  v_resume public.ea_referral_resumes;
  v_version integer;
  v_ready boolean;
  v_fields jsonb:=p_resume->'parsedFields';
  v_status text;
begin
  if p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or length(p_email)>254
    or jsonb_typeof(p_resume) is distinct from 'object'
    or length(coalesce(p_resume->>'fileName','')) not between 1 and 160
    or (p_resume->>'fileSize') !~ '^[1-9][0-9]*$' or (p_resume->>'fileSize')::bigint>4194304
    or p_resume->>'fileType' not in ('application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    or p_resume->>'parserStatus' not in ('ready','correction_required')
    or p_resume->>'storagePath' !~ '^candidate/[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]{1,160}$'
    or jsonb_typeof(v_fields) is distinct from 'object' then
    raise exception using errcode='22023',message='Resume details are invalid';
  end if;
  select a.* into v_app from public.ea_referral_applications a
    join public.ea_referral_candidates c on c.id=a.candidate_id
    where a.id=p_application_id and lower(btrim(c.email))=lower(btrim(p_email)) for update of a;
  if not found then raise exception using errcode='P0002',message='Request not found'; end if;
  if v_app.status<>'correction_required' or exists(select 1 from public.ea_referral_slots where application_id=v_app.id) then
    raise exception using errcode='23505',message='A resume can only be updated after a correction request';
  end if;
  select * into v_candidate from public.ea_referral_candidates where id=v_app.candidate_id;
  select * into v_job from public.ea_referral_jobs where id=v_app.job_id for update;
  select * into v_old from public.ea_referral_resumes where id=v_app.resume_id for update;
  select coalesce(max(version),0)+1 into v_version from public.ea_referral_resumes where job_id=v_app.job_id and storage_path like 'candidate/'||v_app.id::text||'/%';
  v_ready:=p_resume->>'parserStatus'='ready'
    and v_fields->>'firstName'='true' and v_fields->>'lastName'='true'
    and v_fields->>'email'='true' and v_fields->>'phone'='true';
  v_status:=case when v_ready then 'ready_for_review' else 'correction_required' end;
  if v_old.id is not null then update public.ea_referral_resumes set is_current=false where id=v_old.id; end if;
  insert into public.ea_referral_resumes(auth_user_id,job_id,storage_path,file_name,file_size,content_type,version,parser_status,parsed_fields,scan_status,is_current)
    values(null,v_app.job_id,p_resume->>'storagePath',p_resume->>'fileName',(p_resume->>'fileSize')::bigint,p_resume->>'fileType',v_version,
      p_resume->>'parserStatus',v_fields,'clean',true) returning * into v_resume;
  update public.ea_referral_applications set resume_id=v_resume.id,
    resume=jsonb_build_object('fileName',v_resume.file_name,'fileSize',v_resume.file_size,'fileType',v_resume.content_type,'version',v_resume.version,'uploadedAt',v_resume.created_at,'fields',v_fields),
    resume_ready=v_ready,correction_fields=case when v_ready then '{}' else array(select key from jsonb_each(v_fields) where value='false'::jsonb) end,
    status=v_status,match_score=0,match='{"mandatory":0,"relevantWork":0,"preferred":0,"achievements":0}'::jsonb,
    match_summary='Assessment unavailable; owner review required.',evidence='[]'::jsonb,requirements='[]'::jsonb,updated_at=now()
    where id=v_app.id returning * into v_app;
  insert into public.ea_referral_events(kind,label,detail,tone,job_id,application_id)
    values('candidate_resume_replaced','Resume updated','Candidate replaced a resume after a correction request.','neutral',v_app.job_id,v_app.id);
  return jsonb_build_object('id',v_app.id,'status',v_app.status,'submittedAt',v_app.submitted_at,'jobTitle',v_job.title,
    'readiness',jsonb_build_object('ready',v_ready,'missingFields',case when v_ready then '[]'::jsonb else to_jsonb(array(select key from jsonb_each(v_fields) where value='false'::jsonb)) end));
end $$;
revoke all on function public.ea_referral_replace_candidate_resume(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.ea_referral_replace_candidate_resume(text,uuid,jsonb) to service_role;

do $$ declare t text; begin
  foreach t in array array['ea_referral_applications','ea_referral_slots','ea_referral_outside_referrals'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('alter table public.%I force row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
    execute format('grant all on public.%I to service_role',t);
  end loop;
end $$;
