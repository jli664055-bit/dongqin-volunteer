const api = require('../../../services/api');
const { run, pct, fix } = require('../../../utils/ui');

Page({
  data: { d: null },
  async onShow() {
    const d = await run(api.call('dashboard'));
    if (!d) return;
    d.t = { first: pct(d.totals.firstChoiceRate), checkin: pct(d.totals.checkinRate), attendance: pct(d.attendanceRate) };
    if (d.model) {
      d.model.r2Text = fix(d.model.r2, 3);
      d.model.rmseText = fix(d.model.rmse, 2);
      d.model.coef.forEach((c) => (c.text = (c.value >= 0 ? '+' : '') + fix(c.value, 2)));
      const max = Math.max(1, ...d.model.fitted.map((f) => Math.max(f.actual, f.predicted)));
      d.model.fitted.forEach((f) => {
        f.a = Math.round((f.actual / max) * 100);
        f.p = Math.round((f.predicted / max) * 100);
        f.pText = fix(f.predicted, 1);
      });
    }
    this.setData({ d });
  }
});
