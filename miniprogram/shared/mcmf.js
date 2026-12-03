// 自动生成，请勿直接修改；源文件位于项目根目录 shared/，修改后执行 npm run sync
// 最小费用最大流（SPFA 增广）。分配问题的 0-1 整数规划约束矩阵是全单模的，
// 因此用网络流求得的整数解就是整数规划的最优解。
function MCMF(n) {
  this.n = n;
  this.head = Array(n).fill(-1);
  this.to = [];
  this.cap = [];
  this.cost = [];
  this.next = [];
}

MCMF.prototype.addEdge = function (u, v, cap, cost) {
  const add = (a, b, c, w) => {
    this.to.push(b);
    this.cap.push(c);
    this.cost.push(w);
    this.next.push(this.head[a]);
    this.head[a] = this.to.length - 1;
  };
  add(u, v, cap, cost);
  add(v, u, 0, -cost);
  return this.to.length - 2;
};

MCMF.prototype.flowOn = function (e) {
  return this.cap[e ^ 1];
};

MCMF.prototype.run = function (s, t) {
  let flow = 0;
  let cost = 0;
  const n = this.n;
  for (;;) {
    const dist = Array(n).fill(Infinity);
    const inq = Array(n).fill(false);
    const pe = Array(n).fill(-1);
    dist[s] = 0;
    const q = [s];
    inq[s] = true;
    while (q.length) {
      const u = q.shift();
      inq[u] = false;
      for (let e = this.head[u]; e !== -1; e = this.next[e]) {
        const v = this.to[e];
        if (this.cap[e] > 0 && dist[u] + this.cost[e] < dist[v]) {
          dist[v] = dist[u] + this.cost[e];
          pe[v] = e;
          if (!inq[v]) {
            inq[v] = true;
            q.push(v);
          }
        }
      }
    }
    if (dist[t] === Infinity) break;
    let f = Infinity;
    for (let v = t; v !== s; v = this.to[pe[v] ^ 1]) f = Math.min(f, this.cap[pe[v]]);
    for (let v = t; v !== s; v = this.to[pe[v] ^ 1]) {
      this.cap[pe[v]] -= f;
      this.cap[pe[v] ^ 1] += f;
    }
    flow += f;
    cost += f * dist[t];
  }
  return { flow, cost };
};

module.exports = MCMF;
