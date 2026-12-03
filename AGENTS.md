# AGENTS.md

- 原生微信小程序 + 微信云开发（可选）。前端 `miniprogram/`，单路由云函数 `cloudfunctions/api`（`{ action, data }`）。
- 业务与算法唯一源码在根目录 `shared/`。`miniprogram/shared` 和 `cloudfunctions/api/shared` 是生成文件，不要直接修改；改完 `shared/` 后执行 `npm run sync`。
- 后端切换：`miniprogram/config.js` 的 `BACKEND`（`local` / `cloud`）。本地模式通过 `services/localServer.js` 在设备上执行同一份 `shared/handlers.js`。
- 所有时间字符串（`YYYY-MM-DDTHH:mm`）统一按北京时间解释，见 `shared/time.js`，不要用 `new Date(str)` 直接解析。
- 样式：`app.wxss` 中的 Liquid Glass 设计系统（`.glass`、`.glass--tint`、`.btn-*`、`.chip`、`.seg`、`.well`）。每个页面顶部放 `<liquid-bg />`。
- 分配必须与提交顺序无关：同分由 `shared/hash.js` 的抽签号决定，改动 `shared/allocate.js` 后要保证 `tests/algo.test.js` 的对拍与顺序无关测试通过。
- `shared/qr.js` 的输出已用 OpenCV 解码验证，`tests/parse.test.js` 里固定了矩阵指纹；改动后需重新用解码器验证再更新指纹。
- tabBar 图标是 `miniprogram/images/tab/*.png`（81×81，必须是 PNG/JPG）。

## Verification
- 语法：`for f in $(fd -e js . miniprogram cloudfunctions shared scripts tests); do node --check "$f"; done`
- 测试：`npm test`（含算法与暴力最优解对拍、端到端流程、页面冒烟测试；可加 `TZ=UTC` 模拟云函数时区）
- 真机：微信开发者工具导入，测试号运行本地模式；云模式需要正式 AppID。
