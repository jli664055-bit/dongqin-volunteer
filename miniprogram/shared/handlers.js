// 自动生成，请勿直接修改；源文件位于项目根目录 shared/，修改后执行 npm run sync
// 业务处理层：本地模拟服务与云函数共用同一份代码，只替换 db 适配器
const T = require('./time');
const ahp = require('./ahp');
const alloc = require('./allocate');
const reg = require('./regression');
const { CATEGORY_NAME, CHECKIN_WINDOW_MIN, MAX_PREFS } = require('./constants');
const { buildSeed } = require('./seed');
const { lot, codeAt, CODE_WINDOW_MS } = require('./hash');

const LATE_CANCEL_MS = 24 * T.HOUR;

const fail = (msg) => {
  throw new Error(msg);
};
const round2 = (x) => Math.round(x * 100) / 100;
const findShift = (act, id) => act.shifts.find((s) => s.id === id);
const firstStart = (act) => Math.min(...act.shifts.map((s) => T.ms(s.start)));
const lastEnd = (act) => Math.max(...act.shifts.map((s) => T.ms(s.end)));
const byKey = (list, key) => list.reduce((m, x) => Object.assign(m, { [x[key]]: x }), {});
const seedOf = (act) => (act.allocation && act.allocation.seed) || `${act._id}|${act.deadline}`;
const groupBy = (list, key) => list.reduce((m, x) => ((m[x[key]] = m[x[key]] || []).push(x), m), {});

function statusOf(act, now) {
  if (now < T.ms(act.deadline)) return { key: 'open', text: '意向征集中' };
  if (!act.allocated) return now < firstStart(act) ? { key: 'pending', text: '待分配' } : { key: 'ended', text: '未分配 · 已过期' };
  if (now < firstStart(act)) return { key: 'allocated', text: '已出结果' };
  if (now <= lastEnd(act)) return { key: 'ongoing', text: '进行中' };
  return { key: 'ended', text: '已结束' };
}

const STATUS_ORDER = { open: 0, ongoing: 1, allocated: 2, pending: 3, ended: 4 };

function isAdmin(me, ctx) {
  return me.role === 'admin' || (ctx.adminIds || []).indexOf(ctx.uid) >= 0;
}

async function ensureUser(db, ctx) {
  const u = await db.get('users', ctx.uid);
  if (u) return u;
  const doc = { _id: ctx.uid, name: '', college: '', studentNo: '', busy: [], role: 'student', subs: [], createdAt: ctx.now };
  await db.add('users', doc);
  return doc;
}

async function loadRules(db) {
  const s = await db.get('settings', 'ahp');
  return ahp.evaluate(s && s.upper);
}

// 汇总每位同学的志愿时长、被分配次数、到岗次数（含导入的历史基数）
async function allStats(db, now) {
  const [users, assigns, checks, acts] = await Promise.all([db.list('users'), db.list('assignments'), db.list('checkins'), db.list('activities')]);
  const actMap = byKey(acts, '_id');
  const stats = {};
  users.forEach((u) => {
    stats[u._id] = { hours: u.baseHours || 0, assignedCount: u.baseAssigned || 0, attendedCount: u.baseAttended || 0 };
  });
  const s = (uid) => (stats[uid] = stats[uid] || { hours: 0, assignedCount: 0, attendedCount: 0 });
  assigns.forEach((a) => {
    if (a.status !== 'assigned') {
      // 开始前 24 小时内才退出的，计一次爽约
      if (a.late) s(a.uid).assignedCount++;
      return;
    }
    const act = actMap[a.activityId];
    const sh = act && findShift(act, a.shiftId);
    if (sh && T.ms(sh.end) < now) s(a.uid).assignedCount++;
  });
  checks.forEach((c) => {
    if (c.inAt) s(c.uid).attendedCount++;
    s(c.uid).hours += c.hours || 0;
  });
  Object.keys(stats).forEach((k) => {
    stats[k].hours = round2(stats[k].hours);
    stats[k].reliability = round2(alloc.reliability(stats[k]));
  });
  return { stats, users: byKey(users, '_id'), actMap };
}

async function conflictsFor(db, actMap, excludeActivityId) {
  const assigns = await db.list('assignments', { status: 'assigned' });
  const out = {};
  assigns.forEach((a) => {
    if (a.activityId === excludeActivityId) return;
    const act = actMap[a.activityId];
    const sh = act && findShift(act, a.shiftId);
    if (sh) (out[a.uid] = out[a.uid] || []).push({ start: sh.start, end: sh.end });
  });
  return out;
}

function userView(users, stats, uid) {
  const u = users[uid] || {};
  return { uid, name: u.name || '未填写姓名', college: u.college || '' };
}

