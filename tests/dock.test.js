// The edge dock (dock.js): the chip sits in a tray behind a tab on the screen's edge. A tap on the tab opens the
// tray, a drag moves the tab (and past the middle, over to the other edge), its place is kept for every card, a
// paying card peeks the chip out, and another game can share the dock in either load order. data-dock="off" keeps
// the corner chip.
// Run: node --test tests/*.test.js
"use strict";
const test = require("node:test");
const assert = require("node:assert");
const vm = require("node:vm");

const { KEY, DOCK, Node, page, openSettings } = require("./harness");

const NOW = new Date(2026, 9, 12, 10).getTime();          // 2026-10-12, a Monday
const PLACE_KEY = "kd-dock-place";
const UPRIGHT = [360, 740], SIDEWAYS = [740, 360];
const byClass = (root, c) => root.all((n) => n.classList.contains(c));
const one = (root, c) => byClass(root, c)[0];
const stored3 = (over) => ({ [KEY]: JSON.stringify(Object.assign(
  { v: 3, coins: 7, earned: 7, seen: {}, inv: {}, placed: [], next: 1, days: {}, maps: ["home"], at: "home" }, over)) });
const docks = (win) => byClass(win.document.body, "kd-dock");
const rail = (win) => one(win.document.body, "kd-rail");
const tabOf = (win) => one(win.document.body, "kd-tab");
const topOf = (win) => parseFloat(rail(win).style.top);
const isOpen = (win) => rail(win).classList.contains("kd-out");
const side = (win) => (one(win.document.body, "kd-dock").classList.contains("kd-left") ? "left" : "right");

/** A page at phone size with the garden mounted in a slot (answered as card `card`, if given); returns
 *  { win, slot, stored }. data: more of the slot's data- attributes. */
function card(stored, { card: id, data, screen = UPRIGHT, reduceMotion } = {}) {
  const win = page(stored, { now: NOW, screen, reduceMotion });
  const slot = mountOn(win, id, data);
  return { win, slot, stored };
}
function mountOn(win, id, data) {
  const slot = new Node("div");
  slot.dataset.kg = "garden";
  if (id != null) slot.dataset.card = String(id);
  Object.assign(slot.dataset, data);
  win.document.body.append(slot);
  win.KanpekiGarden.mount(slot);
  return slot;
}
/** A finger on the tab: down at x, y, then through each [x, y] of `path`, and up at the last. */
function drag(win, x, y, path = [], type = "pointerup") {
  const tab = tabOf(win);
  tab.fire("pointerdown", { pointerId: 1, clientX: x, clientY: y });
  for (const [px, py] of path) tab.fire("pointermove", { pointerId: 1, clientX: px, clientY: py });
  const [ex, ey] = path.length ? path[path.length - 1] : [x, y];
  tab.fire(type, { pointerId: 1, clientX: ex, clientY: ey });
}
/** A tap on the tab: down and up where it is, then the click the page sends after. */
function tap(win) {
  drag(win, 350, topOf(win) + 29);
  tabOf(win).click();
}
/** Another game on the card, with its own copy of dock.js run first; returns its handle and what it heard. */
function otherGame(win, order = 1) {
  vm.runInContext(DOCK, win);
  const chip = win.document.createElement("button");
  chip.className = "other-chip";
  const heard = [];
  const handle = win.EdgeDock.attach({ id: "other", chip, order, label: "Other" });
  handle.on((type, where) => { if (type !== "settled") heard.push([type, where.side, where.open]); });
  return { handle, chip, heard };
}
const placeOf = (stored) => JSON.parse(stored[PLACE_KEY]);

