// 自动生成，请勿直接修改；源文件位于项目根目录 shared/，修改后执行 npm run sync
// 与云数据库同构的最小接口：list / get / add / update / remove（均返回 Promise）
// 本地模式下由小程序 storage 持久化；单元测试中直接使用内存
function match(doc, where) {
  return Object.keys(where || {}).every((k) => doc[k] === where[k]);
}

function clone(x) {
  return x === undefined ? x : JSON.parse(JSON.stringify(x));
}

function createMemDb(initial, persist) {
  const data = initial || {};
  let seq = 0;
  const coll = (name) => (data[name] = data[name] || {});
  const save = () => persist && persist(data);
  return {
    data,
    async list(name, where) {
      return Object.values(coll(name)).filter((d) => match(d, where)).map(clone);
    },
    async get(name, id) {
      return clone(coll(name)[id]) || null;
    },
    async add(name, doc) {
      const id = doc._id || `${name}_${Date.now().toString(36)}_${(seq++).toString(36)}`;
      coll(name)[id] = Object.assign(clone(doc), { _id: id });
      save();
      return id;
    },
    async update(name, id, patch) {
      if (!coll(name)[id]) throw new Error('记录不存在');
      Object.assign(coll(name)[id], clone(patch));
      save();
    },
    async remove(name, id) {
      delete coll(name)[id];
      save();
    }
  };
}

module.exports = { createMemDb, clone };
