const api = require('../../../services/api');
const { run } = require('../../../utils/ui');

Page({
  data: { list: [], loaded: false },
  onShow() {
    this.load();
  },
  async onPullDownRefresh() {
    await this.load();
    wx.stopPullDownRefresh();
  },
  async load() {
    const list = await run(api.call('adminActivities'));
    if (list) this.setData({ list, loaded: true });
  },
  go(e) {
    wx.navigateTo({ url: e.currentTarget.dataset.url });
  },
  open(e) {
    wx.navigateTo({ url: '/pages/admin/allocate/allocate?id=' + e.currentTarget.dataset.id });
  }
});