test("the chip goes in the dock's tray, not the slot; the tab sits on the right edge near the bottom", () => {
  const { win, slot } = card(stored3({}));
  assert.strictEqual(docks(win).length, 1);
  assert.strictEqual(byClass(slot, "kg-chip").length, 0);
  const chip = one(one(win.document.body, "kd-tray"), "kg-chip");
  assert.strictEqual(one(chip, "kg-chip-n").textContent, "7");
  assert.strictEqual(side(win), "right");
  assert.strictEqual(topOf(win), 740 - 12 - 58);              // as low as the 12 px margin lets it go
  assert.ok(!isOpen(win));
  const tab = tabOf(win);
  assert.deepStrictEqual([tab.tagName, tab.type, tab.attrs["aria-label"], tab.attrs["aria-expanded"]],
    ["button", "button", "にわの タブ", "false"]);
  // a 44 x 58 target with 28 px drawn, see-through while it waits; AnkiDroid's own button style pinned; no swipes
  const css = win.document.getElementById("kd-style").textContent;
  const rule = /\.kd-tab\{([^}]*)\}/.exec(css)[1];
  for (const p of ["width:44px", "height:58px", "margin:0", "box-sizing:border-box", "appearance:none", "touch-action:none"]) {
    assert.ok(rule.includes(p), p);
  }
  assert.match(css, /\.kd-pill\{[^}]*width:28px;height:58px;[^}]*border:1px solid var\(--kd-line\)[^}]*opacity:\.8/);
  assert.match(css, /--kd-line:#d6d3ce/);
  assert.match(css, /\.kd-right \.kd-rail\{[^}]*transform:translateX\(calc\(100% - 44px\)\)/);
  assert.match(css, /transition:transform \.3s cubic-bezier\(\.2,\.9,\.3,1\.08\)/);
});

test("in English the tab's name is too; the reset button's text is in both languages", () => {
  const { win } = card(stored3({}), { data: { lang: "en" } });
  assert.strictEqual(tabOf(win).attrs["aria-label"], "Garden tab");
  const { ja, en } = win.KanpekiGarden.text;
  assert.deepStrictEqual([ja.dockReset, en.dockReset], ["タブを もとの ばしょに", "Put the tab back"]);
});

test("a tap opens the tray and another closes it; it closes by itself after 5 s", () => {
  const { win } = card(stored3({}));
  tap(win);
  assert.ok(isOpen(win));
  assert.strictEqual(tabOf(win).attrs["aria-expanded"], "true");
  tap(win);
  assert.ok(!isOpen(win));
  tap(win);
  win.wait(4999);
  assert.ok(isOpen(win));
  win.wait(1);
  assert.ok(!isOpen(win));
  assert.strictEqual(tabOf(win).attrs["aria-expanded"], "false");
});

