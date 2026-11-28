-- Enforce one referral application per verified candidate account across EA roles.
create or replace function public.ea_referral_submit_application(p_actor_id uuid,p_input jsonb)
returns jsonb language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  j public.ea_referral_jobs;
  c public.ea_referral_candidates;
  r public.ea_referral_resumes;
  a public.ea_referral_applications;
  candidate jsonb:=p_input->'candidate';
  eligibility jsonb:=p_input->'eligibility';
  listing jsonb:=p_input->'listing';
  showcase jsonb:=coalesce(p_input->'showcase','{}'::jsonb);
  canonical text:=p_input->>'jobId';
  resume_id uuid;
  existing_application_id uuid;
  next_status text:='ready_for_review';
begin
  if p_actor_id is null then raise exception using errcode='22023', message='Verified candidate required'; end if;
  if canonical !~ '^EA:[0-9]{1,32}$' or listing->>'canonicalJobId' is distinct from canonical then
    raise exception using errcode='22023', message='Verified EA listing details are required';
  end if;
  if listing->>'title' is null or length(listing->>'title') not between 1 and 300
    or listing->>'officialUrl' !~ '^https://jobs\.ea\.com/en_US/careers/JobDetail/[^/]{1,180}/[0-9]{1,32}$'
    or regexp_replace(listing->>'officialUrl','^.*/([0-9]+)$','EA:\1') is distinct from canonical
    or jsonb_typeof(listing->'locations') is distinct from 'array'
    or length(coalesce(listing->>'description',''))>50000 then
    raise exception using errcode='22023', message='Verified EA listing details are invalid';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_actor_id::text,0));
  perform pg_advisory_xact_lock(hashtextextended(canonical,1));
  if exists(select 1 from public.ea_referral_deletion_requests where auth_user_id=p_actor_id and status='pending') then
    raise exception using errcode='23505', message='A pending data deletion request blocks new applications';
  end if;
  if length(coalesce(candidate->>'firstName','')) not between 1 and 100
    or length(coalesce(candidate->>'lastName','')) not between 1 and 100
    or length(coalesce(candidate->>'country','')) not between 1 and 100
    or length(coalesce(candidate->>'phone','')) not between 7 and 40
    or (candidate->>'email') !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception using errcode='22023', message='Candidate contact data is invalid';
  end if;
  if lower(coalesce(candidate->>'email','')) <> lower(coalesce((select email from auth.users where id=p_actor_id),'')) then
    raise exception using errcode='22023', message='Use the verified account email';
  end if;
  if coalesce((eligibility->>'knowsOwner')::boolean,false)
    or coalesce((eligibility->>'previouslyApplied')::boolean,false)
    or coalesce((eligibility->>'previouslyReferred')::boolean,false) then
    raise exception using errcode='22023', message='This request cannot continue through public intake';
  end if;
  if eligibility->>'previouslyApplied' is distinct from 'false'
    or eligibility->>'previouslyReferred' is distinct from 'false'
    or eligibility->>'knowsOwner' is distinct from 'false'
    or eligibility->>'inListedLocation' is distinct from 'true' then
    next_status:='eligibility_review';
  end if;
  begin resume_id:=(p_input->>'resumeId')::uuid;
  exception when others then raise exception using errcode='22023', message='A verified resume upload is required'; end;

  select * into j from public.ea_referral_jobs where canonical_job_id=canonical for update;
  if found then
    select id into existing_application_id from public.ea_referral_applications where job_id=j.id and user_id=p_actor_id;
    if found then return jsonb_build_object('id',existing_application_id,'existing',true); end if;
    if exists(select 1 from public.ea_referral_slots where job_id=j.id) then
      raise exception using errcode='23505', message='Referral slot is already reserved or confirmed';
    end if;
  end if;

  if exists(
    select 1 from public.ea_referral_applications prior_application
    join public.ea_referral_jobs prior_job on prior_job.id=prior_application.job_id
    where prior_application.user_id=p_actor_id and prior_job.canonical_job_id<>canonical
  ) then
    raise exception using errcode='23505', message='candidate_already_applied_for_another_role';
  end if;

  select * into r from public.ea_referral_resumes where id=resume_id and auth_user_id=p_actor_id for update;
  if not found or (r.job_id is not null and (j.id is null or r.job_id<>j.id))
    or r.is_current is not true or r.scan_status<>'clean' or r.parser_status<>'ready'
    or not (r.parsed_fields @> '{"firstName":true,"lastName":true,"email":true,"phone":true}'::jsonb) then
    raise exception using errcode='22023', message='Resume contact fields must be verified before submission';
  end if;
  if length(coalesce(showcase->>'note',''))>500
    or coalesce((select sum((f->>'size')::bigint) from jsonb_array_elements(coalesce(showcase->'files','[]'::jsonb)) f),0)>10485760 then
    raise exception using errcode='22023', message='Optional showcase exceeds the allowed size';
  end if;
  if jsonb_typeof(p_input->'supportingFileIds')='array' then
    if (select coalesce(sum(f.file_size),0) from public.ea_referral_supporting_files f where f.id in
      (select value::uuid from jsonb_array_elements_text(p_input->'supportingFileIds'))
      and f.auth_user_id=p_actor_id and f.application_id is null and f.scan_status='clean')>10485760 then
      raise exception using errcode='22023', message='Optional showcase files exceed the allowed aggregate size';
    end if;
    if (select count(*) from jsonb_array_elements_text(p_input->'supportingFileIds')) <>
      (select count(*) from public.ea_referral_supporting_files where id in
        (select value::uuid from jsonb_array_elements_text(p_input->'supportingFileIds'))
        and auth_user_id=p_actor_id and application_id is null and scan_status='clean') then
      raise exception using errcode='22023', message='Supporting file ownership or scan validation failed';
    end if;
  end if;

  if j.id is null then
    insert into public.ea_referral_jobs(canonical_job_id,title,team,location,locations,employment_type,official_url,description,status,availability,availability_checked_at,availability_source,availability_reason)
    values(canonical,listing->>'title',coalesce(listing->>'team',''),listing->>'location',
      array(select jsonb_array_elements_text(listing->'locations')),coalesce(listing->>'employmentType',''),
      listing->>'officialUrl',listing->>'description','open','open',now(),'official','active_listing')
    returning * into j;
  else
    update public.ea_referral_jobs set title=listing->>'title',team=coalesce(listing->>'team',''),
      location=listing->>'location',locations=array(select jsonb_array_elements_text(listing->'locations')),
      employment_type=coalesce(listing->>'employmentType',''),official_url=listing->>'officialUrl',
      description=listing->>'description',status='open',availability='open',availability_checked_at=now(),
      availability_source='official',availability_reason='active_listing',updated_at=now()
      where id=j.id returning * into j;
  end if;

  update public.ea_referral_resumes set job_id=j.id
    where id=r.id and auth_user_id=p_actor_id and job_id is null;
  update public.ea_referral_resumes set is_current=false
    where auth_user_id=p_actor_id and job_id=j.id and id<>r.id and is_current=true;
  update public.ea_referral_resumes set is_current=true where id=r.id;
  insert into public.ea_referral_candidates(auth_user_id,first_name,last_name,email,phone,country,current_title,current_company,relationship)
  values(p_actor_id,candidate->>'firstName',candidate->>'lastName',candidate->>'email',candidate->>'phone',candidate->>'country',
    coalesce(candidate->>'currentTitle',''),coalesce(candidate->>'currentCompany',''),candidate->>'relationship')
  on conflict(auth_user_id) do update set first_name=excluded.first_name,last_name=excluded.last_name,email=excluded.email,
    phone=excluded.phone,country=excluded.country,current_title=excluded.current_title,current_company=excluded.current_company,
    relationship=excluded.relationship,updated_at=now() returning * into c;
  insert into public.ea_referral_applications(job_id,candidate_id,user_id,status,eligibility,resume_id,resume,resume_ready,showcase)
  values(j.id,c.id,p_actor_id,next_status,eligibility,r.id,
    jsonb_build_object('fileName',r.file_name,'fileSize',r.file_size,'fileType',r.content_type,'version',r.version,'uploadedAt',r.created_at,'fields',r.parsed_fields),
    true,showcase) returning * into a;
  if jsonb_typeof(p_input->'supportingFileIds')='array' then
    update public.ea_referral_supporting_files set application_id=a.id where id in
      (select value::uuid from jsonb_array_elements_text(p_input->'supportingFileIds'))
      and auth_user_id=p_actor_id and application_id is null and scan_status='clean';
    update public.ea_referral_applications ap set showcase=jsonb_set(ap.showcase,'{files}',coalesce((
      select jsonb_agg(jsonb_build_object('id',f.id,'name',f.file_name,'size',f.file_size,'type',f.content_type))
      from public.ea_referral_supporting_files f where f.application_id=a.id),'[]'::jsonb),true) where ap.id=a.id;
  else
    update public.ea_referral_applications ap set showcase=jsonb_set(ap.showcase,'{files}','[]'::jsonb,true) where ap.id=a.id;
  end if;
  insert into public.ea_referral_events(kind,label,detail,tone,job_id,application_id)
    values('application_submitted','Application received','Candidate submitted an application.','neutral',j.id,a.id);
  insert into public.ea_referral_audit(actor_user_id,action,job_id,application_id)
    values(p_actor_id,'application_submitted',j.id,a.id);
  return jsonb_build_object('id',a.id,'existing',false);
end $$;

revoke all on function public.ea_referral_submit_application(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.ea_referral_submit_application(uuid,jsonb) to service_role;