async function buildContext(db, act, now) {
  const [{ stats, users, actMap }, apps, rules] = await Promise.all([allStats(db, now), db.list('applications', { activityId: act._id }), loadRules(db)]);
  const conflicts = await conflictsFor(db, actMap, act._id);
  const merged = {};
  apps.forEach((a) => {
    merged[a.uid] = Object.assign({}, stats[a.uid], { busy: (users[a.uid] || {}).busy || [] });
  });
  return { apps, users, stats, merged, conflicts, rules };
}

function computeAllocation(act, c) {
  return alloc.allocate({ activity: act, applications: c.apps, users: c.merged, conflicts: c.conflicts, weights: c.rules.weights, seed: `${act._id}|${act.deadline}` });
}

function decorateAllocation(act, result, c) {
  const name = (uid) => userView(c.users, c.stats, uid);
  return {
    rules: { criteria: c.rules.criteria, weights: c.rules.weights, CR: c.rules.CR },
    stats: result.stats,
    shifts: act.shifts.map((sh) => ({
      id: sh.id,
      name: sh.name,
      timeText: T.fmtRange(sh.start, sh.end),
      capacity: sh.capacity,
      admit: alloc.admitCapacity(sh, act.overbookRate),
      members: result.assignments.filter((a) => a.shiftId === sh.id).sort((a, b) => b.score - a.score).map((a) => Object.assign(name(a.uid), { score: round2(a.score), rank: a.rank, parts: a.parts, lot: a.lot }))
    })),
    waitlist: result.waitlist.map((w) => Object.assign(name(w.uid), { score: round2(w.score), shiftId: w.shiftId, lot: w.lot })),
    rejected: result.rejected.map((r) => Object.assign(name(r.uid), { reason: r.reason }))
  };
}

async function promote(db, act, shiftId, now) {
  const wl = (act.allocation && act.allocation.waitlist) || [];
  if (!wl.length) return null;
  const sh = findShift(act, shiftId);
  const c = await buildContext(db, act, now);
  const current = await db.list('assignments', { activityId: act._id, status: 'assigned' });
  const taken = new Set(current.map((a) => a.uid));
  const appMap = byKey(c.apps, 'uid');
  const ctx = alloc.makeCtx({ applications: c.apps, users: c.merged, conflicts: c.conflicts, weights: c.rules.weights });
  let best = null;
  const seed = seedOf(act);
  wl.forEach((uid) => {
    if (taken.has(uid) || !appMap[uid]) return;
    const r = alloc.scorePair(ctx, appMap[uid], sh);
    if (!r || !r.feasible) return;
    const key = Math.round(r.total * alloc.SCALE) * 1000 + lot(seed, uid);
    if (!best || key > best.key) best = { uid, r, key };
  });
  if (!best) return null;
  await db.add('assignments', { activityId: act._id, shiftId, uid: best.uid, score: best.r.total, parts: best.r.parts, rank: best.r.rank, lot: lot(seed, best.uid), status: 'assigned', fromWaitlist: true, createdAt: now });
  await db.update('activities', act._id, { allocation: dropWait(act.allocation, best.uid) });
  return best.uid;
}

function dropWait(allocation, uid) {
  return Object.assign({}, allocation, {
    waitlist: (allocation.waitlist || []).filter((u) => u !== uid),
    waitDetail: (allocation.waitDetail || []).filter((w) => w.uid !== uid)
  });
}

function leftText(ms) {
  if (ms <= 0) return '';
  const m = Math.floor(ms / 60e3);
  if (m < 60) return `剩 ${Math.max(1, m)} 分钟`;
  const h = Math.floor(m / 60);
  return h < 24 ? `剩 ${h} 小时` : `剩 ${Math.floor(h / 24)} 天 ${h % 24} 小时`;
}

function fitOf(busy, act) {
  if (!busy || !busy.length) return '';
  const covs = act.shifts.map((sh) => T.coverage(busy, sh.start, sh.end));
  if (covs.some((c) => c >= 1)) return 'ok';
  return covs.every((c) => c < alloc.MIN_COVERAGE) ? 'conflict' : 'partial';
}

function summary(act, now, extra) {
  const capacity = act.shifts.reduce((s, sh) => s + sh.capacity, 0);
  return Object.assign(
    {
      _id: act._id,
      title: act.title,
      category: act.category,
      categoryName: CATEGORY_NAME[act.category] || '其他',
      org: act.org,
      source: act.source,
      location: act.location,
      offCampus: !!act.offCampus,
      status: statusOf(act, now),
      timeText: act.shifts.length === 1 ? T.fmtRange(act.shifts[0].start, act.shifts[0].end) : `${T.fmtDate(firstStart(act))} 起 · ${act.shifts.length} 个班次`,
      deadlineText: T.fmtDate(act.deadline) + ' ' + T.fmtTime(act.deadline),
      capacity
    },
    extra
  );
}

