const api = require('../../services/api');
const { run } = require('../../utils/ui');
const { CATEGORIES } = require('../../shared/constants');

let welcomed = false;

Page({
  data: {
    isLocal: api.isLocal(),
    cats: [{ key: 'all', name: '全部' }].concat(CATEGORIES),
    cat: 'all',
    subsOnly: false,
    keyword: '',
    list: [],
    openCount: 0,
    loaded: false
  },
  onShow() {
    this.load();
    this.checkWelcome();
  },
  // 新同学首次进入时引导填写姓名、学院和课表（每次启动只检查一次）
  async checkWelcome() {
    if (welcomed) return;
    welcomed = true;
    const me = await api.call('me').catch(() => null);
    if (me && !me.user.name) wx.navigateTo({ url: '/pages/welcome/welcome' });
  },
  async onPullDownRefresh() {
    await this.load();
    wx.stopPullDownRefresh();
  },
  async load() {
    const { cat, keyword, subsOnly } = this.data;
    const list = await run(api.call('listActivities', { category: cat, keyword, subsOnly }));
    if (!list) return;
    list.forEach((x) => (x.heatText = x.capacity && x.applicants > x.capacity ? `${(x.applicants / x.capacity).toFixed(1)} 倍竞争` : ''));
    this.setData({ list, openCount: list.filter((x) => x.status.key === 'open').length, loaded: true });
  },
  onCat(e) {
    this.setData({ cat: e.currentTarget.dataset.key }, () => this.load());
  },
  onSubs() {
    this.setData({ subsOnly: !this.data.subsOnly }, () => this.load());
  },
  onInput(e) {
    this.setData({ keyword: e.detail.value });
    clearTimeout(this._t);
    this._t = setTimeout(() => this.load(), 300);
  },
  open(e) {
    wx.navigateTo({ url: '/pages/activity/activity?id=' + e.currentTarget.dataset.id });
  },
  onShareAppMessage() {
    return { title: '东秦志愿通：所有志愿活动一处找，不用再拼手速抢名额', path: '/pages/index/index' };
  }
});
