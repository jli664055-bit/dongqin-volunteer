// 云数据库适配器：实现与 shared/memdb.js 相同的 list/get/add/update/remove 接口
const { COLLECTIONS } = require('./shared/constants');

const PAGE = 100;

module.exports = function createCloudDb(db) {
  const query = (name, where) => (where && Object.keys(where).length ? db.collection(name).where(where) : db.collection(name));
  return {
    async list(name, where) {
      let out = [];
      for (;;) {
        const r = await query(name, where).skip(out.length).limit(PAGE).get();
        out = out.concat(r.data);
        if (r.data.length < PAGE) return out;
      }
    },
    async get(name, id) {
      try {
        return (await db.collection(name).doc(id).get()).data;
      } catch (e) {
        return null;
      }
    },
    async add(name, doc) {
      return (await db.collection(name).add({ data: doc }))._id;
    },
    async update(name, id, patch) {
      const data = Object.assign({}, patch);
      delete data._id;
      const objKeys = Object.keys(data).filter((k) => data[k] && typeof data[k] === 'object' && !Array.isArray(data[k]));
      objKeys.forEach((k) => (data[k] = db.command.set(data[k])));
      await db.collection(name).doc(id).update({ data });
    },
    async remove(name, id) {
      await db.collection(name).doc(id).remove();
    },
    async ensureCollections() {
      for (const name of COLLECTIONS) {
        try {
          await db.createCollection(name);
        } catch (e) {
          // 集合已存在
        }
      }
    }
  };
};
