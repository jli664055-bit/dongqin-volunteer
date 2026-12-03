// 页面冒烟测试：在 Node 中模拟 wx / Page，按本地模式执行每个页面的生命周期与主要交互
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

const storage = {};
const toasts = [];
const navs = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
global.wx = {
  env: { USER_DATA_PATH: '/tmp' },
  getStorageSync: (k) => storage[k],
  setStorageSync: (k, v) => (storage[k] = JSON.parse(JSON.stringify(v))),
  removeStorageSync: (k) => delete storage[k],
  showToast: (o) => toasts.push(o.title),
  showLoading() {},
  hideLoading() {},
  showModal: (o) => o.success && o.success({ confirm: true }),
  setNavigationBarTitle() {},
  navigateTo: (o) => navs.push(o.url),
  redirectTo: (o) => navs.push(o.url),
  stopPullDownRefresh() {},
  navigateBack() {},
  switchTab() {},
  setClipboardData: (o) => ((global.__clip = o.data), o.success && o.success()),
  previewImage() {},
  getFileSystemManager: () => ({ saveFile: (o) => o.success() })
};
let current = null;
global.Page = (cfg) => (current = cfg);

const root = path.join(__dirname, '../miniprogram');

function load(page, query) {
  const file = path.join(root, page + '.js');
  delete require.cache[file];
  require(file);
  const cfg = current;
  const inst = Object.assign({}, cfg, { data: JSON.parse(JSON.stringify(cfg.data || {})) });
  inst.setData = function (patch, cb) {
    Object.keys(patch).forEach((k) => {
      const keys = k.replace(/\[(\d+)\]/g, '.$1').split('.');
      let o = this.data;
      keys.slice(0, -1).forEach((kk) => (o = o[kk] = o[kk] || {}));
      o[keys[keys.length - 1]] = patch[k];
    });
    if (cb) cb();
  };
  Object.keys(cfg).forEach((k) => typeof cfg[k] === 'function' && (inst[k] = cfg[k].bind(inst)));
  inst.__query = query || {};
  return inst;
}

async function open(page, query) {
  const p = load(page, query);
  if (p.onLoad) await p.onLoad(query || {});
  if (p.onShow) await p.onShow();
  await new Promise((r) => setTimeout(r, 0));
  return p;
}

const ev = (dataset, value) => ({ currentTarget: { dataset: dataset || {} }, detail: { value } });
const api = require('../miniprogram/services/api');

test('学生端：广场 → 详情 → 填意向 → 我的报名 → 签到签退 → 台账导出', async () => {
  const idx = await open('pages/index/index');
  assert.ok(idx.data.list.length >= 6);
  idx.onCat(ev({ key: 'campus' }));
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(idx.data.list.every((x) => x.category === 'campus'));

  const act = await open('pages/activity/activity', { id: 'a_tree' });
  assert.strictEqual(act.data.editing, true);
  act.toggle(ev({ id: 'sh2' }));
  act.toggle(ev({ id: 'sh1' }));
  assert.deepStrictEqual(act.data.prefs, ['sh2', 'sh1']);
  await act.submit();
  assert.ok(act.data.d.myApp);

  const busy = await open('pages/busy/busy');
  busy.toggle(ev({ k: '6-6' }));
  await busy.save();

  const rec = await open('pages/records/records');
  const canteen = rec.data.list.find((x) => x._id === 'a_canteen');
  const asg = canteen.assignments[0];
  assert.ok(asg.canCheckin);

  const ck = await open('pages/checkin/checkin', { id: asg._id });
  ck.setData({ code: '000000', photo: '/tmp/a.jpg' });
  await ck.submit();
  assert.ok(!ck.data.d.checkin, '错误的签到码不能签到');
  await ck.demoCode();
  assert.match(ck.data.code, /^\d{6}$/);
  await ck.submit();
  assert.ok(ck.data.d.checkin.inAt);
  ck.setData({ photo: '/tmp/b.jpg' });
  await ck.submit();
  assert.ok(ck.data.d.checkin.outAt);

  const mine = await open('pages/mine/mine');
  assert.strictEqual(mine.data.rec.ledger.length, 3);
  await mine.onPullDownRefresh();
  mine.exportLedger();
  assert.ok(/合计/.test(global.__clip));
  const rules = await open('pages/rules/rules');
  assert.strictEqual(rules.data.isAdmin, false);
  assert.ok(rules.data.result.consistent);
});

