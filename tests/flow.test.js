const test = require('node:test');
const assert = require('node:assert');
const { createMemDb } = require('../shared/memdb');
const { buildSeed } = require('../shared/seed');
const H = require('../shared/handlers');
const T = require('../shared/time');
const { codeAt } = require('../shared/hash');

async function setup(now) {
  const db = createMemDb();
  const s = buildSeed(now);
  for (const k of Object.keys(s)) for (const d of s[k]) await db.add(k, d);
  return db;
}

test('完整流程：意向报名 → 截止 → 分配 → 退出递补 → 签到签退 → 台账', async () => {
  let now = Date.now();
  const db = await setup(now);
  const call = (uid, action, data) => H.dispatch(db, { uid, now }, action, data);

  await assert.rejects(call('u_me', 'previewAllocation', { id: 'a_tree' }), /管理员/);
  await call('u_me', 'submitIntent', { activityId: 'a_tree', prefs: ['sh2', 'sh1'] });
  const detail = await call('u_me', 'getActivity', { id: 'a_tree' });
  assert.deepStrictEqual(detail.myApp.prefs, ['sh2', 'sh1']);

  await call('u_admin', 'closeIntent', { id: 'a_tree' });
  await assert.rejects(call('u_me', 'submitIntent', { activityId: 'a_tree', prefs: ['sh1'] }), /截止/);
  const stats = await call('u_admin', 'commitAllocation', { id: 'a_tree' });
  assert.strictEqual(stats.applicants, 8);
  const tree = await call('u_admin', 'allocationDetail', { id: 'a_tree' });
  const treePreview = await call('u_admin', 'previewAllocation', { id: 'a_tree' });
  assert.strictEqual(stats.assigned + tree.waitlist.length + treePreview.rejected.length, 8);
  assert.ok(treePreview.rejected.every((r) => /冲突/.test(r.reason)));

  const snow = await call('u_admin', 'commitAllocation', { id: 'a_snow' });
  assert.ok(snow.assigned <= 22 && snow.assigned > 0);
  const det = await call('u_admin', 'allocationDetail', { id: 'a_snow' });
  assert.ok(det.handover.length >= 1);
  const wlBefore = det.waitlist.length;
  const victim = det.shifts[0].members[0];
  const before = (await call(victim.uid, 'me')).stats.assignedCount;
  const res = await call(victim.uid, 'cancelIntent', { activityId: 'a_snow' });
  // 班次在明天，属于开始前 24 小时内退出，计一次爽约
  assert.strictEqual(res.late, true);
  assert.strictEqual((await call(victim.uid, 'me')).stats.assignedCount, before + 1);
  const after = await call('u_admin', 'allocationDetail', { id: 'a_snow' });
  if (wlBefore) {
    assert.strictEqual(after.waitlist.length, wlBefore - res.promoted.length);
    assert.ok(res.promoted.length >= 0);
  }

  const rec = await call('u_me', 'myRecords');
  const canteen = rec.items.find((x) => x._id === 'a_canteen');
  const asg = canteen.assignments[0];
  assert.ok(asg.canCheckin);
  const code = codeAt('demo-canteen-secret', now);
  await assert.rejects(call('u_me', 'checkin', { assignmentId: asg._id, code: code === '000000' ? '111111' : '000000' }), /签到码/);
  await assert.rejects(call('u_me', 'checkin', { assignmentId: asg._id, code: codeAt('demo-canteen-secret', now - 5 * 60e3) === code ? 'x' : codeAt('demo-canteen-secret', now - 5 * 60e3) }), /签到码/);
  await call('u_me', 'checkin', { assignmentId: asg._id, code, photo: 'p1' });
  now += 60 * 60e3;
  const out = await call('u_me', 'checkout', { assignmentId: asg._id, photo: 'p2' });
  assert.ok(out.hours > 0 && out.hours <= 2);
  const rec2 = await call('u_me', 'myRecords');
  assert.strictEqual(rec2.ledger.length, 3);
  assert.strictEqual(rec2.totalHours, Math.round((5 + out.hours) * 100) / 100);
});

test('数据看板与预测可用', async () => {
  const now = Date.now();
  const db = await setup(now);
  const d = await H.dispatch(db, { uid: 'u_admin', now }, 'dashboard', {});
  assert.ok(d.model && d.model.n >= 24);
  assert.ok(d.model.r2 > 0.5);
  const start = T.toStr(T.dayStart(now) + 5 * T.DAY + 9 * T.HOUR);
  const end = T.toStr(T.ms(start) + 2 * T.HOUR);
  const p = await H.dispatch(db, { uid: 'u_admin', now }, 'predict', { activity: { shifts: [{ start, end, capacity: 10 }], toolPerPerson: 1 } });
  assert.ok(p.predicted > 0 && p.admit >= 10);
});

