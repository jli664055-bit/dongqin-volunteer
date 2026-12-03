// 统一的请求包装：出错时弹提示并返回 undefined，调用方据此判断是否成功
async function run(promise, loading) {
  if (loading) wx.showLoading({ title: loading, mask: true });
  try {
    return await promise;
  } catch (e) {
    if (loading) wx.hideLoading();
    loading = '';
    wx.showToast({ title: (e && e.message) || '操作失败', icon: 'none', duration: 2500 });
    return undefined;
  } finally {
    if (loading) wx.hideLoading();
  }
}

function confirm(content, title) {
  return new Promise((resolve) => wx.showModal({ title: title || '请确认', content, success: (r) => resolve(r.confirm) }));
}

const pct = (x) => Math.round((x || 0) * 100) + '%';
const fix = (x, n) => Number(x || 0).toFixed(n === undefined ? 2 : n);

module.exports = { run, confirm, pct, fix };