function validateActivity(a) {
  if (!a.title || !a.title.trim()) fail('请填写活动名称');
  if (!CATEGORY_NAME[a.category]) fail('请选择活动类别');
  if (!a.location) fail('请填写地点');
  if (!a.shifts || !a.shifts.length) fail('至少需要一个班次');
  a.shifts.forEach((s, i) => {
    if (!(T.ms(s.start) < T.ms(s.end))) fail(`班次${i + 1}的结束时间需晚于开始时间`);
    if (!(s.capacity > 0)) fail(`班次${i + 1}的名额需大于0`);
  });
  if (!(T.ms(a.deadline) <= firstStart(a))) fail('意向截止时间需早于第一个班次开始');
  if ((a.maxShiftsPerPerson || 1) > 1) {
    a.shifts.forEach((x, i) => a.shifts.slice(i + 1).forEach((y) => {
      if (T.overlaps(x.start, x.end, y.start, y.end)) fail('允许一人多班次时，各班次时间不能重叠');
    }));
  }
}

async function historySamples(db) {
  const [acts, apps, assigns, checks] = await Promise.all([db.list('activities'), db.list('applications'), db.list('assignments'), db.list('checkins')]);
  const appCount = groupBy(apps, 'activityId');
  const asgCount = groupBy(assigns.filter((a) => a.status === 'assigned'), 'activityId');
  const chkCount = groupBy(checks.filter((c) => c.inAt), 'activityId');
  return { acts, apps, assigns, checks, appCount, asgCount, chkCount };
}

function samplesFrom(h, now) {
  const out = [];
  h.acts.forEach((a) => {
    if (a.archived) out.push({ title: a.title, shifts: a.shifts, publishAt: a.publishAt, offCampus: a.offCampus, applicants: a.applicants, assigned: a.assignedTotal, attended: a.attendedTotal });
    else if (statusOf(a, now).key === 'ended') {
      out.push({ title: a.title, shifts: a.shifts, publishAt: a.publishAt, offCampus: a.offCampus, applicants: (h.appCount[a._id] || []).length, assigned: (h.asgCount[a._id] || []).length, attended: (h.chkCount[a._id] || []).length });
    }
  });
  return out;
}

async function trainModel(db, now) {
  const h = await historySamples(db);
  const samples = samplesFrom(h, now);
  const assigned = samples.reduce((s, x) => s + (x.assigned || 0), 0);
  const attended = samples.reduce((s, x) => s + (x.attended || 0), 0);
  return { h, samples, model: samples.length >= 8 ? reg.fit(samples) : null, attendanceRate: assigned ? attended / assigned : 0.85 };
}