test('AHP 规则保存会拒绝不一致的判断矩阵', async () => {
  const now = Date.now();
  const db = await setup(now);
  await assert.rejects(H.dispatch(db, { uid: 'u_admin', now }, 'saveRules', { upper: [9, 1 / 9, 9, 9, 1 / 9, 9] }), /CR/);
  const ok = await H.dispatch(db, { uid: 'u_admin', now }, 'saveRules', { upper: [1, 1, 1, 1, 1, 1] });
  assert.ok(ok.consistent);
});

test('状态与补签：截止后可撤回、过期未分配、提前退出不罚、负责人补签', async () => {
  let now = Date.now();
  const db = await setup(now);
  const call = (uid, action, data) => H.dispatch(db, { uid, now }, action, data);

  // 截止后、结果发布前仍可撤回意向
  await call('u_me', 'submitIntent', { activityId: 'a_tree', prefs: ['sh1'] });
  await call('u_admin', 'closeIntent', { id: 'a_tree' });
  assert.strictEqual((await call('u_me', 'getActivity', { id: 'a_tree' })).activity.status.key, 'pending');
  await call('u_me', 'cancelIntent', { activityId: 'a_tree' });
  assert.strictEqual((await call('u_me', 'getActivity', { id: 'a_tree' })).myApp, null);

  // 提前 24 小时以上退出不计爽约（涂白在 4 天后）
  await call('u_admin', 'commitAllocation', { id: 'a_tree' });
  const tree = await call('u_admin', 'allocationDetail', { id: 'a_tree' });
  const early = tree.shifts.find((s) => s.members.length).members[0];
  const before = (await call(early.uid, 'me')).stats.assignedCount;
  const r = await call(early.uid, 'cancelIntent', { activityId: 'a_tree' });
  assert.strictEqual(r.late, false);
  assert.strictEqual((await call(early.uid, 'me')).stats.assignedCount, before);

  // 负责人补签：食堂班次进行中，给未签到的同学按 1.5 小时确认
  const can = await call('u_admin', 'allocationDetail', { id: 'a_canteen' });
  assert.match(can.shifts[0].code, /^\d{6}$/);
  assert.ok(can.codeTtl > 0 && can.codeTtl <= 60e3);
  const m = can.shifts[0].members.find((x) => x.uid !== 'u_me');
  assert.strictEqual((await call('u_admin', 'adminSetHours', { assignmentId: m.aid, hours: 99 })).hours, 2);
  assert.strictEqual((await call('u_admin', 'adminSetHours', { assignmentId: m.aid, hours: 1.5 })).hours, 1.5);
  await assert.rejects(call('u_me', 'adminSetHours', { assignmentId: m.aid }), /管理员/);
  const can2 = await call('u_admin', 'allocationDetail', { id: 'a_canteen' });
  assert.ok(/补签 1.5h/.test(can2.shifts[0].members.find((x) => x.uid === m.uid).checkin));

  // 过了开始时间仍未分配：显示为已过期，不能再分配
  now += 3 * T.DAY;
  const lib = await call('u_me', 'getActivity', { id: 'a_lib' });
  assert.strictEqual(lib.activity.status.key, 'ended');
  assert.ok(/过期/.test(lib.activity.status.text));
  await assert.rejects(call('u_admin', 'commitAllocation', { id: 'a_lib' }), /已开始/);
});

test('候补同学能看到自己的得分与入选分数线；列表带课表匹配与倒计时', async () => {
  const now = Date.now();
  const db = await setup(now);
  const call = (uid, action, data) => H.dispatch(db, { uid, now }, action, data);
  await call('u_admin', 'commitAllocation', { id: 'a_snow' });
  const det = await call('u_admin', 'allocationDetail', { id: 'a_snow' });
  assert.ok(det.waitlist.length > 0);
  const w = await call(det.waitlist[0].uid, 'getActivity', { id: 'a_snow' });
  assert.strictEqual(w.waitlistPos, 1);
  assert.ok(w.myWait && w.myWait.parts.time !== undefined && w.myWait.cutoff !== null);
  assert.ok(Math.round(w.myWait.score * 1000) <= Math.round(w.myWait.cutoff * 1000));
  const inMember = det.shifts[0].members[0];
  const a = await call(inMember.uid, 'getActivity', { id: 'a_snow' });
  assert.ok(a.myAssigns[0].parts.fair !== undefined);
  const list = await call('u_me', 'listActivities', {});
  const open = list.filter((x) => x.status.key === 'open');
  assert.ok(open.every((x) => /^剩 /.test(x.left) && ['ok', 'partial', 'conflict'].includes(x.fit)));
});
