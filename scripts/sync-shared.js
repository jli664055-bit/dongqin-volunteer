// shared/ 是唯一源码，同步到小程序与云函数目录（两者都无法引用项目外的文件）
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const src = path.join(root, 'shared');
const targets = ['miniprogram/shared', 'cloudfunctions/api/shared'].map((p) => path.join(root, p));

targets.forEach((dir) => {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.readdirSync(src).filter((f) => f.endsWith('.js')).forEach((f) => {
    const body = fs.readFileSync(path.join(src, f), 'utf8');
    fs.writeFileSync(path.join(dir, f), '// 自动生成，请勿直接修改；源文件位于项目根目录 shared/，修改后执行 npm run sync\n' + body);
  });
  console.log('synced ->', path.relative(root, dir));
});
