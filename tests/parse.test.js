const test = require('node:test');
const assert = require('node:assert');
const { parseNotice } = require('../shared/parseNotice');
const qr = require('../shared/qr');
const { hash32, codeAt } = require('../shared/hash');
const T = require('../shared/time');

const NOW = T.ms('2026-11-21T10:00');

test('群通知识别：带标签的规范通知', () => {
  const r = parseNotice(`【工学馆西侧树木涂白志愿者招募】
各位同学：
活动时间：11月25日 下午2点-4点
活动地点：工学馆西侧绿化带
招募人数：8人
联系人：张老师 138xxxx
报名截止：11月24日20:00`, NOW);
  assert.strictEqual(r.title, '工学馆西侧树木涂白志愿者招募');
  assert.strictEqual(r.date, '2026-11-25');
  assert.strictEqual(r.startT, '14:00');
  assert.strictEqual(r.endT, '16:00');
  assert.strictEqual(r.location, '工学馆西侧绿化带');
  assert.strictEqual(r.capacity, 8);
  assert.strictEqual(r.contact, '张老师 138xxxx');
  assert.strictEqual(r.deadlineDate, '2026-11-24');
  assert.strictEqual(r.deadlineTime, '20:00');
});

test('群通知识别：口语化通知与跨年日期', () => {
  const r = parseNotice(`扫雪通知
明早有雪，需要15名同学，2026-11-22 06:30~08:00 在体育馆沿线集合，地点：体育馆东门。`, NOW);
  assert.strictEqual(r.title, '扫雪');
  assert.strictEqual(r.date, '2026-11-22');
  assert.strictEqual(r.startT, '06:30');
  assert.strictEqual(r.endT, '08:00');
  assert.strictEqual(r.capacity, 15);
  assert.strictEqual(r.location, '体育馆东门');

  const next = parseNotice('寒假返乡宣讲\n时间：1月10日 9:00至11:30\n地点：线上', NOW);
  assert.strictEqual(next.date, '2027-01-10');
  assert.strictEqual(next.startT, '09:00');
  assert.strictEqual(next.endT, '11:30');

  const pm = parseNotice('图书馆整理\n时间：11.26 晚上6点半到8点\n需5人', NOW);
  assert.strictEqual(pm.date, '2026-11-26');
  assert.strictEqual(pm.startT, '18:30');
  assert.strictEqual(pm.endT, '20:00');
  assert.strictEqual(pm.capacity, 5);
});

test('群通知识别：识别不到的字段不乱填', () => {
  const r = parseNotice('有没有同学周末想去敬老院的，私聊我', NOW);
  assert.strictEqual(r.date, undefined);
  assert.strictEqual(r.startT, undefined);
  assert.strictEqual(r.capacity, undefined);
  assert.deepStrictEqual(parseNotice('', NOW).found, []);
  const d = parseNotice('活动\n时间：10-16 下午', NOW);
  assert.strictEqual(d.startT, undefined);
});

test('二维码：结构正确，矩阵与经解码器验证过的结果一致', () => {
  const m = qr.matrix('246810');
  assert.strictEqual(m.length, 21);
  assert.ok(m.every((row) => row.length === 21 && row.every((c) => c === 0 || c === 1)));
  // 三个定位图案
  [[0, 0], [0, 14], [14, 0]].forEach(([y, x]) => {
    assert.deepStrictEqual(m[y].slice(x, x + 7), [1, 1, 1, 1, 1, 1, 1]);
    assert.deepStrictEqual(m[y + 3].slice(x, x + 7), [1, 0, 1, 1, 1, 0, 1]);
  });
  assert.strictEqual(qr.codewords('246810').length, 26);
  // 以下指纹对应的矩阵已用 OpenCV QRCodeDetector 实际解码验证
  assert.strictEqual(hash32(m.map((r) => r.join('')).join('')), 1763400041);
  assert.throws(() => qr.matrix('123456789012345678'));
});

test('动态签到码：同一分钟内不变，跨分钟变化', () => {
  const t = 1795000000000 - (1795000000000 % 60e3);
  assert.strictEqual(codeAt('s', t), codeAt('s', t + 59e3));
  assert.match(codeAt('s', t), /^\d{6}$/);
  const codes = new Set();
  for (let i = 0; i < 50; i++) codes.add(codeAt('s', t + i * 60e3));
  assert.ok(codes.size >= 49);
  assert.notStrictEqual(codeAt('s', t), codeAt('other', t));
});
