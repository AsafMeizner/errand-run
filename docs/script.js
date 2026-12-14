// Errand Run hub page: reads each shop through its action bridge (the spec's own transport),
// runs the exact planner on the structured results and renders the route. No model in this path.
import { ActionBridgeClient } from "./runtime/action-transport.js";
import { plan, fmt, followOrder } from "./planner.mjs";
import { PEERS, STARTS } from "./peers.js";

export class App {
  static page = null;
  static confirm = null;
}

class Page {
  constructor() {
    this.shops = new Map();
    this.errors = new Map();
    this.selected = new Set();
    this.result = null;
    this.locked = null;
    this.version = 0;
  }

  async readPeer(peer) {
    const client = new ActionBridgeClient(peer.base.replace(/\/$/, "") + "/bridge/action-bridge.html", peer.name);
    try {
      await client.connect();
      const shop = await client.request("execute", { name: "get_shop_state", args: {}, requestId: "r" + Math.random() });
      if (!shop || typeof shop.openMinute !== "number" || typeof shop.closeMinute !== "number") throw new Error("Unexpected reply");
      return shop;
    } finally { client.dispose(); }
  }

  async refresh(ids) {
    await Promise.all(PEERS.filter(p => ids.includes(p.id)).map(async peer => {
      try { this.shops.set(peer.id, await this.readPeer(peer)); this.errors.delete(peer.id); }
      catch (e) { this.shops.delete(peer.id); this.errors.set(peer.id, e.message); }
    }));
  }

  async loadPeers() { await this.refresh(PEERS.map(p => p.id)); this.render(); }

