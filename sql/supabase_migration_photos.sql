-- =====================================================================
--  منصة تدريب الأولمبياد (درعا) — ترحيل: صور الحل لكل مسألة + التصحيح اليدوي
--  يُنفَّذ بعد ملف قاعدة البيانات الأساسي (الإصدار 1).
--  آمن لإعادة التشغيل (idempotent): يمكن تنفيذه أكثر من مرة دون حذف بيانات.
--  التنفيذ: لوحة Supabase ← SQL Editor ← New query ← الصق الملف كاملاً ← Run
--  ⚠️ إن أعدت تشغيل ملف الإصدار 1 لاحقاً فأعد تشغيل هذا الملف بعده،
--     أو استعمل الملف الموحَّد supabase_schema_full.sql بدلاً من الاثنين.
-- =====================================================================

-- ---------- 1) أعمدة جديدة في محاولات الاختبار ----------
-- photos : صور الحل لكل مسألة {"1":[{"path":"...","name":"...","size":123,"at":"..."}], ...}
-- review : التصحيح اليدوي {"1":{"score":8,"note":"..."}, ..., "_note":"ملاحظة عامة"}
-- auto_score / auto_max : علامة التصحيح الآلي (من ملف الاختبار) تُحفَظ للاستئناس بعد اعتماد التصحيح اليدوي
-- score / max_score     : تبقى «العلامة النهائية» التي تعتمدها كل صفحات المنصة (التصحيح اليدوي متى وُجد)
alter table public.exam_attempts add column if not exists photos     jsonb not null default '{}'::jsonb;
alter table public.exam_attempts add column if not exists review     jsonb not null default '{}'::jsonb;
alter table public.exam_attempts add column if not exists auto_score numeric;
alter table public.exam_attempts add column if not exists auto_max   numeric;
alter table public.exam_attempts add column if not exists graded_at  timestamptz;
alter table public.exam_attempts add column if not exists graded_by  uuid;

-- ---------- 2) مهلة رفع الصور ----------
-- إعدادات الاختبار داخل exams.data:
--   photos: true/false   — تفعيل رفع صور الحل
--   problems: [{"t":"المسألة 1","max":10,"q":[[1,10]]}, ...]   — المسائل وعلامة كل منها
--   photoGraceMin: 15    — دقائق إضافية بعد التسليم لرفع الصور
-- آخر موعد للرفع = (وقت التسليم أو نهاية الوقت المحدد، أيهما أسبق) + المهلة
create or replace function public._photos_until(e public.exams, a public.exam_attempts) returns timestamptz
language sql stable as $$
  select case when not coalesce((e.data->>'photos')::boolean, false) then null
    else least(case when a.status = 'submitted' then a.finished_at end,
               case when public._exam_limit_sec(e) is not null
                    then a.started_at + make_interval(secs => (public._exam_limit_sec(e) + 120)::float8) end)
         + make_interval(mins => coalesce(public._num(e.data->>'photoGraceMin'), 15)::int) end $$;

-- هل يستطيع الطالب الآن رفع الصور أو حذفها؟ (مفعّل + ضمن المهلة + لم يُصحَّح بعد)
create or replace function public._photos_open(e public.exams, a public.exam_attempts) returns boolean
language sql stable as $$
  select coalesce((e.data->>'photos')::boolean, false) and a.graded_at is null
     and (public._photos_until(e, a) is null or now() <= public._photos_until(e, a)) $$;

-- عدد المسائل المعرَّفة في الاختبار
create or replace function public._exam_problems(e public.exams) returns jsonb
language sql stable as $$
  select case when jsonb_typeof(e.data->'problems') = 'array' then e.data->'problems' else '[]'::jsonb end $$;