test("a tap elsewhere closes the tray and is swallowed by the veil: none of it reaches the card", () => {
  const { win } = card(stored3({}));
  const veil = one(win.document.body, "kd-veil");
  assert.ok(veil.hidden, "no veil while the tray is in");
  assert.ok(docks(win)[0].classList.contains("tappable"), "AnkiDroid's mark: not a tap on the card");
  tap(win);
  assert.ok(!veil.hidden);
  const stopped = [];
  const ev = (t) => ({ pointerId: 2, clientX: 100, clientY: 100, cancelable: true,
    stopPropagation() { stopped.push(t); }, preventDefault() { stopped.push(t + " default"); } });
  veil.fire("pointerdown", ev("pointerdown"));
  assert.ok(!isOpen(win));
  assert.ok(!veil.hidden, "kept until the tap is over");
  veil.fire("pointerup", ev("pointerup"));
  assert.ok(!veil.hidden);
  veil.fire("click", ev("click"));
  assert.ok(veil.hidden);
  assert.deepStrictEqual(stopped, ["pointerdown", "pointerdown default", "pointerup", "click"]);
  // the dock's root keeps touches and clicks from the page's own listeners, the veil's among them
  for (const t of ["touchstart", "touchmove", "touchend", "click"]) assert.ok(docks(win)[0].on[t].length, t);
  // without a click after the finger is up, the veil goes a moment later
  tap(win);
  veil.fire("pointerdown", ev("pointerdown"));
  veil.fire("pointerup", ev("pointerup"));
  win.wait(500);
  assert.ok(veil.hidden);
  // under the tab and tray, over the whole page
  const css = win.document.getElementById("kd-style").textContent;
  assert.match(css, /\.kd-veil\{position:fixed;left:0;top:0;right:0;bottom:0;z-index:8999;/);
  assert.match(css, /\.kd-rail\{position:fixed;z-index:9000;/);
});

test("where().rect is where the tab will be once the slide is done; \"settled\" comes when it is", () => {
  const { win } = card(stored3({}));
  vm.runInContext(DOCK, win);
  const h = win.EdgeDock.attach({ id: "other", chip: win.document.createElement("button"), order: 1 });
  const heard = [];
  h.on((type, w) => heard.push([type, w.rect.left, w.rect.top]));
  rail(win).offsetWidth = 150;                                // the rail laid out: the tab and the tray
  assert.deepStrictEqual({ ...h.where().rect }, { left: 332, top: 670, right: 360, bottom: 728, width: 28, height: 58 });
  tap(win);
  assert.deepStrictEqual(heard, [["open", 360 - 150 + 16, 670]], "open: beside the tray at once, not mid-slide");
  win.wait(299);
  assert.strictEqual(heard.length, 1);
  win.wait(1);
  assert.deepStrictEqual(heard[1], ["settled", 226, 670]);
  tap(win);
  assert.deepStrictEqual(heard[2], ["close", 332, 670]);
  // on the left: flush with the edge closed, beside the tray open
  drag(win, 350, 699, [[20, 400]]);
  assert.deepStrictEqual(heard.slice(-1), [["move", 0, 371]]);
  win.wait(300);
  assert.deepStrictEqual(heard.slice(-1), [["settled", 0, 371]]);
  tap(win);
  assert.deepStrictEqual(heard.slice(-1)[0], ["open", 150 - 44, 371]);
  // a drag along the edge doesn't slide: settled at once; nor does reset()
  tap(win);
  heard.length = 0;
  drag(win, 10, 400, [[10, 300]]);
  assert.deepStrictEqual(heard.map((x) => x[0]), ["move", "settled"]);
  // a resize that leaves the tab where it was says nothing; one that moves it says so
  heard.length = 0;
  win.turn(360, 740);
  assert.deepStrictEqual(heard, []);
  win.turn(...SIDEWAYS);
  assert.deepStrictEqual(heard.map((x) => x[0]), ["move", "settled"]);
  // with reduced motion "settled" comes straight after
  const still = card(stored3({}), { reduceMotion: true });
  const types = [];
  still.win.EdgeDock.attach({ id: "x", chip: still.win.document.createElement("button") }).on((t) => types.push(t));
  tap(still.win);
  assert.deepStrictEqual(types, ["open", "settled"]);
});

test("closed, the tray is out of reach (hidden once it has slid in), and named like the tab", () => {
  const { win } = card(stored3({}));
  const css = win.document.getElementById("kd-style").textContent;
  assert.match(css, /\.kd-tray\{[^}]*visibility:hidden;transition:visibility 0s linear \.3s\}/);
  assert.match(css, /\.kd-out \.kd-tray\{visibility:visible;transition-delay:0s\}/);
  assert.match(css, /prefers-reduced-motion:reduce\)\{\.kd-rail,\.kd-pill,\.kd-tray\{transition:none\}/);
  const tray = one(win.document.body, "kd-tray");
  assert.deepStrictEqual([tray.attrs.role, tray.attrs["aria-label"]], ["group", "にわの タブ"]);
});

test("attach() needs an id; a press whose end never came doesn't leave the tab dead", () => {
  const { win } = card(stored3({}));
  for (const bad of [undefined, {}, { id: "" }, { id: 7 }]) assert.throws(() => win.EdgeDock.attach(bad), /id is required/);
  assert.strictEqual(byClass(one(win.document.body, "kd-tray"), "kd-item").length, 1);
  // a press, then a lost capture: no pointerup ever comes
  tabOf(win).fire("pointerdown", { pointerId: 1, clientX: 350, clientY: 699 });
  tabOf(win).fire("pointermove", { pointerId: 1, clientX: 350, clientY: 600 });
  // the next press takes over: it drags, and a tap after it opens the tray
  drag(win, 350, 600, [[350, 500]], "pointerup");
  assert.ok(!docks(win)[0].classList.contains("kd-drag"));
  tap(win);
  assert.ok(isOpen(win));
});

test("a tap on the chip opens the garden and closes the tray; the dock hides while the garden is open", () => {
  const { win } = card(stored3({}));
  tap(win);
  one(win.document.body, "kg-chip").click();
  assert.ok(one(win.document.body, "kg-root"));
  assert.ok(win.document.documentElement.classList.contains("kg-open"));
  assert.ok(!isOpen(win));
  assert.ok(docks(win)[0].hidden);
  one(win.document.body, "kg-close").click();
  assert.ok(!docks(win)[0].hidden);
  assert.ok(!isOpen(win));
});

test("a press that moves more than 8 px drags the tab along its edge, and isn't a tap", () => {
  const { win, stored } = card(stored3({}));
  const start = topOf(win);                                   // 670, its middle at 699
  drag(win, 350, 699, [[350, 693]]);                          // 6 px: still a tap
  assert.strictEqual(topOf(win), start);
  tabOf(win).click();
  assert.ok(isOpen(win));
  tap(win);
  drag(win, 350, 699, [[352, 690], [350, 400]]);
  assert.strictEqual(topOf(win), start - 299);
  tabOf(win).click();                                         // the click after the drag
  assert.ok(!isOpen(win), "a drag never opens the tray");
  assert.ok(!one(win.document.body, "kg-root"), "nor the garden");
  assert.deepStrictEqual(placeOf(stored), { side: "right", y: (start - 299 + 29) / 740 });
  // kept 12 px inside the screen, up and down
  drag(win, 350, 400, [[350, 300], [350, -200]]);
  assert.strictEqual(topOf(win), 12);
  drag(win, 350, 41, [[350, 60], [350, 2000]]);
  assert.strictEqual(topOf(win), 740 - 12 - 58);
  // a drag that starts with the tray open closes it
  tap(win);
  drag(win, 350, 699, [[350, 600]]);
  assert.ok(!isOpen(win));
});

test("past the middle a hint shows on the other edge, and let go there the tab snaps over; the tray mirrors", () => {
  const { win, stored } = card(stored3({}));
  const hint = () => one(win.document.body, "kd-hint");
  const tab = tabOf(win);
  tab.fire("pointerdown", { pointerId: 1, clientX: 350, clientY: 699 });
  tab.fire("pointermove", { pointerId: 1, clientX: 250, clientY: 500 });
  assert.ok(hint().hidden, "still on its own half");
  tab.fire("pointermove", { pointerId: 1, clientX: 150, clientY: 500 });
  assert.ok(!hint().hidden);
  assert.ok(hint().classList.contains("kd-hint-left"));
  assert.strictEqual(hint().style.top, topOf(win) + "px");
  assert.strictEqual(side(win), "right", "not yet: only when let go");
  tab.fire("pointermove", { pointerId: 1, clientX: 170, clientY: 480 });
  tab.fire("pointerup", { pointerId: 1, clientX: 170, clientY: 480 });
  assert.strictEqual(side(win), "left");
  assert.ok(hint().hidden);
  assert.ok(rail(win).classList.contains("kd-snap-left"));
  win.wait(400);
  assert.ok(!rail(win).classList.contains("kd-snap-left"));
  assert.strictEqual(placeOf(stored).side, "left");
  // on the left the tray opens to the right, its chips in the mirrored order
  const css = win.document.getElementById("kd-style").textContent;
  assert.match(css, /\.kd-left \.kd-rail\{left:0;flex-direction:row-reverse;transform:translateX\(calc\(-100% \+ 44px\)\)\}/);
  assert.match(css, /\.kd-left \.kd-tray\{flex-direction:row-reverse[;}]/);
  // open, the tab and the tray are one shape: the tray as tall as the tab, square, lined above and below only,
  // and one drop-shadow on the rail instead of a box-shadow on each
  const tray = css.match(/\.kd-tray\{[^}]*\}/)[0];
  assert.match(tray, /height:58px/);
  assert.match(tray, /border-left:0;border-right:0;border-radius:0/);
  assert.doesNotMatch(css, /\.kd-(left|right) \.kd-tray\{[^}]*border/);
  assert.match(css, /\.kd-rail\{[^}]*filter:drop-shadow\(/);
  assert.doesNotMatch(tray + css.match(/\.kd-pill\{position:relative[^}]*\}/)[0], /box-shadow/);
  assert.match(css, /\.kd-hint\{[^}]*animation:kd-pulse/);
  // and back
  drag(win, 10, 509, [[300, 509]]);
  assert.strictEqual(side(win), "right");
  // a press the page takes over (pointercancel) keeps its side
  drag(win, 350, 509, [[20, 509]], "pointercancel");
  assert.strictEqual(side(win), "right");
});

