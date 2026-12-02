import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Lazy WebGL scene host.
 * - fetches the scene chunk only when its section is within one viewport
 * - unmounts (disposing GPU resources) when it is further away
 * - pauses rendering when off-screen or the tab is hidden
 * - caps DPR (1.75 desktop / 1.5 mobile)
 * - falls back to a poster without WebGL2, or when FPS stays < 30
 * - emits `scene-ready` after the first real frame (drives the boot loader)
 */
type Props<P> = {
  name: string;
  load: () => Promise<{ default: ComponentType<P & { section: HTMLElement }> }>;
  sceneProps?: P;
  eager?: boolean;
  poster?: string;
  alt: string;
  sectionSelector?: string;
};

const params = typeof window !== 'undefined' ? new URLSearchParams(location.search) : null;
const forcePoster = params?.has('poster') ?? false;

function hasWebGL2() {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

export default function SceneMount<P extends object>({ name, load, sceneProps, eager, poster, alt, sectionSelector }: Props<P>) {
  const host = useRef<HTMLDivElement>(null);
  const [section, setSection] = useState<HTMLElement | null>(null);
  const [near, setNear] = useState(!!eager);
  const [visible, setVisible] = useState(!!eager);
  const [pageVisible, setPageVisible] = useState(true);
  const [mode, setMode] = useState<'3d' | 'poster'>('3d');
  const [ready, setReady] = useState(false);
  const [Scene, setScene] = useState<ComponentType<any> | null>(null);
  const [Host, setHost] = useState<ComponentType<any> | null>(null);
  const reduce = useMemo(() => reducedMotion(), []);
  const mobile = typeof window !== 'undefined' && window.matchMedia('(max-width: 800px)').matches;

  useEffect(() => {
    const el = host.current!;
    const sec = (sectionSelector ? el.closest(sectionSelector) : el.closest('section, header')) as HTMLElement;
    setSection(sec);
    if (forcePoster || !hasWebGL2()) {
      setMode('poster');
      window.dispatchEvent(new CustomEvent('scene-ready', { detail: { scene: name, poster: true } }));
      return;
    }
    const nearIO = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '100% 0px 100% 0px' });
    const visIO = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    nearIO.observe(sec);
    visIO.observe(sec);
    const onVis = () => setPageVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      nearIO.disconnect();
      visIO.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [name, sectionSelector]);

  useEffect(() => {
    if (!near || mode !== '3d' || Scene) return;
    let alive = true;
    Promise.all([load(), import('./CanvasHost')]).then(([m, h]) => { if (alive) { setHost(() => h.default); setScene(() => m.default); } });
    return () => { alive = false; };
  }, [near, mode, Scene, load]);

  useEffect(() => { if (!near) setReady(false); }, [near]);

  const frameloop = reduce ? 'demand' : visible && pageVisible ? 'always' : 'never';
  const posterSrc = poster ? (mobile ? poster.replace('.webp', '-m.webp') : poster) : undefined;

  return (
    <div ref={host} className={`scene-mount${ready || mode === 'poster' ? ' ready' : ''}`} role="img" aria-label={alt}>
      {mode === 'poster' ? (
        posterSrc && <img className="poster" src={posterSrc} alt="" decoding="async" onError={(e) => ((e.target as HTMLImageElement).style.display = 'none')} />
      ) : (
        near && Scene && Host && section && (
          <Host Scene={Scene} props={{ section, ...(sceneProps as object) }} frameloop={frameloop} mobile={mobile} reduce={reduce}
            onReady={() => { setReady(true); window.dispatchEvent(new CustomEvent('scene-ready', { detail: { scene: name } })); }}
            onFallback={() => setMode('poster')} />
        )
      )}
    </div>
  );
}
