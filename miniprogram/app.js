const config = require('./config');

App({
  onLaunch() {
    if (config.BACKEND === 'cloud') wx.cloud.init({ env: config.CLOUD_ENV || undefined, traceUser: true });
  },
  globalData: { me: null }
});
