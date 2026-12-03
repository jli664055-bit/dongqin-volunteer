const api = require('../../services/api');
const { run } = require('../../utils/ui');

Page({
  data: { name: '', college: '' },
  onField(e) {
    this.setData({ [e.currentTarget.dataset.k]: e.detail.value });
  },
  async next() {
    const name = this.data.name.trim();
    if (!name) return wx.showToast({ title: '请填写姓名', icon: 'none' });
    const r = await run(api.call('updateProfile', { name, college: this.data.college }), '保存中');
    if (r) wx.redirectTo({ url: '/pages/busy/busy' });
  },
  skip() {
    wx.navigateBack();
  }
});
