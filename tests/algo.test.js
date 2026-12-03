const test = require('node:test');
const assert = require('node:assert');
const T = require('../shared/time');
const ahp = require('../shared/ahp');
const alloc = require('../shared/allocate');
const reg = require('../shared/regression');

test('时间按北京时间解析，与运行环境时区无关', () => {
  assert.strictEqual(T.ms('2026-11-23T08:00'), Date.UTC(2026, 10, 23, 0, 0));
  assert.strictEqual(T.toStr(T.ms('2026-11-23T08:00')), '2026-11-23T08:00');
  assert.strictEqual(T.parts(T.ms('2026-11-23T08:00')).w, 0);
});

test('课表覆盖率：周一 10-12 有课，9-11 班次只有一半空闲', () => {
  assert.strictEqual(T.coverage(['0-1'], '2026-11-23T09:00', '2026-11-23T11:00'), 0.5);
  assert.strictEqual(T.coverage(['0-1'], '2026-11-24T09:00', '2026-11-24T11:00'), 1);
  assert.strictEqual(T.coverage([], '2026-11-23T06:30', '2026-11-23T08:00'), 1);
});

test('AHP：全 1 矩阵权重相等且完全一致；默认矩阵通过一致性检验', () => {
  const r = ahp.weights(ahp.fromUpper(4, [1, 1, 1, 1, 1, 1]));
  r.weights.forEach((w) => assert.ok(Math.abs(w - 0.25) < 1e-9));
  assert.ok(r.CR < 1e-9);
  const d = ahp.evaluate();
  assert.ok(d.consistent);
  assert.ok(Math.abs(d.weights.reduce((s, x) => s + x, 0) - 1) < 1e-9);
  assert.ok(!ahp.evaluate([9, 1 / 9, 9, 9, 1 / 9, 9]).consistent);
});

function rng(seed) {
  let a = seed;
  return () => ((a = (a * 1103515245 + 12345) % 2147483648) / 2147483648);
}

function brute(apps, shifts, ctx) {
  let best = { n: -1, s: -1 };
  const cap = shifts.map((s) => s.capacity);
  const rec = (i, n, s) => {
    if (i === apps.length) {
      if (n > best.n || (n === best.n && s > best.s + 1e-9)) best = { n, s };
      return;
    }
    rec(i + 1, n, s);
    shifts.forEach((sh, k) => {
      const r = alloc.scorePair(ctx, apps[i], sh);
      if (!r || !r.feasible || !cap[k]) return;
      cap[k]--;
      rec(i + 1, n + 1, s + Math.round(r.total * 1000));
      cap[k]++;
    });
  };
  rec(0, 0, 0);
  return best;
}

test('分配结果与暴力枚举最优解一致（名额优先，其次总分最大）', () => {
  const rand = rng(7);
  const weights = ahp.evaluate().weights;
  for (let round = 0; round < 40; round++) {
    const shifts = [0, 1, 2].map((k) => ({ id: 'sh' + k, start: `2026-11-2${3 + k}T14:00`, end: `2026-11-2${3 + k}T16:00`, capacity: 1 + Math.floor(rand() * 2) }));
    const users = {};
    const apps = [];
    for (let i = 0; i < 6; i++) {
      const uid = 'u' + i;
      users[uid] = { busy: rand() < 0.3 ? ['0-3'] : [], hours: Math.floor(rand() * 20), assignedCount: Math.floor(rand() * 5), attendedCount: 0 };
      apps.push({ uid, prefs: shifts.map((s) => s.id).filter(() => rand() < 0.6) });
    }
    const res = alloc.allocate({ activity: { shifts }, applications: apps, users, weights });
    const ctx = alloc.makeCtx({ applications: apps, users, weights });
    const best = brute(apps, shifts, ctx);
    const got = res.assignments.reduce((s, a) => s + Math.round(a.score * 1000), 0);
    assert.strictEqual(res.assignments.length, best.n);
    assert.strictEqual(got, best.s);
    shifts.forEach((sh) => assert.ok(res.assignments.filter((a) => a.shiftId === sh.id).length <= sh.capacity));
    assert.strictEqual(new Set(res.assignments.map((a) => a.uid)).size, res.assignments.length);
  }
});