  parseTime(text) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(text || ""));
    if (!m || +m[1] > 23 || +m[2] > 59) return null;
    return +m[1] * 60 + +m[2];
  }

  /** Re-read the chosen shops from their own sites, then plan. Returns {ok, ...} or {ok:false, reason}. */
  async planFor(ids, startText, startId) {
    const t0 = this.parseTime(startText);
    if (t0 === null) return { ok: false, field: "startTime", reason: "Start time must be HH:MM, such as 09:30." };
    const start = STARTS.find(s => s.id === startId) || STARTS[0];
    if (!ids.length) return { ok: false, field: "stops", reason: "Choose at least one errand." };
    if (ids.length > 10) return { ok: false, field: "stops", reason: "At most 10 errands." };
    await this.refresh(ids);
    const stops = [];
    for (const id of ids) {
      const s = this.shops.get(id);
      if (!s) return { ok: false, field: "stops", reason: `No data from ${id}: ${this.errors.get(id) || "unknown stop"}.` };
      stops.push({ id, name: s.name, lat: s.lat, lon: s.lon, open: s.openMinute, close: s.closeMinute, deadline: s.pickupDeadlineMinute, service: s.serviceMinutes });
    }
    const r = plan(start, stops, t0);
    this.version += 1;
    const base = followOrder(start, stops, t0, ids);
    this.result = { ...r, start, t0, ids: [...ids], base };
    this.locked = null;
    this.selected = new Set(ids);
    this.render();
    const nameOf = id => this.shops.get(id).name;
    return {
      ok: true, version: this.version, complete: r.complete, startTime: fmt(t0), startPlace: start.name,
      route: r.timeline.map(t => ({ stop: t.id, name: nameOf(t.id), arrive: fmt(t.arrive), waitMinutes: Math.round(t.wait), start: fmt(t.begin), leave: fmt(t.depart) })),
      dropped: r.dropped.map(d => ({ stop: d.id, name: nameOf(d.id), reason: d.reason })),
      finish: r.timeline.length ? fmt(r.finish) : null, backHome: r.timeline.length ? fmt(r.home) : null,
      inYourListOrder: { fit: base.done.length, of: ids.length },
    };
  }

  /** Save the plan with a run code. Cannot be undone on the page, so the visitor confirms first. */
  lockPlan(expectedVersion) {
    if (!this.result || !this.result.order.length) return { ok: false, reason: "There is no plan to save. Plan a route first." };
    if (expectedVersion !== this.version) return { ok: false, field: "expectedVersion", reason: "The plan changed since you saw it. Read it again." };
    const code = "ER-" + (1000 + (this.version * 37) % 9000);
    this.locked = { code, route: this.result.timeline.map(t => ({ id: t.id, arrive: fmt(t.arrive) })) };
    this.render();
    return { ok: true, code, stops: this.locked.route.length, note: "Saved in this tab only. Nothing was booked at any shop." };
  }

  state() {
    return {
      notice: "The shops are demo sites with synthetic hours, built for this project.",
      starts: STARTS.map(s => ({ id: s.id, name: s.name })),
      peers: PEERS.map(p => {
        const s = this.shops.get(p.id);
        return s ? { id: p.id, name: s.name, errand: s.errand, hours: s.hours, pickupDeadline: s.pickupDeadline, minutesAtCounter: s.serviceMinutes } : { id: p.id, name: p.name, unavailable: this.errors.get(p.id) || "not loaded" };
      }),
      version: this.version,
      currentPlan: this.result ? this.result.timeline.map(t => ({ stop: t.id, arrive: fmt(t.arrive), leave: fmt(t.depart) })) : null,
      saved: this.locked ? this.locked.code : null,
    };
  }

  el(tag, attrs = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (k.startsWith("on")) e[k] = v; else e.setAttribute(k, v); }
    for (const k of kids.flat()) e.append(k instanceof Node ? k : document.createTextNode(k));
    return e;
  }

  render() {
    const list = document.querySelector("#errands");
    if (!list) return;
    list.replaceChildren(...PEERS.map(p => {
      const s = this.shops.get(p.id), err = this.errors.get(p.id);
      const input = this.el("input", { type: "checkbox", id: "e-" + p.id, ...(s ? {} : { disabled: "" }) });
      input.checked = this.selected.has(p.id);
      input.onchange = () => { if (input.checked) this.selected.add(p.id); else this.selected.delete(p.id); this.syncButton(); };
      return this.el("label", { class: "errand" + (s ? "" : " off"), for: "e-" + p.id }, input,
        this.el("span", { class: "errand-body" },
          this.el("strong", {}, s ? s.errand : p.name),
          this.el("span", { class: "meta" }, s ? `${s.name.replace(" (demo peer)", "")} · open ${s.hours} · pickup by ${s.pickupDeadline}` : (err ? "Could not reach this site: " + err : "Reading hours from the site…"))));
    }));
    this.syncButton();
    document.querySelector("#plan").replaceChildren(...this.renderPlan());
  }

  syncButton() { const b = document.querySelector("#go"); if (b) b.disabled = this.selected.size === 0; }

  renderPlan() {
    const r = this.result;
    if (!r) return [this.el("p", { class: "empty" }, "Tick the errands you need, set when you leave, and press Plan. The order is worked out from each shop's own published hours.")];
    const name = id => (this.shops.get(id)?.name || id).replace(" (demo peer)", "");
    const D0 = 6 * 60, D1 = 21 * 60, pct = m => ((Math.min(Math.max(m, D0), D1) - D0) / (D1 - D0) * 100).toFixed(2) + "%";
    const rows = r.timeline.map(t => {
      const s = this.shops.get(t.id);
      return this.el("li", { class: "stop" },
        this.el("div", { class: "when" }, fmt(t.arrive)),
        this.el("div", { class: "what" }, this.el("strong", {}, name(t.id)),
          this.el("span", { class: "meta" }, `${s.errand}. ${t.wait > 0.5 ? `Wait ${Math.round(t.wait)} min for it to open. ` : ""}Leave ${fmt(t.depart)}.`)));
    });
    const gantt = this.el("div", { class: "gantt", role: "img", "aria-label": "Day timeline of shop opening windows and your visits" },
      ...r.ids.map(id => {
        const s = this.shops.get(id), v = r.timeline.find(t => t.id === id);
        const end = Math.min(s.closeMinute, s.pickupDeadlineMinute);
        return this.el("div", { class: "grow" }, this.el("span", { class: "glabel" }, name(id)),
          this.el("div", { class: "gtrack" },
            this.el("i", { class: "win", style: `left:${pct(s.openMinute)};width:calc(${pct(end)} - ${pct(s.openMinute)})` }),
            v ? this.el("i", { class: "visit", style: `left:${pct(v.begin)};width:max(5px, calc(${pct(v.depart)} - ${pct(v.begin)}))` }) : ""));
      }),
      this.el("div", { class: "gaxis" }, ...[6, 9, 12, 15, 18, 21].map(h => this.el("span", { style: `left:${pct(h * 60)}` }, String(h).padStart(2, "0")))));
    const nodes = [
      this.el("h3", {}, r.complete ? `All ${r.order.length} errands fit` : `${r.order.length} of ${r.ids.length} errands fit`),
      this.el("p", { class: "meta" }, `Leave ${r.start.name} at ${fmt(r.t0)}${r.timeline.length ? `, back home by ${fmt(r.home)}` : ""}. Walking.`),
      this.el("p", { class: "vs" }, r.base.done.length < r.order.length ? `Going down your list in order would get ${r.base.done.length} of ${r.ids.length} done. This order gets ${r.order.length}.` : `Going down your list in order also gets ${r.base.done.length} of ${r.ids.length} done, but this order is the earliest finish.`),
      gantt, this.el("ol", { class: "stops" }, rows)];
    if (r.dropped.length) nodes.push(this.el("div", { class: "dropped" }, this.el("h4", {}, "Left out, and why"),
      this.el("ul", {}, r.dropped.map(d => this.el("li", {}, this.el("strong", {}, name(d.id) + ": "), d.reason)))));
    if (r.order.length) nodes.push(this.locked
      ? this.el("p", { class: "locked", role: "status" }, `Saved as ${this.locked.code}. Kept in this tab only; nothing was booked at any shop.`)
      : this.el("button", { class: "secondary", id: "lock", type: "button", onclick: () => this.askLock() }, "Save this plan"));
    return nodes;
  }

  async askLock() {
    const ok = App.confirm ? await App.confirm({ title: "Save this plan?", sentence: "This saves the route in this tab with a run code. It books nothing at any shop.", confirm: "Save plan", decline: "Not now", details: { Errands: this.result.order.length, "Back home by": fmt(this.result.home) } }) : true;
    if (ok) this.lockPlan(this.version);
  }
}

App.page = new Page();

function boot() {
  const starts = document.querySelector("#start-place");
  starts.replaceChildren(...STARTS.map(s => Object.assign(document.createElement("option"), { value: s.id, textContent: s.name })));
  document.querySelector("#go").onclick = async () => {
    const err = document.querySelector("#form-error");
    const r = await App.page.planFor([...App.page.selected], document.querySelector("#start-time").value, starts.value);
    err.textContent = r.ok ? "" : r.reason;
  };
  document.querySelector("#tricky").onclick = async () => {
    document.querySelector("#start-time").value = "12:00";
    const ids = ["bakery", "pharmacy", "cobbler", "post"].filter(id => App.page.shops.has(id));
    const r = await App.page.planFor(ids, "12:00", starts.value);
    document.querySelector("#form-error").textContent = r.ok ? "" : r.reason;
  };
  App.page.render();
  App.page.loadPeers();
}
if (typeof document !== "undefined") boot();
