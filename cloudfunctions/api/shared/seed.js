// 自动生成，请勿直接修改；源文件位于项目根目录 shared/，修改后执行 npm run sync
// 示例数据：仅用于本地演示和答辩展示，正式推广前请清空并录入真实活动
const T = require('./time');

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SURNAMES = ['王', '李', '张', '刘', '陈', '杨', '赵', '黄', '周', '吴', '徐', '孙', '马', '朱', '胡', '郭', '何', '林'];
const COLLEGES = ['管理学院', '控制工程学院', '计算机与通信工程学院', '资源与材料学院', '数学与统计学院', '经济学院', '语言学院'];

function buildSeed(now) {
  const r = rng(20261121);
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const d0 = T.dayStart(now);
  const at = (day, hm) => {
    const [h, m] = hm.split(':').map(Number);
    return T.toStr(d0 + day * T.DAY + h * T.HOUR + m * 60e3);
  };
  const roundMin = (t) => T.toStr(Math.round(t / 300e3) * 300e3);
  const randomBusy = () => {
    const out = [];
    for (let w = 0; w < 5; w++) for (let b = 0; b < 5; b++) if (r() < 0.45) out.push(`${w}-${b}`);
    return out;
  };

  const users = [
    { _id: 'u_me', name: '演示同学（你）', college: '管理学院', studentNo: '2024000', role: 'student', busy: ['0-0', '0-1', '1-2', '2-0', '3-1', '4-2'], subs: ['campus', 'elder'], baseHours: 6, baseAssigned: 3, baseAttended: 3 },
    { _id: 'u_admin', name: '志愿通管理员', college: '管理学院', studentNo: '', role: 'admin', busy: [], subs: [] }
  ];
  for (let i = 1; i <= 36; i++) {
    const assigned = int(0, 8);
    users.push({
      _id: 's' + T.pad(i),
      name: `${pick(SURNAMES)}同学${T.pad(i)}`,
      college: pick(COLLEGES),
      studentNo: '',
      role: 'student',
      busy: randomBusy(),
      subs: [],
      baseHours: int(0, 30),
      baseAssigned: assigned,
      baseAttended: Math.min(assigned, Math.round(assigned * (0.6 + r() * 0.4)))
    });
  }
  const mocks = users.filter((u) => /^s\d+$/.test(u._id)).map((u) => u._id);

  const base = { codes: {}, createdBy: 'u_admin', allocated: false, overbookRate: 0, maxShiftsPerPerson: 1, toolName: '', toolPerPerson: 0, contact: '' };
  const act = (o) => Object.assign({}, base, o);
  const activities = [
    act({
      _id: 'a_snow',
      title: '校园扫雪除冰（应急排班）',
      category: 'campus',
      org: '后勤服务中心 · 校团委',
      source: '校团委志愿者群',
      location: '校六宿舍东北侧、体育馆沿线道路',
      description: '降雪后清理主干道积雪与暗冰。先推表层厚雪再撬压实冰层，注意防滑保暖。相邻班次请按交接安排当面交接工具。',
      publishAt: T.toStr(now - 2 * T.DAY),
      deadline: T.toStr(now - T.HOUR),
      maxShiftsPerPerson: 2,
      overbookRate: 0.15,
      toolName: '铁锹',
      toolPerPerson: 1,
      shifts: [
        { id: 'sh1', name: '早班', start: at(1, '06:30'), end: at(1, '08:00'), capacity: 5 },
        { id: 'sh2', name: '上午班', start: at(1, '08:00'), end: at(1, '10:00'), capacity: 5 },
        { id: 'sh3', name: '午间班', start: at(1, '12:00'), end: at(1, '14:00'), capacity: 4 },
        { id: 'sh4', name: '下午班', start: at(1, '16:00'), end: at(1, '18:00'), capacity: 4 }
      ]
    }),
    act({
      _id: 'a_tree',
      title: '工学馆西侧树木涂白护绿',
      category: 'campus',
      org: '管理学院团委',
      source: '管理学院志愿者2群',
      location: '工学馆西侧绿化带',
      description: '清理树干底部杂草浮土，由下往上均匀涂刷涂白剂，完成后逐棵复查补刷。',
      publishAt: T.toStr(now - T.DAY),
      deadline: at(2, '22:00'),
      toolName: '毛刷',
      toolPerPerson: 1,
      shifts: [
        { id: 'sh1', name: '第一批', start: at(4, '14:00'), end: at(4, '16:00'), capacity: 4 },
        { id: 'sh2', name: '第二批', start: at(4, '16:00'), end: at(4, '18:00'), capacity: 4 }
      ]
    }),
    act({
      _id: 'a_poem',
      title: '长城脚下经典诗词诵读志愿者',
      category: 'culture',
      org: '校团委 · 中国长城博物馆',
      source: '青协公众号推文',
      location: '山海关中国长城博物馆',
      offCampus: true,
      description: '协助现场签到、方阵整队与民俗体验引导，并参与集体诵读。统一乘车前往。',
      publishAt: T.toStr(now - 6 * T.HOUR),
      deadline: at(3, '20:00'),
      shifts: [{ id: 'sh1', name: '全天', start: at(6, '07:30'), end: at(6, '12:00'), capacity: 10 }]
    }),
    act({
      _id: 'a_lib',
      title: '图书馆书库整理与上架',
      category: 'campus',
      org: '图书馆读者服务部',
      source: '图书馆勤工助学群',
      location: '图书馆三层书库',
      description: '按索书号整理归位图书，清点破损图书并登记。',
      publishAt: T.toStr(now - 3 * T.HOUR),
      deadline: at(1, '22:00'),
      shifts: [
        { id: 'sh1', name: '周中晚', start: at(2, '18:00'), end: at(2, '20:00'), capacity: 6 },
        { id: 'sh2', name: '次日晚', start: at(3, '18:00'), end: at(3, '20:00'), capacity: 6 }
      ]
    }),
    act({
      _id: 'a_elder',
      title: '社区养老服务站陪伴助老',
      category: 'elder',
      org: '青年志愿者协会',
      source: '青协志愿者总群',
      location: '海港区社区养老服务站',
      offCampus: true,
      description: '陪老人聊天、教用智能手机、协助组织文体活动。',
      publishAt: T.toStr(now - 2 * T.HOUR),
      deadline: at(5, '20:00'),
      shifts: [{ id: 'sh1', name: '上午', start: at(7, '09:00'), end: at(7, '11:30'), capacity: 8 }]
    }),
    act({
      _id: 'a_canteen',
      title: '食堂"光盘行动"文明用餐引导',
      category: 'env',
      org: '饮食服务中心',
      source: '校学生会通知群',
      location: '第一食堂',
      description: '在餐具回收处引导同学分类回收餐具、倡导光盘。',
      publishAt: T.toStr(now - 5 * T.DAY),
      deadline: T.toStr(now - 3 * T.DAY),
      allocated: true,
      codes: { sh1: 'demo-canteen-secret' },
      shifts: [{ id: 'sh1', name: '本班次', start: roundMin(now - 30 * 60e3), end: roundMin(now + 90 * 60e3), capacity: 6 }]
    }),
    act({
      _id: 'a_sort',
      title: '宿舍区垃圾分类督导',
      category: 'env',
      org: '后勤服务中心',
      source: '校团委志愿者群',
      location: '校三、校四宿舍垃圾投放点',
      description: '投放高峰时段督导分类投放。',
      publishAt: T.toStr(now - 16 * T.DAY),
      deadline: T.toStr(now - 12 * T.DAY),
      allocated: true,
      shifts: [{ id: 'sh1', name: '晚高峰', start: at(-10, '19:00'), end: at(-10, '21:00'), capacity: 6 }]
    }),
    act({
      _id: 'a_welcome',
      title: '研究生新生报到引导',
      category: 'event',
      org: '研究生工作部',
      source: '各学院学生会群',
      location: '东门 · 报到大厅',
      description: '引导新生报到、搬运行李。',
      publishAt: T.toStr(now - 28 * T.DAY),
      deadline: T.toStr(now - 22 * T.DAY),
      allocated: true,
      shifts: [{ id: 'sh1', name: '上午', start: at(-20, '08:30'), end: at(-20, '11:30'), capacity: 8 }]
    })
  ];

  const applications = [];
  const apply = (actId, uid, prefs, t) => applications.push({ _id: `${actId}__${uid}`, activityId: actId, uid, prefs, note: '', createdAt: t, updatedAt: t });
  const shuffled = (arr) => arr.map((x) => [r(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);

  shuffled(mocks).slice(0, 30).forEach((uid) => {
    const n = int(1, 3);
    apply('a_snow', uid, shuffled(['sh1', 'sh2', 'sh3', 'sh4']).slice(0, n), now - int(2, 40) * T.HOUR);
  });
  shuffled(mocks).slice(0, 7).forEach((uid) => apply('a_tree', uid, shuffled(['sh1', 'sh2']).slice(0, int(1, 2)), now - int(1, 20) * T.HOUR));
  shuffled(mocks).slice(0, 9).forEach((uid) => apply('a_poem', uid, ['sh1'], now - int(1, 5) * T.HOUR));
  shuffled(mocks).slice(0, 4).forEach((uid) => apply('a_lib', uid, shuffled(['sh1', 'sh2']).slice(0, int(1, 2)), now - T.HOUR));

  const assignments = [];
  const checkins = [];
  const assign = (actId, uid, shiftId, score) => {
    const id = `as_${actId}_${uid}`;
    assignments.push({ _id: id, activityId: actId, shiftId, uid, score, parts: {}, rank: 0, status: 'assigned', createdAt: now });
    return id;
  };
  const doneShift = (actId, members, shift, hours) => {
    members.forEach((uid, i) => {
      apply(actId, uid, ['sh1'], T.ms(shift.start) - 5 * T.DAY);
      const id = assign(actId, uid, 'sh1', 0.6 + r() * 0.3);
      if (i === members.length - 1 && uid !== 'u_me') return;
      checkins.push({ _id: id, assignmentId: id, uid, activityId: actId, shiftId: 'sh1', inAt: T.ms(shift.start) - 5 * 60e3, outAt: T.ms(shift.end) + 3 * 60e3, inPhoto: '', outPhoto: '', hours });
    });
  };
  doneShift('a_sort', ['u_me'].concat(mocks.slice(0, 5)), activities[6].shifts[0], 2);
  doneShift('a_welcome', ['u_me'].concat(mocks.slice(5, 12)), activities[7].shifts[0], 3);

  ['u_me'].concat(mocks.slice(12, 17)).forEach((uid) => {
    apply('a_canteen', uid, ['sh1'], now - 4 * T.DAY);
    assign('a_canteen', uid, 'sh1', 0.7);
  });
  activities[5].allocation = { computedAt: now - 3 * T.DAY, stats: { applicants: 6, capacity: 6, assigned: 6, fillRate: 1, firstChoiceRate: 1, avgScore: 0.7 }, waitlist: [], rejected: [] };
  activities[6].allocation = { computedAt: now - 12 * T.DAY, stats: {}, waitlist: [], rejected: [] };
  activities[7].allocation = { computedAt: now - 22 * T.DAY, stats: {}, waitlist: [], rejected: [] };

  // 往期活动归档（用于报名人数回归），由一个已知规律加噪声生成，替换为真实台账后模型会自动重训
  const TEMPLATES = [
    ['campus', '校园清扫志愿', false],
    ['campus', '运动会场地布置', false],
    ['elder', '敬老院慰问演出', true],
    ['culture', '博物馆讲解志愿', true],
    ['event', '校园马拉松赛道服务', false],
    ['edu', '周末社区小学课业辅导', true],
    ['env', '海滩净滩行动', true],
    ['campus', '考试周自习室秩序维护', false]
  ];
  for (let i = 0; i < 24; i++) {
    const [cat, name, off] = TEMPLATES[i % TEMPLATES.length];
    const dayOff = -int(30, 150);
    const startH = pick(['06:30', '08:00', '09:00', '14:00', '18:30']);
    const dur = pick([1.5, 2, 3, 4]);
    const lead = int(1, 10);
    const s = T.ms(at(dayOff, startH));
    const w = T.parts(s).w;
    const early = T.parts(s).h < 8 ? 1 : 0;
    const applicants = Math.max(2, Math.round(4 + 6 * (w >= 5 ? 1 : 0) + 2 * dur + 0.9 * lead - 3 * (off ? 1 : 0) - 5 * early + (r() - 0.5) * 4));
    const capacity = int(5, 12);
    const assigned = Math.min(applicants, capacity);
    activities.push({
      _id: 'h' + T.pad(i + 1),
      archived: true,
      title: `${name}（往期）`,
      category: cat,
      org: '历史台账导入',
      source: '',
      location: '',
      offCampus: off,
      publishAt: T.toStr(s - lead * T.DAY),
      deadline: T.toStr(s - T.DAY),
      allocated: true,
      shifts: [{ id: 'sh1', name: '班次', start: T.toStr(s), end: T.toStr(s + dur * T.HOUR), capacity }],
      applicants,
      assignedTotal: assigned,
      attendedTotal: Math.round(assigned * (0.78 + r() * 0.17))
    });
  }

  return { users, activities, applications, assignments, checkins, settings: [] };
}

module.exports = { buildSeed };