test("with reduced motion the tab snaps over in place, and nothing in the CSS slides or pulses", () => {
  const { win } = card(stored3({}), { reduceMotion: true });
  drag(win, 350, 699, [[20, 600]]);
  assert.strictEqual(side(win), "left");
  assert.ok(!rail(win).classList.contains("kd-snap-left"));
  const css = win.document.getElementById("kd-style").textContent;
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{\.kd-rail,\.kd-pill,\.kd-tray\{transition:none\}\.kd-hint,\.kd-snap-right,\.kd-snap-left\{animation:none\}\}/);
});

test("the place is kept for the next card, and kept inside a screen of another size", () => {
  const stored = stored3({});
  let { win } = card(stored);
  drag(win, 350, 699, [[20, 300]]);                           // left, its top at 271
  assert.deepStrictEqual(placeOf(stored), { side: "left", y: 300 / 740 });
  ({ win } = card(stored));
  assert.deepStrictEqual([side(win), topOf(win)], ["left", 271]);
  // turned: the same share of the height, and low places kept 12 px inside the short screen
  win.turn(...SIDEWAYS);
  assert.strictEqual(topOf(win), 300 / 740 * 360 - 29);
  drag(win, 20, 150, [[20, 900]]);
  assert.strictEqual(topOf(win), 360 - 12 - 58);
  const y = placeOf(stored).y;
  win.turn(...UPRIGHT);
  assert.strictEqual(topOf(win), y * 740 - 29);
  assert.strictEqual(placeOf(stored).y, y, "the stored share stays as it was");
  // a damaged place is the first one
  for (const bad of ["{", "null", JSON.stringify({ side: "top", y: 0.5 }), JSON.stringify({ side: "left", y: 7 })]) {
    stored[PLACE_KEY] = bad;
    ({ win } = card(stored));
    assert.deepStrictEqual([side(win), topOf(win)], ["right", 670], bad);
  }
});