test('管理端：录入活动（含智能建议）→ 预览分配 → 发布 → 签到码 → 看板', async () => {
  await api.call('switchUser', { uid: 'u_admin' });
  const man = await open('pages/admin/manage/manage');
  assert.ok(man.data.list.length >= 6);

  const pub = await open('pages/admin/publish/publish');
  pub.onRaw(ev({}, '【主楼大厅迎新引导志愿者招募】\n活动时间：12月5日 下午2点-4点\n活动地点：主楼大厅\n招募人数：6人\n联系人：李同学'));
  pub.recognize();
  assert.strictEqual(pub.data.form.title, '主楼大厅迎新引导志愿者招募');
  assert.strictEqual(pub.data.form.location, '主楼大厅');
  assert.strictEqual(pub.data.shifts[0].startT, '14:00');
  assert.strictEqual(pub.data.shifts[0].capacity, 6);
  assert.match(pub.data.shifts[0].date, /-12-05$/);
  assert.match(pub.data.deadlineDate, /-12-04$/);
  pub.onField(ev({ k: 'toolPerPerson' }, '1'));
  await pub.predict();
  assert.ok(pub.data.advice && pub.data.advice.admit >= 5);
  pub.applyAdvice();
  pub.addShift();
  pub.onShift(ev({ i: 1, k: 'endT' }, '18:00'));
  const before = toasts.length;
  await pub.submit();
  assert.strictEqual(toasts[toasts.length - 1], '已发布', toasts.slice(before).join());

  const al = await open('pages/admin/allocate/allocate', { id: 'a_snow' });
  await al.runPreview();
  assert.ok(al.data.preview.stats.assigned > 0);
  await al.commit();
  assert.ok(al.data.d.allocation);
  assert.ok(al.data.d.handover.length >= 1);
  await al.genCode(ev({ id: 'sh1' }));
  assert.match(al.data.d.shifts[0].code, /^\d{6}$/);
  assert.strictEqual(al.data.d.shifts[0].qr.length, 21);
  assert.ok(al.data.ttl > 0 && al.data.ttl <= 61);
  assert.ok(al.data.preview === null);
  al.onUnload();

  // 负责人补签：食堂班次进行中
  const can = await open('pages/admin/allocate/allocate', { id: 'a_canteen' });
  const who = can.data.d.shifts[0].members.find((m) => m.checkin === '未签到');
  can.setHours(ev({ aid: who.aid, name: who.name, hours: 2, started: true }));
  await sleep(30);
  assert.ok(/补签 2h/.test(can.data.d.shifts[0].members.find((m) => m.aid === who.aid).checkin));
  can.onUnload();
  al.copyList();
  assert.ok(/分配名单/.test(global.__clip));

  const rules = await open('pages/rules/rules');
  assert.strictEqual(rules.data.isAdmin, true);
  rules.onPick(Object.assign(ev({ k: 0 }, 16)));
  assert.strictEqual(rules.data.result.consistent, false);
  rules.reset();
  await rules.save();

  const dash = await open('pages/admin/dashboard/dashboard');
  assert.ok(dash.data.d.model.coef.length === 6);

  const mine = await open('pages/mine/mine');
  assert.ok(mine.data.demo.users.length >= 3);
  await mine.resetDemo();
});

test('新同学首次进入：引导填写姓名与课表', async () => {
  await api.call('switchUser', { uid: 'u_fresh' });
  navs.length = 0;
  await open('pages/index/index');
  await sleep(20);
  assert.ok(navs.includes('/pages/welcome/welcome'));
  const w = await open('pages/welcome/welcome');
  await w.next();
  assert.ok(!navs.includes('/pages/busy/busy'), '没填姓名不能进入下一步');
  w.onField(ev({ k: 'name' }, '新同学'));
  w.onField(ev({ k: 'college' }, '管理学院'));
  await w.next();
  assert.ok(navs.includes('/pages/busy/busy'));
  assert.strictEqual((await api.call('me')).user.name, '新同学');

  // 截止后、发布前可以撤回意向
  const act = await open('pages/activity/activity', { id: 'a_tree' });
  act.toggle(ev({ id: 'sh1' }));
  await act.submit();
  await api.call('switchUser', { uid: 'u_admin' });
  await api.call('closeIntent', { id: 'a_tree' });
  await api.call('switchUser', { uid: 'u_fresh' });
  await act.load();
  assert.strictEqual(act.data.d.activity.status.key, 'pending');
  await act.cancel();
  assert.strictEqual(act.data.d.myApp, null);
});
