import { search, usable, hoursFor } from "./osm.mjs";
import { bundle } from "./claim.mjs";
// Errand Run hub page: reads each shop through its action bridge (the spec's own transport),
// runs the exact planner on the structured results and renders the route. No model in this path.
import { ActionBridgeClient } from "./runtime/action-transport.js";
import { plan, fmt, followOrder, travel } from "./planner.mjs";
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
    this.startPoint = null;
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
    await Promise.all(PEERS.filter(p => !p.own && ids.includes(p.id)).map(async peer => {
      try { this.shops.set(peer.id, await this.readPeer(peer)); this.errors.delete(peer.id); }
      catch (e) { this.shops.delete(peer.id); this.errors.set(peer.id, e.message); }
    }));
  }

  async loadPeers() { await this.refresh(PEERS.map(p => p.id)); this.render(); }

  /** Join any agentic site that shares get_shop_state through its bridge. Returns "" or why not. */
  async addShop(address) {
    let url;
    try { url = new URL(address.trim(), location.href); } catch { return "That is not a web address."; }
    if (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname)) return "The address must start with https://.";
    const base = (url.origin + url.pathname).replace(/\/(index\.html)?$/, "");
    if (PEERS.some(p => p.base.replace(/\/$/, "") === base)) return "That shop is already in the list.";
    if (PEERS.length >= 10) return "At most 10 shops.";
    const peer = { id: "added-" + PEERS.length, name: url.host + url.pathname, base };
    let shop;
    try { shop = await this.readPeer(peer); }
    catch (e) { return "Could not read that site's shop data: " + e.message; }
    const minute = v => Number.isFinite(v) && v >= 0 && v <= 1440;
    if (![shop.openMinute, shop.closeMinute, shop.pickupDeadlineMinute, shop.serviceMinutes].every(minute) || !Number.isFinite(shop.lat) || !Number.isFinite(shop.lon) || typeof shop.name !== "string" || typeof shop.errand !== "string") return "That site replied, but not with usable hours and location.";
    PEERS.push({ ...peer, name: shop.name });
    this.shops.set(peer.id, shop);
    this.selected.add(peer.id);
    this.render();
    return "";
  }

  /** A visitor's own errand, typed in: real places work today, without an agentic site. */
  addOwn(name, opens, closes, minutes, where, home) {
    const open = this.parseTime(opens), close = this.parseTime(closes), service = Number(minutes);
    const at = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(where || "");
    if (!name.trim()) return "Give the errand a name.";
    if (open === null || close === null || close <= open) return "Give an opening time and a later closing time.";
    if (!(service >= 1 && service <= 240)) return "Minutes there: 1 to 240.";
    if (!at || Math.abs(+at[1]) > 90 || Math.abs(+at[2]) > 180) return "Paste the place as latitude, longitude, such as 32.8190, 34.9900.";
    if (PEERS.length >= 10) return "At most 10 errands.";
    const from = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(home || "");
    if (from && Math.abs(+from[1]) <= 90 && Math.abs(+from[2]) <= 180) this.startPoint = { id: "own-start", name: "your start", lat: +from[1], lon: +from[2] };
    else if (!this.startPoint) return "Also paste where you start from, as latitude, longitude.";
    // Demo shops are in another town: leave them out of a real run.
    if (travel(STARTS[0], this.startPoint) > 60) for (const p of PEERS) if (!p.own) this.selected.delete(p.id);
    const id = "own-" + PEERS.length, label = name.trim().slice(0, 60);
    PEERS.push({ id, name: label, own: true });
    this.shops.set(id, { name: label, errand: label, lat: +at[1], lon: +at[2], openMinute: open, closeMinute: close, pickupDeadlineMinute: close, serviceMinutes: service, hours: fmt(open) + "-" + fmt(close), pickupDeadline: fmt(close) });
    this.selected.add(id);
    this.render();
    return "";
  }

  parseTime(text) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(text || ""));
    if (!m || +m[1] > 23 || +m[2] > 59) return null;
    return +m[1] * 60 + +m[2];
  }

  /** Re-read the chosen shops from their own sites, then plan. Returns {ok, ...} or {ok:false, reason}. */
  async planFor(ids, startText, startId) {
    const t0 = this.parseTime(startText);
    if (t0 === null) return { ok: false, field: "startTime", reason: "Start time must be HH:MM, such as 09:30." };
    const start = (ids.some(id => id.startsWith("own-")) && this.startPoint) || STARTS.find(s => s.id === startId) || STARTS[0];
    if (!ids.length) return { ok: false, field: "stops", reason: "Choose at least one errand." };
    if (ids.length > 10) return { ok: false, field: "stops", reason: "At most 10 errands." };
    await this.refresh(ids);
    // A shop that shares its opening_hours string is read for the chosen day and departure time, not for "now".
    const day = typeof document !== "undefined" && document.querySelector("#osm-day") ? +document.querySelector("#osm-day").value : (new Date().getDay() + 6) % 7;
    for (const id of ids) {
      const s = this.shops.get(id);
      if (!s || typeof s.openingHours !== "string") continue;
      const spans = hoursFor(s.openingHours, day);
      if (spans === null) return { ok: false, field: "stops", reason: `${s.name} has no hours for that day that can be read with certainty. Untick it, or check with the shop.` };
      const [open, close] = spans.find(([, c]) => c > t0) || spans[spans.length - 1] || [0, 0], end = Math.min(close, 1439);
      this.shops.set(id, { ...s, openMinute: open, closeMinute: end, pickupDeadlineMinute: end, hours: spans.length ? fmt(open) + "-" + fmt(end) : "closed that day", pickupDeadline: fmt(end) });
    }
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
      notice: "Shops marked as demo peers are sites built for this project, with synthetic hours." + (PEERS.some(p => p.own) ? " Errands with an own- id were added by the visitor: typed in, or taken from hours volunteers recorded on OpenStreetMap, which can be wrong. They are not demo shops and have no agentic site." : ""),
      starts: STARTS.map(s => ({ id: s.id, name: s.name })),
      peers: PEERS.map(p => {
        const s = this.shops.get(p.id);
        return s ? { id: p.id, name: s.name, errand: s.errand, hours: s.hours, pickupDeadline: s.pickupDeadline, minutesAtCounter: s.serviceMinutes, ...(s.confirmedByOwner === false ? { warning: "Unconfirmed draft made from OpenStreetMap; nobody at the shop has confirmed these hours." } : {}) } : { id: p.id, name: p.name, unavailable: this.errors.get(p.id) || "not loaded" };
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
          this.el("span", { class: "meta" }, s ? `${s.name.replace(" (demo peer)", "")}${p.id.startsWith("added-") ? " (added by you)" : ""} · open ${s.hours} · pickup by ${s.pickupDeadline}${s.confirmedByOwner === false ? " · draft from OpenStreetMap, not confirmed by the shop" : ""}` : (err ? "Could not reach this site: " + err : "Reading hours from the site…"))));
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
      ...(this.example ? [this.el("p", { class: "note" }, "Example, already run for you: four demo shops with made-up hours, leaving at 12:00. Change anything on the left.")] : []),
      this.el("h3", {}, r.complete ? `All ${r.order.length} errands fit` : `${r.order.length} of ${r.ids.length} errands fit`),
      this.el("p", { class: "meta" }, `Leave ${r.start.name} at ${fmt(r.t0)}${r.timeline.length ? `, back home by ${fmt(r.home)}` : ""}. Walking.`),
      this.el("p", { class: "vs" }, r.base.done.length < r.order.length ? `Going down your list in order would get ${r.base.done.length} of ${r.ids.length} done. This order gets ${r.order.length}.` : `Going down your list in order also gets ${r.base.done.length} of ${r.ids.length} done, and this order gets you home soonest.`),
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
    App.page.example = false;
    const err = document.querySelector("#form-error");
    const r = await App.page.planFor([...App.page.selected], document.querySelector("#start-time").value, starts.value);
    err.textContent = r.ok ? "" : r.reason;
  };
  document.querySelector("#add-shop").onclick = async () => {
    const input = document.querySelector("#shop-url"), status = document.querySelector("#add-status");
    status.textContent = "Reading that site…";
    const why = await App.page.addShop(input.value);
    status.textContent = why || "Added and ticked. Press Plan my run.";
    if (!why) input.value = "";
  };
  document.querySelector("#add-own").onclick = () => {
    const v = id => document.querySelector(id).value;
    const why = App.page.addOwn(v("#own-name"), v("#own-open"), v("#own-close"), v("#own-min"), v("#own-where"), v("#own-from"));
    document.querySelector("#own-status").textContent = why || "Added and ticked. Press Plan my run.";
  };
  wireOsm();
  document.querySelector("#tricky").onclick = async () => {
    App.page.example = false;
    document.querySelector("#start-time").value = "12:00";
    const ids = ["bakery", "pharmacy", "cobbler", "post"].filter(id => App.page.shops.has(id));
    const r = await App.page.planFor(ids, "12:00", starts.value);
    document.querySelector("#form-error").textContent = r.ok ? "" : r.reason;
  };
  App.page.render();
  // Open on a worked example, so the first screen shows what the solver adds. It is labelled as one.
  App.page.loadPeers().then(async () => {
    if (App.page.result || App.page.selected.size || App.page.shops.size < 4) return;
    document.querySelector("#start-time").value = "12:00";
    App.page.example = true;
    await App.page.planFor(["bakery", "pharmacy", "cobbler", "post"], "12:00", starts.value);
  });
}
if (typeof document !== "undefined") boot();

