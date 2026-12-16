// =====================================================================
//  طبقة البيانات: تعمل مع Supabase، أو بمحاكي داخل المتصفح (الوضع التجريبي)
//  الواجهة تتعامل مع كائن حالة واحد S، وهذه الطبقة تحوّل التغييرات إلى صفوف في الجداول.
// =====================================================================
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const DOMAIN = 'olymp.local';
export const DEMO = !SUPABASE_KEY || !/^https:\/\//.test(SUPABASE_URL) || /YOUR-|xxxx/i.test(SUPABASE_URL + SUPABASE_KEY);
const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
const BUCKET = 'submissions', MBUCKET = 'materials', CBUCKET = 'chat';
// ملفات المحاضرات مساراتها تبدأ بـ mat/ وتُخزَّن في bucket مستقل
// وصور المحادثات تبدأ بـ chat/
const bk = p => String(p).startsWith('mat/') ? [MBUCKET, String(p).slice(4)] : String(p).startsWith('chat/') ? [CBUCKET, String(p).slice(5)] : [BUCKET, p];

/* ---------- أدوات ---------- */
export function sha256(s){const K=[],H=[];let p=2,c=0;const isP=n=>{for(let f=2;f*f<=n;f++)if(n%f===0)return false;return true};while(c<64){if(isP(p)){if(c<8)H[c]=(Math.pow(p,.5)*4294967296)|0;K[c++]=(Math.pow(p,1/3)*4294967296)|0}p++}
const b=new TextEncoder().encode(s),l=b.length,W=[];for(let i=0;i<l;i++)W[i>>2]|=b[i]<<((3-i%4)*8);W[l>>2]|=0x80<<((3-l%4)*8);const n=((l+8>>6)+1)*16;for(let i=0;i<n;i++)W[i]=W[i]|0;W[n-1]=l*8;
const h=H.slice(),w=[],r=(x,k)=>(x>>>k)|(x<<(32-k));for(let j=0;j<n;j+=16){const a=h.slice();for(let i=0;i<64;i++){if(i<16)w[i]=W[j+i];else{const s0=r(w[i-15],7)^r(w[i-15],18)^(w[i-15]>>>3),s1=r(w[i-2],17)^r(w[i-2],19)^(w[i-2]>>>10);w[i]=(w[i-16]+s0+w[i-7]+s1)|0}
const S1=r(a[4],6)^r(a[4],11)^r(a[4],25),ch=(a[4]&a[5])^(~a[4]&a[6]),t1=(a[7]+S1+ch+K[i]+w[i])|0,S0=r(a[0],2)^r(a[0],13)^r(a[0],22),mj=(a[0]&a[1])^(a[0]&a[2])^(a[1]&a[2]);a.pop();a.unshift((t1+S0+mj)|0);a[4]=(a[4]+t1)|0}for(let i=0;i<8;i++)h[i]=(h[i]+a[i])|0}
return h.map(x=>(x>>>0).toString(16).padStart(8,'0')).join('')}
export const hashPw = (salt, pw) => sha256(salt + '|' + pw);
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const cleanUser = u => String(u || '').trim().toLowerCase();
function checkNewUser(username, password, needPw = true) {
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) throw new Error('اسم المستخدم: 3–32 حرفاً إنجليزياً أو أرقاماً أو . _ -');
  if ((needPw || password) && String(password || '').length < 6) throw new Error('كلمة المرور 6 أحرف على الأقل');
}
const strip = (x, extra = []) => { const o = { ...x }; delete o.id; extra.forEach(k => delete o[k]); return o; };
const prof = r => ({ id: r.id, username: r.username, name: r.name, role: r.role, studentId: r.student_id || '' });

/* ---------- خريطة المجموعات ← الجداول ---------- */
const T = {
  students: { table: 'students', to: x => ({ id: x.id, track_id: x.trackId || null, exam_no: (x.examNo || '').trim() || null, data: strip(x, ['trackId', 'examNo']) }), from: r => ({ ...r.data, id: r.id, trackId: r.track_id || '', examNo: r.exam_no || '' }) },
  tasks:    { table: 'tasks', to: x => ({ id: x.id, track_id: x.trackId || null, data: strip(x, ['trackId']) }), from: r => ({ ...r.data, id: r.id, trackId: r.track_id || '' }) },
  subs:     { table: 'submissions',
              to: x => ({ id: x.id, task_id: x.taskId, student_id: x.sid, status: x.status || 'submitted', score: x.score ?? null, feedback: x.feedback || '', data: strip(x, ['taskId', 'sid', 'status', 'score', 'feedback']) }),
              from: r => ({ ...r.data, id: r.id, taskId: r.task_id, sid: r.student_id, status: r.status, score: r.score == null ? null : +r.score, feedback: r.feedback || '' }) },
  sessions: { table: 'sessions', to: x => ({ id: x.id, data: strip(x) }), from: r => ({ ...r.data, id: r.id }) },
  notes:    { table: 'notes', to: x => ({ id: x.id, student_id: x.sid, data: strip(x, ['sid']) }), from: r => ({ ...r.data, id: r.id, sid: r.student_id }) },
  activity: { table: 'activity', insertOnly: true, to: x => ({ id: x.id, data: strip(x) }), from: r => ({ ...r.data, id: r.id }) },
  surveys:  { table: 'surveys', to: x => ({ id: x.id, data: strip(x) }), from: r => ({ ...r.data, id: r.id }) },
  exams:    { table: 'exams', to: x => ({ id: x.id, data: strip(x), updated_at: new Date().toISOString() }), from: r => ({ ...r.data, id: r.id }) },
  stages:   { table: 'stages', to: x => ({ id: x.id, data: strip(x) }), from: r => ({ ...r.data, id: r.id }) },
  materials:{ table: 'materials', to: x => ({ id: x.id, stage_id: String(x.stage), data: strip(x, ['stage']) }), from: r => ({ ...r.data, id: r.id, stage: r.stage_id }) },
  unis:     { table: 'unis', opt: true, to: x => ({ id: x.id, data: strip(x) }), from: r => ({ ...r.data, id: r.id }) },
  marks:    { table: 'marks', opt: true, to: x => ({ id: x.id, student_id: x.sid, data: strip(x, ['sid']) }), from: r => ({ ...r.data, id: r.id, sid: r.student_id }) },
  agenda:   { table: 'agenda', opt: true, to: x => ({ id: x.id, student_id: x.sid, data: strip(x, ['sid']) }), from: r => ({ ...r.data, id: r.id, sid: r.student_id }) },
  excuses:  { table: 'excuses', opt: true, to: x => ({ id: x.id, student_id: x.sid, status: x.status || 'pending', reply: x.reply || '', data: strip(x, ['sid', 'status', 'reply', 'createdAt']) }),
              from: r => ({ ...r.data, id: r.id, sid: r.student_id, status: r.status, reply: r.reply || '', createdAt: r.created_at }) },
  notifications: { table: 'notifications',
              to: x => ({ id: x.id, title: x.title || '', body: x.body || '', target: x.target || 'all', track_id: x.trackId || null, student_id: x.sid || null }),
              from: r => ({ id: r.id, title: r.title, body: r.body, target: r.target, trackId: r.track_id || '', sid: r.student_id || '', createdBy: r.created_by, createdAt: r.created_at }) },
};
const attemptFrom = r => ({ id: r.id, examId: r.exam_id, sid: r.student_id, userId: r.user_id, status: r.status, startedAt: r.started_at, finishedAt: r.finished_at,
  duration: r.duration_sec, score: r.score == null ? null : +r.score, max: r.max_score == null ? null : +r.max_score, answers: r.answers || {}, late: !!r.late,
  photos: r.photos || {}, review: r.review || {}, autoScore: r.auto_score == null ? null : +r.auto_score, autoMax: r.auto_max == null ? null : +r.auto_max,
  gradedAt: r.graded_at || null, gradedBy: r.graded_by || null });