const actions = {
  async me(db, ctx) {
    const { stats } = await allStats(db, ctx.now);
    return { user: ctx.me, stats: stats[ctx.uid] || { hours: 0, assignedCount: 0, attendedCount: 0, reliability: 0.8 }, isAdmin: isAdmin(ctx.me, ctx) };
  },

  async updateProfile(db, ctx, d) {
    const patch = {};
    ['name', 'college', 'studentNo'].forEach((k) => {
      if (typeof d[k] === 'string') patch[k] = d[k].trim().slice(0, 30);
    });
    if (Array.isArray(d.busy)) patch.busy = d.busy.filter((x) => /^[0-6]-[0-6]$/.test(x));
    if (Array.isArray(d.subs)) patch.subs = d.subs.filter((x) => CATEGORY_NAME[x]);
    await db.update('users', ctx.uid, patch);
    return Object.assign({}, ctx.me, patch);
  },

  async listActivities(db, ctx, d) {
    const [acts, apps] = await Promise.all([db.list('activities'), db.list('applications')]);
    const counts = groupBy(apps, 'activityId');
    const mine = new Set(apps.filter((a) => a.uid === ctx.uid).map((a) => a.activityId));
    const kw = (d.keyword || '').trim();
    const subs = ctx.me.subs || [];
    return acts
      .filter((a) => !a.archived)
      .filter((a) => !d.category || d.category === 'all' || a.category === d.category)
      .filter((a) => !d.subsOnly || subs.indexOf(a.category) >= 0)
      .filter((a) => !kw || [a.title, a.org, a.location, a.source].join(' ').indexOf(kw) >= 0)
      .map((a) => {
        const left = T.ms(a.deadline) - ctx.now;
        return summary(a, ctx.now, { applicants: (counts[a._id] || []).length, applied: mine.has(a._id), sortKey: firstStart(a), fit: fitOf(ctx.me.busy, a), left: leftText(left), urgent: left > 0 && left < T.DAY });
      })
      .sort((x, y) => STATUS_ORDER[x.status.key] - STATUS_ORDER[y.status.key] || x.sortKey - y.sortKey);
  },

  async getActivity(db, ctx, d) {
    const act = await db.get('activities', d.id);
    if (!act) fail('活动不存在');
    const [apps, assigns, rules] = await Promise.all([db.list('applications', { activityId: act._id }), db.list('assignments', { activityId: act._id, status: 'assigned' }), loadRules(db)]);
    const myApp = apps.find((a) => a.uid === ctx.uid) || null;
    const myAssigns = assigns.filter((a) => a.uid === ctx.uid);
    const busy = ctx.me.busy || [];
    const al = act.allocation || {};
    const wl = al.waitlist || [];
    const waitlistPos = myApp && !myAssigns.length && wl.indexOf(ctx.uid) >= 0 ? wl.indexOf(ctx.uid) + 1 : 0;
    const wd = waitlistPos ? (al.waitDetail || []).find((w) => w.uid === ctx.uid) : null;
    const cutoff = wd && al.cutoffs ? al.cutoffs[wd.shiftId] : undefined;
    const rej = myApp && !myAssigns.length ? (al.rejected || []).find((r) => r.uid === ctx.uid) : null;
    return {
      myWait: wd ? { score: wd.score, parts: wd.parts, lot: wd.lot, shiftName: (findShift(act, wd.shiftId) || {}).name, cutoff: cutoff === undefined ? null : cutoff } : null,
      myReject: rej ? rej.reason : '',
      activity: summary(act, ctx.now, { description: act.description, contact: act.contact, maxShiftsPerPerson: act.maxShiftsPerPerson || 1, applicants: apps.length }),
      shifts: act.shifts.map((sh) => ({
        id: sh.id,
        name: sh.name,
        timeText: T.fmtRange(sh.start, sh.end),
        hours: round2(T.hours(sh.start, sh.end)),
        capacity: sh.capacity,
        wants: apps.filter((a) => a.prefs.indexOf(sh.id) >= 0).length,
        assigned: assigns.filter((a) => a.shiftId === sh.id).length,
        coverage: round2(T.coverage(busy, sh.start, sh.end))
      })),
      myApp,
      myAssigns: myAssigns.map((a) => Object.assign({}, a, { shift: findShift(act, a.shiftId), timeText: T.fmtRange(findShift(act, a.shiftId).start, findShift(act, a.shiftId).end) })),
      waitlistPos,
      rules: { criteria: rules.criteria, weights: rules.weights },
      hasBusy: busy.length > 0
    };
  },

  async submitIntent(db, ctx, d) {
    const act = await db.get('activities', d.activityId);
    if (!act) fail('活动不存在');
    if (statusOf(act, ctx.now).key !== 'open') fail('意向征集已截止');
    const prefs = (d.prefs || []).filter((id, i, arr) => findShift(act, id) && arr.indexOf(id) === i);
    if (!prefs.length) fail('请至少选择一个班次');
    if (prefs.length > MAX_PREFS) fail(`最多填报 ${MAX_PREFS} 个志愿`);
    if (!ctx.me.name) fail('请先在"我的"中填写姓名');
    const id = `${act._id}__${ctx.uid}`;
    const exist = await db.get('applications', id);
    const doc = { activityId: act._id, uid: ctx.uid, prefs, note: (d.note || '').slice(0, 100), updatedAt: ctx.now };
    if (exist) await db.update('applications', id, doc);
    else await db.add('applications', Object.assign({ _id: id, createdAt: ctx.now }, doc));
    return { ok: true };
  },

  async cancelIntent(db, ctx, d) {
    const act = await db.get('activities', d.activityId);
    if (!act) fail('活动不存在');
    const st = statusOf(act, ctx.now).key;
    if (st === 'open' || st === 'pending') {
      await db.remove('applications', `${act._id}__${ctx.uid}`);
      return { promoted: [], late: false };
    }
    if (st !== 'allocated') fail('当前阶段无法退出，请联系负责人');
    const mine = await db.list('assignments', { activityId: act._id, uid: ctx.uid, status: 'assigned' });
    if (!mine.length) {
      await db.update('activities', act._id, { allocation: dropWait(act.allocation || {}, ctx.uid) });
      return { promoted: [], late: false };
    }
    const promoted = [];
    let anyLate = false;
    for (const a of mine) {
      const late = ctx.now > T.ms(findShift(act, a.shiftId).start) - LATE_CANCEL_MS;
      anyLate = anyLate || late;
      await db.update('assignments', a._id, { status: 'cancelled', cancelledAt: ctx.now, late });
      const fresh = await db.get('activities', act._id);
      const p = await promote(db, fresh, a.shiftId, ctx.now);
      if (p) promoted.push(p);
    }
    return { promoted, late: anyLate };
  },

  async myRecords(db, ctx) {
    const [apps, assigns, checks, acts] = await Promise.all([db.list('applications', { uid: ctx.uid }), db.list('assignments', { uid: ctx.uid }), db.list('checkins', { uid: ctx.uid }), db.list('activities')]);
    const actMap = byKey(acts, '_id');
    const chkMap = byKey(checks, 'assignmentId');
    const asgByAct = groupBy(assigns, 'activityId');
    const items = apps
      .filter((a) => actMap[a.activityId])
      .map((app) => {
        const act = actMap[app.activityId];
        const wl = (act.allocation && act.allocation.waitlist) || [];
        const list = (asgByAct[act._id] || []).map((a) => {
          const sh = findShift(act, a.shiftId);
          const c = chkMap[a._id];
          const now = ctx.now;
          const inWindow = now >= T.ms(sh.start) - CHECKIN_WINDOW_MIN * 60e3 && now <= T.ms(sh.end) + CHECKIN_WINDOW_MIN * 60e3;
          return {
            _id: a._id,
            status: a.status,
            late: !!a.late,
            fromWaitlist: !!a.fromWaitlist,
            shiftName: sh.name,
            timeText: T.fmtRange(sh.start, sh.end),
            score: round2(a.score),
            checkin: c ? { inAt: c.inAt ? T.fmtTime(c.inAt) : '', outAt: c.outAt ? T.fmtTime(c.outAt) : '', hours: c.hours || 0, manual: !!c.manual } : null,
            canCheckin: a.status === 'assigned' && inWindow && !(c && c.inAt),
            canCheckout: a.status === 'assigned' && !!(c && c.inAt && !c.outAt)
          };
        });
        return Object.assign(summary(act, ctx.now), {
          prefs: app.prefs.map((id) => (findShift(act, id) || {}).name),
          assignments: list,
          waitlistPos: !list.some((x) => x.status === 'assigned') && wl.indexOf(ctx.uid) >= 0 ? wl.indexOf(ctx.uid) + 1 : 0,
          sortKey: firstStart(act)
        });
      })
      .sort((a, b) => STATUS_ORDER[a.status.key] - STATUS_ORDER[b.status.key] || b.sortKey - a.sortKey);
    const ledger = checks
      .filter((c) => c.outAt && actMap[c.activityId])
      .map((c) => {
        const act = actMap[c.activityId];
        const sh = findShift(act, c.shiftId);
        return { id: c._id, title: act.title, org: act.org, date: T.toStr(T.ms(sh.start)).slice(0, 10), timeText: T.fmtRange(sh.start, sh.end), inAt: T.fmtTime(c.inAt), outAt: T.fmtTime(c.outAt), hours: c.hours, manual: !!c.manual, photos: [c.inPhoto, c.outPhoto].filter(Boolean) };
      })
      .sort((a, b) => (a.date < b.date ? 1 : -1));
    return { items, ledger, totalHours: round2(ledger.reduce((s, x) => s + x.hours, 0)), baseHours: ctx.me.baseHours || 0 };
  },

  async getAssignment(db, ctx, d) {
    const a = await db.get('assignments', d.id);
    if (!a || a.uid !== ctx.uid) fail('记录不存在');
    const act = await db.get('activities', a.activityId);
    const sh = findShift(act, a.shiftId);
    const c = await db.get('checkins', a._id);
    return { assignment: a, title: act.title, location: act.location, shiftName: sh.name, timeText: T.fmtRange(sh.start, sh.end), checkin: c };
  },

  async checkin(db, ctx, d) {
    const a = await db.get('assignments', d.assignmentId);
    if (!a || a.uid !== ctx.uid || a.status !== 'assigned') fail('未找到你的有效分配');
    const act = await db.get('activities', a.activityId);
    const sh = findShift(act, a.shiftId);
    const w = CHECKIN_WINDOW_MIN * 60e3;
    if (ctx.now < T.ms(sh.start) - w) fail(`班次开始前 ${CHECKIN_WINDOW_MIN} 分钟才能签到`);
    if (ctx.now > T.ms(sh.end) + w) fail('已超过签到时间');
    const secret = (act.codes || {})[sh.id];
    if (!secret) fail('负责人尚未生成签到码');
    const input = String(d.code || '').trim();
    // 签到码每分钟更换，允许使用上一分钟的码（留出输入时间）
    if (input !== codeAt(secret, ctx.now) && input !== codeAt(secret, ctx.now - CODE_WINDOW_MS)) fail('签到码不正确或已过期，请看负责人屏幕上的最新码');
    const exist = await db.get('checkins', a._id);
    if (exist && exist.inAt) fail('已经签到过了');
    await db.add('checkins', { _id: a._id, assignmentId: a._id, uid: ctx.uid, activityId: act._id, shiftId: sh.id, inAt: ctx.now, inPhoto: d.photo || '', hours: 0 });
    return { inAt: T.fmtTime(ctx.now) };
  },

  async checkout(db, ctx, d) {
    const c = await db.get('checkins', d.assignmentId);
    if (!c || c.uid !== ctx.uid || !c.inAt) fail('请先签到');
    if (c.outAt) fail('已经签退过了');
    const act = await db.get('activities', c.activityId);
    const sh = findShift(act, c.shiftId);
    const hours = round2(Math.max(0, Math.min(ctx.now, T.ms(sh.end)) - Math.max(c.inAt, T.ms(sh.start))) / T.HOUR);
    await db.update('checkins', c._id, { outAt: ctx.now, outPhoto: d.photo || '', hours });
    return { outAt: T.fmtTime(ctx.now), hours };
  },

  async rules(db) {
    const r = await loadRules(db);
    return r;
  },

  // ---------- 管理端 ----------
  async adminActivities(db, ctx) {
    const h = await historySamples(db);
    return h.acts
      .filter((a) => !a.archived)
      .map((a) => summary(a, ctx.now, { applicants: (h.appCount[a._id] || []).length, assigned: (h.asgCount[a._id] || []).length, checked: (h.chkCount[a._id] || []).length, sortKey: firstStart(a) }))
      .sort((x, y) => STATUS_ORDER[x.status.key] - STATUS_ORDER[y.status.key] || x.sortKey - y.sortKey);
  },

  async publishActivity(db, ctx, d) {
    const a = d.activity || {};
    const doc = {
      title: (a.title || '').trim(),
      category: a.category,
      org: (a.org || '').trim(),
      source: (a.source || '').trim(),
      location: (a.location || '').trim(),
      offCampus: !!a.offCampus,
      description: (a.description || '').trim(),
      contact: (a.contact || '').trim(),
      deadline: a.deadline,
      maxShiftsPerPerson: Math.max(1, Math.min(4, +a.maxShiftsPerPerson || 1)),
      overbookRate: Math.max(0, Math.min(1, +a.overbookRate || 0)),
      toolName: (a.toolName || '').trim(),
      toolPerPerson: Math.max(0, +a.toolPerPerson || 0),
      shifts: (a.shifts || []).map((s, i) => ({ id: s.id || 'sh' + (i + 1), name: s.name || `班次${i + 1}`, start: s.start, end: s.end, capacity: Math.floor(+s.capacity) }))
    };
    validateActivity(doc);
    if (a._id) {
      const old = await db.get('activities', a._id);
      if (!old) fail('活动不存在');
      if (old.allocated) fail('已分配的活动不能修改班次');
      await db.update('activities', a._id, doc);
      return { id: a._id };
    }
    const id = await db.add('activities', Object.assign(doc, { publishAt: T.toStr(ctx.now), allocated: false, codes: {}, createdBy: ctx.uid }));
    return { id };
  },

  async deleteActivity(db, ctx, d) {
    const act = await db.get('activities', d.id);
    if (!act) fail('活动不存在');
    if (act.allocated) fail('已分配的活动不能删除');
    const apps = await db.list('applications', { activityId: act._id });
    for (const a of apps) await db.remove('applications', a._id);
    await db.remove('activities', act._id);
    return { ok: true };
  },

  async closeIntent(db, ctx, d) {
    const act = await db.get('activities', d.id);
    if (!act) fail('活动不存在');
    if (statusOf(act, ctx.now).key !== 'open') fail('意向征集已经截止');
    await db.update('activities', act._id, { deadline: T.toStr(ctx.now - 60e3) });
    return { ok: true };
  },

  async previewAllocation(db, ctx, d) {
    const act = await db.get('activities', d.id);
    if (!act) fail('活动不存在');
    const c = await buildContext(db, act, ctx.now);
    return decorateAllocation(act, computeAllocation(act, c), c);
  },

  async commitAllocation(db, ctx, d) {
    const act = await db.get('activities', d.id);
    if (!act) fail('活动不存在');
    const st = statusOf(act, ctx.now).key;
    if (st === 'open') fail('意向征集尚未截止');
    if (st === 'ongoing' || st === 'ended') fail('活动已开始，不能重新分配');
    const c = await buildContext(db, act, ctx.now);
    const result = computeAllocation(act, c);
    const old = await db.list('assignments', { activityId: act._id });
    for (const a of old) await db.remove('assignments', a._id);
    for (const a of result.assignments) {
      await db.add('assignments', { activityId: act._id, shiftId: a.shiftId, uid: a.uid, score: a.score, parts: a.parts, rank: a.rank, lot: a.lot, status: 'assigned', createdAt: ctx.now });
    }
    await db.update('activities', act._id, {
      allocated: true,
      allocation: {
        computedAt: ctx.now,
        seed: `${act._id}|${act.deadline}`,
        weights: c.rules.weights,
        CR: c.rules.CR,
        stats: result.stats,
        cutoffs: result.cutoffs,
        waitlist: result.waitlist.map((w) => w.uid),
        waitDetail: result.waitlist,
        rejected: result.rejected
      }
    });
    return result.stats;
  },

  async allocationDetail(db, ctx, d) {
    const act = await db.get('activities', d.id);
    if (!act) fail('活动不存在');
    const [{ stats, users }, assigns, checks] = await Promise.all([allStats(db, ctx.now), db.list('assignments', { activityId: act._id, status: 'assigned' }), db.list('checkins', { activityId: act._id })]);
    const chk = byKey(checks, 'assignmentId');
    const name = (uid) => userView(users, stats, uid);
    const merged = {};
    assigns.forEach((a) => (merged[a.uid] = stats[a.uid]));
    const ho = alloc.handover(act, assigns, merged);
    const shiftName = (id) => findShift(act, id).name;
    return {
      activity: summary(act, ctx.now, { toolName: act.toolName, toolPerPerson: act.toolPerPerson }),
      allocation: act.allocation || null,
      codeTtl: CODE_WINDOW_MS - (ctx.now % CODE_WINDOW_MS),
      shifts: act.shifts.map((sh) => {
        const members = assigns.filter((a) => a.shiftId === sh.id).map((a) => {
          const c = chk[a._id];
          return Object.assign(name(a.uid), { aid: a._id, score: round2(a.score), rank: a.rank, fromWaitlist: !!a.fromWaitlist, done: !!(c && c.outAt), checkin: c ? (c.outAt ? `${c.manual ? '补签' : '已签退'} ${c.hours}h` : '已签到，未签退') : '未签到' });
        });
        const secret = (act.codes || {})[sh.id];
        return { id: sh.id, name: sh.name, timeText: T.fmtRange(sh.start, sh.end), hours: round2(T.hours(sh.start, sh.end)), started: ctx.now >= T.ms(sh.start), capacity: sh.capacity, code: secret ? codeAt(secret, ctx.now) : '', members, tools: Math.ceil(members.length * (act.toolPerPerson || 0)) };
      }),
      waitlist: ((act.allocation && act.allocation.waitlist) || []).map(name),
      handover: ho.map((h) => ({ from: shiftName(h.fromShift), to: shiftName(h.toShift), fromName: h.fromUid ? name(h.fromUid).name : '待定', toName: h.toUid ? name(h.toUid).name : '待定', at: T.fmtTime(h.at) }))
    };
  },

  async genCode(db, ctx, d) {
    const act = await db.get('activities', d.id);
    if (!act || !findShift(act, d.shiftId)) fail('班次不存在');
    const secret = Math.random().toString(36).slice(2) + ctx.now.toString(36);
    await db.update('activities', act._id, { codes: Object.assign({}, act.codes, { [d.shiftId]: secret }) });
    return { code: codeAt(secret, ctx.now) };
  },

  // 负责人补签 / 确认时长：用于忘记签退、手机没电等情况，记录标记为人工确认
  async adminSetHours(db, ctx, d) {
    const a = await db.get('assignments', d.assignmentId);
    if (!a || a.status !== 'assigned') fail('未找到有效分配');
    const act = await db.get('activities', a.activityId);
    const sh = findShift(act, a.shiftId);
    if (ctx.now < T.ms(sh.start)) fail('班次尚未开始');
    const full = round2(T.hours(sh.start, sh.end));
    const given = d.hours === undefined || d.hours === '' || isNaN(+d.hours) ? full : +d.hours;
    const hours = round2(Math.max(0, Math.min(full, given)));
    const exist = await db.get('checkins', a._id);
    const patch = { inAt: (exist && exist.inAt) || T.ms(sh.start), outAt: (exist && exist.outAt) || Math.min(ctx.now, T.ms(sh.end)), hours, manual: true, manualBy: ctx.uid };
    if (exist) await db.update('checkins', a._id, patch);
    else await db.add('checkins', Object.assign({ _id: a._id, assignmentId: a._id, uid: a.uid, activityId: act._id, shiftId: sh.id, inPhoto: '', outPhoto: '' }, patch));
    return { hours };
  },

  async saveRules(db, ctx, d) {
    const r = ahp.evaluate(d.upper);
    if (!r.consistent) fail(`一致性比率 CR=${r.CR.toFixed(3)} ≥ 0.1，请调整判断矩阵`);
    const exist = await db.get('settings', 'ahp');
    if (exist) await db.update('settings', 'ahp', { upper: r.upper, updatedAt: ctx.now });
    else await db.add('settings', { _id: 'ahp', upper: r.upper, updatedAt: ctx.now });
    return r;
  },

  async dashboard(db, ctx) {
    const { h, samples, model, attendanceRate } = await trainModel(db, ctx.now);
    const live = h.acts.filter((a) => !a.archived);
    const assigned = h.assigns.filter((a) => a.status === 'assigned');
    const actMap = byKey(h.acts, '_id');
    const due = assigned.filter((a) => {
      const act = actMap[a.activityId];
      const sh = act && findShift(act, a.shiftId);
      return sh && T.ms(sh.start) <= ctx.now;
    });
    const dueChecked = due.filter((a) => h.checks.some((c) => c.assignmentId === a._id && c.inAt));
    const cat = {};
    h.acts.forEach((a) => (cat[a.category] = (cat[a.category] || 0) + 1));
    const maxCat = Math.max(1, ...Object.values(cat));
    return {
      totals: {
        activities: live.length,
        intents: h.apps.length,
        assigned: assigned.length,
        firstChoiceRate: assigned.length ? assigned.filter((a) => a.rank === 0).length / assigned.length : 0,
        checkinRate: due.length ? dueChecked.length / due.length : 0,
        hours: round2(h.checks.reduce((s, c) => s + (c.hours || 0), 0)),
        users: (await db.list('users')).length
      },
      categories: Object.keys(cat).map((k) => ({ key: k, name: CATEGORY_NAME[k] || k, count: cat[k], pct: Math.round((cat[k] / maxCat) * 100) })).sort((a, b) => b.count - a.count),
      model: model && {
        n: model.n,
        r2: model.r2,
        rmse: model.rmse,
        coef: model.features.map((f, i) => ({ name: f.name, value: model.beta[i] })),
        fitted: model.fitted.slice(-10)
      },
      sampleCount: samples.length,
      attendanceRate
    };
  },

  async predict(db, ctx, d) {
    const a = d.activity || {};
    if (!a.shifts || !a.shifts.length) fail('请先添加班次');
    const { model, attendanceRate } = await trainModel(db, ctx.now);
    if (!model) fail('历史样本不足 8 条，暂无法预测');
    const draft = Object.assign({ publishAt: T.toStr(ctx.now) }, a);
    const predicted = reg.predict(model, draft);
    const need = a.shifts.reduce((s, sh) => s + (+sh.capacity || 0), 0);
    return Object.assign({ predicted, need, attendanceRate, r2: model.r2 }, reg.recommend({ need, predicted, attendanceRate, toolPerPerson: +a.toolPerPerson || 0 }));
  },

  async initDemo(db, ctx) {
    const exist = await db.list('activities');
    if (exist.length) fail('数据库已有活动，不再导入示例数据');
    const s = buildSeed(ctx.now);
    for (const name of Object.keys(s)) for (const doc of s[name]) await db.add(name, doc);
    return { ok: true };
  }
};

const ADMIN_ACTIONS = new Set(['adminActivities', 'publishActivity', 'deleteActivity', 'closeIntent', 'previewAllocation', 'commitAllocation', 'allocationDetail', 'genCode', 'adminSetHours', 'saveRules', 'dashboard', 'predict', 'initDemo']);

async function dispatch(db, ctx, action, data) {
  const fn = actions[action];
  if (!fn) fail('未知操作：' + action);
  if (!ctx.uid) fail('未识别用户身份');
  const me = await ensureUser(db, ctx);
  if (ADMIN_ACTIONS.has(action) && !isAdmin(me, ctx)) fail('需要管理员权限');
  return fn(db, Object.assign({}, ctx, { me }), data || {});
}

module.exports = { dispatch, actions, statusOf, ADMIN_ACTIONS, LATE_CANCEL_MS };