test("「タブを もとの ばしょに」 in the settings puts the tab back on the right, near the bottom", () => {
  const { win, stored } = card(stored3({}));
  drag(win, 350, 699, [[20, 300]]);
  one(win.document.body, "kg-chip").click();
  const panel = openSettings(one(win.document.body, "kg-root"));
  const reset = one(panel, "kg-dock-reset");
  assert.deepStrictEqual([reset.tagName, reset.type, reset.textContent], ["button", "button", "タブを もとの ばしょに"]);
  reset.click();
  assert.deepStrictEqual(placeOf(stored), { side: "right", y: 1 });
  one(win.document.body, "kg-close").click();
  assert.deepStrictEqual([side(win), topOf(win)], ["right", 670]);
  const css = win.document.getElementById("kg-style").textContent;
  assert.match(css, /\.kg-dock-reset\{[^}]*margin:0;box-sizing:border-box;-webkit-appearance:none;appearance:none\}/);
});

test("a paying card peeks the chip out with its +1 for 2.5 s, then tucks it back in", () => {
  const { win, stored } = card(stored3({}), { card: 5 });
  const chip = one(win.document.body, "kg-chip");
  assert.strictEqual(one(chip, "kg-chip-n").textContent, "8");
  assert.ok(one(chip, "kg-plus"));
  assert.ok(isOpen(win));
  assert.ok(rail(win).classList.contains("kd-peek"));
  assert.ok(chip.parent.classList.contains("kd-peeking"));
  assert.strictEqual(tabOf(win).attrs["aria-expanded"], "false", "a peek isn't the tray opened");
  win.wait(2499);
  assert.ok(isOpen(win));
  win.wait(1);
  assert.ok(!isOpen(win));
  assert.ok(rail(win).classList.contains("kd-peek"), "still only its chip while it slides in");
  win.wait(300);
  assert.ok(!rail(win).classList.contains("kd-peek"));
  // the same card again pays nothing: no peek
  const again = card(stored, { card: 5 });
  assert.ok(!isOpen(again.win));
  assert.ok(!one(again.win.document.body, "kg-plus"));
  // a tap during a peek opens the whole tray
  const third = card(stored3({}), { card: 6 });
  tap(third.win);
  assert.ok(isOpen(third.win));
  assert.ok(!rail(third.win).classList.contains("kd-peek"));
  third.win.wait(2600);
  assert.ok(isOpen(third.win), "open now: closes after 5 s, not the peek's 2.5");
  third.win.wait(2400);
  assert.ok(!isOpen(third.win));
});

