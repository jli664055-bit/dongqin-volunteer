// 自动生成，请勿直接修改；源文件位于项目根目录 shared/，修改后执行 npm run sync
// 所有时间字符串统一按北京时间 (UTC+8) 解释，保证本地模拟器与云函数（UTC 时区）计算一致
const TZ = 8 * 3600e3;
const HOUR = 3600e3;
const DAY = 24 * HOUR;
const BLOCKS = [[8, 10], [10, 12], [12, 14], [14, 16], [16, 18], [18, 20], [20, 22]];
const BLOCK_LABELS = BLOCKS.map(([a, b]) => `${a}-${b}点`);
const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

const pad = (n) => (n < 10 ? '0' + n : '' + n);

function parts(t) {
  const d = new Date(t + TZ);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), w: (d.getUTCDay() + 6) % 7 };
}

function ms(s) {
  if (typeof s === 'number') return s;
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(s || '');
  if (!m) throw new Error('时间格式错误：' + s);
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - TZ;
}

function toStr(t) {
  const p = parts(t);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}`;
}

function dayStart(t) {
  const p = parts(t);
  return Date.UTC(p.y, p.m - 1, p.d) - TZ;
}

function hours(a, b) {
  return (ms(b) - ms(a)) / HOUR;
}

function overlaps(a1, a2, b1, b2) {
  return ms(a1) < ms(b2) && ms(b1) < ms(a2);
}

// busy: 课表忙碌格子，形如 '周序号-时段序号'，例如 '0-1' 表示周一 10-12 点有课
function busyOverlapHours(busy, start, end) {
  const set = new Set(busy || []);
  const s = ms(start);
  const e = ms(end);
  let total = 0;
  for (let d = dayStart(s); d < e; d += DAY) {
    const w = parts(d).w;
    BLOCKS.forEach(([a, b], i) => {
      if (!set.has(w + '-' + i)) return;
      total += Math.max(0, Math.min(e, d + b * HOUR) - Math.max(s, d + a * HOUR));
    });
  }
  return total / HOUR;
}

// 班次时间中不与课表冲突的比例，0~1
function coverage(busy, start, end) {
  const dur = hours(start, end);
  if (dur <= 0) return 0;
  return Math.max(0, 1 - busyOverlapHours(busy, start, end) / dur);
}

function fmtTime(t) {
  const p = parts(ms(t));
  return `${pad(p.h)}:${pad(p.mi)}`;
}

function fmtDate(t) {
  const p = parts(ms(t));
  return `${p.m}月${p.d}日 ${WEEKDAYS[p.w]}`;
}

function fmtRange(a, b) {
  const sameDay = dayStart(ms(a)) === dayStart(ms(b));
  return `${fmtDate(a)} ${fmtTime(a)}-${sameDay ? fmtTime(b) : fmtDate(b) + ' ' + fmtTime(b)}`;
}

module.exports = { TZ, HOUR, DAY, BLOCKS, BLOCK_LABELS, WEEKDAYS, pad, parts, ms, toStr, dayStart, hours, overlaps, busyOverlapHours, coverage, fmtTime, fmtDate, fmtRange };
