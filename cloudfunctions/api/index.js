const cloud = require('wx-server-sdk');
const handlers = require('./shared/handlers');
const createCloudDb = require('./clouddb');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

// 管理员 openid 通过云函数环境变量 ADMIN_OPENIDS 配置（逗号分隔），或在 users 集合中把 role 设为 admin
exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const db = createCloudDb(cloud.database());
  const adminIds = (process.env.ADMIN_OPENIDS || '').split(',').map((s) => s.trim()).filter(Boolean);
  try {
    if (event.action === 'initDemo') await db.ensureCollections();
    const data = await handlers.dispatch(db, { uid: OPENID, now: Date.now(), adminIds }, event.action, event.data || {});
    return { ok: true, data };
  } catch (e) {
    return { ok: false, msg: e.message };
  }
};
