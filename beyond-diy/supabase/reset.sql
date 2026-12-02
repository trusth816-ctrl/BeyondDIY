-- =============================================================================
-- Beyond DIY - RESET (deletes ALL Beyond DIY data and structure)
-- Only for development. Never run on a project with real users.
-- After this, run the install files again in order (see README.md).
-- =============================================================================

begin;

-- Storage: remove our policies. Bucket files must be emptied in the dashboard
-- (Storage -> bucket -> select all -> delete) before a bucket can be removed.
do $$
declare pol record;
begin
  for pol in select policyname from pg_policies
             where schemaname = 'storage' and tablename = 'objects' and policyname like 'bd %' loop
    execute format('drop policy %I on storage.objects', pol.policyname);
  end loop;
end $$;

do $$
begin
  delete from storage.buckets
  where id in ('property-documents', 'avatars', 'verification-evidence', 'job-media')
    and not exists (select 1 from storage.objects o where o.bucket_id = storage.buckets.id);
exception when others then
  raise notice 'Buckets not removed (empty them in the dashboard first): %', sqlerrm;
end $$;

-- Sign-up trigger lives on auth.users.
drop trigger if exists on_auth_user_created on auth.users;

-- Part 3 tables
drop table if exists public.hmo_documents cascade;

-- Part 0.2 tables
drop table if exists
  public.assistant_messages, public.review_reports, public.review_replies, public.reviews, public.job_evidence,
  public.disputes, public.payments, public.quote_lines, public.quotes, public.dispatch_offers, public.jobs,
  public.issue_photos, public.issues, public.business_credentials, public.business_trades, public.credential_rules,
  public.issue_categories, public.trades, public.app_settings
cascade;

-- Part 0.1 tables
drop table if exists
  public.beyond_diy_management, public.feature_flags, public.subscriptions, public.plan_prices, public.plans,
  public.right_to_work_checks, public.account_verifications, public.worker_links, public.trade_businesses,
  public.manager_property_assignments, public.manager_links, public.tenant_invites, public.tenant_preferences,
  public.tenancy_safe_access_notes, public.tenancies, public.property_hmo_details, public.certificates,
  public.property_fire_systems, public.property_alarms, public.rooms, public.property_access_notes,
  public.properties, public.organisation_members, public.organisations, public.profiles
cascade;

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'property_hmo_check', 'create_tenant_invite', 'redeem_tenant_invite', 'invite_manager',
        'respond_to_manager_invite', 'request_manager_link', 'decide_manager_request', 'revoke_manager',
        'invite_worker', 'respond_to_worker_invite', 'end_worker_link', 'my_pending_invites',
        'archive_property', 'enable_beyond_diy_management', 'disable_beyond_diy_management',
        -- Part 0.2
        'report_issue', 'decide_issue', 'set_job_category', 'dispatch_tick', 'my_job_offers', 'respond_to_offer',
        'job_address', 'job_attendee', 'submit_quote', 'decide_quote', 'settle_dispute', 'complete_job',
        'leave_review', 'reply_to_review', 'report_review')
  loop
    execute format('drop function %s', f.sig);
  end loop;
end $$;

drop schema if exists private cascade;

-- Demo accounts created by seed.sql (all use @example.com addresses).
delete from auth.users where email like '%@example.com';

drop type if exists
  public.account_type, public.organisation_kind, public.owner_type, public.property_type, public.letting_mode,
  public.property_use, public.heating_fuel, public.alarm_kind, public.alarm_power, public.certificate_kind,
  public.tenancy_status, public.link_status, public.link_initiator, public.business_type, public.worker_added_via,
  public.verification_status, public.rtw_method, public.rtw_result, public.plan_audience, public.billing_period,
  public.subscription_status,
  -- Part 0.2
  public.credential_kind, public.credential_requirement, public.issue_status, public.job_status, public.offer_response,
  public.quote_kind, public.quote_status, public.payment_status, public.evidence_kind, public.review_subject,
  public.review_status, public.chat_role,
  -- Part 3
  public.hmo_document_kind
cascade;

commit;
