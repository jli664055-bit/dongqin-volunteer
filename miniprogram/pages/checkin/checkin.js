const api = require('../../services/api');
const { run } = require('../../utils/ui');

Page({
  data: { id: '', d: null, code: '', photo: '', isLocal: api.isLocal() },
  onLoad(q) {
    this.setData({ id: q.id });
    this.load();
  },
  async load() {
    const d = await run(api.call('getAssignment', { id: this.data.id }));
    if (d) this.setData({ d, photo: '' });
  },
  onCode(e) {
    this.setData({ code: e.detail.value });
  },
  scan() {
    wx.scanCode({ onlyFromCamera: true, success: (r) => this.setData({ code: (r.result.match(/\d{6}/) || [r.result])[0] }) });
  },
  async demoCode() {
    const r = await run(api.call('demoCode', { assignmentId: this.data.id }));
    if (!r) return;
    if (!r.code) return wx.showToast({ title: '负责人尚未生成签到码', icon: 'none' });
    this.setData({ code: r.code });
  },
  takePhoto() {
    wx.chooseMedia({ count: 1, mediaType: ['image'], sourceType: ['camera', 'album'], sizeType: ['compressed'], success: (r) => this.setData({ photo: r.tempFiles[0].tempFilePath }) });
  },
  preview() {
    wx.previewImage({ urls: [this.data.photo] });
  },
  async submit() {
    const c = this.data.d.checkin;
    const isOut = !!(c && c.inAt);
    if (!isOut && this.data.code.length !== 6) return wx.showToast({ title: '请输入 6 位签到码', icon: 'none' });
    if (!this.data.photo) return wx.showToast({ title: '请拍一张现场照片留档', icon: 'none' });
    const res = await run(
      api.uploadPhoto(this.data.photo).then((photo) => api.call(isOut ? 'checkout' : 'checkin', { assignmentId: this.data.id, code: this.data.code, photo })),
      isOut ? '签退中' : '签到中'
    );
    if (!res) return;
    wx.showToast({ title: isOut ? `签退成功 +${res.hours}h` : '签到成功' });
    await this.load();
  }
});
