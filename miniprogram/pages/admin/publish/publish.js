const api = require('../../../services/api');
const { run, pct, fix } = require('../../../utils/ui');
const { CATEGORIES } = require('../../../shared/constants');
const T = require('../../../shared/time');
const { parseNotice } = require('../../../shared/parseNotice');

const day = (offset) => T.toStr(T.dayStart(Date.now()) + offset * T.DAY).slice(0, 10);
const newShift = (i, date) => ({ name: `班次${i + 1}`, date: date || day(3), startT: '14:00', endT: '16:00', capacity: 5 });

Page({
  data: {
    cats: CATEGORIES,
    catIdx: 0,
    raw: '',
    form: { title: '', org: '', source: '', location: '', description: '', contact: '', offCampus: false, maxShiftsPerPerson: 1, overbookRate: 0, toolName: '', toolPerPerson: 0 },
    deadlineDate: day(1),
    deadlineTime: '22:00',
    shifts: [newShift(0)],
    advice: null
  },
  onRaw(e) {
    this.setData({ raw: e.detail.value });
  },
  // 粘贴群通知原文，自动识别名称、时间、地点、人数等并填入表单
  recognize() {
    const r = parseNotice(this.data.raw, Date.now());
    if (!r.found.length) return wx.showToast({ title: '没有识别到有效信息，请手动填写', icon: 'none' });
    const patch = { advice: null };
    ['title', 'location', 'contact', 'org'].forEach((k) => r[k] && (patch['form.' + k] = r[k]));
    if (!this.data.form.description) patch['form.description'] = this.data.raw.trim().slice(0, 1000);
    if (r.date) patch['shifts[0].date'] = r.date;
    if (r.startT) {
      patch['shifts[0].startT'] = r.startT;
      patch['shifts[0].endT'] = r.endT;
    }
    if (r.capacity) patch['shifts[0].capacity'] = r.capacity;
    if (r.deadlineDate) {
      patch.deadlineDate = r.deadlineDate;
      patch.deadlineTime = r.deadlineTime;
    } else if (r.date) {
      // 通知里没写截止时间：默认活动前一天 22:00
      const prev = T.toStr(T.ms(r.date + 'T00:00') - T.DAY).slice(0, 10);
      if (prev >= day(0)) {
        patch.deadlineDate = prev;
        patch.deadlineTime = '22:00';
      }
    }
    this.setData(patch);
    wx.showModal({ title: '已识别并填入', content: `${r.found.join('、')}。自动识别可能有误，请逐项核对后再发布。`, showCancel: false });
  },
  onField(e) {
    this.setData({ ['form.' + e.currentTarget.dataset.k]: e.detail.value, advice: null });
  },
  onSwitch(e) {
    this.setData({ 'form.offCampus': e.detail.value, advice: null });
  },
  onCat(e) {
    this.setData({ catIdx: +e.detail.value });
  },
  onDeadline(e) {
    this.setData({ [e.currentTarget.dataset.k]: e.detail.value });
  },
  onShift(e) {
    const { i, k } = e.currentTarget.dataset;
    this.setData({ [`shifts[${i}].${k}`]: e.detail.value, advice: null });
  },
  addShift() {
    const last = this.data.shifts[this.data.shifts.length - 1];
    this.setData({ shifts: this.data.shifts.concat([Object.assign(newShift(this.data.shifts.length, last.date), { startT: last.endT, endT: last.endT })]) });
  },
  delShift(e) {
    if (this.data.shifts.length === 1) return;
    this.setData({ shifts: this.data.shifts.filter((_, i) => i !== +e.currentTarget.dataset.i) });
  },
  payload() {
    const f = this.data.form;
    return Object.assign({}, f, {
      category: CATEGORIES[this.data.catIdx].key,
      deadline: `${this.data.deadlineDate}T${this.data.deadlineTime}`,
      maxShiftsPerPerson: +f.maxShiftsPerPerson || 1,
      overbookRate: (+f.overbookRate || 0) / 100,
      toolPerPerson: +f.toolPerPerson || 0,
      shifts: this.data.shifts.map((s, i) => ({ id: 'sh' + (i + 1), name: s.name, start: `${s.date}T${s.startT}`, end: `${s.date}T${s.endT}`, capacity: +s.capacity }))
    });
  },
  async predict() {
    const r = await run(api.call('predict', { activity: this.payload() }), '预测中');
    if (!r) return;
    this.setData({
      advice: {
        predicted: Math.round(r.predicted),
        need: r.need,
        admit: r.admit,
        overbook: pct(r.overbookRate),
        overbookNum: Math.round(r.overbookRate * 100),
        attendance: pct(r.attendanceRate),
        tools: r.tools,
        r2: fix(r.r2),
        text: r.advice
      }
    });
  },
  applyAdvice() {
    this.setData({ 'form.overbookRate': this.data.advice.overbookNum });
    wx.showToast({ title: '已填入冗余比例', icon: 'none' });
  },
  async submit() {
    const r = await run(api.call('publishActivity', { activity: this.payload() }), '发布中');
    if (!r) return;
    wx.showToast({ title: '已发布' });
    setTimeout(() => wx.navigateBack(), 600);
  }
});
