-- Rova Live for signed-in travellers, and Rova's public answer pack (Logan 2026-12-07 10:03Z: signed-in travellers get
-- Rova's live answers through a mailbox).
--
-- ta_rova_questions is the mailbox. A signed-in traveller puts a question in with ta_rova_ask(): the question (300
-- characters at most) and a short summary of the active profile's trips (6000 at most). Traveler Ai's own assistant
-- model, which is never reachable from the internet, collects waiting questions with the service key (ta_rova_take),
-- writes each answer back (ta_rova_put) and reads the 👍/👎 votes (ta_rova_votes). The traveller reads only their own
-- questions (ta_rova_reply) and votes once per answer (ta_rova_vote). At most 40 questions an account a day.
--
-- ta_rova_answers is the public answer pack: answers about how Traveler Ai works and general travel know-how that
-- travellers rated well, with no one's trips, places, sums or names in them. Everyone may read it; only the service
-- key writes it. Nothing in either table is ever deleted, and neither accepts card or ID numbers or carbon figures.

create table public.ta_rova_questions (
  id         uuid primary key default gen_random_uuid(),
  owner      uuid not null default auth.uid(),
  profile    uuid not null references public.ta_travel_profiles (uid),
  question   text not null check (length(question) between 1 and 300),
  context    text not null default '' check (length(context) <= 6100),
  status     text not null default 'queued' check (status in ('queued', 'taken', 'answered', 'failed')),
  answer     text not null default '' check (length(answer) <= 1500),
  answer_id  text not null default '' check (answer_id ~ '^(ra_[0-9a-f]{14})?$'),
  route      text not null default '' check (route ~ '^[a-z_]{0,20}$'),
  intent     text not null default '' check (intent ~ '^[a-z_]{0,20}$'),
  asked      timestamptz not null default now(),
  taken      timestamptz,
  answered   timestamptz,
  vote       smallint check (vote in (-1, 1)),
  voted      timestamptz,
  vote_read  timestamptz
);
create index ta_rova_questions_wait on public.ta_rova_questions (asked) where status = 'queued';
create index ta_rova_questions_owner on public.ta_rova_questions (owner, asked desc);
create index ta_rova_questions_votes on public.ta_rova_questions (voted) where vote is not null and vote_read is null;
comment on table public.ta_rova_questions is 'Rova Live mailbox: a signed-in traveller''s question and the answer Traveler Ai''s own model wrote.';

create table public.ta_rova_answers (
  id        text primary key check (id ~ '^rk_[0-9a-f]{14}$'),
  question  text not null check (length(question) between 1 and 300),
  intent    text not null default '' check (intent ~ '^[a-z_]{0,20}$'),
  answer    text not null check (length(answer) between 1 and 1500),
  score     real not null default 0 check (score between 0 and 1),
  updated   timestamptz not null default now()
);
comment on table public.ta_rova_answers is 'Rova''s public answer pack: well-rated general answers, no traveller''s data.';

alter table public.ta_rova_questions enable row level security;
alter table public.ta_rova_answers enable row level security;
revoke all on public.ta_rova_questions from anon, authenticated;
revoke all on public.ta_rova_answers from anon, authenticated;
create policy "rova answers: everyone reads" on public.ta_rova_answers for select to anon, authenticated using (true);
grant select on public.ta_rova_answers to anon, authenticated;
create trigger ta_rova_questions_never_delete before delete on public.ta_rova_questions for each row execute function private.never_delete();
create trigger ta_rova_answers_never_delete before delete on public.ta_rova_answers for each row execute function private.never_delete();

create or replace function private.rova_guard() returns trigger language plpgsql set search_path = '' as $$
declare bad text;
begin
  bad := case tg_table_name
    when 'ta_rova_questions' then private.forbidden(jsonb_build_object('question', new.question, 'context', new.context, 'answer', new.answer))
    else private.forbidden(jsonb_build_object('question', new.question, 'answer', new.answer)) end;
  if bad is not null then raise exception 'Not stored: %', bad using errcode = '22023'; end if;
  return new;
