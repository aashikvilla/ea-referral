-- Preserve the deployed submission RPC's validations and transaction while
-- removing only its obsolete one-role-per-email policy branch.
do $$
declare
  function_definition text;
  old_policy text := $policy$
    if exists(select 1 from public.ea_referral_applications ap join public.ea_referral_jobs prior_job on prior_job.id=ap.job_id
      where ap.candidate_id=candidate_id and prior_job.canonical_job_id<>canonical) then
      raise exception using errcode='23505',message='candidate_already_applied_for_another_role';
    end if;
$policy$;
  old_declaration text := 'candidate_id uuid; existing_application_id uuid;';
begin
  select pg_get_functiondef('public.ea_referral_submit_public_application(jsonb)'::regprocedure)
    into function_definition;
  if position(old_policy in function_definition)=0 then
    raise exception 'Expected one-role-per-candidate policy block was not found';
  end if;
  if position(old_declaration in function_definition)=0
    or position('into candidate_id from public.ea_referral_candidates' in function_definition)=0
    or position('if candidate_id is not null then' in function_definition)=0
    or position('ap.candidate_id=candidate_id' in function_definition)=0 then
    raise exception 'Expected candidate identity variable references were not found';
  end if;
  function_definition := replace(function_definition, old_policy, '');
  function_definition := replace(function_definition, old_declaration,
    'v_candidate_id uuid; existing_application_id uuid;');
  function_definition := replace(function_definition, 'into candidate_id from public.ea_referral_candidates',
    'into v_candidate_id from public.ea_referral_candidates');
  function_definition := replace(function_definition, 'if candidate_id is not null then',
    'if v_candidate_id is not null then');
  function_definition := replace(function_definition, 'ap.candidate_id=candidate_id',
    'ap.candidate_id=v_candidate_id');
  execute function_definition;
end $$;

