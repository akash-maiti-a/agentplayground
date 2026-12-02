import { Suspense, useRef, type ComponentType } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';

const noFallback = new URLSearchParams(location.search).has('nofallback');

function FirstFrame({ onReady }: { onReady: () => void }) {
  const n = useRef(0);
  useFrame(() => {
    n.current++;
    if (n.current === 2) onReady();
  });
  return null;
}

function FpsGuard({ onFallback }: { onFallback: () => void }) {
  const setDpr = useThree((s) => s.setDpr);
  const st = useRef({ t: 0, frames: 0, warm: 0, bad: 0, stage: 0 });
  useFrame((_, dt) => {
    if (noFallback || dt > 0.5) return;
    const s = st.current;
    if (s.warm < 2) { s.warm += dt; return; }
    s.t += dt;
    s.frames++;
    if (s.t >= 2) {
      const fps = s.frames / s.t;
      s.t = 0;
      s.frames = 0;
      s.bad = fps < 30 ? s.bad + 1 : 0;
      if (s.bad >= 2) {
        s.bad = 0;
        if (s.stage === 0) { s.stage = 1; setDpr(1); } else onFallback();
      }
    }
  });
  return null;
}

export default function CanvasHost({ Scene, props, frameloop, mobile, reduce, onReady, onFallback }: {
  Scene: ComponentType<any>; props: object; frameloop: 'always' | 'demand' | 'never'; mobile: boolean; reduce: boolean; onReady: () => void; onFallback: () => void;
}) {
  return (
    <Canvas
      frameloop={frameloop}
      dpr={[1, mobile ? 1.5 : 1.75]}
      gl={{ antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false }}
      camera={{ fov: 40, near: 0.1, far: 200, position: [0, 2, 12] }}
      onCreated={({ gl }) => gl.setClearColor('#05070b')}
    >
      <Suspense fallback={null}>
        <Scene {...props} />
        <FirstFrame onReady={onReady} />
      </Suspense>
      {!reduce && <FpsGuard onFallback={onFallback} />}
    </Canvas>
  );
}
