// 自动生成，请勿直接修改；源文件位于项目根目录 shared/，修改后执行 npm run sync
// 意向报名 -> 智能分配。替代"群里拼手速抢名额"：
// 1) AHP 权重把 4 项指标合成为每个 (同学, 班次) 的综合得分；
// 2) 以"名额尽量填满、总得分最大"为目标求解 0-1 整数规划（最小费用流精确求解）；
// 3) 得分完全相同时按公开种子抽签决定，与提交先后无关；
// 4) 未分到的同学按得分进入候补，有人退出时自动递补。
const MCMF = require('./mcmf');
const { CRITERIA } = require('./ahp');
const { coverage, overlaps, ms } = require('./time');
const { lot } = require('./hash');

const PREF_SCORE = [1, 0.7, 0.4];
const MIN_COVERAGE = 0.5;
const SCALE = 1000;

function reliability(u) {
  const assigned = (u && u.assignedCount) || 0;
  const attended = (u && u.attendedCount) || 0;
  return (attended + 0.8 * 2) / (assigned + 2);
}

function admitCapacity(shift, overbookRate) {
  return Math.max(1, Math.round(shift.capacity * (1 + (overbookRate || 0))));
}

function scorePair(ctx, app, shift) {
  const rank = app.prefs.indexOf(shift.id);
  if (rank < 0) return null;
  const u = ctx.users[app.uid] || {};
  const cov = coverage(u.busy, shift.start, shift.end);
  if (cov < MIN_COVERAGE) return { feasible: false, reason: '与课表冲突', rank };
  if ((ctx.conflicts[app.uid] || []).some((c) => overlaps(c.start, c.end, shift.start, shift.end))) {
    return { feasible: false, reason: '与已分配的其他班次冲突', rank };
  }
  const parts = {
    time: cov,
    pref: PREF_SCORE[rank] !== undefined ? PREF_SCORE[rank] : 0.2,
    fair: 1 - Math.min(u.hours || 0, ctx.hoursCap) / ctx.hoursCap,
    reliab: reliability(u)
  };
  const total = CRITERIA.reduce((s, c, i) => s + ctx.weights[i] * parts[c.key], 0);
  return { feasible: true, rank, parts, total };
}

function makeCtx({ applications, users, conflicts, weights }) {
  const hoursCap = Math.max(1, ...applications.map((a) => (users[a.uid] || {}).hours || 0));
  return { users, conflicts: conflicts || {}, weights, hoursCap };
}

function allocate({ activity, applications, users, conflicts, weights, seed }) {
  const shifts = activity.shifts;
  const ctx = makeCtx({ applications, users, conflicts, weights });
  const A = applications.length;
  const K = shifts.length;
  const S = 0;
  const T = A + K + 1;
  const g = new MCMF(T + 1);
  const perPerson = Math.max(1, activity.maxShiftsPerPerson || 1);
  const pairEdges = [];
  const evals = applications.map(() => ({}));
  const lots = applications.map((a) => lot(seed || '', a.uid));
  // 费用 = 得分 × M + 抽签号。M 大于所有抽签号之和，保证抽签只在得分完全相同时起作用
  const M = 1000 * (A * perPerson + 1);

  applications.forEach((app, i) => {
    g.addEdge(S, 1 + i, 1, 0);
    // 第二个及以后的班次带惩罚费用：只有别人填不满名额时才会给同一人多排班，优先让更多同学参与
    if (perPerson > 1) g.addEdge(S, 1 + i, perPerson - 1, SCALE * M);
    shifts.forEach((sh, k) => {
      const r = scorePair(ctx, app, sh);
      if (!r) return;
      evals[i][sh.id] = r;
      if (!r.feasible) return;
      pairEdges.push({ e: g.addEdge(1 + i, 1 + A + k, 1, -(Math.round(r.total * SCALE) * M + lots[i])), i, k });
    });
  });
  shifts.forEach((sh, k) => g.addEdge(1 + A + k, T, admitCapacity(sh, activity.overbookRate), 0));
  g.run(S, T);

  const assignments = [];
  const assignedSet = new Set();
  pairEdges.forEach(({ e, i, k }) => {
    if (!g.flowOn(e)) return;
    const app = applications[i];
    const r = evals[i][shifts[k].id];
    assignedSet.add(app.uid);
    assignments.push({ uid: app.uid, shiftId: shifts[k].id, score: r.total, parts: r.parts, rank: r.rank, lot: lots[i] });
  });

  const waitlist = [];
  const rejected = [];
  applications.forEach((app, i) => {
    if (assignedSet.has(app.uid)) return;
    const list = Object.keys(evals[i]).map((id) => Object.assign({ shiftId: id }, evals[i][id]));
    const feasible = list.filter((r) => r.feasible).sort((a, b) => b.total - a.total);
    if (feasible.length) waitlist.push({ uid: app.uid, shiftId: feasible[0].shiftId, score: feasible[0].total, parts: feasible[0].parts, lot: lots[i] });
    else rejected.push({ uid: app.uid, reason: list.length ? list[0].reason : '未选择有效班次' });
  });
  waitlist.sort((a, b) => Math.round(b.score * SCALE) - Math.round(a.score * SCALE) || b.lot - a.lot);

  const capacity = shifts.reduce((s, sh) => s + sh.capacity, 0);
  const n = assignments.length;
  // 各班次入选分数线：名额已满时为该班次入选者的最低分
  const cutoffs = {};
  shifts.forEach((sh) => {
    const list = assignments.filter((a) => a.shiftId === sh.id);
    if (list.length >= admitCapacity(sh, activity.overbookRate)) cutoffs[sh.id] = Math.min(...list.map((a) => a.score));
  });
  return {
    assignments,
    waitlist,
    rejected,
    cutoffs,
    stats: {
      applicants: A,
      capacity,
      assigned: n,
      fillRate: capacity ? Math.min(1, n / capacity) : 0,
      firstChoiceRate: n ? assignments.filter((a) => a.rank === 0).length / n : 0,
      avgScore: n ? assignments.reduce((s, a) => s + a.score, 0) / n : 0
    }
  };
}

// 交接安排：相邻班次（间隔 ≤30 分钟）由各自履约信用最高的同学担任交接负责人
function handover(activity, assignments, users) {
  const sorted = activity.shifts.slice().sort((a, b) => ms(a.start) - ms(b.start));
  const leader = (sh) => {
    const list = assignments.filter((a) => a.shiftId === sh.id);
    list.sort((a, b) => reliability(users[b.uid]) - reliability(users[a.uid]));
    return list[0] ? list[0].uid : null;
  };
  const out = [];
  for (let i = 0; i + 1 < sorted.length; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (ms(b.start) - ms(a.end) > 30 * 60e3) continue;
    out.push({ fromShift: a.id, toShift: b.id, fromUid: leader(a), toUid: leader(b), at: a.end });
  }
  return out;
}

module.exports = { SCALE, PREF_SCORE, MIN_COVERAGE, reliability, admitCapacity, scorePair, makeCtx, allocate, handover };
