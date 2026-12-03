const api = require('../../services/api');
const { run, confirm, pct, fix } = require('../../utils/ui');
const { MAX_PREFS } = require('../../shared/constants');

const RANK = ['①', '②', '③'];
const partsText = (p) => (p && p.time !== undefined ? `时间 ${fix(p.time)} · 意向 ${fix(p.pref)} · 公平 ${fix(p.fair)} · 信用 ${fix(p.reliab)}` : '');

Page({
  data: { id: '', d: null, prefs: [], rankOf: {}, editing: false, maxPrefs: MAX_PREFS, weightsText: [] },
  onLoad(q) {
    this.setData({ id: q.id });
  },
  onShow() {
    this.load();
  },
  async load() {
    const d = await run(api.call('getActivity', { id: this.data.id }));
    if (!d) return;
    d.shifts.forEach((s) => (s.coverageText = pct(s.coverage)));
    d.myAssigns.forEach((a) => {
      a.scoreText = fix(a.score, 3);
      a.partsText = partsText(a.parts);
    });
    if (d.myWait) {
      const w = d.myWait;
      w.scoreText = fix(w.score, 3);
      w.partsText = partsText(w.parts);
      if (w.cutoff !== null) {
        const gap = Math.round(w.cutoff * 1000) - Math.round(w.score * 1000);
        w.cutoffText = fix(w.cutoff, 3);
        w.gapText = gap > 0 ? `距入选还差 ${fix(gap / 1000, 3)} 分` : '与分数线同分，按抽签号排序';
      }
    }
    const prefs = d.myApp ? d.myApp.prefs.slice() : [];
    this.setData({
      d,
      prefs,
      rankOf: this.rankOf(prefs),
      editing: !d.myApp && d.activity.status.key === 'open',
      weightsText: d.rules.criteria.map((c, i) => ({ name: c.name, w: pct(d.rules.weights[i]) }))
    });
    wx.setNavigationBarTitle({ title: d.activity.title });
  },
  rankOf(prefs) {
    return prefs.reduce((m, id, i) => Object.assign(m, { [id]: RANK[i] }), {});
  },
  toggle(e) {
    if (!this.data.editing) return;
    const id = e.currentTarget.dataset.id;
    let prefs = this.data.prefs.slice();
    if (prefs.indexOf(id) >= 0) prefs = prefs.filter((x) => x !== id);
    else if (prefs.length >= MAX_PREFS) return wx.showToast({ title: `最多 ${MAX_PREFS} 个志愿`, icon: 'none' });
    else prefs.push(id);
    this.setData({ prefs, rankOf: this.rankOf(prefs) });
  },
  edit() {
    this.setData({ editing: true });
  },
  async submit() {
    if (!this.data.prefs.length) return wx.showToast({ title: '请按意向顺序点选班次', icon: 'none' });
    const conflict = this.data.d.shifts.filter((s) => this.data.prefs.indexOf(s.id) >= 0 && s.coverage < 0.5);
    if (conflict.length && !(await confirm(`${conflict.map((s) => s.name).join('、')} 与你的课表冲突较多，分配时会被判为不可行。仍要提交吗？`))) return;
    const ok = await run(api.call('submitIntent', { activityId: this.data.id, prefs: this.data.prefs }), '提交中');
    if (!ok) return;
    wx.showToast({ title: '意向已提交' });
    await this.load();
  },
  async cancel() {
    const st = this.data.d.activity.status.key;
    const msg = st === 'open' || st === 'pending' ? '确定撤回意向吗？' : '确定退出吗？名额会自动递补给候补同学。距班次开始不足 24 小时退出，会计一次爽约并影响履约信用；提前退出不受影响。';
    if (!(await confirm(msg))) return;
    const r = await run(api.call('cancelIntent', { activityId: this.data.id }), '处理中');
    if (!r) return;
    wx.showToast({ title: r.late ? '已退出，本次计一次爽约' : r.promoted.length ? '已退出，候补已递补' : '已处理', icon: 'none' });
    await this.load();
  },
  async onPullDownRefresh() {
    await this.load();
    wx.stopPullDownRefresh();
  },
  goBusy() {
    wx.navigateTo({ url: '/pages/busy/busy' });
  },
  goRules() {
    wx.navigateTo({ url: '/pages/rules/rules' });
  },
  goRecords() {
    wx.switchTab({ url: '/pages/records/records' });
  },
  onShareAppMessage() {
    const a = this.data.d && this.data.d.activity;
    return { title: a ? `【${a.categoryName}】${a.title}` : '东秦志愿通', path: '/pages/activity/activity?id=' + this.data.id };
  }
});
