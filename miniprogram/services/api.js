// 前端唯一的数据入口。页面只调用 api.call(action, data)，切换后端只需修改 config.BACKEND
const config = require('../config');

let local = null;

function call(action, data) {
  if (config.BACKEND === 'cloud') {
    return wx.cloud.callFunction({ name: 'api', data: { action, data: data || {} } }).then((r) => {
      if (!r.result || !r.result.ok) throw new Error((r.result && r.result.msg) || '服务异常');
      return r.result.data;
    });
  }
  local = local || require('./localServer');
  return local.call(action, data);
}

// 上传签到照片：云模式上传到云存储，本地模式保存到用户目录
function uploadPhoto(tempPath) {
  if (!tempPath) return Promise.resolve('');
  if (config.BACKEND === 'cloud') {
    const ext = (tempPath.match(/\.\w+$/) || ['.jpg'])[0];
    return wx.cloud.uploadFile({ cloudPath: `checkin/${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`, filePath: tempPath }).then((r) => r.fileID);
  }
  return new Promise((resolve, reject) => {
    const filePath = `${wx.env.USER_DATA_PATH}/checkin-${Date.now()}.jpg`;
    wx.getFileSystemManager().saveFile({ tempFilePath: tempPath, filePath, success: () => resolve(filePath), fail: reject });
  });
}

const isLocal = () => config.BACKEND !== 'cloud';

module.exports = { call, uploadPhoto, isLocal };
