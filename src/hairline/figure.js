// @ts-nocheck
import { HL } from './kernel.js'
/**
 * Prints: five photographs stacked in the air, each a smaller print landed
 * somewhere on the one below. The print under the pointer goes bright and the
 * ones above it rise off it, staggered upwards. The slider is how far they rise.
 *
 * The pattern: one of many. Tweens, a stagger by distance, and a hit test on
 * each print's resting plane, topmost first, so a rising print cannot flip it.
 */
const {
  Cam, extremes, facing, fit, open, poly, prism, proj, put, ringAt, rings, rrect, seg, unproj,
  tdone, tset, tval, tween, disposer, mk, pointer, reflect, register, solid,
} = HL;

const TK = 2.2, REST = 1;
/** Footprint [x0, y0, width], and resting height. Every print is 4:3 and lands off-centre on the last. */
const PRINTS = [
  [0, 0, 128, 0], [38, 6, 80, 21], [50, 24, 50, 41], [70, 27, 28, 57], [74, 33, 14, 70],
].map(([x, y, w, z]) => ({ x, y, w, h: w * 0.75, z }));

/** What makes a plate a photograph: its white border, a sun and a hill line. */
function picture(P, p, z) {
  const m = p.w * 0.07, at = (u, v) => P(p.x + m + u * (p.w - 2 * m), p.y + m + v * (p.h - 2 * m), z);
  const sun = [];
  for (let k = 0; k <= 20; k++) sun.push(at(0.7 + 0.085 * Math.cos((k / 20) * 2 * Math.PI), 0.3 + 0.113 * Math.sin((k / 20) * 2 * Math.PI)));
  return {
    edge: poly(ringAt(P, rrect(p.x + m, p.y + m, p.x + p.w - m, p.y + p.h - m, p.w * 0.015, 4), z)),
    view: open([at(0, 0.78), at(0.28, 0.42), at(0.46, 0.68), at(0.6, 0.52), at(1, 0.86)]) + open(sun),
  };
}

function mount({ stage, svg, read }, value) {
  const bag = disposer(), top = PRINTS[PRINTS.length - 1];
  let rise = value;

  // Fitted with the prints risen, so nothing leaves the frame in any pose.
  const C = Cam(45, 0.5, 1.86), big = PRINTS[0];
  fit(C, [[0, 0, 0], [big.w, 0, 0], [0, big.h, 0], [big.w, big.h, -10], [top.x, top.y, top.z + 26]], 200, 164);
  const P = proj(C), front = facing(C);

  const g = mk("g", {}, svg);
  reflect(svg, g, P, front, rings(0, 0, big.w, big.h, 3, 1)[0], 0, 12);
  const parts = PRINTS.map((p, i) => {
    const [ring, inner] = rings(p.x, p.y, p.x + p.w, p.y + p.h, Math.max(1, p.w * 0.03), 0.8);
    const drop = i ? mk("path", { class: "dash" }, g) : null;
    const s = solid(g);
    return {
      p, ring, inner, drop, s, z: tween(p.z), last: null,
      edge: mk("path", { class: "nf lo" }, s.g), view: mk("path", { class: "nf" }, s.g),
    };
  });

  function draw(i, z, under) {
    const a = parts[i], key = z + "/" + under;
    if (a.last === key) return;
    a.last = key;
    put(a.s, prism(P, front, a.ring, a.inner, z, z + TK));
    const pic = picture(P, a.p, z + TK);
    a.edge.setAttribute("d", pic.edge);
    a.view.setAttribute("d", pic.view);
    if (a.drop) a.drop.setAttribute("d", extremes(P, a.ring).map((q) => seg(P(q.u, q.v, z), P(q.u, q.v, under + TK))).join(""));
  }

  const B = register(stage, (_dt, now) => {
    let moving = false, under = 0;
    parts.forEach((a, i) => {
      const z = tval(a.z, now);
      draw(i, z, under);
      under = z;
      if (!tdone(a.z, now)) moving = true;
    });
    return moving;
  });
  bag.add(B.unregister);

  /** The topmost print whose resting face holds the point; -1 when none does. */
  function hit([sx, sy]) {
    for (let i = PRINTS.length - 1; i >= 0; i--) {
      const p = PRINTS[i], [x, y] = unproj(C, sx, sy, p.z + TK), pad = p.w < 40 ? 3 : 0;
      if (x > p.x - pad && x < p.x + p.w + pad && y > p.y - pad && y < p.y + p.h + pad) return i;
    }
    return -1;
  }

  let act = -2;
  function setActive(a) {
    if (a === act) return;
    const now = performance.now();
    act = a;
    parts.forEach((q, i) => {
      tset(q.z, q.p.z + (a >= 0 && i > a ? rise : 0), now, Math.abs(i - Math.max(a, 0)) * 45);
      q.s.sil.classList.toggle("hi", i === (a < 0 ? REST : a));
    });
    read.textContent = a < 0 ? "rest" : "print " + (a + 1);
    B.wake();
  }
  setActive(-1);

  bag.add(pointer(stage, { move: (p) => setActive(hit(p)), leave: () => setActive(-1) }));
  bag.add(() => svg.replaceChildren());
  return { set: (v) => { rise = v; }, destroy: bag.dispose };
}

export const prints = ({
  name: "prints",
  means: "Five photographs, each landed on the one before: the print under the pointer lets the ones above it rise.",
  rules: [1, 2, 5, 9],
  range: [8, 18, 26],
  tour: [[110, 200], [200, 150], [225, 118], null],
  mount,
});
