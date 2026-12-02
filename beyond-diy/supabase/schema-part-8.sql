-- =============================================================================
-- Beyond DIY - database update for Part 8 (evidence, closing the job, reviews)
-- Run AFTER schema-part-7.sql. Does not delete any data. Safe to run more than once.
-- Evidence rules, closing, payouts on close and reviews have been in the
-- database since Part 0.2. This part adds checks and the lists the screens need.
-- =============================================================================

begin;

-- 1. Evidence files must sit in the job's own evidence folder:
--    job-media/{issue_id}/evidence/{name}.jpg|png|heic|pdf  (no ".."), max 40 per job.
create or replace function private.check_evidence_file() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_issue uuid;
begin
  select j.issue_id into v_issue from public.jobs j where j.id = new.job_id;
  if new.file_path !~ ('^' || v_issue::text || '/evidence/[A-Za-z0-9_-]{1,80}\.(jpg|png|heic|pdf)$') then
    raise exception 'Evidence must be stored in the job''s own folder' using errcode = '22023';
  end if;
  if (select count(*) from public.job_evidence e where e.job_id = new.job_id) >= 40 then
    raise exception 'A job can have up to 40 evidence files' using errcode = '23514';
  end if;
  return new;
end $$;

drop trigger if exists check_evidence_file on public.job_evidence;
create trigger check_evidence_file before insert on public.job_evidence
  for each row execute function private.check_evidence_file();

-- 2. Storage: anyone who can see a report may add report photos to its folder, but
--    only the people ON THE JOB may upload into its "evidence" folder.
drop policy if exists "bd job media upload" on storage.objects;
create policy "bd job media upload" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'job-media'
    and private.can_view_issue(private.try_uuid((storage.foldername(name))[1]))
    and (
      coalesce((storage.foldername(name))[2], '') <> 'evidence'
      or exists (select 1 from public.jobs j
                 where j.issue_id = private.try_uuid((storage.foldername(name))[1]) and private.is_on_job(j.id))
    )
  );

-- 3. Reviews of the tradesperson on a job, for the people who can see the report.
--    Authors are shown as "First L." with their role, nothing else.
create or replace function private.short_name(p_profile uuid) returns text
language sql stable security definer set search_path = '' as $$
  select split_part(p.full_name, ' ', 1) || coalesce(' ' || nullif(left(split_part(p.full_name, ' ', 2), 1), '') || '.', '')
  from public.profiles p where p.id = p_profile and p.deleted_at is null
$$;