-- ---------- 3) البيانات العامة للاختبار (تضيف إعدادات الصور) ----------
create or replace function public._exam_public(e public.exams) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'id', e.id, 'title', coalesce(e.data->>'title',''), 'desc', coalesce(e.data->>'desc',''),
    'status', coalesce(e.data->>'status','draft'), 'trackId', coalesce(e.data->>'trackId',''), 'stage', coalesce(e.data->>'stage',''),
    'timerMode', coalesce(e.data->>'timerMode','none'), 'totalMinutes', public._num(e.data->>'totalMinutes'),
    'perQuestionSec', public._num(e.data->>'perQuestionSec'), 'limitSec', public._exam_limit_sec(e),
    'shuffle', coalesce((e.data->>'shuffle')::boolean, false), 'showAnswers', coalesce((e.data->>'showAnswers')::boolean, true),
    'passMark', public._num(e.data->>'passMark'), 'openFrom', e.data->>'openFrom', 'openTo', e.data->>'openTo',
    'count', case when e.data->>'kind' = 'html' then public._num(e.data->>'htmlCount') else jsonb_array_length(coalesce(e.data->'questions','[]'::jsonb)) end,
    'kind', coalesce(e.data->>'kind','questions'),
    'photos', coalesce((e.data->>'photos')::boolean, false),
    'photoGraceMin', coalesce(public._num(e.data->>'photoGraceMin'), 15),
    'problems', (select coalesce(jsonb_agg(jsonb_build_object('t', coalesce(p->>'t',''), 'max', public._num(p->>'max'))), '[]'::jsonb)
                   from jsonb_array_elements(public._exam_problems(e)) p)) $$;

-- ---------- 4) قائمة اختبارات الطالب (تضيف حالة الصور والتصحيح) ----------
create or replace function public.list_my_exams() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  return coalesce((
    select jsonb_agg(public._exam_public(e) || jsonb_build_object('attempt',
             (select jsonb_build_object('id', a.id, 'status', a.status, 'score', a.score, 'max', a.max_score,
                     'duration', a.duration_sec, 'started_at', a.started_at, 'finished_at', a.finished_at, 'late', a.late,
                     'graded', a.graded_at is not null, 'photosOpen', public._photos_open(e, a), 'photosUntil', public._photos_until(e, a),
                     'photoCount', (select coalesce(sum(case when jsonb_typeof(v) = 'array' then jsonb_array_length(v) else 0 end), 0)
                                      from jsonb_each(a.photos) x(k, v)))
                from public.exam_attempts a where a.exam_id = e.id and a.user_id = auth.uid()))
           order by e.updated_at desc)
      from public.exams e
     where coalesce(e.data->>'status','') in ('open','closed')
       and public.can_stage(coalesce(e.data->>'stage',''))), '[]'::jsonb);
end $$;

