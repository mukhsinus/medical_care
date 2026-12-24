/**
 * The box with goods. Every thing is a chain of circles joined by rods: gravity,
 * contacts and friction are counted here, without libraries. The space inside is
 * always 620 by 520 units, the picture is scaled to the real width.
 */
import type { Sprite } from "./art";

export const CRATE_W = 620;
export const CRATE_H = 520;

interface Point {
  x: number;
  y: number;
  /** where it was a moment ago: the difference is its speed */
  a: number;
  b: number;
}
interface Body {
  key: string;
  sprite: Sprite;
  r: number;
  len: number;
  points: Point[];
  wide: boolean;
  spin: number;
  el: HTMLImageElement;
}
export interface Pile {
  key: string;
  sprite: Sprite;
  count: number;
}

export class Crate {
  private bodies: Body[] = [];
  private seed = 7;
  private age = 0;
  private raf = 0;
  private scale = 1;
  private watcher: ResizeObserver;
  private started = false;

  constructor(
    private host: HTMLElement,
    private calm: boolean,
  ) {
    this.watcher = new ResizeObserver(() => this.fit());
    this.watcher.observe(host);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.watcher.disconnect();
    this.bodies.forEach((b) => b.el.remove());
    this.bodies = [];
  }

  /** The first call shows the goods already lying, later ones drop what was added. */
  set(piles: Pile[]) {
    const want = new Map(piles.map((p) => [p.key, p]));
    const have = new Map<string, number>();
    for (const b of this.bodies) have.set(b.key, (have.get(b.key) ?? 0) + 1);

    const top = this.bodies.reduce((m, b) => Math.min(m, b.points[0].y, b.points[b.points.length - 1].y), 0);
    let changed = false;
    for (const [key, count] of have) {
      for (let extra = count - (want.get(key)?.count ?? 0); extra > 0; extra--) {
        const at = this.bodies.map((b) => b.key).lastIndexOf(key);
        this.bodies[at].el.remove();
        this.bodies.splice(at, 1);
        changed = true;
      }
    }
    let i = 0;
    for (const { key, sprite, count } of piles)
      for (let more = count - (have.get(key) ?? 0); more > 0; more--) {
        this.bodies.push(this.body(key, sprite, i++, this.started ? top : 0));
        changed = true;
      }
    if (!changed && this.started) return;
    this.age = 0;
    if (!this.started || this.calm) {
      this.started = true;
      for (let t = 0, still = 0; t < 1100 && still < 40; t++) still = this.tick() < 0.5 ? still + 1 : 0;
      this.fit();
    } else {
      this.fit();
      this.run();
    }
  }

  shake() {
    if (this.calm) return;
    for (const b of this.bodies)
      for (const p of b.points) {
        p.a = p.x - (this.random() - 0.5) * 18;
        p.b = p.y + 9 + this.random() * 15;
      }
    this.age = 0;
    this.run();
  }

  private random() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  private body(key: string, sprite: Sprite, i: number, top: number): Body {
    const { w, h } = sprite;
    const long = Math.max(w, h);
    const r = Math.min(w, h) * 0.43;
    const len = long - 2 * r;
    const n = Math.max(1, Math.round(len / (r * 1.7)) + 1);
    const angle = (this.random() - 0.5) * 1.5 + (h < w ? 1.57 : 0);
    const x = CRATE_W * (i % 2 ? 0.73 : 0.27) + (this.random() - 0.5) * 130;
    const y = top - 120 - (i >> 1) * 215 - (i % 2) * 90;
    const turn = (this.random() - 0.5) * 5;
    const points: Point[] = [];
    for (let j = 0; j < n; j++) {
      const at = n > 1 ? j / (n - 1) - 0.5 : 0;
      const px = x + Math.sin(angle) * at * len;
      const py = y + Math.cos(angle) * at * len;
      points.push({ x: px, y: py, a: px - turn * at, b: py - 8 });
    }
    const el = document.createElement("img");
    el.src = sprite.src;
    el.alt = "";
    el.draggable = false;
    if (sprite.filter) el.style.filter = sprite.filter;
    this.host.append(el);
    return { key, sprite, r, len, points, wide: w > h, spin: this.random() * 6.28, el };
  }