test("two games paying on one card peek together, in either order, out until the later end", () => {
  for (const first of ["garden", "other"]) {
    let win, other, left;
    const events = [];
    const listen = (h) => h.on((type, w) => events.push([type, w.rect.left]));
    if (first === "garden") {
      ({ win } = card(stored3({}), { card: 5 }));               // the garden's 2500 ms peek, from 0
      win.wait(1000);
      other = otherGame(win, 10);
      listen(other.handle);
      rail(win).offsetWidth = 200;                             // wider with both chips out
      other.handle.peek(3700);                                 // to 4700
      left = 3700;                                             // from now; the garden's end, 2500, 1500 from now
    } else {
      win = page(stored3({}), { now: NOW, screen: UPRIGHT, dock: false });
      other = otherGame(win, 10);
      listen(other.handle);
      rail(win).offsetWidth = 120;
      other.handle.peek(3700);                                 // to 3700
      win.wait(1000);
      rail(win).offsetWidth = 200;
      mountOn(win, 5);                                         // the garden's 2500 ms peek joins it, to 3500
      left = 2700;                                             // from now; the garden's end 2500 from now
    }
    const items = byClass(one(win.document.body, "kd-tray"), "kd-item");
    assert.deepStrictEqual(items.map((b) => b.children[0].className.split(" ")[0]), ["kg-chip", "other-chip"], first);
    assert.deepStrictEqual(items.map((b) => b.classList.contains("kd-peeking")), [true, true], first + ": both show");
    assert.ok(one(items[0], "kg-plus"), first + ": the garden's +1");
    assert.ok(isOpen(win) && rail(win).classList.contains("kd-peek"));
    assert.deepStrictEqual(other.handle.where().rect.left, 360 - 200 + 16, first + ": the wider peek");
    const shorter = first === "garden" ? 1500 : 2500;
    win.wait(shorter + 100);                                   // the garden's end has passed
    assert.ok(isOpen(win), first + ": still out for the later end");
    assert.deepStrictEqual(items.map((b) => b.classList.contains("kd-peeking")), [true, true], first);
    win.wait(left - shorter - 101);
    assert.ok(isOpen(win), first);
    win.wait(1);
    assert.ok(!isOpen(win), first);
    win.wait(300);
    assert.ok(!rail(win).classList.contains("kd-peek"), first);
    // one "settled" per change, after each slide; nothing when the shorter peek ended
    const types = events.map((e) => e[0]);
    assert.deepStrictEqual(types,
      first === "garden" ? ["peek", "settled", "close", "settled"] : ["peek", "settled", "peek", "settled", "close", "settled"],
      first);
    assert.strictEqual(events[events.length - 3][1], 360 - 200 + 16, first + ": settled with the wider peek");
  }
});