function wireOsm() {
  const $ = id => document.querySelector(id), status = $("#osm-status"), list = $("#osm-results");
  $("#osm-day").value = String((new Date().getDay() + 6) % 7);
  $("#osm-locate").onclick = () => {
    status.textContent = "Asking your browser for your location…";
    navigator.geolocation.getCurrentPosition(
      p => { $("#osm-from").value = p.coords.latitude.toFixed(4) + ", " + p.coords.longitude.toFixed(4); status.textContent = ""; },
      () => { status.textContent = "No location from the browser. Paste latitude, longitude from a map app instead."; });
  };
  let run = 0;
  $("#osm-search").onclick = async () => {
    const at = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec($("#osm-from").value);
    const t0 = App.page.parseTime($("#start-time").value);
    list.replaceChildren();
    if (!at || Math.abs(+at[1]) > 90 || Math.abs(+at[2]) > 180) { status.textContent = "Say where you start: use your location, or paste latitude, longitude."; return; }
    if (t0 === null) { status.textContent = "Set the time you leave first."; return; }
    const mine = ++run;
    status.textContent = "Searching OpenStreetMap…";
    let found;
    try { found = usable(await search($("#osm-kind").value, +at[1], +at[2]), +$("#osm-day").value, t0); }
    catch (e) { if (mine === run) status.textContent = e.message; return; }
    if (mine !== run) return;
    const from = { lat: +at[1], lon: +at[2] }, k = found.skipped;
    const near = found.places.sort((a, b) => travel(from, a) - travel(from, b)).slice(0, 6);
    const n = near.length;
    status.textContent = (n ? `${found.places.length} open after you leave, nearest first. ` : "None found that is open after you leave. ")
      + `Not offered: ${k.noHours} with no hours recorded, ${k.unclear} with hours this page cannot read safely, ${k.closed} closed by then.`;
    list.replaceChildren(...near.map(pl => {
      const el = (t, a, ...kids) => App.page.el(t, a, ...kids);
      const b = el("button", { type: "button", class: "secondary" }, "Add");
      b.onclick = () => {
        const why = App.page.addOwn(found.places.filter(x => x.name === pl.name).length > 1 ? `${pl.name} (${Math.round(travel(from, pl))} min away)` : pl.name, fmt(pl.open), fmt(pl.close), "10", pl.lat.toFixed(6) + ", " + pl.lon.toFixed(6), $("#osm-from").value);
        if (why) { status.textContent = why; return; }
        b.textContent = "Added"; b.disabled = true;
      };
      return el("li", {}, el("span", {}, el("strong", {}, pl.name),
        el("span", { class: "meta" }, `${fmt(pl.open)}-${fmt(pl.close)} · ${Math.round(travel(from, pl))} min walk · `),
        el("a", { href: pl.url, target: "_blank", rel: "noopener" }, "source"), claimButton(pl, status)), b);
    }));
  };
}

function claimButton(place, status) {
  const b = App.page.el("button", { type: "button", class: "linkish claim" }, "Is this your shop? Get its agentic site");
  b.onclick = async () => {
    b.disabled = true;
    try {
      const kind = document.querySelector("#osm-kind"), data = await bundle(place, "Visit the " + kind.selectedOptions[0].text.toLowerCase());
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([data], { type: "application/zip" })), download: "my-shop-agentic-site.zip" });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      status.textContent = "Downloaded. Check the hours in one file, upload the folder to any web host, then add its address above. Steps are in READ-ME-FIRST.txt.";
    } catch (e) { status.textContent = "Could not build the site: " + e.message; }
    b.disabled = false;
  };
  return b;
}
