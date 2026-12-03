const api = require('../../services/api');
const { run } = require('../../utils/ui');
const { WEEKDAYS, BLOCK_LABELS } = require('../../shared/time');

Page({
  data: { weekdays: WEEKDAYS, blocks: BLOCK_LABELS, on: {}, count: 0 },
  async onLoad() {
    const r = await run(api.call('me'));
    if (r) this.apply(r.user.busy || []);
  },
  apply(list) {
    const on = list.reduce((m, k) => Object.assign(m, { [k]: true }), {});
    this.setData({ on, count: list.length });
  },
  toggle(e) {
    const k = e.currentTarget.dataset.k;
    const on = Object.assign({}, this.data.on);
    if (on[k]) delete on[k];
    else on[k] = true;
    this.setData({ on, count: Object.keys(on).length });
  },
  clear() {
    this.apply([]);
  },
  async save() {
    const r = await run(api.call('updateProfile', { busy: Object.keys(this.data.on) }), '保存中');
    if (!r) return;
    wx.showToast({ title: '已保存' });
    setTimeout(() => wx.navigateBack(), 600);
  }
});
