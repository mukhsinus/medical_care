import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent, ReactNode } from "react";
import { photosOf, photoUrl, productName, sizeName, variants } from "@/lib/catalog";
import { money } from "@/lib/format";
import { useLang } from "@/state/lang";
import { priceOf, useShop } from "@/state/shop";
import { calmMotion } from "@/ui/CrateView";
import { Check } from "@/ui/icons";

const GLOVES = variants.get("20|m|blue")!;
const TIME = 5600;

/** The way to an order in three panels. They play one after another until somebody takes over. */
export function Steps() {
  const { t, lang } = useLang();
  const shop = useShop();
  const [step, setStep] = useState(0);
  const [round, setRound] = useState(0);
  const [auto, setAuto] = useState(true);
  const [seen, setSeen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const watch = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.35 });
    watch.observe(root.current!);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    if (!auto || !seen || calmMotion()) return;
    const timer = setTimeout(() => {
      setStep((step + 1) % 3);
      setRound((r) => r + 1);
    }, TIME);
    return () => clearTimeout(timer);
  }, [auto, seen, step]);

  const take = (i: number) => {
    setAuto(false);
    if (i === step) return;
    setStep(i);
    setRound((r) => r + 1);
  };
  const play = (i: number) => (seen && i === step ? round + 1 : 0);
  const start = () => {
    window.scrollTo({ top: 0, behavior: calmMotion() ? "auto" : "smooth" });
    document.getElementById("ask")?.focus({ preventScroll: true });
  };

  const panels: { title: string; text: string; color: string; ink: string; demo: ReactNode }[] = [
    { title: t.steps.one, text: t.steps.oneText, color: "#ffc21a", ink: "#0b1420", demo: <TypedOrder run={play(0)} sum={money(priceOf(GLOVES, shop) * 10, lang)} /> },
    { title: t.steps.two, text: t.steps.twoText, color: "#ff9dbb", ink: "#0b1420", demo: <TypedPhone run={play(1)} /> },
    { title: t.steps.three, text: t.steps.threeText, color: "#0f5b47", ink: "#ffffff", demo: <Way run={play(2)} /> },
  ];

  return (
    <section className="steps" id="how">
      <div className="steps-top">
        <h2 className="h2">{t.steps.title}</h2>
        <div className="steps-side">
          <p className="lead">{t.steps.text(money(shop.minOrder, lang))}</p>
          <button className="pill dark" type="button" onClick={start}>
            {t.steps.start}
          </button>
        </div>
      </div>
      <div className="steps-row" ref={root}>
        {panels.map((p, i) => (
          <div
            key={i}
            className="step"
            data-on={i === step}
            style={{ "--c": p.color, "--i": p.ink } as CSSProperties}
            onPointerEnter={(e: PointerEvent) => e.pointerType === "mouse" && take(i)}
          >
            <button className="step-tap" type="button" aria-label={`${i + 1}. ${p.title}`} aria-pressed={i === step} onClick={() => take(i)} onFocus={(e) => e.currentTarget.matches(":focus-visible") && take(i)} />
            <span className="step-n" aria-hidden="true">
              {i + 1}
            </span>
            <div className="step-demo" aria-hidden="true">
              {p.demo}
            </div>
            <div className="step-words">
              <h3>{p.title}</h3>
              <p>{p.text}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * How far a small scene has gone. Every new `run` plays it from the start; with no run,
 * or for people who asked for less motion, the scene stands finished.
 */
function useScene(run: number, frames: number[]) {
  const [state, setState] = useState({ run: 0, at: frames.length });
  if (state.run !== run) setState({ run, at: run && !calmMotion() ? 0 : frames.length });
  useEffect(() => {
    if (!run || calmMotion()) return;
    const timers = frames.map((ms, i) => setTimeout(() => setState({ run, at: i + 1 }), ms));
    return () => timers.forEach(clearTimeout);
    // the frames are constants of each scene
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);
  return state.at;
}
const typing = (letters: number, ms: number, from = 500) => Array.from({ length: letters }, (_, i) => from + i * ms);

function TypedOrder({ run, sum }: { run: number; sum: string }) {
  const { t, lang } = useLang();
  const line = t.steps.demoLine;
  const frames = typing(line.length, 60);
  const at = useScene(run, [...frames, frames[frames.length - 1] + 350]);
  return (
    <div className="typed">
      <div className="typed-line">
        {line.slice(0, at)}
        <i className="typed-caret" />
      </div>
      <div className="typed-good" data-on={at > line.length}>
        <span className="typed-photo">
          <img src={photoUrl(photosOf(GLOVES)[0])} alt="" loading="lazy" />
        </span>
        <span>
          <b>
            {productName(GLOVES.product, lang)}, {sizeName(GLOVES.size, lang)}
          </b>
          <br />
          {t.count(10, GLOVES.product.unit)}, {sum}
        </span>
      </div>
    </div>
  );
}

function TypedPhone({ run }: { run: number }) {
  const { t } = useLang();
  const line = t.steps.demoPhone;
  const frames = typing(line.length, 75);
  const end = frames[frames.length - 1];
  const at = useScene(run, [...frames, end + 500, end + 850]);
  const done = at > line.length + 1;
  return (
    <div className="typed">
      <div className="typed-line typed-phone">
        {line.slice(0, at)}
        <i className="typed-caret" />
      </div>
      <span className="pill dark typed-button" data-press={at === line.length + 1} data-done={done}>
        {done ? (
          <>
            <Check /> {t.steps.demoDone}
          </>
        ) : (
          t.steps.demoButton
        )}
      </span>
    </div>
  );
}

function Way({ run }: { run: number }) {
  const { t } = useLang();
  const at = useScene(run, [500, 1500, 2500, 3500]);
  return (
    <div className="way" style={{ "--p": Math.max(0, at - 1) / 3 } as CSSProperties}>
      <div className="way-line">
        <i />
        <span className="way-box">
          <svg width="66" height="66" viewBox="0 0 46 46" fill="none">
            <path d="M7 13h32v25.5H7z" fill="#ff6a13" />
            <path d="M5 9v31.5h36V9" stroke="#fff" strokeWidth="4" />
          </svg>
        </span>
      </div>
      <ol>
        {t.steps.demoPath.map((s, i) => (
          <li key={s} data-on={i < at}>
            {s}
          </li>
        ))}
      </ol>
    </div>
  );
}