const DB_TABLES = ['profiles', 'settings', 'students', 'tasks', 'submissions', 'sessions', 'notes', 'activity', 'surveys',
  'survey_responses', 'survey_participation', 'exams', 'exam_attempts', 'notifications', 'notification_reads',
  'stages', 'stage_secrets', 'stage_unlocks', 'materials', 'student_credentials',
  'unis', 'marks', 'agenda', 'excuses', 'chat_rooms', 'chat_members', 'chat_reads', 'chat_messages', 'chat_reactions'];

/* ---------- منطق الاختبارات للوضع التجريبي (نسخة من دوال الخادم) ---------- */
const num = v => (v === '' || v == null || isNaN(+v)) ? null : +v;
export function examLimitSec(e) {
  if (e.timerMode === 'total') return (num(e.totalMinutes) || 0) * 60;
  if (e.timerMode === 'perQuestion') return (e.questions || []).reduce((a, q) => a + (num(q.sec) ?? num(e.perQuestionSec) ?? 60), 0);
  return null;
}
export function examPublic(e) {
  return { id: e.id, aud: e.aud || null, title: e.title || '', desc: e.desc || '', status: e.status || 'draft', trackId: e.trackId || '', stage: e.stage || '', timerMode: e.timerMode || 'none',
    totalMinutes: num(e.totalMinutes), perQuestionSec: num(e.perQuestionSec), limitSec: examLimitSec(e), shuffle: !!e.shuffle,
    showAnswers: e.showAnswers !== false, passMark: num(e.passMark), openFrom: e.openFrom || null, openTo: e.openTo || null,
    count: e.kind === 'html' ? num(e.htmlCount) : (e.questions || []).length, kind: e.kind || 'questions',
    photos: !!e.photos, photoGraceMin: num(e.photoGraceMin) ?? 15, problems: examProblems(e).map(p => ({ t: p.t || '', max: num(p.max) })) };
}
/* ---------- صور الحل والتصحيح اليدوي (نسخة من دوال الخادم) ---------- */
export const examProblems = e => (e && Array.isArray(e.problems)) ? e.problems : [];
// آخر موعد لرفع الصور = (وقت التسليم أو نهاية الوقت المحدد، أيهما أسبق) + المهلة
export function photosUntil(e, a) {
  if (!e || !e.photos || !a) return null; const lim = examLimitSec(e), c = [];
  if (a.status === 'submitted' && a.finishedAt) c.push(+new Date(a.finishedAt));
  if (lim != null && a.startedAt) c.push(+new Date(a.startedAt) + (lim + 120) * 1000);
  return c.length ? new Date(Math.min(...c) + (num(e.photoGraceMin) ?? 15) * 60000).toISOString() : null;
}
export function photosOpen(e, a) { if (!e || !e.photos || !a || a.gradedAt) return false; const u = photosUntil(e, a); return !u || Date.now() <= +new Date(u); }
export const photoCount = ph => Object.values(ph || {}).reduce((n, v) => n + (Array.isArray(v) ? v.length : 0), 0);
export function gradeAttempt(e, answers) {
  let score = 0, max = 0;
  if (e.kind === 'html') max = num(e.maxScore) ?? 100;
  for (const q of e.questions || []) { const p = num(q.points) ?? 1; max += p; if (answers[q.id] != null && String(answers[q.id]) === String(q.correct)) score += p; }
  return { score, max };
}
export function resultFor(e, a, show) {
  return { ...examPublic(e), attempt_id: a.id, score: a.score, max: a.max, duration: a.duration, started_at: a.startedAt, finished_at: a.finishedAt, late: a.late, showAnswers: show,
    questions: (e.questions || []).map(q => ({ id: q.id, text: q.text, options: q.options || [], points: num(q.points) ?? 1, chosen: a.answers[q.id] == null ? null : +a.answers[q.id],
      chosenText: a.answers[q.id] == null ? null : String(a.answers[q.id]), correctText: show && q.correct != null ? String(q.correct) : null,
      correct: show ? q.correct : null, explanation: show ? q.explanation : null, ok: a.answers[q.id] != null && String(a.answers[q.id]) === String(q.correct), time: (a.qTimes || {})[q.id] ?? null })),
    details: e.kind === 'html' ? (a.answers || {}) : null,
    photos: a.photos || {}, photosOpen: photosOpen(e, a), photosUntil: photosUntil(e, a), graded: !!a.gradedAt, graded_at: a.gradedAt || null,
    review: a.gradedAt ? (a.review || {}) : {}, auto_score: a.autoScore ?? a.score, auto_max: a.autoMax ?? a.max };
}
function demoFinalize(e, a) {
  if (a.status === 'submitted') return; const lim = examLimitSec(e), el = (Date.now() - new Date(a.startedAt)) / 1000;
  const g = gradeAttempt(e, a.answers);
  Object.assign(a, { status: 'submitted', finishedAt: new Date().toISOString(), duration: Math.round(lim != null ? Math.min(el, lim) : el), score: g.score, max: g.max, late: lim != null && el > lim + 60 });
}
export const COLLECTIONS = Object.keys(T);

