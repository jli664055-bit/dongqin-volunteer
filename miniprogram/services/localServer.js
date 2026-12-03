// 本地模拟服务：与云函数共用 shared/handlers.js，数据保存在本机 storage
const { createMemDb, clone } = require('../shared/memdb');
const { buildSeed } = require('../shared/seed');
const handlers = require('../shared/handlers');
const { codeAt } = require('../shared/hash');

const DB_KEY = 'dqzy_db_v1';
const UID_KEY = 'dqzy_uid';
let db = null;

function seedData() {
  const s = buildSeed(Date.now());
  const data = {};
  Object.keys(s).forEach((name) => {
    data[name] = {};
    s[name].forEach((d) => (data[name][d._id] = d));
  });
  return data;
}

function getDb() {
  if (db) return db;
  let data = wx.getStorageSync(DB_KEY);
  if (!data) {
    data = seedData();
    wx.setStorageSync(DB_KEY, data);
  }
  db = createMemDb(data, (d) => wx.setStorageSync(DB_KEY, d));
  return db;
}

const uid = () => wx.getStorageSync(UID_KEY) || 'u_me';

const localOnly = {
  async demoUsers() {
    const users = await getDb().list('users');
    return { current: uid(), users: users.filter((u) => /^u_/.test(u._id) || /^s0[1-5]$/.test(u._id)).map((u) => ({ uid: u._id, name: u.name, role: u.role })) };
  },
  async switchUser(d) {
    wx.setStorageSync(UID_KEY, d.uid);
    return { uid: d.uid };
  },
  // 演示用：单机体验时没有负责人出示签到码，直接取当前有效的码
  async demoCode(d) {
    const a = await getDb().get('assignments', d.assignmentId);
    const act = a && (await getDb().get('activities', a.activityId));
    const secret = act && (act.codes || {})[a.shiftId];
    return { code: secret ? codeAt(secret, Date.now()) : '' };
  },
  async resetDemo() {
    db = null;
    wx.removeStorageSync(DB_KEY);
    getDb();
    return { ok: true };
  }
};

async function call(action, data) {
  if (localOnly[action]) return localOnly[action](data || {});
  const res = await handlers.dispatch(getDb(), { uid: uid(), now: Date.now(), adminIds: [] }, action, clone(data || {}));
  return clone(res);
}

module.exports = { call };
