// 自动生成，请勿直接修改；源文件位于项目根目录 shared/，修改后执行 npm run sync
const CATEGORIES = [
  { key: 'campus', name: '校园劳动' },
  { key: 'elder', name: '敬老助残' },
  { key: 'culture', name: '文化宣讲' },
  { key: 'event', name: '赛会服务' },
  { key: 'edu', name: '支教助学' },
  { key: 'env', name: '环保公益' }
];

const CATEGORY_NAME = CATEGORIES.reduce((m, c) => Object.assign(m, { [c.key]: c.name }), {});

const COLLECTIONS = ['users', 'activities', 'applications', 'assignments', 'checkins', 'settings'];

const CHECKIN_WINDOW_MIN = 30;
const MAX_PREFS = 3;

module.exports = { CATEGORIES, CATEGORY_NAME, COLLECTIONS, CHECKIN_WINDOW_MIN, MAX_PREFS };
