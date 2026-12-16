-- =====================================================================
--  ترقية المنصة: متابعة طلاب الجامعات
--  (الأدوار الأربعة، الجامعات والاختصاصات، العلامات الجامعية، أوقات الدوام، الاعتذارات، المحادثات)
--  يُنفَّذ مرة واحدة فوق قاعدة البيانات الموجودة. آمن لإعادة التشغيل، ولا يحذف أي بيانات.
--  التنفيذ: لوحة Supabase ← SQL Editor ← + ← الصق الملف كاملاً ← Run
-- =====================================================================

-- ---------- 1) الأدوار: مطور (dev) / سوبر أدمن (super) / مشرف (admin) / طالب (student) ----------
alter table public.profiles drop constraint if exists profiles_role_chk;
alter table public.profiles add constraint profiles_role_chk check (role in ('dev','super','admin','mentor','student'));

-- الكادر: يرى كل شيء (المشرف قراءة ونتائج وتقارير، ويرفع المحاضرات، ويرد على الاعتذارات، ويكتب في قناة الإعلانات)
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce((select role in ('dev','super','admin','mentor') from public.profiles where id = auth.uid()), false) $$;

-- الإدارة: المطور والسوبر أدمن (إضافة وتعديل وحذف)
create or replace function public.is_manager() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce((select role in ('dev','super') from public.profiles where id = auth.uid()), false) $$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select public.is_manager() $$;

-- ---------- 2) الجداول الجديدة ----------
create table if not exists public.unis (
  id text primary key, data jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());