create or replace function public.tradesperson_reviews(p_job_id uuid)
returns table (id uuid, rating smallint, body text, created_at timestamptz, author_label text, reply_body text)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare v_business uuid;
begin
  if not exists (select 1 from public.jobs j where j.id = p_job_id and private.can_view_issue(j.issue_id)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select j.assigned_business_id into v_business from public.jobs j where j.id = p_job_id;
  return query
    select r.id, r.rating, r.body, r.created_at,
           coalesce(private.short_name(r.author_id), 'Former user') || ' · ' ||
             case when exists (select 1 from public.tenancies t where t.tenant_profile_id = r.author_id) then 'Tenant' else 'Landlord' end,
           rr.body
    from public.reviews r
    left join public.review_replies rr on rr.review_id = r.id
    where r.subject_business_id = v_business and r.status = 'visible'
    order by r.created_at desc
    limit 50;
end $$;

-- 4. Reviews about me (or my business), including hidden ones with the reason.
create or replace function public.my_reviews()
returns table (id uuid, subject_kind public.review_subject, rating smallint, body text, status public.review_status,
               moderation_reason text, created_at timestamptz, author_label text, reply_body text, job_code text)
language sql stable security definer set search_path = '' as $$
  select r.id, r.subject_kind, r.rating, r.body, r.status, r.moderation_reason, r.created_at,
         coalesce(private.short_name(r.author_id), 'Former user'), rr.body, j.job_code
  from public.reviews r
  join public.jobs j on j.id = r.job_id
  left join public.review_replies rr on rr.review_id = r.id
  where r.subject_profile_id = (select auth.uid())
     or (r.subject_business_id is not null and private.owns_business(r.subject_business_id))
  order by r.created_at desc
  limit 100
$$;

-- 5. Repair history for a property: finished jobs, who did them and the evidence.
--    The amount paid is only shown to the owner (managers can't see money).
create or replace function public.property_history(p_property_id uuid)
returns table (issue_id uuid, job_id uuid, job_code text, category text, closed_at timestamptz,
               business_name text, evidence_count integer, has_certificate boolean, paid_pence integer, status public.job_status)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare v_owner boolean := private.owns_property(p_property_id);
begin
  if not private.can_manage_property(p_property_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select i.id, j.id, j.job_code, c.label, j.closed_at, b.trading_name,
           (select count(*)::integer from public.job_evidence e where e.job_id = j.id),
           exists (select 1 from public.job_evidence e where e.job_id = j.id and e.kind = 'certificate'),
           case when v_owner then
             (select coalesce(sum(pay.amount_pence - pay.refunded_pence), 0)::integer from public.payments pay where pay.job_id = j.id)
           end,
           j.status
    from public.jobs j
    join public.issues i on i.id = j.issue_id
    join public.issue_categories c on c.code = i.category_code
    left join public.trade_businesses b on b.id = j.assigned_business_id
    where i.property_id = p_property_id and j.status in ('closed', 'settled_by_dispute_rule')
    order by j.closed_at desc nulls last
    limit 100;
end $$;

-- 6. FIX (from Part 0.2): the reply check could pass when the review was about a
--    business, because a NULL comparison isn't "false". Now it is checked strictly,
--    so only the person or business reviewed can reply.
create or replace function public.reply_to_review(p_review_id uuid, p_body text) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_review public.reviews%rowtype;
begin
  select * into v_review from public.reviews where id = p_review_id;
  if not found or not (
       coalesce(v_review.subject_profile_id = (select auth.uid()), false)
       or (v_review.subject_business_id is not null and coalesce(private.owns_business(v_review.subject_business_id), false))
     ) then
    raise exception 'Only the person reviewed can reply' using errcode = '42501';
  end if;
  if p_body is null or length(trim(p_body)) not between 1 and 1000 then
    raise exception 'Write a reply of up to 1000 characters' using errcode = '22023';
  end if;
  insert into public.review_replies (review_id, author_id, body) values (p_review_id, (select auth.uid()), trim(p_body));
exception when unique_violation then
  raise exception 'You have already replied' using errcode = '23505';
end $$;

-- 7. FIX: the same NULL issue in two other checks.
--    a) Cancelling a report whose reporter's account was deleted.
create or replace function public.cancel_issue(p_issue_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_issue public.issues%rowtype;
begin
  select * into v_issue from public.issues where id = p_issue_id for update;
  if not found or not (coalesce(v_issue.reported_by = (select auth.uid()), false)
                       or coalesce(private.can_manage_property(v_issue.property_id), false)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_issue.status <> 'awaiting_approval' then
    raise exception 'Only reports that are waiting for approval can be cancelled' using errcode = '23514';
  end if;
  update public.issues
  set status = 'cancelled', decided_by = (select auth.uid()), decided_at = now(), updated_at = now()
  where id = p_issue_id;
end $$;

--    b) Ending a worker invite that nobody has accepted yet (no worker on it).
create or replace function public.end_worker_link(p_link_id uuid)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_link public.worker_links%rowtype;
begin
  select * into v_link from public.worker_links where id = p_link_id for update;
  if not found or not (coalesce(private.owns_business(v_link.business_id), false)
                       or coalesce(v_link.worker_profile_id = (select auth.uid()), false)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.worker_links set status = 'ended', decided_at = now() where id = p_link_id;
end $$;

revoke execute on function public.tradesperson_reviews(uuid) from public, anon;
revoke execute on function public.my_reviews() from public, anon;
revoke execute on function public.property_history(uuid) from public, anon;
grant execute on function public.tradesperson_reviews(uuid) to authenticated;
grant execute on function public.my_reviews() to authenticated;
grant execute on function public.property_history(uuid) to authenticated;

commit;
