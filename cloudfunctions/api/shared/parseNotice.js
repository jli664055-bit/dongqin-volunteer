// 自动生成，请勿直接修改；源文件位于项目根目录 shared/，修改后执行 npm run sync
// 从群通知原文中识别活动名称、日期、时间段、地点、人数、联系人、报名截止时间
// 识别不到的字段不返回，由录入人手动补充；识别结果必须人工核对
const T = require('./time');

const DATE_RES = [
  /(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/,
  /()(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/,
  /(?:^|[^\d.])()(\d{1,2})[./](\d{1,2})(?![\d.:：])/
];
const AP = '(上午|下午|晚上|中午|早上|凌晨|傍晚)?';
const CLOCK = '(\\d{1,2})(?:([:：点时])(\\d{1,2}|半)?分?|())';
const RANGE_RE = new RegExp(AP + '\\s*' + CLOCK + '\\s*(?:-|—|–|－|~|～|至|到)+\\s*' + AP + '\\s*' + CLOCK);
const SINGLE_RE = new RegExp(AP + '\\s*(\\d{1,2})[:：点时](\\d{1,2}|半)?');

function findDate(text, now) {
  for (const re of DATE_RES) {
    const m = re.exec(text);
    if (!m) continue;
    const mo = +m[2];
    const d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) continue;
    let y = m[1] ? +m[1] : T.parts(now).y;
    // 没写年份且日期已过去一个月以上，按明年处理
    if (!m[1] && Date.UTC(y, mo - 1, d) - T.TZ < now - 30 * T.DAY) y++;
    return { date: `${y}-${T.pad(mo)}-${T.pad(d)}`, index: m.index, length: m[0].length };
  }
  return null;
}

function hour(h, ap) {
  h = +h;
  if (/下午|晚上|傍晚/.test(ap || '') && h < 12) return h + 12;
  if (/中午/.test(ap || '') && h < 11) return h + 12;
  return h;
}

const hm = (h, m) => `${T.pad(Math.min(23, h))}:${T.pad(m === '半' ? 30 : Math.min(59, +m || 0))}`;

function findRange(text) {
  let rest = text;
  for (let guard = 0; guard < 20; guard++) {
    const m = RANGE_RE.exec(rest);
    if (!m) return null;
    // 至少一侧带有 ":" 或 "点"，避免把 "10-16" 这类日期误认成时间
    if (m[3] || m[8]) {
      const h1 = hour(m[2], m[1]);
      let h2 = hour(m[7], m[6] || m[1]);
      if (h2 <= h1 && h2 < 12) h2 += 12;
      if (h1 <= 23 && h2 <= 24) return { startT: hm(h1, m[4]), endT: hm(h2, m[9]) };
    }
    rest = rest.slice(m.index + m[0].length);
  }
  return null;
}

function labeled(text, labels, stop) {
  const m = new RegExp(`(?:${labels})\\s*[:：]\\s*([^\\n${stop || '，。；;'}]+)`).exec(text);
  return m ? m[1].trim() : '';
}

function parseNotice(raw, now) {
  const text = String(raw || '').replace(/\r/g, '');
  const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);
  const out = {};
  const found = [];
  if (!lines.length) return { found };

  let title = labeled(text, '活动名称|活动主题|主题|名称');
  if (!title) {
    const b = /【([^】]{2,40})】/.exec(lines[0]);
    title = b ? b[1] : lines[0].replace(/^[#\s\d、.．*＊@]+/, '').replace(/[：:！!。~～]+$/, '');
    if (/^(各位|同学们|大家好|通知|志愿者招募)[，,：:！!\s]*$/.test(title) && lines[1]) title = lines[1];
  }
  title = title.replace(/(招募)?通知$/, '').trim().slice(0, 40);
  if (title) {
    out.title = title;
    found.push('名称');
  }

  // 报名截止时间单独识别，并从正文中去掉，避免被当成活动时间
  const dl = /(?:报名|意向)?截止(?:时间|日期)?[^\n]*/.exec(text);
  let body = text;
  if (dl) {
    const d = findDate(dl[0], now);
    if (d) {
      out.deadlineDate = d.date;
      const t = SINGLE_RE.exec(dl[0].slice(d.index + d.length));
      out.deadlineTime = t ? hm(hour(t[2], t[1]), t[3]) : '22:00';
      found.push('截止时间');
    }
    body = text.replace(dl[0], '');
  }

  const timeLine = (/(?:活动时间|服务时间|集合时间|时间|日期)\s*[:：][^\n]*/.exec(body) || [])[0];
  const d = (timeLine && findDate(timeLine, now)) || findDate(body, now);
  if (d) {
    out.date = d.date;
    found.push('日期');
  }
  const r = (timeLine && findRange(timeLine)) || findRange(body);
  if (r) {
    Object.assign(out, r);
    found.push('时间段');
  }

  const location = labeled(body, '活动地点|服务地点|集合地点|地点|地址');
  if (location) {
    out.location = location.slice(0, 40);
    found.push('地点');
  }
  const contact = labeled(body, '联系人|负责人|联系方式|咨询', '。；;');
  if (contact) {
    out.contact = contact.slice(0, 40);
    found.push('联系人');
  }
  const org = labeled(body, '主办单位|主办方|组织单位|发布单位|主办');
  if (org) {
    out.org = org.slice(0, 30);
    found.push('发布单位');
  }
  const c = /(?:招募|需要|共需|需|人数|名额)[^\d\n]{0,8}(\d{1,3})\s*(?:人|名|位)/.exec(body) || /(\d{1,3})\s*(?:人|名|位)(?:志愿者|同学)/.exec(body);
  if (c && +c[1] > 0) {
    out.capacity = +c[1];
    found.push('人数');
  }
  out.found = found;
  return out;
}

module.exports = { parseNotice };
