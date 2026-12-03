const api = require('../../services/api');
const { run } = require('../../utils/ui');

const TABS = [
  { key: 'todo', name: '进行中' },
  { key: 'done', name: '已结束' }
];

Page({
  data: { tabs: TABS, tab: 'todo', all: [], list: [], loaded: false },
  onShow() {
    this.load();
  },
  async onPullDownRefresh() {
    await this.load();
    wx.stopPullDownRefresh();
  },
  async load() {
    const r = await run(api.call('myRecords'));
    if (!r) return;
    this.setData({ all: r.items, loaded: true }, () => this.filter());
  },
  filter() {
    const done = (x) => x.status.key === 'ended';
    this.setData({ list: this.data.all.filter((x) => (this.data.tab === 'done' ? done(x) : !done(x))) });
  },
  onTab(e) {
    this.setData({ tab: e.currentTarget.dataset.key }, () => this.filter());
  },
  open(e) {
    wx.navigateTo({ url: '/pages/activity/activity?id=' + e.currentTarget.dataset.id });
  },
  checkin(e) {
    wx.navigateTo({ url: '/pages/checkin/checkin?id=' + e.currentTarget.dataset.id });
  },
  goHome() {
    wx.switchTab({ url: '/pages/index/index' });
  }
});
