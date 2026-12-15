create or replace function public.ea_referral_bulk_decide_applications(
  p_actor_id uuid,
  p_application_ids uuid[],
  p_reason text,
  p_custom_message text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  target_count integer;
  updated_count integer;
  target_job uuid;
  v_candidate_message text;
begin
  if p_application_ids is null or cardinality(p_application_ids) < 1 or cardinality(p_application_ids) > 100 then
    raise exception using errcode='22023', message='Select between 1 and 100 requests.';
  end if;
  if cardinality(p_application_ids) <> (select count(distinct x) from unnest(p_application_ids) x) then
    raise exception using errcode='22023', message='Duplicate requests are not allowed.';
  end if;
  if p_reason not in ('already_referred','role_closed','experience_not_demonstrated','required_evidence_missing','resume_correction_unresolved','eligibility_issue','not_selected','custom') then
    raise exception using errcode='22023', message='Choose a supported reason.';
  end if;
  if p_reason='custom' and (p_custom_message is null or length(btrim(p_custom_message)) not between 1 and 1000) then
    raise exception using errcode='22023', message='A custom message is required.';
  end if;
  v_candidate_message := case p_reason
    when 'already_referred' then 'I have already referred someone for this role, so I will not be able to refer another person. Feel free to reach out to someone else at EA.'
    when 'role_closed' then 'It looks like this role has closed, so I will not be able to refer you for it.'
    when 'experience_not_demonstrated' then 'I will not be able to refer you for this role. The information shared did not demonstrate the experience this role calls for.'
    when 'required_evidence_missing' then 'I will not be able to refer you for this role because I could not confirm some of the role requirements from the information shared.'
    when 'resume_correction_unresolved' then 'I will not be able to move forward with this referral because the requested resume update is still outstanding.'
    when 'eligibility_issue' then 'I will not be able to move forward with this referral based on the eligibility information available.'
    when 'not_selected' then 'I will not be able to refer you for this role. This is my referral decision and is not an EA hiring decision.'
    else btrim(p_custom_message)
  end;
  select job_id into target_job from public.ea_referral_applications where id = p_application_ids[1];
  if target_job is null then raise exception using errcode='P0002', message='Request not found.'; end if;
  perform 1 from public.ea_referral_jobs where id=target_job for update;
  if not found then raise exception using errcode='P0002', message='Role not found.'; end if;
  if exists (select 1 from public.ea_referral_applications where id=any(p_application_ids) and job_id<>target_job) then
    raise exception using errcode='22023', message='Bulk decisions must be for one role.';
  end if;
  perform id from public.ea_referral_applications where id=any(p_application_ids) and job_id=target_job order by id for update;
  select count(*) into target_count from public.ea_referral_applications where id=any(p_application_ids) and job_id=target_job and status in ('ready_for_review','shortlisted','needs_clarification','correction_required','eligibility_review');
  if target_count <> cardinality(p_application_ids) then
    raise exception using errcode='22023', message='One or more requests have changed and cannot receive this decision. Refresh and review the selection.';
  end if;
  update public.ea_referral_applications
    set status='not_selected', candidate_message=v_candidate_message, updated_at=now()
    where id=any(p_application_ids) and job_id=target_job and status in ('ready_for_review','shortlisted','needs_clarification','correction_required','eligibility_review');
  get diagnostics updated_count = row_count;
  if updated_count <> cardinality(p_application_ids) then raise exception using errcode='40001', message='The selected requests changed. Refresh and try again.'; end if;
  insert into public.ea_referral_audit(actor_user_id,action,job_id,application_id,detail)
    select p_actor_id,'bulk_application_decision',target_job,id,jsonb_build_object('status','not_selected','reason',p_reason)
    from unnest(p_application_ids) as selected(id);
  return jsonb_build_object('ok',true,'updated_count',updated_count,'status','not_selected','candidate_message',v_candidate_message);
end $$;

revoke all on function public.ea_referral_bulk_decide_applications(uuid,uuid[],text,text) from public, anon, authenticated;
grant execute on function public.ea_referral_bulk_decide_applications(uuid,uuid[],text,text) to service_role;