-- ---------- 5) نتيجة المحاولة (تضيف الصور والتصحيح اليدوي) ----------
create or replace function public.exam_result(p_attempt text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a public.exam_attempts%rowtype; e public.exams%rowtype; v_show boolean; qs jsonb;
begin
  select * into a from public.exam_attempts where id = p_attempt;
  if not found or (a.user_id <> auth.uid() and not public.is_staff()) then raise exception 'غير مسموح'; end if;
  if a.status <> 'submitted' then raise exception 'لم يُسلَّم الاختبار بعد'; end if;
  select * into e from public.exams where id = a.exam_id;
  v_show := public.is_staff() or coalesce((e.data->>'showAnswers')::boolean, true);
  select coalesce(jsonb_agg(jsonb_build_object('id', q->>'id', 'text', q->>'text', 'options', coalesce(q->'options','[]'::jsonb),
           'points', coalesce(public._num(q->>'points'),1), 'chosen', public._num(a.answers->>(q->>'id')),
           'correct', case when v_show then public._num(q->>'correct') end,
           'explanation', case when v_show then q->>'explanation' end,
           'chosenText', a.answers->>(q->>'id'), 'correctText', case when v_show then q->>'correct' end,
           'ok', (a.answers->>(q->>'id')) is not null and (a.answers->>(q->>'id')) = (q->>'correct'),
           'time', public._num(a.q_times->>(q->>'id')))), '[]'::jsonb)
    into qs from jsonb_array_elements(coalesce(e.data->'questions','[]'::jsonb)) q;
  return public._exam_public(e) || jsonb_build_object('attempt_id', a.id, 'score', a.score, 'max', a.max_score,
         'duration', a.duration_sec, 'started_at', a.started_at, 'finished_at', a.finished_at, 'late', a.late,
         'showAnswers', v_show, 'questions', qs,
         'details', case when e.data->>'kind' = 'html' then a.answers end,
         'photos', a.photos, 'photosOpen', public._photos_open(e, a), 'photosUntil', public._photos_until(e, a),
         'graded', a.graded_at is not null, 'graded_at', a.graded_at,
         'review', case when a.graded_at is not null or public.is_staff() then a.review else '{}'::jsonb end,
         'auto_score', coalesce(a.auto_score, a.score), 'auto_max', coalesce(a.auto_max, a.max_score));
end $$;

-- ---------- 6) صور الحل: قراءة وحفظ (الطالب صاحب المحاولة) ----------
create or replace function public.exam_photos(p_attempt text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare a public.exam_attempts%rowtype; e public.exams%rowtype;
begin
  select * into a from public.exam_attempts where id = p_attempt;
  if not found or (a.user_id <> auth.uid() and not public.is_staff()) then raise exception 'غير مسموح'; end if;
  select * into e from public.exams where id = a.exam_id;
  return jsonb_build_object('photos', a.photos, 'problems', public._exam_public(e)->'problems',
         'open', public._photos_open(e, a), 'until', public._photos_until(e, a), 'graded', a.graded_at is not null);
end $$;

-- يستبدل قائمة الصور كاملة. المسارات يجب أن تكون داخل مجلد الطالب: <auth.uid>/exams/<رقم المحاولة>/
create or replace function public.save_exam_photos(p_attempt text, p_photos jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.exam_attempts%rowtype; e public.exams%rowtype; k text; v jsonb; f jsonb; v_n int; v_out jsonb := '{}'::jsonb;
        v_pref text := auth.uid()::text || '/exams/' || p_attempt || '/';
begin
  select * into a from public.exam_attempts where id = p_attempt and user_id = auth.uid() for update;
  if not found then raise exception 'محاولة غير موجودة'; end if;
  select * into e from public.exams where id = a.exam_id;
  if not coalesce((e.data->>'photos')::boolean, false) then raise exception 'رفع الصور غير مفعّل في هذا الاختبار'; end if;
  if a.graded_at is not null then raise exception 'صُحِّح هذا الاختبار، ولا يمكن تعديل الصور'; end if;
  if not public._photos_open(e, a) then raise exception 'انتهت مهلة رفع صور الحل'; end if;
  if jsonb_typeof(coalesce(p_photos, '{}'::jsonb)) <> 'object' then raise exception 'بيانات الصور غير صالحة'; end if;
  v_n := greatest(jsonb_array_length(public._exam_problems(e)), 1);
  for k, v in select * from jsonb_each(coalesce(p_photos, '{}'::jsonb)) loop
    if k !~ '^\d{1,3}$' or k::int < 1 or k::int > v_n then raise exception 'رقم مسألة غير صالح: %', k; end if;
    if jsonb_typeof(v) <> 'array' then raise exception 'بيانات الصور غير صالحة'; end if;
    if jsonb_array_length(v) > 15 then raise exception 'الحد الأقصى 15 صورة لكل مسألة'; end if;
    for f in select * from jsonb_array_elements(v) loop
      if left(coalesce(f->>'path',''), length(v_pref)) <> v_pref or position('..' in f->>'path') > 0 then
        raise exception 'مسار صورة غير صالح'; end if;
    end loop;
    if jsonb_array_length(v) > 0 then v_out := v_out || jsonb_build_object(k, v); end if;
  end loop;
  update public.exam_attempts set photos = v_out where id = a.id;
  return jsonb_build_object('ok', true, 'photos', v_out, 'until', public._photos_until(e, a));
end $$;

-- ---------- 7) التصحيح اليدوي (الكادر فقط) ----------
-- p_review = {"1":{"score":8,"note":"..."}, "2":{...}, "_note":"ملاحظة عامة"}
-- العلامة النهائية = مجموع علامات المسائل، والعظمى = مجموع علامات المسائل العظمى.
-- p_review = null ⇒ إلغاء التصحيح اليدوي والعودة إلى علامة التصحيح الآلي.
create or replace function public.grade_exam_attempt(p_attempt text, p_review jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.exam_attempts%rowtype; e public.exams%rowtype; p jsonb; i int := 0;
        v_tot numeric := 0; v_max numeric := 0; v_s numeric; v_mx numeric; v_rev jsonb := '{}'::jsonb;
begin
  if not public.is_staff() then raise exception 'التصحيح للكادر فقط'; end if;
  select * into a from public.exam_attempts where id = p_attempt for update;
  if not found then raise exception 'محاولة غير موجودة'; end if;
  if a.status <> 'submitted' then raise exception 'لم يُسلِّم الطالب الاختبار بعد'; end if;
  select * into e from public.exams where id = a.exam_id;
  if p_review is null then
    if a.graded_at is not null then
      update public.exam_attempts set score = coalesce(a.auto_score, a.score), max_score = coalesce(a.auto_max, a.max_score),
             auto_score = null, auto_max = null, review = '{}'::jsonb, graded_at = null, graded_by = null
       where id = a.id;
    end if;
    return public.exam_result(p_attempt);
  end if;
  for p in select * from jsonb_array_elements(public._exam_problems(e)) loop
    i := i + 1;
    v_mx := greatest(coalesce(public._num(p->>'max'), 0), 0);
    v_s := public._num(p_review->(i::text)->>'score');
    if v_s is null then raise exception 'أدخل علامة المسألة %', i; end if;
    v_s := least(greatest(v_s, 0), v_mx);
    v_tot := v_tot + v_s; v_max := v_max + v_mx;
    v_rev := v_rev || jsonb_build_object(i::text, jsonb_build_object('score', v_s, 'note', left(coalesce(p_review->(i::text)->>'note', ''), 2000)));
  end loop;
  if i = 0 then   -- اختبار بلا مسائل معرَّفة: علامة واحدة للاختبار كله
    v_max := greatest(coalesce(public._num(p_review->>'_max'), a.auto_max, a.max_score, 100), 0);
    v_tot := least(greatest(coalesce(public._num(p_review->>'_total'), 0), 0), v_max);
    v_rev := jsonb_build_object('_total', v_tot, '_max', v_max);
  end if;
  v_rev := v_rev || jsonb_build_object('_note', left(coalesce(p_review->>'_note', ''), 4000));
  update public.exam_attempts set auto_score = coalesce(a.auto_score, a.score), auto_max = coalesce(a.auto_max, a.max_score),
         score = v_tot, max_score = v_max, review = v_rev, graded_at = now(), graded_by = auth.uid()
   where id = a.id;
  return public.exam_result(p_attempt);
end $$;

revoke all on function public._photos_until(public.exams, public.exam_attempts) from public, anon;
revoke all on function public._photos_open(public.exams, public.exam_attempts) from public, anon;
revoke all on function public.exam_photos(text) from public, anon;
revoke all on function public.save_exam_photos(text, jsonb) from public, anon;
revoke all on function public.grade_exam_attempt(text, jsonb) from public, anon;
grant execute on function public.exam_photos(text) to authenticated;
grant execute on function public.save_exam_photos(text, jsonb) to authenticated;
grant execute on function public.grade_exam_attempt(text, jsonb) to authenticated;

-- ---------- 8) التخزين: صور الحل داخل bucket «submissions» ----------
-- المسار: <auth.uid>/exams/<رقم المحاولة>/<الصورة>.jpg
-- الطالب يرفع أو يحذف صوره فقط ما دامت مهلة الرفع مفتوحة، والكادر يقرأ الجميع.
-- بقية ملفات الطالب (تسليمات الوظائف) تبقى كما في الإصدار 1.
create or replace function public._photo_path_ok(p_name text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare f text[] := string_to_array(p_name, '/'); a public.exam_attempts%rowtype; e public.exams%rowtype;
begin
  if coalesce(f[2], '') <> 'exams' then return true; end if;
  select * into a from public.exam_attempts where id = f[3] and user_id = auth.uid();
  if not found then return false; end if;
  select * into e from public.exams where id = a.exam_id;
  return public._photos_open(e, a);
end $$;
revoke all on function public._photo_path_ok(text) from public, anon;
grant execute on function public._photo_path_ok(text) to authenticated;

do $$ begin
  drop policy if exists olymp_files_insert on storage.objects;
  create policy olymp_files_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'submissions' and (((storage.foldername(name))[1] = auth.uid()::text and public._photo_path_ok(name)) or public.is_dev()));
  drop policy if exists olymp_files_update on storage.objects;
  create policy olymp_files_update on storage.objects for update to authenticated
    using (bucket_id = 'submissions' and (((storage.foldername(name))[1] = auth.uid()::text and public._photo_path_ok(name)) or public.is_dev()));
  drop policy if exists olymp_files_delete on storage.objects;
  create policy olymp_files_delete on storage.objects for delete to authenticated
    using (bucket_id = 'submissions' and (((storage.foldername(name))[1] = auth.uid()::text and public._photo_path_ok(name)) or public.is_staff()));
exception when undefined_table or invalid_schema_name then null; end $$;

-- ---------- 9) الاستعادة من النسخة الاحتياطية: تشمل أعمدة الصور والتصحيح الجديدة ----------
-- (نفس دالة الإصدار 1، مع إضافة الأعمدة الجديدة لمحاولات الاختبار فقط)
create or replace function public.restore_backup(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare u jsonb; v_id uuid; v_old uuid; n_new int := 0; n_map int := 0; n_rows int := 0; c int;
begin
  if not public.is_dev() then raise exception 'هذه العملية للمطور فقط'; end if;
  create temp table if not exists _idmap(old uuid primary key, new uuid not null) on commit drop;
  delete from _idmap;

  -- 1) الحسابات: الموجود يُترك كما هو، والمطابق بالاسم يُربط، والجديد يُنشأ بنفس معرّفه وكلمة مروره المشفّرة
  for u in select * from jsonb_array_elements(coalesce(p->'auth_users','[]'::jsonb)) loop
    v_old := (u->>'id')::uuid;
    select id into v_id from auth.users where id = v_old;
    if found then insert into _idmap values (v_old, v_id) on conflict do nothing; continue; end if;
    select id into v_id from auth.users where lower(email) = lower(u->>'email');
    if found then insert into _idmap values (v_old, v_id) on conflict do nothing; n_map := n_map + 1; continue; end if;
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
                            raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', v_old, 'authenticated', 'authenticated', u->>'email', u->>'encrypted_password',
            coalesce((u->>'email_confirmed_at')::timestamptz, now()), coalesce((u->>'created_at')::timestamptz, now()), now(),
            '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, '', '', '', '');
    insert into auth.identities (user_id, provider_id, identity_data, provider, created_at, updated_at, last_sign_in_at)
    values (v_old, v_old::text, jsonb_build_object('sub', v_old::text, 'email', u->>'email', 'email_verified', true), 'email', now(), now(), now());
    insert into _idmap values (v_old, v_old);
    n_new := n_new + 1;
  end loop;

  -- 2) الجداول (upsert: إعادة الاستعادة آمنة)
  insert into public.profiles (id, username, name, role, student_id, created_at)
  select coalesce(m.new, r.id), r.username, r.name, r.role, r.student_id, coalesce(r.created_at, now())
    from jsonb_populate_recordset(null::public.profiles, coalesce(p->'profiles','[]'::jsonb)) r
    left join _idmap m on m.old = r.id
   where exists (select 1 from auth.users x where x.id = coalesce(m.new, r.id))
  on conflict (id) do update set username = excluded.username, name = excluded.name, role = excluded.role, student_id = excluded.student_id;
  get diagnostics c = row_count; n_rows := n_rows + c;

  insert into public.settings select * from jsonb_populate_recordset(null::public.settings, coalesce(p->'settings','[]'::jsonb))
  on conflict (id) do update set data = excluded.data, updated_at = excluded.updated_at;
  insert into public.students (id, track_id, data, updated_at, exam_no)
  select id, track_id, data, coalesce(updated_at, now()), exam_no from jsonb_populate_recordset(null::public.students, coalesce(p->'students','[]'::jsonb))
  on conflict (id) do update set track_id = excluded.track_id, data = excluded.data, updated_at = excluded.updated_at, exam_no = excluded.exam_no;
  insert into public.tasks select * from jsonb_populate_recordset(null::public.tasks, coalesce(p->'tasks','[]'::jsonb))
  on conflict (id) do update set track_id = excluded.track_id, data = excluded.data, updated_at = excluded.updated_at;
  insert into public.submissions select * from jsonb_populate_recordset(null::public.submissions, coalesce(p->'submissions','[]'::jsonb))
  on conflict (id) do update set task_id = excluded.task_id, student_id = excluded.student_id, status = excluded.status,
     score = excluded.score, feedback = excluded.feedback, data = excluded.data, updated_at = excluded.updated_at;
  insert into public.sessions select * from jsonb_populate_recordset(null::public.sessions, coalesce(p->'sessions','[]'::jsonb))
  on conflict (id) do update set data = excluded.data;
  insert into public.notes select * from jsonb_populate_recordset(null::public.notes, coalesce(p->'notes','[]'::jsonb))
  on conflict (id) do update set student_id = excluded.student_id, data = excluded.data;
  insert into public.activity (id, data, created_by, created_at)
  select r.id, r.data, coalesce(m.new, r.created_by), r.created_at
    from jsonb_populate_recordset(null::public.activity, coalesce(p->'activity','[]'::jsonb)) r left join _idmap m on m.old = r.created_by
  on conflict (id) do nothing;
  insert into public.surveys select * from jsonb_populate_recordset(null::public.surveys, coalesce(p->'surveys','[]'::jsonb))
  on conflict (id) do update set data = excluded.data, updated_at = excluded.updated_at;
  insert into public.survey_responses select * from jsonb_populate_recordset(null::public.survey_responses, coalesce(p->'survey_responses','[]'::jsonb))
  on conflict (id) do nothing;
  insert into public.survey_participation (survey_id, user_id, created_on)
  select r.survey_id, coalesce(m.new, r.user_id), r.created_on
    from jsonb_populate_recordset(null::public.survey_participation, coalesce(p->'survey_participation','[]'::jsonb)) r left join _idmap m on m.old = r.user_id
   where exists (select 1 from auth.users x where x.id = coalesce(m.new, r.user_id))
  on conflict do nothing;
  insert into public.exams select * from jsonb_populate_recordset(null::public.exams, coalesce(p->'exams','[]'::jsonb))
  on conflict (id) do update set data = excluded.data, updated_at = excluded.updated_at;
  insert into public.exam_attempts (id, exam_id, student_id, user_id, status, started_at, finished_at, duration_sec, score, max_score, answers, q_times, late,
                                    photos, review, auto_score, auto_max, graded_at, graded_by)
  select r.id, r.exam_id, r.student_id, coalesce(m.new, r.user_id), r.status, r.started_at, r.finished_at, r.duration_sec, r.score, r.max_score,
         coalesce(r.answers,'{}'::jsonb), coalesce(r.q_times,'{}'::jsonb), coalesce(r.late,false),
         coalesce(r.photos,'{}'::jsonb), coalesce(r.review,'{}'::jsonb), r.auto_score, r.auto_max, r.graded_at, coalesce(g.new, r.graded_by)
    from jsonb_populate_recordset(null::public.exam_attempts, coalesce(p->'exam_attempts','[]'::jsonb)) r left join _idmap m on m.old = r.user_id left join _idmap g on g.old = r.graded_by
   where exists (select 1 from auth.users x where x.id = coalesce(m.new, r.user_id))
  on conflict do nothing;
  insert into public.notifications (id, title, body, target, track_id, student_id, created_by, created_at)
  select r.id, r.title, r.body, r.target, r.track_id, r.student_id, coalesce(m.new, r.created_by), r.created_at
    from jsonb_populate_recordset(null::public.notifications, coalesce(p->'notifications','[]'::jsonb)) r left join _idmap m on m.old = r.created_by
  on conflict (id) do nothing;
  insert into public.notification_reads (notification_id, user_id, read_at)
  select r.notification_id, coalesce(m.new, r.user_id), r.read_at
    from jsonb_populate_recordset(null::public.notification_reads, coalesce(p->'notification_reads','[]'::jsonb)) r left join _idmap m on m.old = r.user_id
   where exists (select 1 from auth.users x where x.id = coalesce(m.new, r.user_id))
  on conflict do nothing;

  insert into public.stages select * from jsonb_populate_recordset(null::public.stages, coalesce(p->'stages','[]'::jsonb))
  on conflict (id) do update set data = excluded.data, updated_at = excluded.updated_at;
  insert into public.stage_secrets select * from jsonb_populate_recordset(null::public.stage_secrets, coalesce(p->'stage_secrets','[]'::jsonb))
  on conflict (stage_id) do update set password = excluded.password, updated_at = excluded.updated_at;
  insert into public.stage_unlocks (stage_id, user_id, unlocked_at)
  select r.stage_id, coalesce(m.new, r.user_id), r.unlocked_at
    from jsonb_populate_recordset(null::public.stage_unlocks, coalesce(p->'stage_unlocks','[]'::jsonb)) r left join _idmap m on m.old = r.user_id
   where exists (select 1 from auth.users x where x.id = coalesce(m.new, r.user_id))
  on conflict do nothing;
  insert into public.materials select * from jsonb_populate_recordset(null::public.materials, coalesce(p->'materials','[]'::jsonb))
  on conflict (id) do update set stage_id = excluded.stage_id, data = excluded.data, updated_at = excluded.updated_at;
  insert into public.student_credentials select * from jsonb_populate_recordset(null::public.student_credentials, coalesce(p->'student_credentials','[]'::jsonb))
  on conflict (student_id) do update set username = excluded.username, password = excluded.password, updated_at = excluded.updated_at;

  return jsonb_build_object('users_created', n_new, 'users_matched', n_map,
                            'id_map', (select coalesce(jsonb_object_agg(old::text, new::text), '{}'::jsonb) from _idmap where old <> new));
end $$;
revoke all on function public.restore_backup(jsonb) from public, anon;
grant execute on function public.restore_backup(jsonb) to authenticated;

-- انتهى ✓ (ترحيل صور الحل والتصحيح اليدوي)
