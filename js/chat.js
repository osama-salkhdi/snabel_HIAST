// =====================================================================
//  المحادثات: مجموعات وقنوات، نص وصور، رد وتعديل وحذف وتفاعل وتثبيت وإعادة توجيه
// =====================================================================
export function installChat(A) {
  const { VIEWS, ACT, UI, API, $, $$, esc, uid, ic, iso, today, fmtD, errMsg, normAr, render, toast, modal, closeModal, mhead, confirmBox, readImage, compressForUpload, isStaff, isManager, navName, ROLES, download } = A;
  const C = () => API.chat, me = () => A.ME;
  const QUICK = ['👍', '❤️', '🔥', '👏', '😁', '🙏', '😢', '🤔'];
  const EMO = '😀 😁 😂 🤣 😊 😇 🙂 😉 😍 😘 😎 🤩 🥳 🤔 🤨 😐 😴 😅 😢 😭 😤 😡 🤯 😱 🤒 🤝 👍 👎 👏 🙌 🙏 💪 👋 ✌️ 👌 ☝️ 👀 ❤️ 🧡 💚 💙 🔥 ⭐ ✨ 🎉 🎓 📚 📖 📝 ✏️ 📌 📅 ⏰ ✅ ❌ ⚠️ ❓ ❗ 💡 🧪 💻 ☕ 🌹'.split(' ');
  const COL = ['#c9504b', '#d0813a', '#7c62c9', '#3f9c53', '#2f93a8', '#3b82c4', '#c25587'];
  const hue = s => COL[[...String(s || '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % COL.length];
  const coarse = () => matchMedia('(pointer:coarse)').matches;
  const narrow = () => innerWidth <= 820 || document.body.classList.contains('mobile');
  const hm = t => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const dayL = t => { const d = iso(new Date(t)); if (d === today()) return 'اليوم'; const y = new Date(); y.setDate(y.getDate() - 1); return d === iso(y) ? 'أمس' : fmtD(d); };
  const listT = t => { const d = iso(new Date(t)); return d === today() ? hm(t) : dayL(t); };
  const link = s => esc(s).replace(/(https?:\/\/[^\s<]+)/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer" dir="ltr">${u}</a>`).replace(/\n/g, '<br>');
  let rooms = [], cur = null, M = {}, R = {}, full = {}, reply = null, edit = null, drafts = {}, atts = [], root = null, scr = null, timer = null, uLine = null, newN = 0, pins = {}, typ = {}, q = '', sq = null, started = false, busyOld = false, loadErr = '';
  const room = id => rooms.find(r => r.id === (id || cur));
  const av = (name, photo, id, cls = '') => `<span class="cav ${cls}" style="background:${photo ? '#fff' : hue(id || name)}">${photo ? `<img src="${esc(photo)}" alt="">` : esc((name || '?').trim().split(/[\s\-–_.()/]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join(' '))}</span>`;
  const rav = (r, cls) => r.kind === 'channel' && !r.photo ? `<span class="cav ${cls || ''}" style="background:${hue(r.id)}">${ic('horn')}</span>` : av(r.name, r.photo, r.id, cls);

  /* ---------- البيانات ---------- */
  async function loadRooms() {
    try { rooms = (await C().overview()).sort((a, b) => String((b.last || {}).at || b.createdAt || '').localeCompare((a.last || {}).at || a.createdAt || '')); loadErr = ''; } catch (e) { loadErr = errMsg(e); }
    const n = rooms.reduce((a, r) => a + r.unread, 0); if (n !== UI.chatUnread) { UI.chatUnread = n; badge(n); }
    if (cur && !room() && !loadErr) { cur = null; if (root) { drawList(); drawRoom(); } } drawList();
  }
  function badge(n) { const a = $('.nav a[href="#chats"]'); if (!a) return; let c = $('.cnt', a); if (!n) { if (c) c.remove(); return; } if (!c) { c = document.createElement('span'); c.className = 'cnt'; a.appendChild(c); } c.textContent = n > 99 ? '99+' : n; }
  let lrT = null; const roomsSoon = () => { clearTimeout(lrT); lrT = setTimeout(loadRooms, 350); };
  async function loadReacts(ids) { if (!ids.length) return; try { const rs = await C().reacts(ids); ids.forEach(i => R[i] = []); rs.forEach(r => (R[r.mid] = R[r.mid] || []).push(r)); } catch (e) { console.error(e); } }
  async function openRoom(id) {
    if (!room(id)) { await loadRooms(); if (!room(id)) { cur = null; drawRoom(); return; } }
    if (cur === id && M[id]) { markRead(); return; }
    saveDraft(); cur = id; reply = edit = null; atts = []; sq = null; newN = 0; const r = room(); uLine = r.unread ? r.readAt || '' : null; drawList(); drawRoom();
    try {
      if (!M[id]) { const L = await C().list(id, { limit: Math.min(200, Math.max(50, r.unread + 15)) }); M[id] = L; full[id] = L.length < 50; await loadReacts(L.map(m => m.id)); }
      else await syncRoom(id); pins[id] = await C().pinned(id);
    } catch (e) { toast(errMsg(e), 'err'); M[id] = M[id] || []; }
    if (cur !== id) return; drawRoom(); const u = $('.cun', root); toEnd(); if (u) setTimeout(() => u.isConnected && u.scrollIntoView({ block: 'center' }), 30); markRead(); C().typing(id, me().name, onTyping);
  }
  async function syncRoom(id) { const L = M[id]; if (!L) return; const lo = L.find(m => !m.st); const N = await C().list(id, { since: lo ? lo.at : undefined, limit: 400 }); const pend = L.filter(m => m.st); M[id] = [...N, ...pend.filter(p => !N.some(n => n.id === p.id))]; await loadReacts(N.map(m => m.id)); }
  let mrT = null; function markRead() { const r = room(); if (!r || !root || document.hidden || !document.contains(root)) return; if (!r.unread) return; clearTimeout(mrT); mrT = setTimeout(async () => { try { await C().markRead(r.id); r.unread = 0; loadRooms(); } catch (e) { } }, 300); }
  const onTyping = (rid, name) => { if (name === me().name) return; typ[rid] = { name, t: Date.now() }; drawSub(); clearTimeout(typ.T); typ.T = setTimeout(drawSub, 4000); };
  async function onEvent(e) {
    if (!me()) return;
    if (e.type === 'SYNC') { await loadRooms(); if (cur) { await syncRoom(cur).catch(() => { }); pins[cur] = await C().pinned(cur).catch(() => []); drawMsgs(); markRead(); } return; }
    if (e.table === 'chat_rooms' || e.table === 'chat_members') return roomsSoon();
    if (e.table === 'chat_reads') { const r = room(e.row.room_id); if (r && e.row.user_id !== me().id) { r.othersReadAt = e.row.last_read_at > (r.othersReadAt || '') ? e.row.last_read_at : r.othersReadAt; if (r.id === cur) drawMsgs(); } else if (r) roomsSoon(); return; }
    if (e.table === 'chat_reactions') { const id = e.row.message_id; if (cur && (M[cur] || []).some(m => m.id === id)) { await loadReacts([id]); drawMsgs(); } return; }
    if (e.table !== 'chat_messages') return; const id = e.row.id;
    if (e.type === 'DELETE') { for (const k in M) M[k] = M[k].filter(m => m.id !== id); for (const k in pins) pins[k] = pins[k].filter(m => m.id !== id); drawMsgs(); drawPin(); roomsSoon(); return; }
    const m = await C().byId(id).catch(() => null); if (!m) return; const L = M[m.room];
    if (L) { const i = L.findIndex(x => x.id === m.id); if (i >= 0) { L[i] = m; if (m.room === cur) drawMsgs(); } else if (e.type === 'INSERT') { const end = atEnd(); L.push(m); L.sort((a, b) => String(a.at).localeCompare(b.at)); if (m.room === cur) { if (!end && m.uid !== me().id) newN++; drawMsgs(); if (end) toEnd(); } } }
    if (e.type === 'UPDATE' && pins[m.room]) { pins[m.room] = await C().pinned(m.room).catch(() => []); if (m.room === cur) drawPin(); }
    if (typ[m.room] && typ[m.room].name === m.name) { delete typ[m.room]; drawSub(); }
    if (e.type === 'INSERT' && m.uid !== me().id) { const on = m.room === cur && root && document.contains(root) && !document.hidden; if (on) { const r = room(); if (r) r.unread++; markRead(); } else { const r = room(m.room); toast(`💬 ${r ? r.name + ' — ' : ''}${m.name}: ${m.body ? m.body.slice(0, 60) : '📷 صورة'}`); } }
    roomsSoon();
  }

  /* ---------- الرسم ---------- */
  VIEWS.chats = () => '<div id="chatRoot" class="chat"></div>';
  function mount(el) {
    if (!el) { root = null; if (cur) saveDraft(); return; }
    if (scr && scr.el) { el.replaceWith(scr.el); root = scr.el; const b = $('.cms', root); if (b) b.scrollTop = scr.top; scr = null; const ids = location.hash.split(':')[1]; if (ids && ids !== cur) openRoom(ids); else if (!ids && cur && narrow()) { saveDraft(); cur = null; drawList(); drawRoom(); } return; }
    root = el; root.innerHTML = `<aside class="cl"><div class="clh"><h2>${esc(navName('chats'))}</h2><button class="icon-btn" data-c="new" title="مجموعة أو قناة جديدة">${ic('plus')}</button></div><input class="clq" placeholder="بحث في المحادثات" value="${esc(q)}"><div class="clb"></div></aside><section class="cr"></section>`;
    if (!isManager()) $('[data-c="new"]', root).remove(); bind(root); drawList(); drawRoom(); const id = location.hash.split(':')[1]; if (id) openRoom(id); else if (cur && !narrow()) { const k = cur; cur = null; openRoom(k); } else cur = null;
  }
  function stash(el) { const b = $('.cms', el); scr = { el, top: b ? b.scrollTop : 0 }; }
  function drawList() {
    const b = root && $('.clb', root); if (!b) return; const k = normAr(q.trim()); const L = rooms.filter(r => !k || normAr(r.name).includes(k));
    b.innerHTML = L.map(r => { const l = r.last, t = typ[r.id]; return `<button class="ci ${r.id === cur ? 'on' : ''}" data-c="open" data-id="${r.id}">${rav(r)}<span class="cib"><span class="cit"><b>${r.kind === 'channel' ? ic('horn', 'ii') : ''} ${esc(r.name)}</b><small>${l ? listT(l.at) : ''}</small></span><span class="cis"><span>${t && Date.now() - t.t < 4000 ? `<i>${esc(t.name.split(' ')[0])} يكتب…</i>` : drafts[r.id] && r.id !== cur ? `<em>مسودة:</em> ${esc(drafts[r.id])}` : l ? `${r.kind === 'group' ? `<em>${l.uid === me().id ? 'أنت' : esc((l.name || '').split(' ')[0])}:</em> ` : ''}${l.image ? '📷 ' : ''}${esc(l.body) || (l.image ? 'صورة' : '')}` : 'لا رسائل بعد'}</span>${r.unread ? `<i class="cnt">${r.unread > 99 ? '99+' : r.unread}</i>` : ''}</span></span></button>`; }).join('') || `<div class="cem">${loadErr ? esc(/chat_overview|schema cache/.test(loadErr) ? 'المحادثات غير مفعّلة بعد: شغّل ملف ترقية قاعدة البيانات.' : loadErr) : k ? 'لا نتائج' : 'لا محادثات بعد. ستظهر هنا المجموعات التي تُضاف إليها.'}</div>`;
    root.classList.toggle('open', !!cur);
  }
  const subT = r => { const t = typ[r.id]; if (t && Date.now() - t.t < 4000) return `<i>${esc(t.name.split(' ').slice(0, 2).join(' '))} يكتب الآن…</i>`; return r.kind === 'channel' ? `قناة · ${r.members} مشترك` : `${r.members} عضو`; };
  function drawSub() { const r = room(), e = root && $('.chs', root); if (r && e) e.innerHTML = subT(r); drawList(); }
  function drawRoom() {
    const b = root && $('.cr', root); if (!b) return; const r = room(); root.classList.toggle('open', !!r);
    if (!r) { b.innerHTML = `<div class="cno"><span>${ic('chat')}</span>اختر محادثة لبدء المراسلة</div>`; return; }
    b.innerHTML = `<header class="ch"><button class="icon-btn cback" data-c="back" title="رجوع">${ic('back')}</button><button class="chi" data-c="info">${rav(r)}<span><b>${esc(r.name)}</b><small class="chs">${subT(r)}</small></span></button><button class="icon-btn" data-c="find" title="بحث في المحادثة">${ic('search')}</button>${isManager() ? `<button class="icon-btn" data-c="setup" title="إعدادات المجموعة">${ic('settings')}</button>` : ''}</header><div class="cfind"></div><div class="cpin"></div>
      <div class="cms"><div class="cmi"></div></div><button class="cdown" data-c="end">${ic('down')}<i></i></button>
      ${r.canPost ? `<div class="cbar"></div><div class="catt"></div><footer class="cf"><button class="icon-btn" data-c="emoji" title="رموز">${ic('smile')}</button><textarea rows="1" placeholder="اكتب رسالة…" maxlength="4096">${esc(drafts[r.id] || '')}</textarea><label class="icon-btn" title="إرفاق صور">${ic('clip')}<input type="file" accept="image/*" multiple hidden></label><button class="csend" data-c="send" title="إرسال">${ic('send')}</button></footer><div class="cemo"></div>` : `<footer class="cf ro">${r.kind === 'channel' ? 'يكتب المشرفون فقط في هذه القناة، ويمكنك التفاعل مع الرسائل' : 'الكتابة في هذه المجموعة للمشرفين فقط حالياً'}</footer>`}`;
    const box = $('.cms', b); box.onscroll = () => { const e = atEnd(); if (e) newN = 0; down(); if (box.scrollTop < 120) older(); }; drawMsgs(); drawPin(); drawBar(); grow();
  }
  const atEnd = () => { const b = root && $('.cms', root); return !b || b.scrollHeight - b.scrollTop - b.clientHeight < 90; };
  const toEnd = sm => { const b = root && $('.cms', root); if (b) { b.scrollTo({ top: b.scrollHeight, behavior: sm ? 'smooth' : 'auto' }); newN = 0; down(); } };
  function down() { const d = root && $('.cdown', root); if (d) { d.classList.toggle('on', !atEnd()); $('i', d).textContent = newN || ''; } }
  async function older() { const id = cur, L = M[id]; if (busyOld || !L || !L.length || full[id]) return; busyOld = true; try { const N = await C().list(id, { before: L[0].at, limit: 50 }); if (N.length < 50) full[id] = true; await loadReacts(N.map(m => m.id)); M[id] = [...N, ...L]; if (id === cur) { const b = $('.cms', root), h = b.scrollHeight - b.scrollTop; drawMsgs(); b.scrollTop = b.scrollHeight - h; } } catch (e) { console.error(e); } busyOld = false; }
  const RC = {}; // الرسائل المقتبسة غير المحمّلة
  const find = id => Object.values(M).flat().find(m => m.id === id) || RC[id];
  const prev = m => m ? (m.image ? '📷 ' : '') + (m.body || (m.image ? 'صورة' : '')) : 'رسالة محذوفة';
  function bubble(m, i, L, r) {
    const mine = m.uid === me().id, p = L[i - 1], n = L[i + 1], same = (a, b) => a && b && a.uid === b.uid && iso(new Date(a.at)) === iso(new Date(b.at)) && Math.abs(new Date(a.at) - new Date(b.at)) < 6e5 && !(uLine != null && a.at <= uLine && b.at > uLine);
    const first = !same(p, m), last = !same(m, n), rx = {}; (R[m.id] || []).forEach(x => (rx[x.emoji] = rx[x.emoji] || []).push(x.uid));
    const rp = m.replyTo && find(m.replyTo); if (m.replyTo && rp === undefined) { RC[m.replyTo] = null; C().byId(m.replyTo).then(x => { RC[m.replyTo] = x; if (x) drawMsgs(); }).catch(() => { }); }
    const tick = !mine ? '' : m.st === 'err' ? '<button class="cerr" data-c="retry">فشل الإرسال، أعد المحاولة</button>' : m.st ? ic('clock', 'ctk') : `<span class="ctk ${r.othersReadAt && r.othersReadAt >= m.at ? 'rd' : ''}" title="${r.othersReadAt && r.othersReadAt >= m.at ? 'مقروءة' : 'أُرسلت'}">${r.othersReadAt && r.othersReadAt >= m.at ? '✓✓' : '✓'}</span>`;
    const im = m.image, ar = im && im.w && im.h ? `aspect-ratio:${im.w}/${im.h};width:${Math.max(90, Math.min(330, im.w, Math.round(380 * im.w / im.h)))}px` : 'width:240px;min-height:120px';
    return `<div class="cm ${mine ? 'me' : ''} ${first ? 'f' : ''} ${last ? 'l' : ''}" data-m="${m.id}">${!mine && r.kind === 'group' ? `<span class="cma">${last ? av(m.name, '', m.uid || m.name) : ''}</span>` : ''}<div class="cb ${im ? 'im' : ''}">${first && !mine ? `<div class="cmn" style="color:${hue(m.uid || m.name)}">${esc(m.name)}${m.role && m.role !== 'student' ? `<span>${esc(ROLES[m.role] || '')}</span>` : ''}</div>` : ''}${m.fwd ? `<div class="cfw">${ic('fwd', 'ii')} مُعاد توجيهها من <b>${esc(m.fwd)}</b></div>` : ''}${m.replyTo ? `<button class="crp" data-c="jump" data-id="${esc(m.replyTo)}" style="--rc:${hue(rp ? rp.uid || rp.name : '')}"><b>${esc(rp ? rp.name : '')}</b><span>${esc(prev(rp)).slice(0, 120)}</span></button>` : ''}${im ? `<button class="cim" data-c="img" style="${ar}"><img data-cp="${esc(im.path || '')}" ${im.local ? `src="${im.local}"` : ''} alt="صورة"></button>` : ''}${m.body ? `<div class="ctx" dir="auto">${link(m.body)}</div>` : ''}<div class="cmt">${m.pinned ? ic('pin', 'ctk') : ''}${m.edited ? 'معدّلة ' : ''}<span dir="ltr">${hm(m.at)}</span> ${tick}</div>${Object.keys(rx).length ? `<div class="crx">${Object.entries(rx).map(([e, u]) => `<button data-c="rx" data-e="${esc(e)}" class="${u.includes(me().id) ? 'on' : ''}">${e} <span>${u.length}</span></button>`).join('')}</div>` : ''}</div><button class="cmm" data-c="menu" title="خيارات">${ic('more')}</button></div>`;
  }
  function drawMsgs() {
    const b = root && $('.cmi', root), r = room(); if (!b || !r) return; const L = M[cur]; if (!L) { b.innerHTML = '<div class="cem">جارٍ التحميل…</div>'; return; }
    const sc = $('.cms', root), top = sc.scrollTop, end = atEnd(); let d = '', u = false;
    b.innerHTML = L.map((m, i) => { let h = ''; const dd = iso(new Date(m.at)); if (dd !== d) { d = dd; h += `<div class="cday"><span>${dayL(m.at)}</span></div>`; } if (uLine != null && !u && m.at > uLine && m.uid !== me().id) { u = true; h += '<div class="cun">رسائل غير مقروءة</div>'; } return h + bubble(m, i, L, r); }).join('') || `<div class="cem">لا رسائل بعد${r.canPost ? '. ابدأ المحادثة 👋' : ''}</div>`;
    sc.scrollTop = end ? sc.scrollHeight : top; imgs(b); down();
  }
  const URLC = new Map(); async function imgUrl(p) { if (!URLC.has(p)) URLC.set(p, API.getFile('chat/' + p.replace(/^chat\//, '')).then(f => f ? URL.createObjectURL(f) : '')); const u = await URLC.get(p); if (!u) URLC.delete(p); return u; }
  function imgs(b) { $$('img[data-cp]', b).forEach(i => { if (i.src || !i.dataset.cp) return; imgUrl(i.dataset.cp).then(u => { if (u) i.src = u; else i.alt = 'تعذّر تحميل الصورة'; }); }); }
  function drawPin() { const e = root && $('.cpin', root), L = pins[cur] || [], end = atEnd(); if (!e) return; if (end) setTimeout(() => toEnd(), 0); const m = L[(UI.pinI || 0) % (L.length || 1)]; e.innerHTML = m ? `<button data-c="pinjump" data-id="${m.id}">${ic('pin')}<span><b>رسالة مثبّتة${L.length > 1 ? ` (${(UI.pinI || 0) % L.length + 1}/${L.length})` : ''}</b><small>${esc(prev(m)).slice(0, 110)}</small></span></button>${isStaff() ? `<button class="icon-btn" data-c="unpin" data-id="${m.id}" title="إلغاء التثبيت">×</button>` : ''}` : ''; }
  function drawBar() { const e = root && $('.cbar', root); if (!e) return; const m = edit || reply; if (atEnd()) setTimeout(() => toEnd(), 0); e.innerHTML = m ? `<span class="cbi">${ic(edit ? 'edit' : 'reply')}</span><span><b>${edit ? 'تعديل الرسالة' : 'رد على ' + esc(m.name)}</b><small>${esc(prev(m)).slice(0, 120)}</small></span><button class="icon-btn" data-c="unbar">×</button>` : ''; const a = $('.catt', root); a.innerHTML = atts.map((f, i) => `<span><img src="${f.url}" alt=""><button data-c="unatt" data-i="${i}" title="إزالة">×</button></span>`).join(''); }
  const ta = () => root && $('.cf textarea', root);
  function grow() { const t = ta(); if (t) { t.style.height = 'auto'; t.style.height = Math.min(150, t.scrollHeight) + 'px'; } }
  function saveDraft() { const t = ta(); if (t && cur && !edit) { if (t.value.trim()) drafts[cur] = t.value; else delete drafts[cur]; } }

  /* ---------- الإرسال ---------- */
  function addFiles(fs) { if (edit) return; fs = [...fs].filter(f => /^image\//.test(f.type)); if (!fs.length) { toast('يمكن إرسال الصور فقط', 'err'); return; } if (atts.length + fs.length > 10) { toast('10 صور كحد أقصى في المرة الواحدة', 'err'); fs = fs.slice(0, 10 - atts.length); } fs.forEach(f => atts.push({ f, url: URL.createObjectURL(f) })); drawBar(); const t = ta(); if (t) { t.placeholder = 'أضف تعليقاً…'; t.focus(); } }
  const dims = u => new Promise(r => { const i = new Image(); i.onload = () => r([i.naturalWidth, i.naturalHeight]); i.onerror = () => r(null); i.src = u; });
  async function send() {
    const t = ta(), body = t.value.trim(), rid = cur; if (edit) { const m = edit; if (!body && !m.image) return; edit = null; t.value = drafts[rid] || ''; drawBar(); grow(); if (body === m.body) return; try { const n = await C().edit(m.id, body); rep(n); } catch (e) { toast(errMsg(e), 'err'); } return; }
    if (!body && !atts.length) return; const A2 = atts, rp = reply ? reply.id : ''; atts = []; reply = null; t.value = ''; t.placeholder = 'اكتب رسالة…'; delete drafts[rid]; drawBar(); grow(); t.focus(); uLine = null;
    const mk = (body, att, i) => ({ id: uid() + Math.random().toString(36).slice(2, 6), room: rid, uid: me().id, name: me().name, role: me().role, body, replyTo: i ? '' : rp, at: new Date(Date.now() + i).toISOString(), st: 'up', image: att ? { local: att.url, f: att.f } : null });
    const L = A2.length ? A2.map((a, i) => mk(i === 0 ? body : '', a, i)) : [mk(body, null, 0)]; for (const m of L) if (m.image) { const d = await dims(m.image.local); if (!d) { m.bad = 1; toast('تعذّر فتح إحدى الصور', 'err'); } else [m.image.w, m.image.h] = d; }
    const G = L.filter(m => !m.bad); M[rid] = [...(M[rid] || []), ...G]; if (cur === rid) { drawMsgs(); toEnd(); } for (const m of G) await push(m);
  }
  async function push(m) {
    m.st = 'up'; try {
      let image = null; if (m.image && m.image.f) { const f = await compressForUpload(m.image.f); if (f.size > 10 * 1048576) throw new Error('الصورة أكبر من 10 ميغابايت'); const ext = (f.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg'), path = `chat/${m.room}/${API.uid()}/${m.id}.${ext}`; await API.putFile(path, f); image = { path, w: m.image.w, h: m.image.h, size: f.size }; URLC.set(path, Promise.resolve(m.image.local)); }
      else if (m.image) image = m.image; const n = await C().send({ ...m, image }); rep(n, m.id); roomsSoon();
    } catch (e) { m.st = 'err'; toast('تعذّر الإرسال: ' + errMsg(e), 'err'); if (m.room === cur) drawMsgs(); }
  }
  function rep(n) { const L = M[n.room]; if (!L) return; const i = L.findIndex(x => x.id === n.id); if (i >= 0) L[i] = n; else L.push(n); L.sort((a, b) => (a.st ? 1 : 0) - (b.st ? 1 : 0) || String(a.at).localeCompare(b.at)); if (n.room === cur) drawMsgs(); }
  async function react(m, e) { const mine = (R[m.id] || []).find(r => r.uid === me().id), off = mine && mine.emoji === e; R[m.id] = (R[m.id] || []).filter(r => r.uid !== me().id); if (!off) R[m.id].push({ mid: m.id, uid: me().id, emoji: e }); const end = atEnd(); drawMsgs(); if (end) toEnd(); try { await C().react(m.id, off ? null : e); } catch (x) { toast(errMsg(x), 'err'); await loadReacts([m.id]); drawMsgs(); } }
  async function jump(id) {
    let el = root && $(`[data-m="${CSS.escape(id)}"]`, root); if (!el) { const m = await C().byId(id).catch(() => null); if (!m || m.room !== cur) { toast('الرسالة محذوفة'); return; } M[cur] = await C().list(cur, { since: m.at, limit: 1000 }); full[cur] = false; await loadReacts(M[cur].map(x => x.id)); drawMsgs(); el = $(`[data-m="${CSS.escape(id)}"]`, root); if (el) older(); }
    if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.add('hl'); setTimeout(() => el.classList.remove('hl'), 1600); }
  }

  /* ---------- القوائم ---------- */
  function closeMenu() { const e = $('#cmenu'); if (e) e.remove(); }
  function menu(m, x, y) {
    closeMenu(); if (m.st) return; const mine = m.uid === me().id, r = room(), el = document.createElement('div'); el.id = 'cmenu'; const it = (k, i, l, c = '') => `<button data-k="${k}" class="${c}">${ic(i)}<span>${l}</span></button>`, my = ((R[m.id] || []).find(z => z.uid === me().id) || {}).emoji;
    el.innerHTML = `<div class="cmq">${QUICK.map(e => `<button data-e="${e}" class="${my === e ? 'on' : ''}">${e}</button>`).join('')}</div><div class="cmx">${r.canPost ? it('reply', 'reply', 'رد') : ''}${mine && r.canPost ? it('edit', 'edit', 'تعديل') : ''}${m.body ? it('copy', 'copy', 'نسخ النص') : ''}${m.image ? it('save', 'download', 'حفظ الصورة') : ''}${isStaff() ? it('pin', 'pin', m.pinned ? 'إلغاء التثبيت' : 'تثبيت') : ''}${rooms.some(z => z.canPost) ? it('fwd', 'fwd', 'إعادة توجيه') : ''}${isStaff() && (R[m.id] || []).length ? it('who', 'users', 'من تفاعل؟') : ''}${mine || isManager() ? it('del', 'trash', 'حذف', 'bad') : ''}</div>`;
    document.body.appendChild(el); const w = el.offsetWidth, h = el.offsetHeight; el.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)) + 'px'; el.style.top = Math.max(8, Math.min(innerHeight - h - 8, y)) + 'px';
    el.onclick = async e => { const b = e.target.closest('button'); if (!b) return; closeMenu(); if (b.dataset.e) return react(m, b.dataset.e); const k = b.dataset.k;
      if (k === 'reply') { edit = null; reply = m; drawBar(); ta().focus(); }
      if (k === 'edit') { saveDraft(); reply = null; atts = []; edit = m; const t = ta(); t.value = m.body; drawBar(); grow(); t.focus(); }
      if (k === 'copy') { try { await navigator.clipboard.writeText(m.body); toast('نُسخ ✓'); } catch (x) { toast('تعذّر النسخ', 'err'); } }
      if (k === 'save') { const f = await API.getFile(m.image.path); if (f) download(f, 'صورة-' + hm(m.at).replace(':', '-') + '.' + m.image.path.split('.').pop()); }
      if (k === 'pin') pin(m.id, !m.pinned); if (k === 'fwd') forward(m); if (k === 'who') who(m);
      if (k === 'del') confirmBox(mine ? 'حذف هذه الرسالة لدى الجميع؟' : `حذف رسالة «${esc(m.name)}» لدى الجميع؟`, async () => { try { await C().del(m); M[m.room] = (M[m.room] || []).filter(z => z.id !== m.id); if (pins[m.room]) pins[m.room] = pins[m.room].filter(z => z.id !== m.id); drawMsgs(); drawPin(); roomsSoon(); } catch (x) { toast(errMsg(x), 'err'); } }); };
  }
  async function pin(id, on) { try { await C().pin(id, on); const m = (M[cur] || []).find(x => x.id === id); if (m) m.pinned = on; pins[cur] = await C().pinned(cur); UI.pinI = 0; drawMsgs(); drawPin(); } catch (e) { toast(errMsg(e), 'err'); } }
  async function who(m) { const P = A.S.users, rs = R[m.id] || []; modal(mhead('التفاعلات') + `<div class="cpl">${rs.map(x => { const u = P.find(z => z.id === x.uid) || {}; return `<div class="cpp">${av(u.name, '', x.uid)}<b>${esc(u.name || '—')}</b><span style="font-size:20px">${x.emoji}</span></div>`; }).join('')}</div>`); }
  function forward(m) {
    const b = modal(mhead('إعادة توجيه إلى') + `<div class="cpl">${rooms.filter(r => r.canPost).map(r => `<button class="cpp" data-f="${r.id}">${rav(r)}<b>${esc(r.name)}</b></button>`).join('')}</div>`);
    b.onclick = async e => { const t = e.target.closest('[data-f]'); if (!t) return; closeModal(); const rid = t.dataset.f; try { const id = uid() + Math.random().toString(36).slice(2, 6); let image = null; if (m.image) { const f = await API.getFile(m.image.path); if (!f) throw new Error('تعذّر قراءة الصورة'); const path = `chat/${rid}/${API.uid()}/${id}.${m.image.path.split('.').pop()}`; await API.putFile(path, f); image = { ...m.image, path }; } const n = await C().send({ id, room: rid, body: m.body, image, fwd: m.fwd || m.name }); if (M[rid]) rep(n); await loadRooms(); if (rid !== cur) location.hash = 'chats:' + rid; else toEnd(true); toast('أُعيد التوجيه ✓'); } catch (x) { toast(errMsg(x), 'err'); } };
  }
  async function info() {
    const r = room(), b = modal(mhead(r.kind === 'channel' ? 'معلومات القناة' : 'معلومات المجموعة') + `<div class="cinf">${rav(r, 'xl')}<h3>${esc(r.name)}</h3>${r.desc ? `<p>${esc(r.desc)}</p>` : ''}<small class="muted">${r.members} ${r.kind === 'channel' ? 'مشترك' : 'عضو'}</small></div><div class="cpl" id="cppl"><div class="cem">جارٍ التحميل…</div></div>${isManager() ? `<div class="factions" style="margin-top:12px"><button class="btn pri" data-setup>${ic('edit')} تعديل والأعضاء</button></div>` : ''}`);
    const s = $('[data-setup]', b); if (s) s.onclick = () => setup(r);
    try { const P = await C().people(r.id), g = {}; (M[r.id] || []).filter(m => m.image); $('#cppl', b).innerHTML = P.map(p => `<div class="cpp">${av(p.name, '', p.id)}<span><b>${esc(p.name)}</b><small class="muted">${p.role === 'student' ? esc([p.spec, p.year && 'سنة ' + p.year].filter(Boolean).join(' · ')) : esc(ROLES[p.role] || '')}</small></span>${p.role !== 'student' ? '<span class="badge b-warn">إدارة</span>' : ''}</div>`).join('') || '<div class="cem">لا أعضاء بعد</div>'; } catch (e) { $('#cppl', b).innerHTML = `<div class="cem">${esc(errMsg(e))}</div>`; }
  }
  async function setup(r) {
    const isNew = !r; r = r || { id: 'r' + uid(), kind: 'group', name: '', desc: '', photo: '', everyone: false, locked: false }; let sel = new Set(), photo = r.photo;
    if (!isNew && !r.everyone) try { sel = new Set((await C().people(r.id)).map(p => p.id)); } catch (e) { toast(errMsg(e), 'err'); return; }
    const S = A.S, st = u => S.students.find(s => s.id === u.studentId) || {}, U = S.users.filter(u => u.id !== me().id && !String(u.id).startsWith('tmp')).map(u => ({ u, s: st(u) })).sort((a, b) => (a.u.role === 'student') - (b.u.role === 'student') || a.u.name.localeCompare(b.u.name, 'ar')); sel.add(me().id);
    const uq = k => [...new Set(U.map(x => x.s[k]).filter(Boolean))].sort(), Y = { 1: 'الأولى', 2: 'الثانية', 3: 'الثالثة', 4: 'الرابعة', 5: 'الخامسة' }, fl = { uni: '', spec: '', year: '', q: '' };
    const b = modal(mhead(isNew ? 'مجموعة أو قناة جديدة' : 'تعديل: ' + esc(r.name)) + `<div class="fgrid"><label>النوع<select id="rmK" ${isNew ? '' : 'disabled'}><option value="group">مجموعة: يكتب فيها الجميع</option><option value="channel" ${r.kind === 'channel' ? 'selected' : ''}>قناة إعلانات: يكتب المشرفون فقط</option></select></label><label>الاسم<input id="rmN" value="${esc(r.name)}" maxlength="60" placeholder="مثلاً: طلاب الهندسة - السنة الأولى"></label><label class="full">الوصف (اختياري)<input id="rmD" value="${esc(r.desc)}" maxlength="200"></label><label>صورة المجموعة (اختياري)<input type="file" id="rmP" accept="image/*"></label><div><label class="ck"><input type="checkbox" id="rmL" ${r.locked ? 'checked' : ''}> إيقاف كتابة الطلاب مؤقتاً</label><label class="ck"><input type="checkbox" id="rmE" ${r.everyone ? 'checked' : ''}> لكل المستخدمين تلقائياً</label></div></div>
      <div id="rmM"><h3 style="margin:14px 0 8px">الأعضاء (<span id="rmC"></span>)</h3><div class="fbar"><input id="rmQ" placeholder="بحث بالاسم أو الرقم">${[['uni', 'كل الجامعات'], ['spec', 'كل الاختصاصات'], ['year', 'كل السنوات']].map(([k, l]) => `<select data-rf="${k}"><option value="">${l}</option>${uq(k).map(v => `<option value="${esc(v)}">${esc(k === 'year' ? 'السنة ' + (Y[v] || v) : v)}</option>`).join('')}</select>`).join('')}<button class="btn sm" data-all="1">تحديد الظاهرين</button><button class="btn sm" data-all="0">إلغاء الظاهرين</button></div><div class="cpl" id="rmU"></div></div>
      <div class="factions" style="margin-top:14px"><button class="btn pri" data-save>${isNew ? 'إنشاء' : 'حفظ'}</button><button class="btn" data-close>إلغاء</button>${!isNew && r.id !== 'announcements' ? `<button class="btn danger" data-del style="margin-inline-start:auto">${ic('trash')} حذف ${r.kind === 'channel' ? 'القناة' : 'المجموعة'}</button>` : ''}</div>`, true);
    const vis = () => U.filter(({ u, s }) => (!fl.uni || s.uni === fl.uni) && (!fl.spec || s.spec === fl.spec) && (!fl.year || String(s.year) === fl.year) && (!fl.q || normAr(u.name).includes(fl.q) || String(s.examNo || '').includes(fl.q)));
    const dr = () => { $('#rmC', b).textContent = sel.size; $('#rmM', b).style.display = $('#rmE', b).checked ? 'none' : ''; $('#rmU', b).innerHTML = vis().map(({ u, s }) => `<label class="cpp"><input type="checkbox" value="${u.id}" ${sel.has(u.id) ? 'checked' : ''}>${av(u.name, '', u.id)}<span><b>${esc(u.name)}</b><small class="muted">${u.role === 'student' ? esc([s.spec, s.year && 'السنة ' + (Y[s.year] || s.year), s.examNo].filter(Boolean).join(' · ')) : esc(ROLES[u.role])}</small></span></label>`).join('') || '<div class="cem">لا نتائج. يظهر هنا من لديه حساب دخول فقط.</div>'; }; dr();
    b.oninput = e => { if (e.target.id === 'rmQ') { fl.q = normAr(e.target.value.trim()); dr(); } };
    b.onchange = async e => { const t = e.target; if (t.dataset.rf) { fl[t.dataset.rf] = t.value; dr(); } else if (t.id === 'rmE') dr(); else if (t.id === 'rmP' && t.files[0]) photo = await readImage(t.files[0], 160, .85, true); else if (t.closest('#rmU')) { t.checked ? sel.add(t.value) : sel.delete(t.value); $('#rmC', b).textContent = sel.size; } };
    b.addEventListener('click', async e => { const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.all != null) { vis().forEach(({ u }) => t.dataset.all === '1' ? sel.add(u.id) : sel.delete(u.id)); dr(); }
      if (t.hasAttribute('data-del')) confirmBox(`حذف «${esc(r.name)}» وكل رسائلها وصورها نهائياً؟`, async () => { try { await C().delRoom(r.id); delete M[r.id]; cur = null; location.hash = 'chats'; await loadRooms(); drawRoom(); toast('حُذفت ✓'); } catch (x) { toast(errMsg(x), 'err'); } });
      if (t.hasAttribute('data-save')) { const name = $('#rmN', b).value.trim(); if (!name) { toast('اكتب الاسم', 'err'); return; } t.disabled = true; try { await C().saveRoom({ ...r, kind: $('#rmK', b).value, name, desc: $('#rmD', b).value.trim(), photo, locked: $('#rmL', b).checked, everyone: $('#rmE', b).checked }, [...sel]); closeModal(); await loadRooms(); toast(isNew ? 'أُنشئت ✓' : 'تم الحفظ ✓'); if (isNew) location.hash = 'chats:' + r.id; else drawRoom(); } catch (x) { t.disabled = false; toast(errMsg(x), 'err'); } } });
  }
  function findUI() { const e = $('.cfind', root); if (e.innerHTML) { e.innerHTML = ''; return; } e.innerHTML = '<input placeholder="بحث في الرسائل"><div class="cfr"></div>'; const i = $('input', e); i.focus(); let t; i.oninput = () => { clearTimeout(t); t = setTimeout(async () => { const v = i.value.trim(), o = $('.cfr', e); if (v.length < 2) { o.innerHTML = ''; return; } try { const L = await C().search(cur, v); o.innerHTML = L.map(m => `<button data-c="jump" data-id="${m.id}"><b>${esc(m.name)}</b><small>${listT(m.at)}</small><span>${esc(m.body).slice(0, 140)}</span></button>`).join('') || '<div class="cem">لا نتائج</div>'; } catch (x) { toast(errMsg(x), 'err'); } }, 300); }; }

  /* ---------- الأحداث ---------- */
  function bind(el) {
    const msgOf = t => { const n = t.closest('[data-m]'); return n && (M[cur] || []).find(m => m.id === n.dataset.m); };
    el.addEventListener('click', e => {
      closeMenu(); const t = e.target.closest('[data-c]'); if (!t) return; const k = t.dataset.c, m = msgOf(t);
      if (k === 'open') location.hash = 'chats:' + t.dataset.id; if (k === 'open' && cur !== t.dataset.id) openRoom(t.dataset.id);
      if (k === 'back') { saveDraft(); cur = null; location.hash = 'chats'; drawList(); drawRoom(); }
      if (k === 'new') setup(); if (k === 'setup') setup(room()); if (k === 'info') info(); if (k === 'find') findUI(); if (k === 'end') toEnd(true); if (k === 'send') send();
      if (k === 'jump') jump(t.dataset.id); if (k === 'pinjump') { jump(t.dataset.id); UI.pinI = (UI.pinI || 0) + 1; drawPin(); } if (k === 'unpin') pin(t.dataset.id, false);
      if (k === 'unbar') { if (edit) { edit = null; ta().value = drafts[cur] || ''; } reply = null; drawBar(); grow(); } if (k === 'unatt') { atts.splice(+t.dataset.i, 1); drawBar(); }
      if (k === 'rx' && m) react(m, t.dataset.e); if (k === 'retry' && m) { drawMsgs(); push(m); } if (k === 'menu' && m) { e.stopPropagation(); const r = t.getBoundingClientRect(); menu(m, r.left + r.width / 2, r.bottom + 4); }
      if (k === 'img' && m) { const L = (M[cur] || []).filter(x => x.image && x.image.path); A.phLightbox(L.map(x => x.image.path), Math.max(0, L.findIndex(x => x.id === m.id)), room().name); }
      if (k === 'emoji') { const p = $('.cemo', el); p.innerHTML = p.innerHTML ? '' : EMO.map(x => `<button data-em="${x}">${x}</button>`).join(''); }
    });
    el.addEventListener('click', e => { const b = e.target.closest('[data-em]'); if (!b) return; const t = ta(), s = t.selectionStart ?? t.value.length; t.setRangeText(b.dataset.em, s, t.selectionEnd ?? s, 'end'); grow(); if (!coarse()) t.focus(); });
    el.addEventListener('contextmenu', e => { const m = msgOf(e.target); if (m && !e.target.closest('a')) { e.preventDefault(); menu(m, e.clientX, e.clientY); } });
    el.addEventListener('dblclick', e => { const m = msgOf(e.target); if (m && !m.st && !e.target.closest('button,a') && !coarse() && room().canPost) { edit = null; reply = m; drawBar(); ta().focus(); getSelection().removeAllRanges(); } });
    // الهاتف: ضغط مطوّل = القائمة، وسحب أفقي = رد
    let lp = null, sx = 0, sy = 0, sw = null; el.addEventListener('touchstart', e => { const n = e.target.closest('[data-m]'); if (!n) return; sx = e.touches[0].clientX; sy = e.touches[0].clientY; sw = { n, dx: 0 }; clearTimeout(lp); lp = setTimeout(() => { const m = msgOf(n); sw = null; if (m) { if (navigator.vibrate) navigator.vibrate(15); menu(m, sx, sy); } }, 480); }, { passive: true });
    el.addEventListener('touchmove', e => { const dx = e.touches[0].clientX - sx, dy = e.touches[0].clientY - sy; if (Math.abs(dx) > 8 || Math.abs(dy) > 8) clearTimeout(lp); if (sw && Math.abs(dy) < 30 && dx < 0 && room() && room().canPost) { sw.dx = Math.max(-70, dx); if (sw.dx < -12) sw.n.style.transform = `translateX(${sw.dx}px)`; } }, { passive: true });
    el.addEventListener('touchend', () => { clearTimeout(lp); if (!sw) return; sw.n.style.transform = ''; if (sw.dx <= -55) { const m = msgOf(sw.n); if (m && !m.st) { edit = null; reply = m; drawBar(); ta().focus(); } } sw = null; });
    el.addEventListener('input', e => { if (e.target.classList.contains('clq')) { q = e.target.value; drawList(); } if (e.target === ta()) { grow(); if (e.target.value.trim()) C().typing(cur, me().name); } });
    el.addEventListener('keydown', e => { if (e.target !== ta()) return; if (e.key === 'Enter' && !e.shiftKey && !coarse() && !e.isComposing) { e.preventDefault(); send(); } if (e.key === 'Escape') { if (edit) { edit = null; ta().value = drafts[cur] || ''; } reply = null; drawBar(); } if (e.key === 'ArrowUp' && !ta().value && room().canPost) { const m = [...(M[cur] || [])].reverse().find(x => x.uid === me().id && !x.st); if (m) { e.preventDefault(); edit = m; ta().value = m.body; drawBar(); grow(); } } });
    el.addEventListener('change', e => { if (e.target.matches('.cf input[type=file]')) { addFiles(e.target.files); e.target.value = ''; } });
    el.addEventListener('paste', e => { const f = [...(e.clipboardData || {}).files || []]; if (f.length && e.target === ta()) { e.preventDefault(); addFiles(f); } });
    el.addEventListener('dragover', e => { if (cur && ta()) e.preventDefault(); }); el.addEventListener('drop', e => { if (cur && ta() && e.dataTransfer.files.length) { e.preventDefault(); addFiles(e.dataTransfer.files); } });
  }
  document.addEventListener('pointerdown', e => { if (!e.target.closest('#cmenu')) closeMenu(); if (root && !e.target.closest('.cemo,[data-c="emoji"]')) { const p = $('.cemo', root); if (p) p.innerHTML = ''; } });
  document.addEventListener('visibilitychange', async () => { if (document.hidden || !me() || !started) return; await loadRooms(); if (cur && root) { await syncRoom(cur).catch(() => { }); drawMsgs(); markRead(); } });
  return {
    stash, mount,
    start() { if (started) return; started = true; C().subscribe(onEvent); loadRooms();
      // احتياط عند انقطاع الاتصال اللحظي: تحديث دوري خفيف
      timer = setInterval(async () => { if (document.hidden || !me() || C().live) return; await loadRooms(); if (cur && root) { const end = atEnd(); await syncRoom(cur).catch(() => { }); drawMsgs(); if (end) toEnd(); markRead(); } }, 8000); },
    reset() { clearInterval(timer); started = false; rooms = []; cur = null; M = {}; R = {}; pins = {}; drafts = {}; scr = null; root = null; C().subscribe(() => { }); C().untype(); }
  };
}