end $$;
create trigger ta_rova_questions_guard before insert or update on public.ta_rova_questions for each row execute function private.rova_guard();
create trigger ta_rova_answers_guard before insert or update on public.ta_rova_answers for each row execute function private.rova_guard();

-- the traveller's three calls ---------------------------------------------------------------------------------------
create or replace function public.ta_rova_ask(p_profile text, p_question text, p_context text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); prof uuid; new_id uuid;
begin
  if me is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  select p.uid into prof from public.ta_travel_profiles p where p.owner = me and p.local_id = coalesce(p_profile, 'me');
  if prof is null then raise exception 'No such profile' using errcode = '22023'; end if;
  if (select count(*) from public.ta_rova_questions q where q.owner = me and q.asked > now() - interval '1 day') >= 40 then
    raise exception 'Rova has answered 40 questions today; ask again tomorrow' using errcode = '54000';
  end if;
  insert into public.ta_rova_questions (owner, profile, question, context)
  values (me, prof, left(btrim(p_question), 300), left(coalesce(p_context, ''), 6100)) returning id into new_id;
  return new_id;
end $$;

create or replace function public.ta_rova_reply(p_id uuid) returns table (status text, answer text, route text)
language sql stable security definer set search_path = '' as $$
  select q.status, q.answer, q.route from public.ta_rova_questions q where q.id = p_id and q.owner = auth.uid();
$$;

create or replace function public.ta_rova_vote(p_id uuid, p_vote smallint) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.ta_rova_questions q set vote = case when p_vote > 0 then 1 else -1 end, voted = now(), vote_read = null
  where q.id = p_id and q.owner = auth.uid() and q.status = 'answered';
  return found;
end $$;

-- the assistant model's three calls (service key only) ---------------------------------------------------------------
create or replace function public.ta_rova_take(n int default 10)
returns table (id uuid, profile uuid, question text, context text, asked timestamptz)
language sql security definer set search_path = '' as $$
  update public.ta_rova_questions q set status = 'taken', taken = now()
  where q.id in (select w.id from public.ta_rova_questions w
                 where w.status = 'queued' or (w.status = 'taken' and w.taken < now() - interval '10 minutes')
                 order by w.asked limit least(greatest(n, 1), 50) for update skip locked)
  returning q.id, q.profile, q.question, q.context, q.asked;
$$;

create or replace function public.ta_rova_put(p_id uuid, p_answer text, p_answer_id text default '', p_route text default '',
                                              p_intent text default '', p_ok boolean default true)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.ta_rova_questions q set status = case when p_ok and length(coalesce(p_answer, '')) > 0 then 'answered' else 'failed' end,
    answer = left(coalesce(p_answer, ''), 1500), answer_id = coalesce(p_answer_id, ''), route = coalesce(p_route, ''),
    intent = coalesce(p_intent, ''), answered = now()
  where q.id = p_id and q.status in ('queued', 'taken');
  return found;
end $$;

create or replace function public.ta_rova_votes(n int default 200) returns table (answer_id text, vote smallint, profile uuid)
language sql security definer set search_path = '' as $$
  update public.ta_rova_questions q set vote_read = now()
  where q.id in (select v.id from public.ta_rova_questions v where v.vote is not null and v.vote_read is null and v.answer_id <> ''
                 order by v.voted limit least(greatest(n, 1), 500) for update skip locked)
  returning q.answer_id, q.vote, q.profile;
$$;

revoke all on function public.ta_rova_ask(text, text, text), public.ta_rova_reply(uuid), public.ta_rova_vote(uuid, smallint) from public, anon;
grant execute on function public.ta_rova_ask(text, text, text), public.ta_rova_reply(uuid), public.ta_rova_vote(uuid, smallint) to authenticated;
revoke all on function public.ta_rova_take(int), public.ta_rova_put(uuid, text, text, text, text, boolean), public.ta_rova_votes(int) from public, anon, authenticated;
grant execute on function public.ta_rova_take(int), public.ta_rova_put(uuid, text, text, text, text, boolean), public.ta_rova_votes(int) to service_role;
revoke all on function private.rova_guard() from public, anon, authenticated;