test("a peek again from the same game keeps it out until the later end; detaching one leaves the other's", () => {
  const { win } = card(stored3({}));
  const other = otherGame(win, 10);
  other.handle.peek(1000);
  win.wait(200);
  other.handle.peek(500);                                    // ends at 700: the 1000 still holds
  win.wait(799);
  assert.ok(isOpen(win));
  win.wait(1);
  assert.ok(!isOpen(win));
  win.wait(300);
  other.handle.peek(1000);
  win.wait(500);
  other.handle.peek(3000);                                   // to 3500 from that peek's start
  win.wait(2999);
  assert.ok(isOpen(win));
  win.wait(1);
  assert.ok(!isOpen(win));
  // the garden's chip and the other's out together; the other leaves: the garden's stays out, alone
  win.wait(300);
  const third = card(stored3({}), { card: 5 });
  const o2 = otherGame(third.win, 10);
  o2.handle.peek(1000);
  o2.handle.detach();
  assert.ok(isOpen(third.win));
  const items = byClass(one(third.win.document.body, "kd-tray"), "kd-item");
  assert.deepStrictEqual(items.map((b) => b.classList.contains("kd-peeking")), [true]);
  third.win.wait(2500);
  assert.ok(!isOpen(third.win));
});

test("a game detaching while a closed peek slides in says nothing: no new \"peek\"", () => {
  const { win } = card(stored3({}));
  const other = otherGame(win, 10);
  const third = win.EdgeDock.attach({ id: "third", chip: win.document.createElement("button"), order: 20 });
  const events = [];
  other.handle.on((type, w) => events.push([type, w.open]));
  other.handle.peek(500);
  third.peek(500);
  win.wait(500);
  assert.ok(!isOpen(win));
  assert.ok(rail(win).classList.contains("kd-peek"), "sliding in");
  events.length = 0;
  win.wait(100);                                             // 600 ms: still sliding in
  third.detach();
  assert.deepStrictEqual(events, []);
  win.wait(300);
  assert.deepStrictEqual(events, [["settled", false]], "only the close's own, once its slide is done");
  assert.ok(!rail(win).classList.contains("kd-peek"));
  // a tap during a peek opens the tray, and the peek's timers no longer close it
  other.handle.peek(1000);
  tap(win);
  win.wait(1000);
  assert.ok(isOpen(win), "open: 5 s, not the peek's 1");
  win.wait(4000);
  assert.ok(!isOpen(win));
});

test("with reduced motion a peek still shows, and tucks back at once", () => {
  const { win } = card(stored3({}), { card: 5, reduceMotion: true });
  assert.ok(isOpen(win));
  win.wait(2500);
  assert.ok(!isOpen(win));
  assert.ok(!rail(win).classList.contains("kd-peek"));
});

test("two games on one card share one dock, the garden's chip nearest the tab, in either load order", () => {
  for (const first of ["garden", "other"]) {
    let win, other;
    if (first === "garden") {
      ({ win } = card(stored3({})));
      const before = win.EdgeDock;
      other = otherGame(win);
      assert.strictEqual(win.EdgeDock, before, "a second copy leaves the first's dock be");
    } else {
      win = page(stored3({}), { now: NOW, screen: UPRIGHT, dock: false });    // garden.js loaded without its copy
      other = otherGame(win);
      mountOn(win);
    }
    assert.strictEqual(win.EdgeDock.version, 1);
    assert.strictEqual(docks(win).length, 1, first);
    const tray = one(win.document.body, "kd-tray");
    assert.deepStrictEqual(tray.children.map((b) => b.children[0].className.split(" ")[0]), ["kg-chip", "other-chip"], first);
    assert.strictEqual(tabOf(win).attrs["aria-label"], "にわの タブ", first);
    // the other game's dot, its tap closing the tray, and its listener
    other.handle.notify(true);
    assert.ok(!one(win.document.body, "kd-dot").hidden);
    tap(win);
    other.chip.click();
    assert.ok(!isOpen(win), first);
    other.handle.notify(false);
    assert.ok(one(win.document.body, "kd-dot").hidden);
    drag(win, 350, 699, [[20, 500]]);
    const w = other.handle.where();
    assert.deepStrictEqual([w.side, w.top, w.open, w.shown], ["left", 471, false, true]);
    assert.strictEqual(other.handle.tab, tabOf(win));
    // the garden opened covers the dock for both
    one(win.document.body, "kg-chip").click();
    assert.ok(docks(win)[0].hidden);
    one(win.document.body, "kg-close").click();
    assert.deepStrictEqual(other.heard.slice(-5), [["open", "right", true], ["close", "right", false],
      ["move", "left", false], ["hide", "left", false], ["show", "left", false]], first);
    // the other game leaves: the garden's chip stays
    other.handle.detach();
    assert.deepStrictEqual(tray.children.map((b) => b.children[0].className.split(" ")[0]), ["kg-chip"]);
    other.handle.peek();                                      // a detached handle does nothing
    assert.ok(!isOpen(win));
  }
});

