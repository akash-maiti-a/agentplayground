import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import { useSectionProgress, useParallax, ease, makeLabelTexture, reducedMotion } from '../kit/shared';
import { heroStore, replayStore, statesAt, type ReplayData, type ReplayState, type Store } from './store';

const FIXED: Record<string, [number, number]> = {
  'vault-kms': [0, 0],
  'ledger-db': [-2.5, -0.5],
  'directory-svc': [-1.3, 1.8],
  forge: [2.3, -2.1],
  watchtower: [-0.4, -2.9],
};
function layout(data: ReplayData) {
  const pos: Record<string, THREE.Vector3> = {};
  const desks = data.topology.nodes.filter((n) => n.zone === 'commons').sort((a, b) => a.id.localeCompare(b.id));
  desks.forEach((n, i) => {
    const a = (i - 2.5) * ((Math.PI * 2) / desks.length);
    pos[n.id] = new THREE.Vector3(Math.sin(a) * 6.2, 0, Math.cos(a) * 6.2);
  });
  const per = data.topology.nodes.filter((n) => n.zone === 'perimeter');
  per.forEach((n, i) => {
    const a = (i - (per.length - 1) / 2) * 0.5;
    pos[n.id] = new THREE.Vector3(Math.sin(a) * 10, 0, Math.cos(a) * 10);
  });
  data.topology.nodes.forEach((n, i) => {
    if (pos[n.id]) return;
    const f = FIXED[n.id];
    if (f) pos[n.id] = new THREE.Vector3(f[0], 0, f[1]);
    else {
      const a = i * 2.4;
      pos[n.id] = new THREE.Vector3(Math.sin(a) * 3, 0, Math.cos(a) * 3);
    }
  });
  return pos;
}

const STATE_COLOR: Record<string, THREE.Color> = {
  healthy: new THREE.Color(0.16, 0.42, 0.62),
  foothold: new THREE.Color(3.2, 0.55, 0.25),
  'foothold+admin': new THREE.Color(4.5, 0.4, 0.15),
  isolated: new THREE.Color(0.35, 0.38, 0.42),
  restoring: new THREE.Color(2.6, 1.7, 0.25),
  decoy: new THREE.Color(1.3, 0.8, 3),
};
const CHAL = new THREE.Color(3.2, 0.9, 0.4);
const WARD = new THREE.Color(0.6, 2.4, 3.2);

function useReplay(store: Store) {
  const [s, setS] = useState<ReplayState>(store.get());
  useEffect(() => store.sub(setS), [store]);
  return s;
}

const floorFrag = /* glsl */ `
  varying vec2 vP; uniform float uTime;
  float ln(float v, float w){ float d = abs(fract(v - .5) - .5) / fwidth(v); return 1. - min(d / w, 1.); }
  void main(){
    float r = length(vP); float a = atan(vP.y, vP.x);
    float rings = ln(r / 1.0, 1.0) * .35;
    float spokes = ln(a / 6.2831853 * 48., 1.0) * .22 * smoothstep(2.0, 4.0, r);
    float zone = 0.;
    zone += (1. - smoothstep(0., .05, abs(r - 10.))) * 1.2;
    zone += (1. - smoothstep(0., .05, abs(r - 6.2))) * 1.0;
    zone += (1. - smoothstep(0., .05, abs(r - 3.8))) * 1.0;
    float sweep = smoothstep(.0, .5, fract((a / 6.2831853) - uTime * .05)) * smoothstep(1., .5, fract((a / 6.2831853) - uTime * .05));
    float fade = smoothstep(15., 4., r);
    vec3 col = vec3(.45, .62, .78) * (rings + spokes) + vec3(.22, .88, 1.) * zone * (.55 + .25 * sweep);
    gl_FragColor = vec4(col * fade, 1.);
  }`;
