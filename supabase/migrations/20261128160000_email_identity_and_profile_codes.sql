-- Account-free candidates are identified by normalized email. Owner authentication and
-- server-only access to the private workspace are unchanged.
do $$
begin
  if exists (select 1 from public.ea_referral_candidates group by lower(btrim(email)) having count(*) > 1) then
    raise exception 'Cannot enable email identity while duplicate candidate emails exist';
  end if;
end $$;

update public.ea_referral_candidates set email=lower(btrim(email))
  where email is distinct from lower(btrim(email));
alter table public.ea_referral_candidates alter column auth_user_id drop not null;
alter table public.ea_referral_resumes alter column auth_user_id drop not null;
alter table public.ea_referral_applications drop constraint if exists ea_referral_application_identity_pair;
alter table public.ea_referral_applications add constraint ea_referral_application_identity_pair
  check (candidate_id is not null or user_id is null);
create unique index if not exists ea_referral_candidate_email_normalized_uidx
  on public.ea_referral_candidates(lower(btrim(email)));

-- Profile codes contain only HMAC keys/hashes. A row exists briefly even when
-- no profile matches so request/guessing limits are not an account oracle.
create table if not exists public.ea_referral_profile_codes (
  email_key text primary key check (email_key ~ '^[0-9a-f]{64}$'),
  code_hash text check (code_hash is null or code_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null default now(),
  used_at timestamptz,
  attempts smallint not null default 0 check (attempts between 0 and 5),
  request_count smallint not null default 0 check (request_count between 0 and 5),
  send_count smallint not null default 0 check (send_count between 0 and 3),
  window_started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.ea_referral_profile_codes enable row level security;
alter table public.ea_referral_profile_codes force row level security;
revoke all on public.ea_referral_profile_codes from public, anon, authenticated;
grant select, insert, update, delete on public.ea_referral_profile_codes to service_role;

create table if not exists public.ea_referral_public_submit_limits (
  rate_limit_key text primary key check (rate_limit_key ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null default now(),
  submit_count smallint not null default 0 check (submit_count between 0 and 10),
  updated_at timestamptz not null default now()
);
alter table public.ea_referral_public_submit_limits enable row level security;
alter table public.ea_referral_public_submit_limits force row level security;
revoke all on public.ea_referral_public_submit_limits from public, anon, authenticated;
grant select, insert, update, delete on public.ea_referral_public_submit_limits to service_role;
create index if not exists ea_referral_public_submit_limits_updated_idx
  on public.ea_referral_public_submit_limits(updated_at);

create or replace function public.ea_referral_claim_public_submission(p_rate_limit_key text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare v_row public.ea_referral_public_submit_limits; v_now timestamptz:=now();
begin
  if p_rate_limit_key !~ '^[0-9a-f]{64}$' then
    raise exception using errcode='22023',message='Submission rate limit key is invalid';
  end if;
  delete from public.ea_referral_public_submit_limits where updated_at<v_now-interval '1 day';
  insert into public.ea_referral_public_submit_limits(rate_limit_key) values(p_rate_limit_key) on conflict do nothing;
  select * into v_row from public.ea_referral_public_submit_limits limits
    where limits.rate_limit_key=p_rate_limit_key for update;
  if v_row.window_started_at<v_now-interval '1 hour' then
    update public.ea_referral_public_submit_limits set window_started_at=v_now,submit_count=1,updated_at=v_now
      where rate_limit_key=p_rate_limit_key;
  elsif v_row.submit_count>=10 then
    raise exception using errcode='23505',message='public_submission_rate_limited';
  else
    update public.ea_referral_public_submit_limits set submit_count=submit_count+1,updated_at=v_now
      where rate_limit_key=p_rate_limit_key;
  end if;
  return jsonb_build_object('claimed',true);
end $$;
revoke all on function public.ea_referral_claim_public_submission(text) from public,anon,authenticated;
grant execute on function public.ea_referral_claim_public_submission(text) to service_role;

create or replace function public.ea_referral_request_profile_code(p_email_key text,p_code_hash text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare v_row public.ea_referral_profile_codes; v_now timestamptz:=now();
begin
  if p_email_key !~ '^[0-9a-f]{64}$' or (p_code_hash is not null and p_code_hash !~ '^[0-9a-f]{64}$') then
    raise exception using errcode='22023',message='Invalid profile code request';
  end if;
  delete from public.ea_referral_profile_codes where updated_at<v_now-interval '1 day';
  insert into public.ea_referral_profile_codes(email_key) values(p_email_key) on conflict do nothing;
  select * into v_row from public.ea_referral_profile_codes where email_key=p_email_key for update;
  if v_row.window_started_at < v_now-interval '1 hour' then
    update public.ea_referral_profile_codes set code_hash=p_code_hash,expires_at=v_now+interval '10 minutes',
      used_at=null,attempts=0,request_count=1,send_count=case when p_code_hash is null then 0 else 1 end,
      window_started_at=v_now,updated_at=v_now where email_key=p_email_key;
    return jsonb_build_object('allowed',true);
  end if;
  if v_row.request_count>=5 or (p_code_hash is not null and v_row.send_count>=3) then
    return jsonb_build_object('allowed',false);
  end if;
  update public.ea_referral_profile_codes set code_hash=p_code_hash,expires_at=v_now+interval '10 minutes',
    used_at=null,attempts=0,request_count=request_count+1,
    send_count=send_count+case when p_code_hash is null then 0 else 1 end,
    updated_at=v_now where email_key=p_email_key;
  return jsonb_build_object('allowed',true);
end $$;

create or replace function public.ea_referral_consume_profile_code(p_email_key text,p_code_hash text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare v_row public.ea_referral_profile_codes; v_valid boolean:=false;
begin
  if p_email_key !~ '^[0-9a-f]{64}$' or p_code_hash !~ '^[0-9a-f]{64}$' then
    raise exception using errcode='22023',message='Invalid profile code';
  end if;
  select * into v_row from public.ea_referral_profile_codes where email_key=p_email_key for update;
  if not found or v_row.code_hash is null or v_row.used_at is not null or v_row.expires_at<=now() or v_row.attempts>=5 then
    return jsonb_build_object('verified',false);
  end if;
  v_valid:=v_row.code_hash=p_code_hash;
  update public.ea_referral_profile_codes set attempts=attempts+1,
    used_at=case when v_valid then now() else used_at end,updated_at=now() where email_key=p_email_key;
  return jsonb_build_object('verified',v_valid);
end $$;

revoke all on function public.ea_referral_request_profile_code(text,text) from public,anon,authenticated;
revoke all on function public.ea_referral_consume_profile_code(text,text) from public,anon,authenticated;
grant execute on function public.ea_referral_request_profile_code(text,text),public.ea_referral_consume_profile_code(text,text) to service_role;

create or replace function public.ea_referral_submit_public_application(p_input jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
  j public.ea_referral_jobs; c public.ea_referral_candidates; r public.ea_referral_resumes; a public.ea_referral_applications;
  candidate jsonb:=p_input->'candidate'; eligibility jsonb:=p_input->'eligibility'; listing jsonb:=p_input->'listing';
  resume jsonb:=p_input->'resume'; supporting jsonb:=coalesce(p_input->'supportingFiles','[]'::jsonb);
  showcase jsonb:=coalesce(p_input->'showcase','{}'::jsonb); canonical text:=p_input->>'jobId';
  email_value text:=lower(btrim(coalesce(candidate->>'email',''))); candidate_id uuid; existing_application_id uuid;
  next_status text:='ready_for_review'; support jsonb; support_sum bigint:=0;
begin
  if jsonb_typeof(candidate) is distinct from 'object'
    or jsonb_typeof(listing) is distinct from 'object'
    or jsonb_typeof(resume) is distinct from 'object'
    or jsonb_typeof(eligibility) is distinct from 'object'
    or jsonb_typeof(showcase) is distinct from 'object'
    or jsonb_typeof(supporting) is distinct from 'array' then
    raise exception using errcode='22023',message='Application data is invalid';
  end if;
  if email_value !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or length(email_value)>254
    or length(coalesce(candidate->>'firstName','')) not between 1 and 100
    or length(coalesce(candidate->>'lastName','')) not between 1 and 100
    or length(coalesce(candidate->>'country','')) not between 1 and 100
    or length(coalesce(candidate->>'phone','')) not between 7 and 40
    or length(regexp_replace(coalesce(candidate->>'phone',''),'\D','','g'))<7 then
    raise exception using errcode='22023',message='Candidate contact data is invalid';
  end if;
  if canonical !~ '^EA:[0-9]{1,32}$' or listing->>'canonicalJobId' is distinct from canonical
    or listing->>'title' is null or length(listing->>'title') not between 1 and 300
    or listing->>'officialUrl' !~ '^https://jobs\.ea\.com/en_US/careers/JobDetail/[^/]{1,180}/[0-9]{1,32}$'
    or regexp_replace(listing->>'officialUrl','^.*/([0-9]+)$','EA:\1') is distinct from canonical
    or jsonb_typeof(listing->'locations') is distinct from 'array'
    or length(coalesce(listing->>'description',''))>50000 then
    raise exception using errcode='22023',message='Verified EA listing details are required';
  end if;
  if eligibility->>'previouslyApplied' is distinct from 'false'
    or eligibility->>'previouslyReferred' is distinct from 'false'
    or eligibility->>'knowsOwner' is distinct from 'false'
    or eligibility->>'inListedLocation' is distinct from 'true' then
    raise exception using errcode='22023',message='This request requires owner eligibility review';
  end if;
  if length(coalesce(showcase->>'note',''))>500 or jsonb_array_length(supporting)>20 then
    raise exception using errcode='22023',message='Optional showcase exceeds the allowed limits';
  end if;
  if resume->>'storagePath' !~ '^intake/[0-9a-f-]{36}/resume/[^/]{1,160}$'
    or length(coalesce(resume->>'fileName','')) not between 1 and 160
    or (resume->>'fileSize') !~ '^[1-9][0-9]*$' or (resume->>'fileSize')::bigint>4194304
    or resume->>'fileType' not in ('application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    or resume->>'parserStatus'<>'ready'
    or resume->'fields' is distinct from '{"firstName":true,"lastName":true,"email":true,"phone":true}'::jsonb then
    raise exception using errcode='22023',message='Resume contact fields must be readable before submission';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(email_value,0));
  perform pg_advisory_xact_lock(hashtextextended(canonical,1));
  select id into candidate_id from public.ea_referral_candidates where lower(btrim(email))=email_value for update;
  if candidate_id is not null then
    select ap.id into existing_application_id from public.ea_referral_applications ap
      join public.ea_referral_jobs prior_job on prior_job.id=ap.job_id
      where ap.candidate_id=candidate_id and prior_job.canonical_job_id=canonical limit 1;
    if existing_application_id is not null then
      if coalesce((p_input->>'profileVerified')::boolean,false) then
        update public.ea_referral_candidates set first_name=candidate->>'firstName',last_name=candidate->>'lastName',
          phone=candidate->>'phone',country=candidate->>'country',current_title=coalesce(candidate->>'currentTitle',''),
          current_company=coalesce(candidate->>'currentCompany',''),relationship=candidate->>'relationship',updated_at=now()
          where id=candidate_id;
      end if;
      return jsonb_build_object('id',existing_application_id,'existing',true);
    end if;
    if exists(select 1 from public.ea_referral_applications ap join public.ea_referral_jobs prior_job on prior_job.id=ap.job_id
      where ap.candidate_id=candidate_id and prior_job.canonical_job_id<>canonical) then
      raise exception using errcode='23505',message='candidate_already_applied_for_another_role';
    end if;
    if not coalesce((p_input->>'profileVerified')::boolean,false) then
      raise exception using errcode='23505',message='profile_verification_required';
    end if;
  end if;
  select * into j from public.ea_referral_jobs where canonical_job_id=canonical for update;
  if found and exists(select 1 from public.ea_referral_slots where job_id=j.id) then
    raise exception using errcode='23505',message='Referral slot is already reserved or confirmed';
  end if;

  for support in select value from jsonb_array_elements(supporting) loop
    if support->>'storagePath' !~ '^intake/[0-9a-f-]{36}/support/[^/]{1,160}$'
      or length(coalesce(support->>'fileName','')) not between 1 and 160
      or (support->>'fileSize') !~ '^[1-9][0-9]*$' or (support->>'fileSize')::bigint>4194304
      or support->>'fileType' not in ('application/pdf','application/vnd.openxmlformats-officedocument.wordprocessingml.document') then
      raise exception using errcode='22023',message='A supporting file is invalid';
    end if;
    support_sum:=support_sum+(support->>'fileSize')::bigint;
  end loop;
  if support_sum>10485760 then raise exception using errcode='22023',message='Optional showcase files exceed the allowed size'; end if;

  if j.id is null then
    insert into public.ea_referral_jobs(canonical_job_id,title,team,location,locations,employment_type,official_url,description,status,availability,availability_checked_at,availability_source,availability_reason)
    values(canonical,listing->>'title',coalesce(listing->>'team',''),listing->>'location',array(select jsonb_array_elements_text(listing->'locations')),
      coalesce(listing->>'employmentType',''),listing->>'officialUrl',listing->>'description','open','open',now(),'official','active_listing') returning * into j;
  else
    update public.ea_referral_jobs set title=listing->>'title',team=coalesce(listing->>'team',''),location=listing->>'location',
      locations=array(select jsonb_array_elements_text(listing->'locations')),employment_type=coalesce(listing->>'employmentType',''),
      official_url=listing->>'officialUrl',description=listing->>'description',status='open',availability='open',
      availability_checked_at=now(),availability_source='official',availability_reason='active_listing',updated_at=now()
      where id=j.id returning * into j;
  end if;

  insert into public.ea_referral_candidates(auth_user_id,first_name,last_name,email,phone,country,current_title,current_company,relationship)
    values(null,candidate->>'firstName',candidate->>'lastName',email_value,candidate->>'phone',candidate->>'country',
      coalesce(candidate->>'currentTitle',''),coalesce(candidate->>'currentCompany',''),candidate->>'relationship')
    on conflict (lower(btrim(email))) do update set first_name=excluded.first_name,last_name=excluded.last_name,email=excluded.email,
      phone=excluded.phone,country=excluded.country,current_title=excluded.current_title,current_company=excluded.current_company,
      relationship=excluded.relationship,updated_at=now() returning * into c;
  insert into public.ea_referral_resumes(auth_user_id,job_id,storage_path,file_name,file_size,content_type,version,parser_status,parsed_fields,scan_status,is_current)
    values(null,j.id,resume->>'storagePath',resume->>'fileName',(resume->>'fileSize')::bigint,resume->>'fileType',1,'ready',resume->'fields','clean',true)
    returning * into r;
  insert into public.ea_referral_applications(job_id,candidate_id,user_id,status,eligibility,resume_id,resume,resume_ready,showcase)
    values(j.id,c.id,null,next_status,eligibility,r.id,
      jsonb_build_object('fileName',r.file_name,'fileSize',r.file_size,'fileType',r.content_type,'version',r.version,'uploadedAt',r.created_at,'fields',r.parsed_fields),
      true,showcase) returning * into a;
  for support in select value from jsonb_array_elements(supporting) loop
    insert into public.ea_referral_supporting_files(auth_user_id,application_id,storage_path,file_name,content_type,file_size,scan_status)
      values(null,a.id,support->>'storagePath',support->>'fileName',support->>'fileType',(support->>'fileSize')::bigint,'clean');
  end loop;
  update public.ea_referral_applications ap set showcase=jsonb_set(ap.showcase,'{files}',coalesce((
    select jsonb_agg(jsonb_build_object('name',f.file_name,'size',f.file_size,'type',f.content_type))
    from public.ea_referral_supporting_files f where f.application_id=a.id),'[]'::jsonb),true) where ap.id=a.id;
  insert into public.ea_referral_events(kind,label,detail,tone,job_id,application_id)
    values('application_submitted','Application received','Candidate submitted an application.','neutral',j.id,a.id);
  insert into public.ea_referral_audit(actor_user_id,action,job_id,application_id)
    values(null,'application_submitted',j.id,a.id);
  return jsonb_build_object('id',a.id,'existing',false);
end $$;

revoke all on function public.ea_referral_submit_public_application(jsonb) from public,anon,authenticated;
grant execute on function public.ea_referral_submit_public_application(jsonb) to service_role;
