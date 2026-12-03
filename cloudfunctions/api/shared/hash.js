// 自动生成，请勿直接修改；源文件位于项目根目录 shared/，修改后执行 npm run sync
// 确定性哈希：用于同分抽签（可复核）与动态签到码
const CODE_WINDOW_MS = 60e3;

function hash32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

// 抽签号 0~999：同一活动（种子）下每位同学的号码固定，任何人都能按公式复算
function lot(seed, uid) {
  return hash32(seed + '|' + uid) % 1000;
}

// 动态签到码：每个时间窗一个 6 位码
function codeAt(secret, t) {
  const n = hash32(secret + '|' + Math.floor(t / CODE_WINDOW_MS)) % 1000000;
  return ('000000' + n).slice(-6);
}

module.exports = { CODE_WINDOW_MS, hash32, lot, codeAt };