function Floor() {
  const u = useMemo(() => ({ uTime: { value: 0 } }), []);
  useFrame((_, dt) => (u.uTime.value += dt));
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={-0.01}>
      <circleGeometry args={[15, 96]} />
      <shaderMaterial uniforms={u} vertexShader={`varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`} fragmentShader={floorFrag} transparent />
    </mesh>
  );
}

function ZoneLabels() {
  const items = useMemo(
    () =>
      [['PERIMETER', 10.6], ['COMMONS', 6.8], ['CORE · OPS', 4.3]].map(([t, r]) => ({
        r: r as number,
        tex: makeLabelTexture((ctx, w, h) => {
          ctx.clearRect(0, 0, w, h);
          ctx.fillStyle = 'rgba(138,151,165,0.95)';
          ctx.font = '600 64px "JetBrains Mono Variable", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          (ctx as any).letterSpacing = '12px';
          ctx.fillText(t as string, w / 2, h / 2);
        }, 1024, 128),
      })),
    [],
  );
  return (
    <>
      {items.map(({ r, tex }) => (
        <mesh key={r} rotation-x={-Math.PI / 2} position={[0, 0.01, r]}>
          <planeGeometry args={[3.6, 0.45]} />
          <meshBasicMaterial map={tex} transparent toneMapped={false} depthWrite={false} />
        </mesh>
      ))}
    </>
  );
}

function useBrushed() {
  return useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    x.fillStyle = '#5c5c5c';
    x.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 400; i++) {
      const v = 60 + Math.random() * 100;
      x.fillStyle = `rgb(${v},${v},${v})`;
      x.fillRect(0, Math.random() * 128, 128, Math.random() * 1.2);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }, []);
}

function Hosts({ data, pos, states, hot }: { data: ReplayData; pos: Record<string, THREE.Vector3>; states: Record<string, string>; hot: Set<string> }) {
  const rough = useBrushed();
  const nodes = data.topology.nodes;
  const capMat = useRef<THREE.MeshBasicMaterial[]>([]);
  const glass = useRef<THREE.Mesh[]>([]);
  const cur = useRef(nodes.map(() => new THREE.Color().copy(STATE_COLOR.healthy)));
  useFrame(({ clock }, dt) => {
    const k = 1 - Math.exp(-6 * Math.min(dt, 0.05));
    nodes.forEach((n, i) => {
      const s = states[n.id] ?? 'healthy';
      const target = STATE_COLOR[s] ?? STATE_COLOR.healthy;
      const c = cur.current[i];
      c.lerp(target, k);
      const m = capMat.current[i];
      if (m) {
        const pulse = s.startsWith('foothold') ? 0.75 + 0.25 * Math.sin(clock.elapsedTime * 8 + i) : hot.has(n.id) ? 1.6 : 1;
        m.color.copy(c).multiplyScalar(pulse);
      }
      const g = glass.current[i];
      if (g) {
        const want = s === 'isolated' ? 1 : 0;
        const sc = THREE.MathUtils.lerp(g.scale.x, want, k);
        g.scale.setScalar(Math.max(0.0001, sc));
        g.visible = sc > 0.02;
      }
    });
  });
  return (
    <>
      {nodes.map((n, i) => {
        const p = pos[n.id];
        const h = 0.35 + n.value * 0.13;
        const w = n.role === 'workstation' ? 0.55 : 0.85;
        const objective = n.id === data.topology.objective;
        return (
          <group key={n.id} position={p}>
            <mesh position-y={h / 2}>
              <boxGeometry args={[w, h, w]} />
              <meshPhysicalMaterial color={objective ? '#7d8a99' : '#56616e'} metalness={0.85} roughness={0.34} roughnessMap={rough} envMapIntensity={1} />
            </mesh>
            <mesh position-y={h + 0.035}>
              <boxGeometry args={[w * 0.92, 0.06, w * 0.92]} />
              <meshBasicMaterial ref={(m) => { if (m) capMat.current[i] = m; }} toneMapped={false} />
            </mesh>
            {n.business && (
              <mesh rotation-x={-Math.PI / 2} position-y={0.02}>
                <ringGeometry args={[w * 0.85, w * 0.92, 4, 1, Math.PI / 4]} />
                <meshBasicMaterial color={[0.5, 1.4, 1.8]} toneMapped={false} transparent opacity={0.6} />
              </mesh>
            )}
            <mesh ref={(m) => { if (m) glass.current[i] = m; }} position-y={h / 2 + 0.05} visible={false}>
              <boxGeometry args={[w + 0.35, h + 0.45, w + 0.35]} />
              <meshPhysicalMaterial color="#cfe6ff" transmission={0.9} roughness={0.35} thickness={0.5} ior={1.45} clearcoat={0.4} metalness={0} />
            </mesh>
            {objective && <Objective y={h} />}
          </group>
        );
      })}
    </>
  );
}