create table if not exists public.marks (
  id text primary key, student_id text not null, data jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
create index if not exists marks_student_idx on public.marks(student_id);

-- البرنامج الأسبوعي (kind = class) والمذاكرات والامتحانات (kind = event)
create table if not exists public.agenda (
  id text primary key, student_id text not null, data jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
create index if not exists agenda_student_idx on public.agenda(student_id);

create table if not exists public.excuses (
  id text primary key, student_id text not null,
  status text not null default 'pending' check (status in ('pending','accepted','rejected')),
  reply text not null default '', data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists excuses_student_idx on public.excuses(student_id);

-- الطالب لا يقرّر نتيجة اعتذاره
create or replace function public.excuses_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_staff() then
    new.status := 'pending'; new.reply := '';
    if tg_op = 'UPDATE' then new.student_id := old.student_id; end if;
  elsif tg_op = 'UPDATE' and auth.uid() is not null then
    new.student_id := old.student_id;
  end if;
  new.updated_at := now(); return new;
end $$;
drop trigger if exists excuses_guard on public.excuses;
create trigger excuses_guard before insert or update on public.excuses for each row execute function public.excuses_guard();

alter table public.unis    enable row level security;
alter table public.marks   enable row level security;
alter table public.agenda  enable row level security;
alter table public.excuses enable row level security;

drop policy if exists unis_select on public.unis;
create policy unis_select on public.unis for select to authenticated using (true);
drop policy if exists unis_write on public.unis;
create policy unis_write on public.unis for all to authenticated using (public.is_manager()) with check (public.is_manager());

drop policy if exists marks_select on public.marks;
create policy marks_select on public.marks for select to authenticated using (public.is_staff() or student_id = public.my_student_id());
drop policy if exists marks_write on public.marks;
create policy marks_write on public.marks for all to authenticated
  using (public.is_manager() or student_id = public.my_student_id()) with check (public.is_manager() or student_id = public.my_student_id());

drop policy if exists agenda_select on public.agenda;
create policy agenda_select on public.agenda for select to authenticated using (public.is_staff() or student_id = public.my_student_id());
drop policy if exists agenda_write on public.agenda;
create policy agenda_write on public.agenda for all to authenticated
  using (public.is_manager() or student_id = public.my_student_id()) with check (public.is_manager() or student_id = public.my_student_id());

drop policy if exists excuses_select on public.excuses;
create policy excuses_select on public.excuses for select to authenticated using (public.is_staff() or student_id = public.my_student_id());
drop policy if exists excuses_insert on public.excuses;
create policy excuses_insert on public.excuses for insert to authenticated with check (public.is_staff() or student_id = public.my_student_id());
drop policy if exists excuses_update on public.excuses;
create policy excuses_update on public.excuses for update to authenticated
  using (public.is_staff() or (student_id = public.my_student_id() and status = 'pending'))
  with check (public.is_staff() or student_id = public.my_student_id());
drop policy if exists excuses_delete on public.excuses;
create policy excuses_delete on public.excuses for delete to authenticated
  using (public.is_manager() or (student_id = public.my_student_id() and status = 'pending'));

-- ---------- 3) الكتابة في الجداول السابقة للإدارة فقط (المشرف يقرأ) ----------
do $$
declare r record;
begin
  for r in select * from (values
    ('students','students_write'),('tasks','tasks_write'),('sessions','sessions_write'),('notes','notes_write'),
    ('surveys','surveys_write'),('stages','stages_write'),('student_credentials','creds_staff')) v(t,p)
  loop
    execute format('drop policy if exists %I on public.%I', r.p, r.t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_manager()) with check (public.is_manager())', r.p, r.t);
  end loop;
  for r in select * from (values
    ('activity','activity_delete'),('survey_responses','responses_delete'),('survey_participation','participation_delete'),
    ('exam_attempts','attempts_delete'),('notifications','notif_delete'),('stage_unlocks','stage_unlocks_delete'),('submissions','subs_delete')) v(t,p)
  loop
    execute format('drop policy if exists %I on public.%I', r.p, r.t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_manager())', r.p, r.t);
  end loop;
end $$;

drop policy if exists exams_staff on public.exams;
create policy exams_staff on public.exams for select to authenticated using (public.is_staff());
drop policy if exists exams_write on public.exams;
create policy exams_write on public.exams for all to authenticated using (public.is_manager()) with check (public.is_manager());

drop policy if exists subs_insert on public.submissions;
create policy subs_insert on public.submissions for insert to authenticated
  with check (public.is_manager() or student_id = public.my_student_id());
drop policy if exists subs_update on public.submissions;
create policy subs_update on public.submissions for update to authenticated
  using (public.is_manager() or (student_id = public.my_student_id() and status <> 'graded'))
  with check (public.is_manager() or student_id = public.my_student_id());

drop policy if exists notif_update on public.notifications;
create policy notif_update on public.notifications for update to authenticated
  using (public.is_manager() or (public.is_staff() and created_by = auth.uid())) with check (public.is_staff());

drop policy if exists stage_secrets_select on public.stage_secrets;
create policy stage_secrets_select on public.stage_secrets for select to authenticated using (public.is_manager());

-- التصحيح اليدوي وكلمات سر المراحل للإدارة فقط، وتسمية «الرقم الرباعي» في رسائل الاختبار، وإرسال الفئة المستهدفة مع الاختبار
do $$
declare d text;
begin
  execute replace(pg_get_functiondef('public.grade_exam_attempt(text,jsonb)'::regprocedure), 'public.is_staff()', 'public.is_manager()');
  execute replace(pg_get_functiondef('public.set_stage_password(text,text)'::regprocedure), 'public.is_staff()', 'public.is_manager()');
  execute replace(replace(pg_get_functiondef('public.start_exam(text,text)'::regprocedure), 'رقم امتحاني', 'رقم رباعي'), 'الرقم الامتحاني', 'الرقم الرباعي');
  d := pg_get_functiondef('public._exam_public(public.exams)'::regprocedure);
  if position('''aud''' in d) = 0 then execute replace(d, '''id'', e.id,', '''id'', e.id, ''aud'', e.data->''aud'','); end if;
end $$;

-- مرحلة بلا كلمة سر (noPw): تُفتح مباشرة لمن يحق له
create or replace function public.can_stage(p_stage text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_staff() or coalesce(p_stage,'') = '' or exists (
    select 1 from public.stages g
     where g.id = p_stage
       and coalesce((g.data->>'open')::boolean, false)
       and (not coalesce((g.data->>'restrict')::boolean, false)
            or coalesce(g.data->'allowed','[]'::jsonb) ? coalesce(public.my_student_id(),''))
       and (coalesce((g.data->>'noPw')::boolean, false)
            or exists (select 1 from public.stage_unlocks u where u.stage_id = g.id and u.user_id = auth.uid()))) $$;

-- ---------- 4) المحادثات ----------
create table if not exists public.chat_rooms (
  id text primary key, kind text not null default 'group' check (kind in ('group','channel')),
  name text not null, everyone boolean not null default false, locked boolean not null default false,
  data jsonb not null default '{}'::jsonb, created_by uuid, created_at timestamptz not null default now());
create table if not exists public.chat_members (
  room_id text not null references public.chat_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  added_at timestamptz not null default now(), primary key (room_id, user_id));
create table if not exists public.chat_reads (
  room_id text not null references public.chat_rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  last_read_at timestamptz not null default now(), primary key (room_id, user_id));
create table if not exists public.chat_messages (
  id text primary key, room_id text not null references public.chat_rooms(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  author_name text not null default '', author_role text not null default '',
  body text not null default '' check (length(body) <= 4096), image jsonb, reply_to text, fwd text,
  pinned boolean not null default false, created_at timestamptz not null default now(), edited_at timestamptz);
create index if not exists chat_messages_room_idx on public.chat_messages(room_id, created_at desc);
create table if not exists public.chat_reactions (
  message_id text not null references public.chat_messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (length(emoji) <= 16), created_at timestamptz not null default now(), primary key (message_id, user_id));

-- من يرى الغرفة؟ الإدارة ترى الكل، وغيرهم: العضو أو القناة العامة. ومن يكتب؟ في القناة والمجموعة المقفلة: الكادر فقط
create or replace function public.can_room(r text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_manager()
      or exists (select 1 from public.chat_rooms c where c.id = r and c.everyone and exists (select 1 from public.profiles p where p.id = auth.uid()))
      or exists (select 1 from public.chat_members m where m.room_id = r and m.user_id = auth.uid()) $$;
create or replace function public.can_post(r text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_room(r) and exists (select 1 from public.chat_rooms c where c.id = r and (public.is_staff() or (c.kind = 'group' and not c.locked))) $$;
create or replace function public.chat_msg_room(m text) returns text
language sql stable security definer set search_path = public as $$ select room_id from public.chat_messages where id = m $$;

-- الاسم والوقت يضعهما الخادم، ولا يُنتحل اسم أحد. التعديل يغيّر النص فقط
create or replace function public.chat_msg_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    new.user_id := auth.uid(); new.created_at := clock_timestamp(); new.edited_at := null; new.pinned := false;
    select name, role into new.author_name, new.author_role from public.profiles where id = auth.uid();
    new.author_name := coalesce(new.author_name, ''); new.author_role := coalesce(new.author_role, '');
    if btrim(new.body) = '' and new.image is null then raise exception 'الرسالة فارغة'; end if;
  elsif current_setting('chat.pin', true) is distinct from '1' then
    if btrim(new.body) = '' and old.image is null then raise exception 'الرسالة فارغة'; end if;
    new.id := old.id; new.room_id := old.room_id; new.user_id := old.user_id; new.author_name := old.author_name;
    new.author_role := old.author_role; new.image := old.image; new.reply_to := old.reply_to; new.fwd := old.fwd;
    new.pinned := old.pinned; new.created_at := old.created_at; new.edited_at := now();
  end if;
  return new;
end $$;
drop trigger if exists chat_msg_guard on public.chat_messages;
create trigger chat_msg_guard before insert or update on public.chat_messages for each row execute function public.chat_msg_guard();

alter table public.chat_rooms     enable row level security;
alter table public.chat_members   enable row level security;
alter table public.chat_reads     enable row level security;
alter table public.chat_messages  enable row level security;
alter table public.chat_reactions enable row level security;

drop policy if exists chat_rooms_select on public.chat_rooms;
create policy chat_rooms_select on public.chat_rooms for select to authenticated using (public.can_room(id));
drop policy if exists chat_rooms_write on public.chat_rooms;
create policy chat_rooms_write on public.chat_rooms for all to authenticated using (public.is_manager()) with check (public.is_manager());
drop policy if exists chat_members_select on public.chat_members;
create policy chat_members_select on public.chat_members for select to authenticated using (user_id = auth.uid() or public.is_staff());
drop policy if exists chat_members_write on public.chat_members;
create policy chat_members_write on public.chat_members for all to authenticated using (public.is_manager()) with check (public.is_manager());
drop policy if exists chat_reads_select on public.chat_reads;
create policy chat_reads_select on public.chat_reads for select to authenticated using (public.can_room(room_id));
drop policy if exists chat_msg_select on public.chat_messages;
create policy chat_msg_select on public.chat_messages for select to authenticated using (public.can_room(room_id));
drop policy if exists chat_msg_insert on public.chat_messages;
create policy chat_msg_insert on public.chat_messages for insert to authenticated with check (user_id = auth.uid() and public.can_post(room_id));
drop policy if exists chat_msg_update on public.chat_messages;
create policy chat_msg_update on public.chat_messages for update to authenticated
  using (user_id = auth.uid() and public.can_post(room_id)) with check (user_id = auth.uid());
drop policy if exists chat_msg_delete on public.chat_messages;
create policy chat_msg_delete on public.chat_messages for delete to authenticated
  using (public.is_manager() or (user_id = auth.uid() and public.can_room(room_id)));
drop policy if exists chat_react_select on public.chat_reactions;
create policy chat_react_select on public.chat_reactions for select to authenticated using (public.can_room(public.chat_msg_room(message_id)));
drop policy if exists chat_react_write on public.chat_reactions;
create policy chat_react_write on public.chat_reactions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_room(public.chat_msg_room(message_id)));

-- قائمة المحادثات مع آخر رسالة وعدد غير المقروء
create or replace function public.chat_overview() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(x.j), '[]'::jsonb) from (
    select jsonb_build_object('id', c.id, 'kind', c.kind, 'name', c.name, 'everyone', c.everyone, 'locked', c.locked, 'data', c.data,
      'created_at', c.created_at, 'can_post', public.can_post(c.id), 'read_at', rd.at,
      'others_read_at', (select max(last_read_at) from public.chat_reads r where r.room_id = c.id and r.user_id <> auth.uid()),
      'members', case when c.everyone then (select count(*) from public.profiles) else (select count(*) from public.chat_members m where m.room_id = c.id) end,
      'unread', (select count(*) from public.chat_messages m where m.room_id = c.id and m.user_id is distinct from auth.uid() and m.created_at > rd.at),
      'last', (select jsonb_build_object('id', m.id, 'user_id', m.user_id, 'author_name', m.author_name, 'body', left(m.body, 140), 'image', m.image is not null, 'created_at', m.created_at)
                 from public.chat_messages m where m.room_id = c.id order by m.created_at desc limit 1)) j
      from public.chat_rooms c
      cross join lateral (select coalesce(
          (select last_read_at from public.chat_reads r where r.room_id = c.id and r.user_id = auth.uid()),
          (select added_at from public.chat_members m where m.room_id = c.id and m.user_id = auth.uid()),
          (select created_at from public.profiles p where p.id = auth.uid()), now()) at) rd
     where public.can_room(c.id)) x $$;

create or replace function public.chat_mark_read(p_room text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.can_room(p_room) then raise exception 'غير مسموح'; end if;
  insert into public.chat_reads(room_id, user_id, last_read_at) values (p_room, auth.uid(), clock_timestamp())
  on conflict (room_id, user_id) do update set last_read_at = excluded.last_read_at;
end $$;

-- الأعضاء: الاسم والدور والاختصاص فقط (بلا هاتف أو رقم). أعضاء القناة العامة يراهم الكادر فقط
create or replace function public.chat_people(p_room text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_all boolean;
begin
  if not public.can_room(p_room) then raise exception 'غير مسموح'; end if;
  select everyone into v_all from public.chat_rooms where id = p_room;
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'role', p.role, 'spec', coalesce(s.data->>'spec',''), 'year', coalesce(s.data->>'year',''))
                                    order by (p.role = 'student'), p.name)
      from public.profiles p left join public.students s on s.id = p.student_id
     where (v_all and (public.is_staff() or p.role <> 'student'))
        or (not v_all and exists (select 1 from public.chat_members m where m.room_id = p_room and m.user_id = p.id))), '[]'::jsonb);
end $$;

create or replace function public.chat_pin(p_msg text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() or not public.can_room(public.chat_msg_room(p_msg)) then raise exception 'التثبيت للكادر فقط'; end if;
  perform set_config('chat.pin', '1', true);
  update public.chat_messages set pinned = p_on where id = p_msg;
  perform set_config('chat.pin', '0', true);
end $$;

-- صور المحادثات: bucket خاص، المسار <الغرفة>/<المستخدم>/<الملف>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat', 'chat', false, 10485760, array['image/jpeg','image/png','image/webp','image/gif']) on conflict (id) do nothing;
drop policy if exists chat_files_select on storage.objects;
create policy chat_files_select on storage.objects for select to authenticated
  using (bucket_id = 'chat' and public.can_room((storage.foldername(name))[1]));
drop policy if exists chat_files_insert on storage.objects;
create policy chat_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'chat' and (public.is_dev() or ((storage.foldername(name))[2] = auth.uid()::text and public.can_post((storage.foldername(name))[1]))));
drop policy if exists chat_files_update on storage.objects;
create policy chat_files_update on storage.objects for update to authenticated
  using (bucket_id = 'chat' and (public.is_dev() or ((storage.foldername(name))[2] = auth.uid()::text and public.can_post((storage.foldername(name))[1]))));
drop policy if exists chat_files_delete on storage.objects;
create policy chat_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'chat' and (public.is_manager() or (storage.foldername(name))[2] = auth.uid()::text));

-- قناة الإعلانات العامة (يكتب فيها الكادر فقط)
insert into public.chat_rooms(id, kind, name, everyone, data)
values ('announcements', 'channel', 'قناة الإعلانات', true, '{"desc":"إعلانات المنصة لجميع الطلاب"}'::jsonb) on conflict (id) do nothing;

-- ---------- 5) استعادة الجداول الجديدة من النسخة الاحتياطية (للمطور) ----------
create or replace function public.restore_backup_uni(p jsonb, m jsonb) returns void
language plpgsql security definer set search_path = public, auth as $$
declare t text;
begin
  if not public.is_dev() then raise exception 'هذه العملية للمطور فقط'; end if;
  foreach t in array array['unis','marks','agenda'] loop
    execute format('insert into public.%1$I select * from jsonb_populate_recordset(null::public.%1$I, coalesce($1->%2$L,''[]''::jsonb)) on conflict (id) do update set data = excluded.data', t, t) using p;
  end loop;
  alter table public.excuses disable trigger excuses_guard;
  insert into public.excuses select * from jsonb_populate_recordset(null::public.excuses, coalesce(p->'excuses','[]'::jsonb))
    on conflict (id) do update set status = excluded.status, reply = excluded.reply, data = excluded.data;
  alter table public.excuses enable trigger excuses_guard;
  insert into public.chat_rooms select * from jsonb_populate_recordset(null::public.chat_rooms, coalesce(p->'chat_rooms','[]'::jsonb))
    on conflict (id) do update set name = excluded.name, locked = excluded.locked, everyone = excluded.everyone, data = excluded.data;
  insert into public.chat_members(room_id, user_id, added_at)
    select r.room_id, coalesce((m->>r.user_id::text)::uuid, r.user_id), r.added_at from jsonb_populate_recordset(null::public.chat_members, coalesce(p->'chat_members','[]'::jsonb)) r
     where exists (select 1 from auth.users u where u.id = coalesce((m->>r.user_id::text)::uuid, r.user_id)) on conflict do nothing;
  insert into public.chat_reads(room_id, user_id, last_read_at)
    select r.room_id, coalesce((m->>r.user_id::text)::uuid, r.user_id), r.last_read_at from jsonb_populate_recordset(null::public.chat_reads, coalesce(p->'chat_reads','[]'::jsonb)) r
     where exists (select 1 from auth.users u where u.id = coalesce((m->>r.user_id::text)::uuid, r.user_id)) on conflict do nothing;
  alter table public.chat_messages disable trigger chat_msg_guard;
  insert into public.chat_messages(id, room_id, user_id, author_name, author_role, body, image, reply_to, fwd, pinned, created_at, edited_at)
    select r.id, r.room_id, (select u.id from auth.users u where u.id = coalesce((m->>r.user_id::text)::uuid, r.user_id)), r.author_name, r.author_role, r.body, nullif(r.image, 'null'::jsonb), r.reply_to, r.fwd, r.pinned, r.created_at, r.edited_at
      from jsonb_populate_recordset(null::public.chat_messages, coalesce(p->'chat_messages','[]'::jsonb)) r on conflict (id) do nothing;
  alter table public.chat_messages enable trigger chat_msg_guard;
  insert into public.chat_reactions(message_id, user_id, emoji, created_at)
    select r.message_id, coalesce((m->>r.user_id::text)::uuid, r.user_id), r.emoji, r.created_at from jsonb_populate_recordset(null::public.chat_reactions, coalesce(p->'chat_reactions','[]'::jsonb)) r
     where exists (select 1 from auth.users u where u.id = coalesce((m->>r.user_id::text)::uuid, r.user_id)) and exists (select 1 from public.chat_messages x where x.id = r.message_id) on conflict do nothing;
end $$;

-- ---------- 6) صلاحيات الوصول والتحديث اللحظي ----------
grant select, insert, update, delete on public.unis, public.marks, public.agenda, public.excuses,
  public.chat_rooms, public.chat_members, public.chat_reads, public.chat_messages, public.chat_reactions to authenticated, service_role;
do $$
declare f text; t text;
begin
  foreach f in array array['is_staff()','is_manager()','is_admin()','can_stage(text)','can_room(text)','can_post(text)','chat_msg_room(text)',
                           'chat_overview()','chat_mark_read(text)','chat_people(text)','chat_pin(text,boolean)','restore_backup_uni(jsonb,jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
  foreach t in array array['unis','marks','agenda','excuses','chat_rooms','chat_members','chat_reads','chat_messages','chat_reactions'] loop
    begin execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object or undefined_object then null; end;
  end loop;
end $$;
notify pgrst, 'reload schema';

select 'تمت الترقية ✓' as "النتيجة",
       (select count(*) from pg_tables where schemaname = 'public') as "عدد الجداول";