/* ---------- IndexedDB لملفات الوضع التجريبي ---------- */
function idb() { return new Promise((res, rej) => { const r = indexedDB.open('olymp-demo-files', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
function itx(db, mode, fn) { return new Promise((res, rej) => { const t = db.transaction('files', mode), q = fn(t.objectStore('files')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); }

/* =====================================================================
   1) المحاكي التجريبي (localStorage + IndexedDB)
   ===================================================================== */
const LS = 'platform-demo-v2';
const demoApi = {
  mode: 'demo', me: null, db: null, get: () => null,
  attach(getState) { this.get = getState; },
  async init() {
    try { this.db = await idb(); } catch (e) { this.db = null; }
    let st = null; try { st = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) {}
    let me = null; try { const id = sessionStorage.getItem('platform_uid'); me = st && st.users.find(u => u.id === id) || null; } catch (e) {}
    this.me = me; return { state: st, me };
  },
  async login(u, p) {
    const S = this.get(); const usr = S.users.find(x => x.username.toLowerCase() === cleanUser(u));
    if (!usr || hashPw(usr.salt, p) !== usr.hash) throw new Error('اسم المستخدم أو كلمة المرور غير صحيحة');
    this.me = usr; try { sessionStorage.setItem('platform_uid', usr.id); } catch (e) {}
    return usr;
  },
  async logout() { this.me = null; try { sessionStorage.removeItem('platform_uid'); } catch (e) {} },
  async loadAll() { return JSON.parse(localStorage.getItem(LS) || 'null'); },
  async commit(prev, next) { localStorage.setItem(LS, JSON.stringify(next)); },
  uid() { return this.me ? this.me.id : 'anon'; },
  async createUser(d) {
    const S = this.get(), username = cleanUser(d.username); checkNewUser(username, d.password);
    if (S.users.some(x => x.username === username)) throw new Error('اسم المستخدم مستخدم مسبقاً');
    const salt = rid(); S.users.push({ id: 'u' + rid(), username, name: d.name || username, role: d.role, studentId: d.role === 'student' ? (d.studentId || '') : '', salt, hash: hashPw(salt, d.password) });
    await this.commit(null, S);
  },
  async updateUser(id, d) {
    const S = this.get(), x = S.users.find(u => u.id === id); if (!x) throw new Error('غير موجود');
    if (d.username !== undefined) { const un = cleanUser(d.username); checkNewUser(un, d.password, false); if (S.users.some(u => u.username === un && u.id !== id)) throw new Error('اسم المستخدم مستخدم مسبقاً'); x.username = un; }
    if (d.name !== undefined) x.name = d.name; if (d.role !== undefined) x.role = d.role; if (d.studentId !== undefined) x.studentId = d.studentId || '';
    if (d.password) { if (d.password.length < 6) throw new Error('كلمة المرور 6 أحرف على الأقل'); x.salt = rid(); x.hash = hashPw(x.salt, d.password); x.mustChange = false; }
    await this.commit(null, S);
  },
  async deleteUser(id) { const S = this.get(); S.users = S.users.filter(u => u.id !== id); await this.commit(null, S); },
  async changePassword(oldp, newp) {
    const S = this.get(), x = S.users.find(u => u.id === this.me.id);
    if (hashPw(x.salt, oldp) !== x.hash) throw new Error('كلمة المرور الحالية غير صحيحة');
    if (newp.length < 6) throw new Error('كلمة المرور 6 أحرف على الأقل');
    x.salt = rid(); x.hash = hashPw(x.salt, newp); x.mustChange = false; this.me = x; await this.commit(null, S);
  },
  async putFile(path, blob) { if (!this.db) throw new Error('المتصفح لا يدعم تخزين الملفات'); await itx(this.db, 'readwrite', o => o.put(blob, path)); },
  async getFile(path) { return this.db ? await itx(this.db, 'readonly', o => o.get(path)) : null; },
  async delFiles(paths) { if (this.db) for (const p of paths) await itx(this.db, 'readwrite', o => o.delete(p)); },
  async submitSurvey(surveyId, answers) {
    const S = this.get(), sv = S.surveys.find(s => s.id === surveyId);
    if (!sv || sv.status !== 'open') throw new Error('الاستبيان غير متاح للإجابة');
    if (S.participation.some(p => p.surveyId === surveyId && p.userId === this.me.id)) throw new Error('سبق أن أجبت على هذا الاستبيان');
    const st = S.students.find(s => s.id === this.me.studentId);
    const today = new Date().toISOString().slice(0, 10);
    S.participation.push({ surveyId, userId: this.me.id, date: today });
    S.responses.push({ id: rid(), surveyId, sid: sv.anonymous ? null : (this.me.studentId || null), trackId: st ? st.trackId : '', answers, date: today });
    await this.commit(null, S);
  },
  async deleteResponses(surveyId) { const S = this.get(); S.responses = S.responses.filter(r => r.surveyId !== surveyId); S.participation = S.participation.filter(p => p.surveyId !== surveyId); await this.commit(null, S); },
  _stu() { const S = this.get(); return S.students.find(s => s.id === this.me.studentId); },
  _canStage(id) {
    const S = this.get(); if (this.me.role !== 'student') return true; if (!id) return true;
    const g = S.stages.find(x => String(x.id) === String(id)); if (!g || !g.open) return false;
    if (g.restrict && !(g.allowed || []).includes(this.me.studentId)) return false;
    return !!g.noPw || S.unlocks.some(u => String(u.stage) === String(id) && u.userId === this.me.id);
  },
  async unlockStage(id, pw) {
    const S = this.get(), g = S.stages.find(x => String(x.id) === String(id));
    if (!g || !g.open) throw new Error('هذه المرحلة مغلقة حالياً');
    if (g.restrict && !(g.allowed || []).includes(this.me.studentId)) throw new Error('غير مسموح لك بدخول هذه المرحلة، راجع المشرف');
    const real = (S.stagePw || {})[id]; if (!real) throw new Error('لم تُحدَّد كلمة سر لهذه المرحلة بعد');
    if (String(pw || '').trim() !== real) throw new Error('كلمة السر غير صحيحة');
    if (!S.unlocks.some(u => String(u.stage) === String(id) && u.userId === this.me.id)) S.unlocks.push({ stage: String(id), userId: this.me.id, at: new Date().toISOString() });
    await this.commit(null, S);
  },
  async setStagePassword(id, pw) { const S = this.get(); S.stagePw = { ...(S.stagePw || {}), [id]: pw }; S.unlocks = S.unlocks.filter(u => String(u.stage) !== String(id)); await this.commit(null, S); },
  async saveCred(sid, username, password) { const S = this.get(); S.creds = S.creds.filter(c => c.sid !== sid); S.creds.push({ sid, username, password }); await this.commit(null, S); },
  async delCred(sid) { const S = this.get(); S.creds = S.creds.filter(c => c.sid !== sid); await this.commit(null, S); },
  async listMyExams() {
    const S = this.get(), st = this._stu();
    return S.exams.filter(e => ['open', 'closed'].includes(e.status) && this._canStage(e.stage))
      .map(e => { const a = S.attempts.find(x => x.examId === e.id && x.userId === this.me.id); return { ...examPublic(e), attempt: a ? { id: a.id, status: a.status, score: a.score, max: a.max, duration: a.duration, started_at: a.startedAt, finished_at: a.finishedAt, late: a.late,
        graded: !!a.gradedAt, photosOpen: photosOpen(e, a), photosUntil: photosUntil(e, a), photoCount: photoCount(a.photos) } : null }; });
  },
  async startExam(id, no) {
    const S = this.get(), st = this._stu(), e = S.exams.find(x => x.id === id);
    if (!st) throw new Error('هذا الحساب غير مرتبط بطالب'); if (!e) throw new Error('الاختبار غير موجود');
    if (!st.examNo) throw new Error('لم يُحدَّد لك رقم رباعي بعد، راجع المشرف');
    if (String(no || '').trim() !== st.examNo) throw new Error('الرقم الرباعي غير صحيح');
    if (!this._canStage(e.stage)) throw new Error('هذا الاختبار ضمن مرحلة لم تدخلها بعد');
    let a = S.attempts.find(x => x.examId === id && x.userId === this.me.id);
    if (a && a.status === 'submitted') throw new Error('سبق أن قدّمت هذا الاختبار');
    if (!a) {
      if (e.status !== 'open') throw new Error('الاختبار غير متاح حالياً');
      if (e.openFrom && Date.now() < new Date(e.openFrom)) throw new Error('لم يحن موعد الاختبار بعد');
      if (e.openTo && Date.now() > new Date(e.openTo)) throw new Error('انتهت فترة إتاحة الاختبار');
      a = { id: rid(), examId: id, sid: st.id, userId: this.me.id, status: 'in_progress', startedAt: new Date().toISOString(), answers: {}, qTimes: {}, late: false }; S.attempts.push(a);
    } else { const lim = examLimitSec(e); if (lim != null && (Date.now() - new Date(a.startedAt)) / 1000 > lim + 60) { demoFinalize(e, a); await this.commit(null, S); return { finished: true, attempt_id: a.id }; } }
    await this.commit(null, S);
    return { ...examPublic(e), attempt_id: a.id, started_at: a.startedAt, server_now: new Date().toISOString(), answers: a.answers, student_name: st.name, exam_no: st.examNo,
      questions: (e.questions || []).map(q => ({ id: q.id, text: q.text, options: q.options || [], points: num(q.points) ?? 1, sec: num(q.sec) })), html: e.kind === 'html' ? e.html : null };
  },
  async submitExamHtml(aid, score, max, details) {
    const S = this.get(), a = S.attempts.find(x => x.id === aid && x.userId === this.me.id); if (!a) throw new Error('محاولة غير موجودة');
    const e = S.exams.find(x => x.id === a.examId);
    if (a.status !== 'submitted') { const lim = examLimitSec(e), el = (Date.now() - new Date(a.startedAt)) / 1000, mx = Math.max(0, num(max) ?? num(e.maxScore) ?? 100);
      Object.assign(a, { status: 'submitted', finishedAt: new Date().toISOString(), duration: Math.round(lim != null ? Math.min(el, lim) : el), score: Math.min(Math.max(num(score) ?? 0, 0), mx), max: mx, answers: details || {}, late: lim != null && el > lim + 120 });
      await this.commit(null, S); }
    return this.examResult(aid);
  },
  async saveExamProgress(aid, answers) {
    const S = this.get(), a = S.attempts.find(x => x.id === aid && x.userId === this.me.id); if (!a) throw new Error('محاولة غير موجودة');
    if (a.status === 'submitted') return { finished: true }; const e = S.exams.find(x => x.id === a.examId), lim = examLimitSec(e);
    if (lim != null && (Date.now() - new Date(a.startedAt)) / 1000 > lim + 60) { demoFinalize(e, a); await this.commit(null, S); return { finished: true }; }
    a.answers = answers || {}; await this.commit(null, S); return { ok: true };
  },
  async submitExam(aid, answers, qtimes) {
    const S = this.get(), a = S.attempts.find(x => x.id === aid && x.userId === this.me.id); if (!a) throw new Error('محاولة غير موجودة');
    const e = S.exams.find(x => x.id === a.examId);
    if (a.status !== 'submitted') { const lim = examLimitSec(e); if (lim == null || (Date.now() - new Date(a.startedAt)) / 1000 <= lim + 120) a.answers = answers || {}; a.qTimes = qtimes || {}; demoFinalize(e, a); await this.commit(null, S); }
    return this.examResult(aid);
  },
  async examResult(aid) {
    const S = this.get(), a = S.attempts.find(x => x.id === aid); const staff = this.me.role !== 'student';
    if (!a || (a.userId !== this.me.id && !staff)) throw new Error('غير مسموح'); if (a.status !== 'submitted') throw new Error('لم يُسلَّم الاختبار بعد');
    const e = S.exams.find(x => x.id === a.examId); const r = resultFor(e, a, staff || e.showAnswers !== false); if (staff) r.review = a.review || {}; return r;
  },
  async examPhotos(aid) {
    const S = this.get(), a = S.attempts.find(x => x.id === aid); const staff = this.me.role !== 'student';
    if (!a || (a.userId !== this.me.id && !staff)) throw new Error('غير مسموح'); const e = S.exams.find(x => x.id === a.examId);
    return { photos: a.photos || {}, problems: examPublic(e).problems, open: photosOpen(e, a), until: photosUntil(e, a), graded: !!a.gradedAt };
  },
  async saveExamPhotos(aid, photos) {
    const S = this.get(), a = S.attempts.find(x => x.id === aid && x.userId === this.me.id); if (!a) throw new Error('محاولة غير موجودة');
    const e = S.exams.find(x => x.id === a.examId);
    if (!e.photos) throw new Error('رفع الصور غير مفعّل في هذا الاختبار'); if (a.gradedAt) throw new Error('صُحِّح هذا الاختبار، ولا يمكن تعديل الصور');
    if (!photosOpen(e, a)) throw new Error('انتهت مهلة رفع صور الحل');
    const pref = this.me.id + '/exams/' + aid + '/', n = Math.max(examProblems(e).length, 1), out = {};
    for (const [k, v] of Object.entries(photos || {})) {
      if (!/^\d{1,3}$/.test(k) || +k < 1 || +k > n) throw new Error('رقم مسألة غير صالح: ' + k);
      if (!Array.isArray(v)) throw new Error('بيانات الصور غير صالحة'); if (v.length > 15) throw new Error('الحد الأقصى 15 صورة لكل مسألة');
      if (v.some(f => !String(f.path || '').startsWith(pref) || String(f.path).includes('..'))) throw new Error('مسار صورة غير صالح');
      if (v.length) out[k] = v;
    }
    a.photos = out; await this.commit(null, S); return { ok: true, photos: out, until: photosUntil(e, a) };
  },
  async gradeExamAttempt(aid, review) {
    const S = this.get(), a = S.attempts.find(x => x.id === aid); if (this.me.role === 'student') throw new Error('التصحيح للكادر فقط');
    if (!a) throw new Error('محاولة غير موجودة'); if (a.status !== 'submitted') throw new Error('لم يُسلِّم الطالب الاختبار بعد');
    const e = S.exams.find(x => x.id === a.examId);
    if (review == null) { if (a.gradedAt) Object.assign(a, { score: a.autoScore ?? a.score, max: a.autoMax ?? a.max, autoScore: null, autoMax: null, review: {}, gradedAt: null, gradedBy: null }); }
    else {
      const ps = examProblems(e); let tot = 0, mx = 0; const rev = {};
      ps.forEach((p, i) => { const k = String(i + 1), m = Math.max(num(p.max) ?? 0, 0); let v = num((review[k] || {}).score); if (v == null) throw new Error('أدخل علامة المسألة ' + k);
        v = Math.min(Math.max(v, 0), m); tot += v; mx += m; rev[k] = { score: v, note: String((review[k] || {}).note || '').slice(0, 2000) }; });
      if (!ps.length) { mx = Math.max(num(review._max) ?? a.autoMax ?? a.max ?? 100, 0); tot = Math.min(Math.max(num(review._total) ?? 0, 0), mx); rev._total = tot; rev._max = mx; }
      rev._note = String(review._note || '').slice(0, 4000);
      Object.assign(a, { autoScore: a.autoScore ?? a.score, autoMax: a.autoMax ?? a.max, score: tot, max: mx, review: rev, gradedAt: new Date().toISOString(), gradedBy: this.me.id });
    }
    await this.commit(null, S); return this.examResult(aid);
  },
  async resetAttempt(aid) { const S = this.get(); S.attempts = S.attempts.filter(a => a.id !== aid); await this.commit(null, S); },
  async markRead(ids) { const S = this.get(); const at = new Date().toISOString(); ids.forEach(nid => { if (!S.reads.some(r => r.nid === nid && r.userId === this.me.id)) S.reads.push({ nid, userId: this.me.id, at }); }); await this.commit(null, S); },
  subscribe() {},
  async reset() { localStorage.removeItem(LS); localStorage.removeItem('platform-demo-chat'); if (this.db) await itx(this.db, 'readwrite', o => o.clear()); },
};

/* =====================================================================
   2) Supabase
   ===================================================================== */
let sb = null;
const chk = async q => { const { error } = await q; if (error) throw error; };
async function fetchAll(table, mod) {
  const out = []; let from = 0;
  for (;;) {
    let q = sb.from(table).select('*').range(from, from + 999); if (mod) q = mod(q);
    const { data, error } = await q; if (error) throw error;
    out.push(...data); if (data.length < 1000) break; from += 1000;
  }
  return out;
}
const sbApi = {
  mode: 'supabase', user: null, me: null,
  attach() {},
  async init() {
    const { createClient } = await import(SUPABASE_JS);
    sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return { state: null, me: null };
    this.user = session.user; const me = await this.profile();
    if (!me) { await sb.auth.signOut(); return { state: null, me: null }; }
    this.me = me; return { state: await this.loadAll(), me };
  },
  async profile() { const { data, error } = await sb.from('profiles').select('*').eq('id', this.user.id).maybeSingle(); if (error) throw error; return data && prof(data); },
  async login(u, p) {
    const { data, error } = await sb.auth.signInWithPassword({ email: cleanUser(u) + '@' + DOMAIN, password: p });
    if (error) throw new Error(/invalid/i.test(error.message) ? 'اسم المستخدم أو كلمة المرور غير صحيحة' : error.message);
    this.user = data.user; const me = await this.profile();
    if (!me) { await sb.auth.signOut(); throw new Error('هذا الحساب غير مرتبط بملف في المنصة'); }
    this.me = me; return me;
  },
  async logout() { await sb.auth.signOut(); this.me = null; },
  async loadAll() {
    let missing = false;
    const [settings, profiles, attempts, reads, unlocks, secrets, creds, activity, responses, participation, ...cols] = await Promise.all([
      fetchAll('settings'), fetchAll('profiles'), fetchAll('exam_attempts'), fetchAll('notification_reads'),
      fetchAll('stage_unlocks'), fetchAll('stage_secrets'), fetchAll('student_credentials'),
      sb.from('activity').select('*').order('created_at', { ascending: false }).limit(80).then(({ data, error }) => { if (error) throw error; return data; }),
      fetchAll('survey_responses'), fetchAll('survey_participation'),
      ...COLLECTIONS.filter(k => k !== 'activity').map(k => T[k].opt ? fetchAll(T[k].table).catch(e => { if (!/PGRST205|42P01|42501/.test(e.code || '')) throw e; missing = true; return []; }) : fetchAll(T[k].table)),
    ]);
    const st = { settings: settings[0] ? settings[0].data : null, users: profiles.map(prof), needUpgrade: missing };
    COLLECTIONS.filter(k => k !== 'activity').forEach((k, i) => st[k] = cols[i].map(T[k].from));
    st.activity = activity.map(r => ({ ...T.activity.from(r), d: r.data.d || r.created_at }));
    st.responses = responses.map(r => ({ id: r.id, surveyId: r.survey_id, sid: r.student_id, trackId: r.track_id || '', answers: r.data, date: r.created_on }));
    st.participation = participation.map(p => ({ surveyId: p.survey_id, userId: p.user_id, date: p.created_on }));
    st.attempts = attempts.map(attemptFrom);
    st.reads = reads.map(r => ({ nid: r.notification_id, userId: r.user_id, at: r.read_at }));
    st.unlocks = unlocks.map(r => ({ stage: r.stage_id, userId: r.user_id, at: r.unlocked_at }));
    st.stagePw = Object.fromEntries(secrets.map(r => [r.stage_id, r.password]));
    st.creds = creds.map(r => ({ sid: r.student_id, username: r.username, password: r.password }));
    st.notifications.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return st;
  },
  async commit(prev, next) {
    if (JSON.stringify(prev.settings) !== JSON.stringify(next.settings))
      await chk(sb.from('settings').upsert({ id: 1, data: next.settings, updated_at: new Date().toISOString() }));
    for (const k of COLLECTIONS) {
      const m = T[k], a = new Map((prev[k] || []).map(x => [x.id, x])), b = new Map((next[k] || []).map(x => [x.id, x]));
      const ups = [], dels = [];
      for (const [id, x] of b) { const o = a.get(id); if (!o) ups.push(m.to(x)); else if (!m.insertOnly && JSON.stringify(o) !== JSON.stringify(x)) ups.push(m.to(x)); }
      if (!m.insertOnly) for (const id of a.keys()) if (!b.has(id)) dels.push(id);
      for (let i = 0; i < ups.length; i += 500) {
        const chunk = ups.slice(i, i + 500);
        await chk(m.insertOnly ? sb.from(m.table).insert(chunk) : sb.from(m.table).upsert(chunk));
      }
      for (let i = 0; i < dels.length; i += 200) await chk(sb.from(m.table).delete().in('id', dels.slice(i, i + 200)));
    }
  },
  uid() { return this.user ? this.user.id : 'anon'; },
  async fn(body) {
    const { data, error } = await sb.functions.invoke('admin-users', { body });
    if (error) { let msg = error.message; try { const j = await error.context.json(); msg = j.error || msg; } catch (e) {} throw new Error(msg); }
    if (data && data.error) throw new Error(data.error); return data;
  },
  createUser(d) { return this.fn({ action: 'create', username: d.username, password: d.password, name: d.name, role: d.role, student_id: d.role === 'student' ? d.studentId : null }); },
  updateUser(id, d) { const b = { action: 'update', id }; ['username', 'name', 'role', 'password'].forEach(k => { if (d[k] !== undefined && d[k] !== '') b[k] = d[k]; }); if (d.studentId !== undefined) b.student_id = d.studentId || null; return this.fn(b); },
  deleteUser(id) { return this.fn({ action: 'delete', id }); },
  async changePassword(oldp, newp) {
    const { error: e1 } = await sb.auth.signInWithPassword({ email: this.user.email, password: oldp });
    if (e1) throw new Error('كلمة المرور الحالية غير صحيحة');
    if (newp.length < 6) throw new Error('كلمة المرور 6 أحرف على الأقل');
    const { error } = await sb.auth.updateUser({ password: newp }); if (error) throw error;
  },
  async putFile(path, blob) { const [b, n] = bk(path); const { error } = await sb.storage.from(b).upload(n, blob, { upsert: true, contentType: blob.type || 'application/octet-stream' }); if (error) throw error; },
  async getFile(path) { const [b, n] = bk(path); const { data, error } = await sb.storage.from(b).download(n); return error ? null : data; },
  async delFiles(paths) { for (const B of [BUCKET, MBUCKET, CBUCKET]) { const l = paths.filter(p => bk(p)[0] === B).map(p => bk(p)[1]); if (l.length) await sb.storage.from(B).remove(l); } },
  unlockStage(id, pw) { return this.rpc('unlock_stage', { p_stage: String(id), p_password: String(pw || '').trim() }); },
  setStagePassword(id, pw) { return this.rpc('set_stage_password', { p_stage: String(id), p_password: pw }); },
  async saveCred(sid, username, password) { await chk(sb.from('student_credentials').upsert({ student_id: sid, username, password, updated_at: new Date().toISOString() })); },
  async delCred(sid) { await chk(sb.from('student_credentials').delete().eq('student_id', sid)); },
  async submitSurvey(surveyId, answers) { const { error } = await sb.rpc('submit_survey', { p_survey: surveyId, p_answers: answers }); if (error) throw new Error(error.message); },
  async deleteResponses(surveyId) { await chk(sb.from('survey_responses').delete().eq('survey_id', surveyId)); await chk(sb.from('survey_participation').delete().eq('survey_id', surveyId)); },
  async rpc(name, args) { const { data, error } = await sb.rpc(name, args); if (error) throw new Error(error.message); return data; },
  listMyExams() { return this.rpc('list_my_exams', {}); },
  startExam(id, no) { return this.rpc('start_exam', { p_exam: id, p_exam_no: String(no || '').trim() }); },
  saveExamProgress(aid, answers) { return this.rpc('save_exam_progress', { p_attempt: aid, p_answers: answers }); },
  submitExam(aid, answers, qtimes) { return this.rpc('submit_exam', { p_attempt: aid, p_answers: answers, p_qtimes: qtimes }); },
  examResult(aid) { return this.rpc('exam_result', { p_attempt: aid }); },
  submitExamHtml(aid, score, max, details) { return this.rpc('submit_exam_html', { p_attempt: aid, p_score: score, p_max: max, p_details: details || {} }); },
  examPhotos(aid) { return this.rpc('exam_photos', { p_attempt: aid }); },
  saveExamPhotos(aid, photos) { return this.rpc('save_exam_photos', { p_attempt: aid, p_photos: photos || {} }); },
  gradeExamAttempt(aid, review) { return this.rpc('grade_exam_attempt', { p_attempt: aid, p_review: review }); },
  async resetAttempt(aid) { await chk(sb.from('exam_attempts').delete().eq('id', aid)); },
  async markRead(ids) { if (ids.length) await chk(sb.from('notification_reads').upsert(ids.map(id => ({ notification_id: id, user_id: this.user.id })), { onConflict: 'notification_id,user_id', ignoreDuplicates: true })); },
  // النسخة الاحتياطية الكاملة: كل الجداول كما هي + الحسابات بكلمات مرورها المشفّرة
  async exportBackup() {
    const tables = {}; for (const t of DB_TABLES) tables[t] = await fetchAll(t);
    const auth_users = await this.rpc('export_auth_users', {});
    return { format: 'olymp-db-backup', version: 3, date: new Date().toISOString(), source: SUPABASE_URL, tables, auth_users };
  },
  async restoreBackup(dump) { const r = await this.rpc('restore_backup', { p: { ...dump.tables, auth_users: dump.auth_users } }); await this.rpc('restore_backup_uni', { p: dump.tables, m: r.id_map || {} }); return r; },
  subscribe(cb) { sb.channel('platform-all').on('postgres_changes', { event: '*', schema: 'public' }, p => String(p.table).startsWith('chat_') ? this.chat._event(p) : cb(p)).subscribe(s => { this.chat.live = s === 'SUBSCRIBED'; }); },
  async reset() { throw new Error('غير متاح في وضع Supabase'); },
};

/* =====================================================================
   3) المحادثات (واجهة واحدة للوضعين)
   ===================================================================== */
const msgFrom = r => ({ id: r.id, room: r.room_id, uid: r.user_id, name: r.author_name, role: r.author_role, body: r.body || '', image: r.image || null, replyTo: r.reply_to || '', fwd: r.fwd || '', pinned: !!r.pinned, at: r.created_at, edited: r.edited_at || null });
const roomFrom = r => ({ id: r.id, kind: r.kind, name: r.name, everyone: !!r.everyone, locked: !!r.locked, desc: (r.data || {}).desc || '', photo: (r.data || {}).photo || '', createdAt: r.created_at,
  canPost: !!r.can_post, readAt: r.read_at, othersReadAt: r.others_read_at, members: r.members || 0, unread: r.unread || 0, last: r.last ? { id: r.last.id, uid: r.last.user_id, name: r.last.author_name, body: r.last.body, image: r.last.image, at: r.last.created_at } : null });
const roomTo = x => ({ id: x.id, kind: x.kind, name: x.name, everyone: !!x.everyone, locked: !!x.locked, data: { desc: x.desc || '', photo: x.photo || '' } });
const must = async q => { const { data, error } = await q; if (error) throw new Error(error.message); return data; };
sbApi.chat = {
  live: false, cb: null, _typ: {},
  _event(p) { if (this.cb) this.cb({ table: p.table, type: p.eventType, row: p.eventType === 'DELETE' ? p.old : p.new }); },
  subscribe(cb) { this.cb = cb; },
  async overview() { return (await sbApi.rpc('chat_overview', {})).map(roomFrom); },
  async list(room, { before, since, limit = 50 } = {}) {
    let q = sb.from('chat_messages').select('*').eq('room_id', room).order('created_at', { ascending: false });
    if (before) q = q.lt('created_at', before); if (since) q = q.gte('created_at', since);
    return (await must(q.limit(limit))).map(msgFrom).reverse();
  },
  async byId(id) { const d = await must(sb.from('chat_messages').select('*').eq('id', id).maybeSingle()); return d && msgFrom(d); },
  async pinned(room) { return (await must(sb.from('chat_messages').select('*').eq('room_id', room).eq('pinned', true).order('created_at', { ascending: false }).limit(20))).map(msgFrom); },
  async search(room, q) { return (await must(sb.from('chat_messages').select('*').eq('room_id', room).ilike('body', '%' + q.replace(/[\\%_]/g, '\\$&') + '%').order('created_at', { ascending: false }).limit(40))).map(msgFrom); },
  async reacts(ids) { const out = []; for (let i = 0; i < ids.length; i += 80) out.push(...await must(sb.from('chat_reactions').select('message_id,user_id,emoji').in('message_id', ids.slice(i, i + 80)))); return out.map(r => ({ mid: r.message_id, uid: r.user_id, emoji: r.emoji })); },
  async send(m) { return msgFrom(await must(sb.from('chat_messages').insert({ id: m.id, room_id: m.room, user_id: sbApi.uid(), body: m.body || '', image: m.image || null, reply_to: m.replyTo || null, fwd: m.fwd || null }).select().single())); },
  async edit(id, body) { const d = await must(sb.from('chat_messages').update({ body }).eq('id', id).select()); if (!d.length) throw new Error('لا يمكن تعديل هذه الرسالة'); return msgFrom(d[0]); },
  async del(m) { const d = await must(sb.from('chat_messages').delete().eq('id', m.id).select('id')); if (!d.length) throw new Error('لا يمكن حذف هذه الرسالة'); if (m.image && m.image.path) sbApi.delFiles([m.image.path]).catch(() => {}); },
  async react(id, emoji) { if (emoji) await must(sb.from('chat_reactions').upsert({ message_id: id, user_id: sbApi.uid(), emoji })); else await must(sb.from('chat_reactions').delete().eq('message_id', id).eq('user_id', sbApi.uid())); },
  pin(id, on) { return sbApi.rpc('chat_pin', { p_msg: id, p_on: on }); },
  markRead(room) { return sbApi.rpc('chat_mark_read', { p_room: room }); },
  people(room) { return sbApi.rpc('chat_people', { p_room: room }); },
  async saveRoom(x, ids) {
    await must(sb.from('chat_rooms').upsert(roomTo(x)));
    if (ids && !x.everyone) {
      const cur = new Set((await must(sb.from('chat_members').select('user_id').eq('room_id', x.id))).map(r => r.user_id)), want = new Set(ids);
      const add = ids.filter(i => !cur.has(i)), rm = [...cur].filter(i => !want.has(i));
      for (let i = 0; i < add.length; i += 300) await must(sb.from('chat_members').upsert(add.slice(i, i + 300).map(u => ({ room_id: x.id, user_id: u }))));
      for (let i = 0; i < rm.length; i += 80) await must(sb.from('chat_members').delete().eq('room_id', x.id).in('user_id', rm.slice(i, i + 80)));
    }
  },
  async delRoom(id) { const f = (await must(sb.from('chat_messages').select('image').eq('room_id', id).not('image', 'is', null))).map(r => (r.image || {}).path).filter(Boolean); await must(sb.from('chat_rooms').delete().eq('id', id)); if (f.length) sbApi.delFiles(f).catch(() => {}); },
  // «يكتب الآن»: بث لحظي لا يُخزَّن
  typing(room, name, cb) {
    if (!this._typ[room]) { const ch = sb.channel('typing:' + room); this._typ[room] = ch; ch.on('broadcast', { event: 't' }, p => this._tcb && this._tcb(room, p.payload.name)).subscribe(); }
    if (cb) { this._tcb = cb; return; }
    if (Date.now() - (this._tl || 0) > 2500) { this._tl = Date.now(); this._typ[room].send({ type: 'broadcast', event: 't', payload: { name } }); }
  },
  untype() { for (const k in this._typ) sb.removeChannel(this._typ[k]); this._typ = {}; },
};
const CLS = 'platform-demo-chat';
demoApi.chat = {
  live: true, cb: null,
  _db() { try { const d = JSON.parse(localStorage.getItem(CLS)); if (d) return d; } catch (e) {} return { rooms: [{ id: 'announcements', kind: 'channel', name: 'قناة الإعلانات', everyone: true, locked: false, data: { desc: 'إعلانات المنصة لجميع الطلاب' }, created_at: new Date().toISOString() }], members: [], reads: [], msgs: [], reacts: [] }; },
  _save(d, ev) { localStorage.setItem(CLS, JSON.stringify(d)); if (ev) setTimeout(() => this.cb && this.cb(ev), 0); },
  _can(d, r) { const me = demoApi.me, c = d.rooms.find(x => x.id === r); return !!c && (['dev', 'super'].includes(me.role) || c.everyone || d.members.some(m => m.room === r && m.uid === me.id)); },
  _post(d, r) { const c = d.rooms.find(x => x.id === r); return this._can(d, r) && (demoApi.me.role !== 'student' || (c.kind === 'group' && !c.locked)); },
  subscribe(cb) { this.cb = cb; window.addEventListener('storage', e => { if (e.key === CLS && this.cb) this.cb({ table: 'chat_messages', type: 'SYNC', row: {} }); }); },
  async overview() {
    const d = this._db(), me = demoApi.me, nU = demoApi.get().users.length;
    return d.rooms.filter(c => this._can(d, c.id)).map(c => { const ms = d.msgs.filter(m => m.room_id === c.id), rd = (d.reads.find(x => x.room === c.id && x.uid === me.id) || {}).at || '', ot = d.reads.filter(x => x.room === c.id && x.uid !== me.id).map(x => x.at).sort().pop(), l = ms[ms.length - 1];
      return roomFrom({ ...c, can_post: this._post(d, c.id), read_at: rd, others_read_at: ot, members: c.everyone ? nU : d.members.filter(m => m.room === c.id).length, unread: ms.filter(m => m.user_id !== me.id && m.created_at > rd).length, last: l && { ...l, image: !!l.image } }); });
  },
  async list(room, { before, since, limit = 50 } = {}) { const d = this._db(); if (!this._can(d, room)) throw new Error('غير مسموح'); return d.msgs.filter(m => m.room_id === room && (!before || m.created_at < before) && (!since || m.created_at >= since)).slice(-limit).map(msgFrom); },
  async byId(id) { const m = this._db().msgs.find(x => x.id === id); return m ? msgFrom(m) : null; },
  async pinned(room) { return this._db().msgs.filter(m => m.room_id === room && m.pinned).reverse().map(msgFrom); },
  async search(room, q) { return this._db().msgs.filter(m => m.room_id === room && m.body.toLowerCase().includes(q.toLowerCase())).reverse().slice(0, 40).map(msgFrom); },
  async reacts(ids) { const s = new Set(ids); return this._db().reacts.filter(r => s.has(r.mid)); },
  async send(m) { const d = this._db(), me = demoApi.me; if (!this._post(d, m.room)) throw new Error('الكتابة هنا للمشرفين فقط'); const r = { id: m.id, room_id: m.room, user_id: me.id, author_name: me.name, author_role: me.role, body: m.body || '', image: m.image || null, reply_to: m.replyTo || null, fwd: m.fwd || null, pinned: false, created_at: new Date().toISOString(), edited_at: null }; d.msgs.push(r); this._save(d); return msgFrom(r); },
  async edit(id, body) { const d = this._db(), m = d.msgs.find(x => x.id === id); if (!m || m.user_id !== demoApi.me.id) throw new Error('لا يمكن تعديل هذه الرسالة'); m.body = body; m.edited_at = new Date().toISOString(); this._save(d); return msgFrom(m); },
  async del(m) { const d = this._db(); d.msgs = d.msgs.filter(x => x.id !== m.id); d.reacts = d.reacts.filter(r => r.mid !== m.id); this._save(d); if (m.image) demoApi.delFiles([m.image.path]); },
  async react(id, emoji) { const d = this._db(); d.reacts = d.reacts.filter(r => !(r.mid === id && r.uid === demoApi.me.id)); if (emoji) d.reacts.push({ mid: id, uid: demoApi.me.id, emoji }); this._save(d); },
  async pin(id, on) { const d = this._db(); d.msgs.find(x => x.id === id).pinned = on; this._save(d); },
  async markRead(room) { const d = this._db(); d.reads = d.reads.filter(x => !(x.room === room && x.uid === demoApi.me.id)); d.reads.push({ room, uid: demoApi.me.id, at: new Date().toISOString() }); this._save(d); },
  async people(room) { const d = this._db(), S = demoApi.get(), c = d.rooms.find(x => x.id === room), st = demoApi.me.role === 'student'; return S.users.filter(u => c.everyone ? (!st || u.role !== 'student') : d.members.some(m => m.room === room && m.uid === u.id)).map(u => { const s = S.students.find(x => x.id === u.studentId) || {}; return { id: u.id, name: u.name, role: u.role, spec: s.spec || '', year: s.year || '' }; }); },
  async saveRoom(x, ids) { const d = this._db(), r = { ...roomTo(x), created_at: x.createdAt || new Date().toISOString() }, i = d.rooms.findIndex(c => c.id === x.id); if (i >= 0) d.rooms[i] = r; else d.rooms.push(r); if (ids) { d.members = d.members.filter(m => m.room !== x.id); ids.forEach(u => d.members.push({ room: x.id, uid: u })); } this._save(d); },
  async delRoom(id) { const d = this._db(); d.rooms = d.rooms.filter(c => c.id !== id); d.msgs = d.msgs.filter(m => m.room_id !== id); d.members = d.members.filter(m => m.room !== id); this._save(d); },
  typing() {}, untype() {},
};

export const API = DEMO ? demoApi : sbApi;