test('同等条件下时长少的同学优先', () => {
  const shifts = [{ id: 'a', start: '2026-11-28T09:00', end: '2026-11-28T11:00', capacity: 1 }];
  const users = { x: { hours: 30 }, y: { hours: 2 } };
  const res = alloc.allocate({ activity: { shifts }, applications: [{ uid: 'x', prefs: ['a'] }, { uid: 'y', prefs: ['a'] }], users, weights: ahp.evaluate().weights });
  assert.strictEqual(res.assignments[0].uid, 'y');
  assert.strictEqual(res.waitlist[0].uid, 'x');
});

test('允许多班次时优先让更多人参与', () => {
  const shifts = [
    { id: 'a', start: '2026-11-28T06:00', end: '2026-11-28T08:00', capacity: 1 },
    { id: 'b', start: '2026-11-28T08:00', end: '2026-11-28T10:00', capacity: 1 }
  ];
  const users = { x: { hours: 0 }, y: { hours: 20 } };
  const res = alloc.allocate({ activity: { shifts, maxShiftsPerPerson: 2 }, applications: [{ uid: 'x', prefs: ['a', 'b'] }, { uid: 'y', prefs: ['b'] }], users, weights: ahp.evaluate().weights });
  assert.deepStrictEqual(res.assignments.map((a) => a.uid).sort(), ['x', 'y']);
});

test('回归能还原已知系数', () => {
  const samples = [];
  for (let i = 0; i < 30; i++) {
    const day = 1 + (i % 28);
    const h = [6, 9, 14, 18][i % 4];
    const dur = 1 + (i % 3);
    const lead = 1 + ((i * 7) % 9);
    const start = T.ms(`2026-03-${T.pad(day)}T${T.pad(h)}:00`);
    const a = { shifts: [{ start: T.toStr(start), end: T.toStr(start + dur * T.HOUR) }], publishAt: T.toStr(start - lead * T.DAY), offCampus: i % 5 === 0 };
    const x = reg.featurize(a);
    a.applicants = [3, 5, 2, 1, -4, -6].reduce((s, b, k) => s + b * x[k], 0);
    samples.push(a);
  }
  const m = reg.fit(samples, 1e-9);
  [3, 5, 2, 1, -4, -6].forEach((b, k) => assert.ok(Math.abs(m.beta[k] - b) < 1e-6));
  assert.ok(m.r2 > 0.999999);
  const rec = reg.recommend({ need: 17, predicted: 40, attendanceRate: 0.85, toolPerPerson: 1 });
  assert.strictEqual(rec.admit, 20);
  assert.strictEqual(rec.tools, 19);
});

test('同分时按公开种子抽签，结果与提交顺序无关', () => {
  const shifts = [{ id: 'a', start: '2026-11-28T09:00', end: '2026-11-28T11:00', capacity: 3 }];
  const weights = ahp.evaluate().weights;
  const apps = [];
  for (let i = 0; i < 10; i++) apps.push({ uid: 'u' + i, prefs: ['a'] });
  const run = (list, seed) => alloc.allocate({ activity: { shifts }, applications: list, users: {}, weights, seed });
  const pick = (r) => r.assignments.map((a) => a.uid).sort().join();
  const r1 = run(apps, 'act1');
  const r2 = run(apps.slice().reverse(), 'act1');
  assert.strictEqual(pick(r1), pick(r2));
  assert.deepStrictEqual(r1.waitlist.map((w) => w.uid), r2.waitlist.map((w) => w.uid));
  const minIn = Math.min(...r1.assignments.map((a) => a.lot));
  r1.waitlist.forEach((w) => assert.ok(w.lot <= minIn));
  const seeds = new Set(['s1', 's2', 's3', 's4', 's5', 's6'].map((s) => pick(run(apps, s))));
  assert.ok(seeds.size > 1);
});
