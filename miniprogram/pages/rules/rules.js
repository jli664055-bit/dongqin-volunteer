// 分配规则：所有人可查看；管理员可调整 AHP 判断矩阵并实时看到权重与一致性检验结果
const api = require('../../services/api');
const { run, pct, fix } = require('../../utils/ui');
const ahp = require('../../shared/ahp');
const { PREF_SCORE, MIN_COVERAGE } = require('../../shared/allocate');

function closestIndex(v) {
  let best = 0;
  ahp.SCALE.forEach((s, i) => {
    if (Math.abs(Math.log(s) - Math.log(v)) < Math.abs(Math.log(ahp.SCALE[best]) - Math.log(v))) best = i;
  });
  return best;
}

Page({
  data: { isAdmin: false, labels: ahp.SCALE_LABELS, pairs: [], result: null, prefText: PREF_SCORE.join(' / '), minCov: pct(MIN_COVERAGE) },
  async onLoad() {
    const [me, r] = await Promise.all([run(api.call('me')), run(api.call('rules'))]);
    if (!r) return;
    this.setData({ isAdmin: !!(me && me.isAdmin) });
    this.render(r.upper);
  },
  render(upper) {
    const r = ahp.evaluate(upper);
    const pairs = ahp.pairs(ahp.CRITERIA.length).map(([i, j], k) => ({ a: ahp.CRITERIA[i].name, b: ahp.CRITERIA[j].name, idx: closestIndex(r.upper[k]) }));
    this.setData({
      pairs,
      upper: r.upper,
      result: {
        criteria: r.criteria.map((c, i) => ({ name: c.name, desc: c.desc, w: pct(r.weights[i]), width: Math.round(r.weights[i] * 100) })),
        lambda: fix(r.lambdaMax, 4),
        CI: fix(r.CI, 4),
        CR: fix(r.CR, 4),
        consistent: r.consistent
      }
    });
  },
  onPick(e) {
    const k = e.currentTarget.dataset.k;
    const upper = this.data.upper.slice();
    upper[k] = ahp.SCALE[+e.detail.value];
    this.render(upper);
  },
  reset() {
    this.render(ahp.DEFAULT_UPPER);
  },
  async save() {
    const r = await run(api.call('saveRules', { upper: this.data.upper }), '保存中');
    if (r) wx.showToast({ title: '已保存，下次分配生效', icon: 'none' });
  }
});