  /** One step of time; returns the biggest speed left. */
  private tick() {
    const bodies = this.bodies;
    const damping = ++this.age < 420 ? 0.985 : 0.8;
    for (const b of bodies)
      for (const p of b.points) {
        let vx = (p.x - p.a) * damping;
        let vy = (p.y - p.b) * damping;
        const speed = Math.hypot(vx, vy);
        if (speed > 26) {
          vx *= 26 / speed;
          vy *= 26 / speed;
        }
        p.a = p.x;
        p.b = p.y;
        p.x += vx;
        p.y += vy + 0.55;
      }
    for (let pass = 0; pass < 7; pass++) {
      for (const b of bodies) this.keepShape(b);
      for (let i = 0; i < bodies.length; i++) {
        for (let j = i + 1; j < bodies.length; j++) this.pushApart(bodies[i], bodies[j]);
        this.keepInside(bodies[i]);
      }
    }
    let fastest = 0;
    for (const b of bodies) for (const p of b.points) fastest = Math.max(fastest, Math.abs(p.x - p.a) + Math.abs(p.y - p.b));
    return fastest;
  }

  private keepShape({ points, len }: Body) {
    const n = points.length;
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const A = points[i];
        const B = points[j];
        const dx = B.x - A.x;
        const dy = B.y - A.y;
        const now = Math.hypot(dx, dy) || 1;
        const f = (now - (len * (j - i)) / (n - 1)) / now / 2;
        A.x += dx * f;
        A.y += dy * f;
        B.x -= dx * f;
        B.y -= dy * f;
      }
  }

  private pushApart(b: Body, c: Body) {
    const R = b.r + c.r;
    for (const A of b.points)
      for (const B of c.points) {
        const dx = B.x - A.x;
        const dy = B.y - A.y;
        const d2 = dx * dx + dy * dy;
        if (d2 >= R * R || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const f = (R - d) / d / 2;
        A.x -= dx * f;
        A.y -= dy * f;
        B.x += dx * f;
        B.y += dy * f;
        A.a += (A.x - A.a) * 0.12;
        A.b += (A.y - A.b) * 0.12;
        B.a += (B.x - B.a) * 0.12;
        B.b += (B.y - B.b) * 0.12;
      }
  }

  private keepInside({ points, r }: Body) {
    for (const p of points) {
      if (p.x < r) {
        p.x = r;
        p.b += (p.y - p.b) * 0.2;
      }
      if (p.x > CRATE_W - r) {
        p.x = CRATE_W - r;
        p.b += (p.y - p.b) * 0.2;
      }
      if (p.y > CRATE_H - r) {
        p.y = CRATE_H - r;
        p.a += (p.x - p.a) * 0.35;
      }
    }
  }

  private fit() {
    this.scale = this.host.clientWidth / CRATE_W || 1;
    for (const { el, sprite } of this.bodies) {
      el.style.width = `${(sprite.w * this.scale).toFixed(1)}px`;
      el.style.height = `${(sprite.h * this.scale).toFixed(1)}px`;
    }
    this.paint();
  }

  private paint() {
    const k = this.scale;
    for (const { points, sprite, wide, spin, el } of this.bodies) {
      const A = points[0];
      const B = points[points.length - 1];
      let turn = points.length > 1 ? -Math.atan2(B.x - A.x, B.y - A.y) : spin;
      if (wide) turn += Math.PI / 2;
      const x = ((A.x + B.x) / 2 - sprite.w / 2) * k;
      const y = ((A.y + B.y) / 2 - sprite.h / 2) * k;
      el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${turn.toFixed(3)}rad)`;
    }
  }

  private run() {
    if (this.raf) return;
    let quiet = 0;
    let last = 0;
    const frame = (now: number) => {
      const steps = last ? Math.max(1, Math.min(10, Math.round((now - last) / 8.3))) : 2;
      last = now;
      let speed = 0;
      for (let i = 0; i < steps; i++) speed = this.tick();
      this.paint();
      quiet = speed < 0.5 ? quiet + steps : 0;
      this.raf = quiet < 48 && this.age < 1100 ? requestAnimationFrame(frame) : 0;
    };
    this.raf = requestAnimationFrame(frame);
  }
}
