const api = require('../../services/api');
const { run, confirm, pct } = require('../../utils/ui');
const { CATEGORIES } = require('../../shared/constants');

Page({
  data: { isLocal: api.isLocal(), me: null, form: {}, subsOn: {}, cats: CATEGORIES, rec: null, demo: null, dirty: false },
  onShow() {
    this.load();
  },
  async onPullDownRefresh() {
    await this.load();
    wx.stopPullDownRefresh();
  },
  async load() {
    const [me, rec] = await Promise.all([run(api.call('me')), run(api.call('myRecords'))]);
    if (!me || !rec) return;
    me.reliabilityText = pct(me.stats.reliability);
    const u = me.user;
    this.setData({
      me,
      rec,
      form: { name: u.name, college: u.college, studentNo: u.studentNo },
      subsOn: (u.subs || []).reduce((m, k) => Object.assign(m, { [k]: true }), {}),
      busyCount: (u.busy || []).length,
      dirty: false
    });
    if (this.data.isLocal) this.setData({ demo: await run(api.call('demoUsers')) });
  },
  onField(e) {
    this.setData({ ['form.' + e.currentTarget.dataset.k]: e.detail.value, dirty: true });
  },
  async saveProfile() {
    const r = await run(api.call('updateProfile', this.data.form), '保存中');
    if (!r) return;
    wx.showToast({ title: '已保存' });
    await this.load();
  },
  async toggleSub(e) {
    const k = e.currentTarget.dataset.k;
    const subsOn = Object.assign({}, this.data.subsOn);
    if (subsOn[k]) delete subsOn[k];
    else subsOn[k] = true;
    this.setData({ subsOn });
    await run(api.call('updateProfile', { subs: Object.keys(subsOn) }));
  },
  exportLedger() {
    const { rec, me } = this.data;
    if (!rec.ledger.length) return wx.showToast({ title: '暂无已完成记录', icon: 'none' });
    const head = '日期,活动,发布单位,签到,签退,时长(小时)';
    const rows = rec.ledger.map((x) => [x.date, x.title, x.org, x.inAt, x.outAt, x.hours].join(','));
    const text = [`${me.user.name || ''} 志愿时长台账（东秦志愿通导出）`, head].concat(rows, [`合计,,,,,${rec.totalHours}`]).join('\n');
    wx.setClipboardData({ data: text, success: () => wx.showToast({ title: '已复制，可粘贴到表格', icon: 'none' }) });
  },
  previewPhoto(e) {
    wx.previewImage({ urls: e.currentTarget.dataset.urls, current: e.currentTarget.dataset.url });
  },
  go(e) {
    wx.navigateTo({ url: e.currentTarget.dataset.url });
  },
  async switchUser(e) {
    const u = this.data.demo.users[+e.detail.value];
    await run(api.call('switchUser', { uid: u.uid }));
    wx.showToast({ title: '已切换为 ' + u.name, icon: 'none' });
    await this.load();
  },
  async resetDemo() {
    if (!(await confirm('将清空本机所有演示数据并重新生成示例数据，确定吗？'))) return;
    await run(api.call('resetDemo'), '重置中');
    await this.load();
  }
});