test("the next card: the old slot's chip leaves with it, and the new one's goes in the same place", () => {
  const stored = stored3({});
  const { win, slot } = card(stored);
  drag(win, 350, 699, [[350, 400]]);
  slot.remove();
  win.mutate();
  assert.strictEqual(docks(win).length, 0, "no chips left: the dock goes too");
  assert.strictEqual(win.on.resize.length, 0);
  mountOn(win, 3);
  assert.strictEqual(docks(win).length, 1);
  assert.strictEqual(byClass(win.document.body, "kg-chip").length, 1);
  assert.strictEqual(topOf(win), 371);
  // the same game attaching again replaces its chip, even before the page notices a slot left
  mountOn(win, 4);
  assert.strictEqual(byClass(win.document.body, "kg-chip").length, 1);
  assert.strictEqual(one(win.document.body, "kg-chip-n").textContent, "9");
  // a page that rewrites its body takes the dock with it: the next chip gets a new one
  const other = otherGame(win);
  win.document.body.children.slice().forEach((n) => n.remove());
  mountOn(win, 5);
  assert.strictEqual(docks(win).length, 1);
  assert.deepStrictEqual(one(win.document.body, "kd-tray").children.map((b) => b.children[0].className.split(" ")[0]),
    ["kg-chip", "other-chip"]);
  assert.strictEqual(other.handle.tab, tabOf(win));
  // a game whose slot left stops hearing the dock
  const leaving = new Node("div");
  win.document.body.append(leaving);
  const heard = [];
  const h = win.EdgeDock.attach({ id: "third", chip: win.document.createElement("button"), order: 2, slot: leaving });
  h.on((type) => heard.push(type));
  leaving.remove();
  win.mutate();
  tap(win);
  assert.deepStrictEqual(heard, []);
  assert.strictEqual(one(win.document.body, "kd-tray").children.length, 2);
});

test("data-dock=\"off\": the corner chip in the slot, no dock, and no reset button in the settings", () => {
  const { win, slot } = card(stored3({}), { card: 5, data: { dock: "off" } });
  assert.strictEqual(docks(win).length, 0);
  const chip = one(slot, "kg-chip");
  assert.ok(chip && one(chip, "kg-plus"));
  const css = win.document.getElementById("kg-style").textContent;
  assert.match(css, /\.kg-chip\{position:fixed;right:12px;bottom:12px;/);
  chip.click();
  const panel = openSettings(one(win.document.body, "kg-root"));
  assert.strictEqual(byClass(panel, "kg-dock-reset").length, 0);
  // garden.js without the dock at all: the same
  const alone = page(stored3({}), { now: NOW, dock: false });
  const s2 = mountOn(alone);
  assert.ok(one(s2, "kg-chip"));
  assert.strictEqual(docks(alone).length, 0);
});

test("data-kg=\"toast\" is as before: no dock", () => {
  const win = page(stored3({}), { now: NOW });
  const slot = new Node("div");
  Object.assign(slot.dataset, { kg: "toast", card: "9" });
  win.document.body.append(slot);
  win.KanpekiGarden.mount(slot);
  assert.ok(one(slot, "kg-toast"));
  assert.strictEqual(docks(win).length, 0);
});
