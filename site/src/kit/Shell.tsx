import { useEffect, useRef, useState, type ReactNode } from 'react';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = () => window.matchMedia('(pointer: fine)').matches;
let lenis: Lenis | null = null;

export function scrollToHash(hash: string) {
  const el = document.querySelector<HTMLElement>(hash);
  if (!el) return;
  if (lenis) lenis.scrollTo(el, { duration: 1.3 });
  else el.scrollIntoView();
  el.setAttribute('tabindex', '-1');
  el.focus({ preventScroll: true });
}

const STEPS: [string, number, string][] = [
  ['dom', 15, 'initializing session…'],
  ['fonts', 25, 'typefaces mounted'],
  ['gl', 10, 'webgl2 context'],
  ['hero', 50, 'scene rendered'],
];

export function Loader({ storageKey, heroLabel }: { storageKey: string; heroLabel?: string }) {
  const [done, setDone] = useState<Set<string>>(new Set());
  const [closed, setClosed] = useState(() => {
    try { return !!sessionStorage.getItem(storageKey); } catch { return false; }
  });
  const [gone, setGone] = useState(closed);
  const [glLine, setGlLine] = useState('webgl2 context');
  const t0 = useRef(performance.now());

  useEffect(() => {
    if (closed) return;
    document.documentElement.style.overflow = 'hidden';
    const mark = (s: string) => setDone((d) => new Set(d).add(s));
    mark('dom');
    document.fonts.ready.then(() => mark('fonts'));
    let gl = false;
    try { gl = !!document.createElement('canvas').getContext('webgl2'); } catch { /* none */ }
    if (!gl) setGlLine('webgl2 unavailable — poster mode');
    mark('gl');
    const onReady = (e: Event) => { if ((e as CustomEvent).detail?.scene === 'hero') mark('hero'); };
    window.addEventListener('scene-ready', onReady);
    const cap = setTimeout(() => close('cap'), 3000);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === 'Escape') close('skipped'); };
    addEventListener('keydown', onKey);
    return () => { window.removeEventListener('scene-ready', onReady); clearTimeout(cap); removeEventListener('keydown', onKey); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pct = STEPS.reduce((a, [k, w]) => a + (done.has(k) ? w : 0), 0);
  function close(why: string) {
    setClosed((c) => {
      if (c) return c;
      document.documentElement.style.overflow = '';
      (window as any).__bootMs = Math.round(performance.now() - t0.current);
      (window as any).__bootWhy = why;
      try { sessionStorage.setItem(storageKey, '1'); } catch { /* ignore */ }
      setTimeout(() => setGone(true), 600);
      return true;
    });
  }
  useEffect(() => { if (pct >= 100) { const t = setTimeout(() => close('complete'), 260); return () => clearTimeout(t); } }, [pct]);

  if (gone) return null;
  return (
    <div className={`loader${closed ? ' done' : ''}`} role="status" aria-live="polite" aria-label="Loading">
      <div className="loader-inner">
        <ul className="loader-log">
          {STEPS.map(([k, , label]) => (
            <li key={k} className={done.has(k) ? 'on' : ''}>
              <span className="ok">[ OK ]</span> &gt; {k === 'gl' ? glLine : k === 'hero' && heroLabel ? heroLabel : label}
            </li>
          ))}
        </ul>
        <div className="loader-row label"><span className="pixel" style={{ color: 'var(--paper)' }}>Loading</span><span>{pct}%</span></div>
        <div className="loader-bar"><div className="loader-fill" style={{ width: `${pct}%` }} /></div>
        <button className="loader-skip" type="button" onClick={() => close('skipped')}>Skip ⏎</button>
      </div>
    </div>
  );
}

export function Nav({ brand, links, cta }: { brand: ReactNode; links: [string, string][]; cta: { href: string; label: string; external?: boolean } }) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const first = useRef<HTMLAnchorElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const on = () => setScrolled(scrollY > 40);
    on();
    addEventListener('scroll', on, { passive: true });
    return () => removeEventListener('scroll', on);
  }, []);
  useEffect(() => {
    if (open) { lenis?.stop(); first.current?.focus(); } else lenis?.start();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && open) { setOpen(false); btn.current?.focus(); } };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [open]);
  return (
    <>
      <header className={`nav${scrolled ? ' scrolled' : ''}`}>
        <a className="nav-name" href="#top">{brand}</a>
        <div className="nav-right">
          <a className="pill pill-solid" href={cta.href} {...(cta.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{cta.label}</a>
          <button ref={btn} className="pill menu-btn" type="button" aria-expanded={open} aria-controls="menu" onClick={() => setOpen((o) => !o)}>
            <span className="menu-bars" aria-hidden="true"><i /><i /></span><span className="menu-label">{open ? 'Close' : 'Menu'}</span>
          </button>
        </div>
      </header>
      <nav className={`menu${open ? ' open' : ''}`} id="menu" aria-label="Sections" hidden={!open}>
        <ol>
          {links.map(([href, label], i) => (
            <li key={href}>
              <a ref={i === 0 ? first : undefined} href={href} onClick={() => setOpen(false)}>
                <span>[{String(i + 1).padStart(2, '0')}]</span>{label}
              </a>
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}

export function Overlays() {
  return (
    <>
      <div className="glitch-band" id="glitch" aria-hidden="true" />
      <div className="reticle" id="reticle" aria-hidden="true">
        <span className="ring" /><span className="tick t1" /><span className="tick t2" /><span className="tick t3" /><span className="tick t4" />
      </div>
    </>
  );
}

const GLYPHS = '#/<>_-=+*01ABCDEF';
function scramble(el: HTMLElement) {
  const nodes: Text[] = [];
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) nodes.push(w.currentNode as Text);
  const finals = nodes.map((n) => n.data);
  el.setAttribute('aria-label', el.textContent ?? '');
  const t0 = performance.now();
  const step = (now: number) => {
    const k = Math.min(1, (now - t0) / 560);
    nodes.forEach((n, i) => {
      const f = finals[i];
      const r = Math.floor(f.length * k);
      let s = f.slice(0, r);
      for (let c = r; c < f.length; c++) s += f[c] === ' ' ? ' ' : GLYPHS[(Math.random() * GLYPHS.length) | 0];
      n.data = s;
    });
    if (k < 1) requestAnimationFrame(step); else nodes.forEach((n, i) => (n.data = finals[i]));
  };
  requestAnimationFrame(step);
}

export function useSiteMotion(ready = true) {
  useEffect(() => {
    if (!ready) return;
    const cleanups: (() => void)[] = [];
    const rm = reduce();
    if (!rm && !lenis) {
      lenis = new Lenis({ lerp: 0.1 });
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add((t) => lenis?.raf(t * 1000));
      gsap.ticker.lagSmoothing(0);
    }
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.('a[href^="#"]') as HTMLAnchorElement | null;
      if (!a || a.getAttribute('href') === '#') return;
      e.preventDefault();
      scrollToHash(a.getAttribute('href')!);
      history.replaceState(null, '', a.getAttribute('href'));
    };
    document.addEventListener('click', onClick);
    cleanups.push(() => document.removeEventListener('click', onClick));

    if (fine() && !rm) {
      const r = document.getElementById('reticle')!;
      r.classList.add('enabled');
      let x = -100, y = -100, cx = -100, cy = -100;
      const mv = (e: PointerEvent) => {
        x = e.clientX; y = e.clientY;
        const t = e.target as Element;
        r.classList.toggle('in-3d', !!t.closest?.('[data-cursor="3d"]'));
        r.classList.toggle('hovering', !!t.closest?.('a, button, input, [data-hover]'));
      };
      const tick = () => { cx += (x - cx) * 0.22; cy += (y - cy) * 0.22; r.style.transform = `translate3d(${cx}px,${cy}px,0)`; };
      addEventListener('pointermove', mv, { passive: true });
      gsap.ticker.add(tick);
      cleanups.push(() => { removeEventListener('pointermove', mv); gsap.ticker.remove(tick); });
    }

    if (!rm) {
      const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { scramble(e.target as HTMLElement); io.unobserve(e.target); } }), { threshold: 0.6 });
      document.querySelectorAll<HTMLElement>('[data-scramble]').forEach((el) => io.observe(el));
      cleanups.push(() => io.disconnect());

      const band = document.getElementById('glitch')!;
      let last = 0;
      const fire = () => {
        const now = performance.now();
        if (now - last < 900) return;
        last = now;
        band.classList.remove('run');
        void band.offsetWidth;
        band.classList.add('run');
      };
      const ctx = gsap.context(() => {
        document.querySelectorAll('[data-section]').forEach((s) => ScrollTrigger.create({ trigger: s, start: 'top 55%', onEnter: fire, onEnterBack: fire }));
        if (document.querySelector('.hero-copy')) {
          gsap.to('.hero-copy', { yPercent: -10, autoAlpha: 0, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom 15%', scrub: true } });
        }
      });
      cleanups.push(() => ctx.revert());
    }
    if (fine() && !rm) {
      const els = document.querySelectorAll<HTMLElement>('[data-tilt]');
      const fns: [HTMLElement, (e: PointerEvent) => void, () => void][] = [];
      els.forEach((g) => {
        const mv = (e: PointerEvent) => {
          const r = g.getBoundingClientRect();
          const px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
          g.style.transform = `perspective(1000px) rotateX(${-py * 6}deg) rotateY(${px * 8}deg) translateZ(4px)`;
          g.style.setProperty('--sheen', `${(0.5 - px) * 100 + 50}%`);
        };
        const lv = () => { g.style.transform = ''; };
        g.addEventListener('pointermove', mv);
        g.addEventListener('pointerleave', lv);
        fns.push([g, mv, lv]);
      });
      cleanups.push(() => fns.forEach(([g, mv, lv]) => { g.removeEventListener('pointermove', mv); g.removeEventListener('pointerleave', lv); }));
    }
    const refresh = () => ScrollTrigger.refresh();
    const t = setTimeout(refresh, 400);
    addEventListener('load', refresh);
    cleanups.push(() => { clearTimeout(t); removeEventListener('load', refresh); });
    return () => cleanups.forEach((c) => c());
  }, [ready]);
}
