// 自动生成，请勿直接修改；源文件位于项目根目录 shared/，修改后执行 npm run sync
// 报名人数预测：多元线性回归（岭回归，λ 防止样本少时过拟合）
// 结合沙盘中"产能与需求匹配"的经验，给出开放名额（含爽约冗余）与工具备货建议
const { ms, parts, hours } = require('./time');

const FEATURES = [
  { key: 'intercept', name: '常数项' },
  { key: 'weekend', name: '是否周末' },
  { key: 'duration', name: '活动时长(小时)' },
  { key: 'leadDays', name: '提前发布天数' },
  { key: 'offCampus', name: '是否校外' },
  { key: 'early', name: '是否早于8点开始' }
];

function featurize(a) {
  const first = a.shifts.reduce((m, s) => Math.min(m, ms(s.start)), Infinity);
  const dur = a.shifts.reduce((s, sh) => s + hours(sh.start, sh.end), 0) / a.shifts.length;
  const p = parts(first);
  return [1, p.w >= 5 ? 1 : 0, dur, Math.max(0, (first - ms(a.publishAt)) / 864e5), a.offCampus ? 1 : 0, p.h < 8 ? 1 : 0];
}

function solve(M, b) {
  const n = b.length;
  const A = M.map((row, i) => row.concat([b[i]]));
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    if (Math.abs(A[c][c]) < 1e-12) continue;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k];
    }
  }
  return A.map((row, i) => (Math.abs(row[i]) < 1e-12 ? 0 : row[n] / row[i]));
}

function fit(samples, lambda) {
  const lam = lambda === undefined ? 0.5 : lambda;
  const X = samples.map((s) => featurize(s));
  const y = samples.map((s) => s.applicants);
  const p = FEATURES.length;
  const XtX = Array.from({ length: p }, (_, i) => Array.from({ length: p }, (_, j) => X.reduce((s, r) => s + r[i] * r[j], 0) + (i === j && i > 0 ? lam : 0)));
  const Xty = Array.from({ length: p }, (_, i) => X.reduce((s, r, k) => s + r[i] * y[k], 0));
  const beta = solve(XtX, Xty);
  const pred = X.map((r) => r.reduce((s, x, i) => s + x * beta[i], 0));
  const mean = y.reduce((s, v) => s + v, 0) / (y.length || 1);
  const ssTot = y.reduce((s, v) => s + (v - mean) * (v - mean), 0);
  const ssRes = y.reduce((s, v, i) => s + (v - pred[i]) * (v - pred[i]), 0);
  return {
    beta,
    features: FEATURES,
    n: samples.length,
    r2: ssTot > 0 ? 1 - ssRes / ssTot : 0,
    rmse: Math.sqrt(ssRes / (y.length || 1)),
    fitted: samples.map((s, i) => ({ title: s.title, actual: y[i], predicted: pred[i] }))
  };
}

function predict(model, activity) {
  const x = featurize(activity);
  return Math.max(0, x.reduce((s, v, i) => s + v * model.beta[i], 0));
}

// need: 实际需要到岗人数；attendanceRate: 历史到岗率
function recommend({ need, predicted, attendanceRate, toolPerPerson }) {
  const rate = Math.min(1, Math.max(0.3, attendanceRate || 0.85));
  const admit = Math.ceil(need / rate);
  const admitted = Math.min(admit, Math.floor(predicted));
  const expectedArrive = admitted * rate;
  const tools = Math.ceil(expectedArrive * (toolPerPerson || 0) * 1.1);
  let advice = '预计报名充足，按建议名额开放即可';
  if (predicted < admit) advice = `预计报名约 ${Math.round(predicted)} 人，低于建议名额 ${admit} 人，建议提前发布或加大推送`;
  else if (predicted > admit * 2) advice = '预计报名远超名额，可考虑增设班次';
  return { admit, overbookRate: admit / need - 1, expectedArrive, tools, advice };
}

module.exports = { FEATURES, featurize, solve, fit, predict, recommend };
