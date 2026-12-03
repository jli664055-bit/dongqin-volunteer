// 自动生成，请勿直接修改；源文件位于项目根目录 shared/，修改后执行 npm run sync
// 层次分析法 (AHP)：由判断矩阵求各准则权重，并做一致性检验
const RI = [0, 0, 0, 0.58, 0.9, 1.12, 1.24, 1.32, 1.41, 1.45, 1.49];

const CRITERIA = [
  { key: 'time', name: '时间匹配度', desc: '班次时间与课表不冲突的比例' },
  { key: 'pref', name: '意向优先级', desc: '第一/二/三志愿分别计 1/0.7/0.4' },
  { key: 'fair', name: '时长公平性', desc: '本学期志愿时长越少得分越高，让机会流向更多同学' },
  { key: 'reliab', name: '履约信用', desc: '历史到岗率（贝叶斯平滑，新同学默认 0.8）' }
];

// 上三角判断值，顺序：(0,1)(0,2)(0,3)(1,2)(1,3)(2,3)
const DEFAULT_UPPER = [2, 1, 3, 1 / 2, 2, 3];

const SCALE = [1 / 9, 1 / 8, 1 / 7, 1 / 6, 1 / 5, 1 / 4, 1 / 3, 1 / 2, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const SCALE_LABELS = ['1/9', '1/8', '1/7', '1/6', '1/5', '1/4', '1/3', '1/2', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

function pairs(n) {
  const out = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) out.push([i, j]);
  return out;
}

function fromUpper(n, upper) {
  const A = Array.from({ length: n }, () => Array(n).fill(1));
  pairs(n).forEach(([i, j], k) => {
    A[i][j] = upper[k];
    A[j][i] = 1 / upper[k];
  });
  return A;
}

function weights(A) {
  const n = A.length;
  let w = Array(n).fill(1 / n);
  for (let it = 0; it < 200; it++) {
    const next = A.map((row) => row.reduce((s, a, j) => s + a * w[j], 0));
    const sum = next.reduce((s, x) => s + x, 0);
    const nw = next.map((x) => x / sum);
    const diff = nw.reduce((s, x, i) => s + Math.abs(x - w[i]), 0);
    w = nw;
    if (diff < 1e-12) break;
  }
  const Aw = A.map((row) => row.reduce((s, a, j) => s + a * w[j], 0));
  const lambdaMax = Aw.reduce((s, x, i) => s + x / w[i], 0) / n;
  const CI = n > 2 ? (lambdaMax - n) / (n - 1) : 0;
  const CR = n > 2 ? CI / RI[n] : 0;
  return { weights: w, lambdaMax, CI, CR, consistent: CR < 0.1 };
}

function evaluate(upper) {
  const u = upper && upper.length === pairs(CRITERIA.length).length ? upper : DEFAULT_UPPER;
  return Object.assign({ upper: u, criteria: CRITERIA }, weights(fromUpper(CRITERIA.length, u)));
}

module.exports = { RI, CRITERIA, DEFAULT_UPPER, SCALE, SCALE_LABELS, pairs, fromUpper, weights, evaluate };