function Objective({ y }: { y: number }) {
  const ref = useRef<THREE.Mesh>(null!);
  useFrame(({ clock }) => {
    ref.current.rotation.y = clock.elapsedTime * 0.5;
    ref.current.position.y = y + 1.35 + Math.sin(clock.elapsedTime * 1.2) * 0.08;
  });
  return (
    <mesh ref={ref} scale={[0.7, 1.05, 0.7]}>
      <octahedronGeometry args={[1, 0]} />
      <meshPhysicalMaterial color="#e3ecf5" metalness={1} roughness={0.06} clearcoat={1} envMapIntensity={2.4} flatShading />
    </mesh>
  );
}

function Edges({ data, pos, states }: { data: ReplayData; pos: Record<string, THREE.Vector3>; states: Record<string, string> }) {
  const geo = useMemo(() => {
    const arr: number[] = [];
    data.topology.edges.forEach(([a, b]) => {
      const pa = pos[a], pb = pos[b];
      if (pa && pb) arr.push(pa.x, 0.05, pa.z, pb.x, 0.05, pb.z);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Array((arr.length / 3) * 3).fill(0.5), 3));
    return g;
  }, [data, pos]);
  useLayoutEffect(() => {
    const col = geo.getAttribute('color') as THREE.BufferAttribute;
    data.topology.edges.forEach(([a, b], i) => {
      const bad = (states[a] ?? '').startsWith('foothold') || (states[b] ?? '').startsWith('foothold');
      const c = bad ? [2.4, 0.6, 0.3] : [0.3, 0.75, 1.0];
      col.setXYZ(i * 2, c[0], c[1], c[2]);
      col.setXYZ(i * 2 + 1, c[0], c[1], c[2]);
    });
    col.needsUpdate = true;
  }, [states, geo, data]);
  const pk = useRef<THREE.InstancedMesh>(null!);
  const seeds = useMemo(() => data.topology.edges.flatMap((_, i) => [0, 1].map((k) => ({ e: i, t: Math.random(), s: 0.15 + Math.random() * 0.3 * (k + 1) }))), [data]);
  const m4 = useMemo(() => new THREE.Matrix4(), []);
  useFrame((_, dt) => {
    seeds.forEach((d, i) => {
      d.t = (d.t + dt * d.s) % 1;
      const [a, b] = data.topology.edges[d.e];
      const pa = pos[a], pb = pos[b];
      if (!pa || !pb) return;
      m4.makeTranslation(pa.x + (pb.x - pa.x) * d.t, 0.08, pa.z + (pb.z - pa.z) * d.t);
      pk.current.setMatrixAt(i, m4);
    });
    pk.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <lineSegments geometry={geo}>
        <lineBasicMaterial vertexColors toneMapped={false} transparent opacity={0.85} />
      </lineSegments>
      <instancedMesh ref={pk} args={[undefined, undefined, seeds.length]}>
        <sphereGeometry args={[0.045, 8, 8]} />
        <meshBasicMaterial color={[1.4, 2.2, 2.6]} toneMapped={false} />
      </instancedMesh>
    </>
  );
}

function Agent({ kind, target, ok, verb }: { kind: 'c' | 'w'; target: THREE.Vector3 | null; ok: boolean; verb: string }) {
  const g = useRef<THREE.Group>(null!);
  const beam = useRef<THREE.Mesh>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  const home = useMemo(() => (kind === 'c' ? new THREE.Vector3(0, 3.2, 13) : new THREE.Vector3(0, 4.2, 0)), [kind]);
  const pulse = useRef(0);
  useEffect(() => { pulse.current = 0; }, [target, verb]);
  const col = kind === 'c' ? CHAL : WARD;
  useFrame(({ clock }, dt) => {
    const k = 1 - Math.exp(-3.2 * Math.min(dt, 0.05));
    const want = target ? new THREE.Vector3(target.x, kind === 'c' ? 2.6 : 3.3, target.z) : home;
    g.current.position.lerp(want, k);
    g.current.rotation.y += dt * (kind === 'c' ? 1.6 : -0.9);
    pulse.current = Math.min(1, pulse.current + dt * 1.2);
    const b = beam.current;
    const flicker = ok ? 1 : 0.35 + 0.35 * Math.sign(Math.sin(clock.elapsedTime * 30));
    b.visible = !!target;
    const hgt = g.current.position.y;
    b.scale.set(1, hgt, 1);
    b.position.y = -hgt / 2;
    (b.material as THREE.MeshBasicMaterial).opacity = 0.55 * flicker * (1 - pulse.current * 0.4);
    const r = ring.current;
    r.visible = !!target;
    r.position.y = -hgt + 0.06;
    const s = 0.4 + pulse.current * (kind === 'w' ? 1.6 : 1.1);
    r.scale.set(s, s, s);
    (r.material as THREE.MeshBasicMaterial).opacity = (1 - pulse.current) * flicker;
  });
  return (
    <group ref={g} position={home}>
      {kind === 'c' ? (
        <mesh>
          <octahedronGeometry args={[0.32, 0]} />
          <meshBasicMaterial color={col} toneMapped={false} wireframe />
        </mesh>
      ) : (
        <mesh rotation-x={Math.PI / 2}>
          <torusGeometry args={[0.34, 0.05, 10, 40]} />
          <meshBasicMaterial color={col} toneMapped={false} />
        </mesh>
      )}
      <mesh ref={beam}>
        <cylinderGeometry args={[0.025, 0.025, 1, 6, 1, true]} />
        <meshBasicMaterial color={col} toneMapped={false} transparent depthWrite={false} />
      </mesh>
      <mesh ref={ring} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.8, 0.88, 48]} />
        <meshBasicMaterial color={col} toneMapped={false} transparent depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

export default function ArenaScene({ section, data, source }: { section: HTMLElement; data: ReplayData; source: 'hero' | 'replay' }) {
  const store = source === 'hero' ? heroStore : replayStore;
  const s = useReplay(store);
  const pos = useMemo(() => layout(data), [data]);
  const states = useMemo(() => statesAt(data, s), [data, s]);
  const tick = data.runs[s.run].timeline.find((r) => r.t === s.t);
  const zoneCentre = (z: string) => {
    const ns = data.topology.nodes.filter((n) => n.zone === z);
    if (!ns.length) return null;
    const v = new THREE.Vector3();
    ns.forEach((n) => v.add(pos[n.id]));
    return v.multiplyScalar(1 / ns.length);
  };
  const tgt = (id: string | null | undefined) => (id ? pos[id] ?? zoneCentre(id) : null);
  const cTarget = tick?.c && tick.c.verb !== 'DWELL' ? tgt(tick.c.target) : null;
  const wTarget = tick?.w && tick.w.verb !== 'HOLD' ? tgt(tick.w.target) : null;
  const hot = useMemo(() => new Set([tick?.c?.target, tick?.w?.target].filter(Boolean) as string[]), [tick]);

  const { camera, size } = useThree();
  const mobile = size.width < 800;
  const prog = useSectionProgress(section, source === 'hero' ? 'top top' : 'top bottom', 'bottom top');
  useParallax(0.08);
  const still = reducedMotion();
  useFrame(({ clock }) => {
    const p = prog.current.value;
    const cam = camera as THREE.PerspectiveCamera;
    const t = still ? 0.6 : clock.elapsedTime * 0.04;
    if (source === 'hero') {
      const f = ease(p);
      const r = (mobile ? 24 : 19) + f * 4;
      const y = (mobile ? 13 : 9.5) + f * 10;
      camera.position.set(Math.sin(t + 0.35) * r, y, Math.cos(t + 0.35) * r);
      camera.lookAt(mobile ? 0 : -3.2, 0, mobile ? 1.5 : 0);
      cam.fov = mobile ? 50 : 38;
    } else {
      const r = mobile ? 20 : 14;
      camera.position.set(Math.sin(t * 0.7 + 0.2 + p * 0.6) * r, mobile ? 14 : 9.5, Math.cos(t * 0.7 + 0.2 + p * 0.6) * r);
      camera.lookAt(0, 0.4, 1.2);
      cam.fov = mobile ? 48 : 40;
    }
    cam.updateProjectionMatrix();
  }, 0);

  return (
    <>
      <color attach="background" args={['#04060a']} />
      <fog attach="fog" args={['#04060a', 18, 42]} />
      <directionalLight position={[6, 12, 8]} intensity={1.2} color="#eaf4ff" />
      <pointLight position={[0, 3, -8]} intensity={60} color="#38e1ff" distance={26} />
      <pointLight position={[0, 2.5, 12]} intensity={25} color="#ff6a3d" distance={14} />
      <hemisphereLight args={['#3a5068', '#04060a', 1.1]} />
      <pointLight position={[0, 4.5, 0]} intensity={30} color="#cfefff" distance={9} />
      <Environment resolution={128} frames={1}>
        <Lightformer form="rect" intensity={6} position={[0, 6, 4]} rotation-x={Math.PI / 2.5} scale={[12, 1, 1]} />
        <Lightformer form="rect" intensity={2.2} color="#38e1ff" position={[-6, 2, 0]} rotation-y={Math.PI / 2} scale={[8, 0.5, 1]} />
        <Lightformer form="rect" intensity={1.8} color="#ff6a3d" position={[6, 1, 3]} rotation-y={-Math.PI / 2} scale={[4, 0.3, 1]} />
        <Lightformer form="ring" intensity={3} position={[0, -2, 7]} scale={3} />
        <Lightformer form="rect" intensity={4} position={[0, 3, -7]} scale={[10, 2, 1]} />
        <Lightformer form="circle" intensity={5} position={[0, 9, 0]} rotation-x={Math.PI / 2} scale={7} />
        <Lightformer form="rect" intensity={2.5} color="#38e1ff" position={[7, 2, -3]} rotation-y={-Math.PI / 2} scale={[6, 3, 1]} />
      </Environment>

      <Floor />
      <ZoneLabels />
      <Edges data={data} pos={pos} states={states} />
      <Hosts data={data} pos={pos} states={states} hot={hot} />
      <Agent kind="c" target={cTarget} ok={!!tick?.c?.ok} verb={`${s.run}-${s.t}-${tick?.c?.verb}`} />
      <Agent kind="w" target={wTarget} ok={!!tick?.w?.ok} verb={`${s.run}-${s.t}-${tick?.w?.verb}`} />

      <EffectComposer multisampling={0} enableNormalPass={false}>
        <Bloom mipmapBlur luminanceThreshold={0.85} intensity={0.95} />
        <Vignette offset={0.25} darkness={0.8} />
      </EffectComposer>
    </>
  );
}
