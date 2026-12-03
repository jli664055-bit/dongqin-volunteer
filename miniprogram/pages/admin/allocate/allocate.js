const api = require('../../../services/api');
const { run, confirm, pct, fix } = require('../../../utils/ui');
const qr = require('../../../shared/qr');

function decoratePreview(p) {
  p.statsText = { fill: pct(p.stats.fillRate), first: pct(p.stats.firstChoiceRate), avg: fix(p.stats.avgScore) };
  p.weightsText = p.rules.criteria.map((c, i) => `${c.name} ${pct(p.rules.weights[i])}`);
  p.CRText = fix(p.rules.CR, 4);
  p.shifts.forEach((s) => s.members.forEach((m) => (m.partsText = `时间${fix(m.parts.time)} 意向${fix(m.parts.pref)} 公平${fix(m.parts.fair)} 信用${fix(m.parts.reliab)} · 抽签号 ${m.lot}`)));
  return p;
}

Page({
  data: { id: '', d: null, preview: null, ttl: 0, bigQr: '' },
  onLoad(q) {
    this.setData({ id: q.id });
  },
  onShow() {
    this.load();
  },
  onHide() {
    this.stopTimer();
  },
  onUnload() {
    this.stopTimer();
  },
  async onPullDownRefresh() {
    await this.load();
    wx.stopPullDownRefresh();
  },
  stopTimer() {
    clearInterval(this._timer);
    this._timer = null;
  },
  // 签到码每分钟更换：倒计时归零后自动取新码
  startTimer(ms) {
    this.stopTimer();
    this._expire = Date.now() + ms;
    this.setData({ ttl: Math.ceil(ms / 1000) });
    this._timer = setInterval(() => {
      const left = this._expire - Date.now();
      if (left <= 0) {
        this.stopTimer();
        this.load();
      } else this.setData({ ttl: Math.ceil(left / 1000) });
    }, 1000);
  },
  async load() {
    const d = await run(api.call('allocationDetail', { id: this.data.id }));
    if (!d) return;
    if (d.allocation && d.allocation.stats && d.allocation.stats.applicants !== undefined) {
      const s = d.allocation.stats;
      d.statsText = { fill: pct(s.fillRate), first: pct(s.firstChoiceRate), avg: fix(s.avgScore) };
    }
    d.toolTotal = d.shifts.reduce((s, x) => s + x.tools, 0);
    d.shifts.forEach((s) => (s.qr = s.code ? qr.matrix(s.code) : null));
    this.setData({ d });
    const live = d.activity.status.key === 'allocated' || d.activity.status.key === 'ongoing';
    if (live && d.shifts.some((s) => s.code)) this.startTimer(d.codeTtl + 300);
    else this.stopTimer();
    wx.setNavigationBarTitle({ title: d.activity.title });
  },
  async closeIntent() {
    if (!(await confirm('提前截止后同学将无法再提交意向，确定吗？'))) return;
    if (await run(api.call('closeIntent', { id: this.data.id }), '处理中')) await this.load();
  },
  async runPreview() {
    const p = await run(api.call('previewAllocation', { id: this.data.id }), '求解中');
    if (p) this.setData({ preview: decoratePreview(p) });
  },
  async commit() {
    const again = this.data.d.activity.status.key === 'allocated';
    if (!(await confirm(again ? '重新分配会覆盖已发布的结果（含候补递补），确定吗？' : '发布后同学即可看到分配结果，确定发布吗？'))) return;
    const r = await run(api.call('commitAllocation', { id: this.data.id }), '发布中');
    if (!r) return;
    wx.showToast({ title: `已分配 ${r.assigned} 人` });
    this.setData({ preview: null });
    await this.load();
  },
  async genCode(e) {
    const r = await run(api.call('genCode', { id: this.data.id, shiftId: e.currentTarget.dataset.id }));
    if (r) await this.load();
  },
  toggleQr(e) {
    const id = e.currentTarget.dataset.id;
    this.setData({ bigQr: this.data.bigQr === id ? '' : id });
  },
  // 负责人补签 / 确认时长
  setHours(e) {
    const { aid, name, hours, started } = e.currentTarget.dataset;
    if (!started) return wx.showToast({ title: '班次开始后才能补签', icon: 'none' });
    wx.showModal({
      title: `确认 ${name} 的时长`,
      editable: true,
      placeholderText: `小时数，留空按整班 ${hours} 小时`,
      success: async (res) => {
        if (!res.confirm) return;
        const r = await run(api.call('adminSetHours', { assignmentId: aid, hours: (res.content || '').trim() }), '保存中');
        if (!r) return;
        wx.showToast({ title: `已确认 ${r.hours} 小时`, icon: 'none' });
        await this.load();
      }
    });
  },
  copyList() {
    const d = this.data.d;
    const lines = [`【${d.activity.title}】分配名单`];
    d.shifts.forEach((s) => {
      lines.push(`${s.name}（${s.timeText}）：${s.members.map((m) => m.name).join('、') || '无'}`);
    });
    if (d.handover.length) lines.push('交接安排：' + d.handover.map((h) => `${h.at} ${h.fromName}→${h.toName}`).join('；'));
    if (d.waitlist.length) lines.push('候补：' + d.waitlist.map((w) => w.name).join('、'));
    wx.setClipboardData({ data: lines.join('\n'), success: () => wx.showToast({ title: '已复制，可发到群里', icon: 'none' }) });
  },
  async remove() {
    if (!(await confirm('删除活动及其所有意向记录，不可恢复。确定吗？', '删除活动'))) return;
    if (await run(api.call('deleteActivity', { id: this.data.id }), '删除中')) wx.navigateBack();
  }
});
