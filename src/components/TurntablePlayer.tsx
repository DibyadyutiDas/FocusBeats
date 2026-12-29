import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { VinylRecord } from '../data/records';

interface TurntablePlayerProps {
  record: VinylRecord;
}

interface LabelRenderer {
  update: (title: string, color: string) => void;
  dispose: () => void;
}

const TurntablePlayer: React.FC<TurntablePlayerProps> = ({ record }) => {
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [spinning, setSpinning] = useState(
    () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  const [rpm, setRpm] = useState(33.333);
  const [flipped, setFlipped] = useState(false);

  const spinningRef = useRef(spinning);
  const rpmRef = useRef(rpm);
  const flippedRef = useRef(flipped);
  const recordRef = useRef(record);

  const labelARef = useRef<LabelRenderer | null>(null);
  const labelBRef = useRef<LabelRenderer | null>(null);
  const resetProgressRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    spinningRef.current = spinning;
  }, [spinning]);

  useEffect(() => {
    rpmRef.current = rpm;
  }, [rpm]);

  useEffect(() => {
    flippedRef.current = flipped;
  }, [flipped]);

  useEffect(() => {
    recordRef.current = record;
    labelARef.current?.update(record.title, record.colorA);
    labelBRef.current?.update(record.title, record.colorB);
    resetProgressRef.current?.();
  }, [record]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    const gl = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    gl.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    stage.appendChild(gl.domElement);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];
    let disposed = false;

    const vinyl = new THREE.ShaderMaterial({
      extensions: { derivatives: true },
      vertexShader: `varying vec3 p,w,n,t;
void main(){p=position;
 w=(modelMatrix*vec4(position,1.)).xyz;
 n=normalize(mat3(modelMatrix)*normal);
 t=mat3(modelMatrix)*vec3(-position.z,0.,position.x);
 gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
      fragmentShader: `varying vec3 p,w,n,t;
float h(float x){return fract(sin(x*91.7)*4375.5);}
void main(){
 float r=length(p.xz), a=atan(p.z,p.x);
 vec3 N=normalize(n), T=normalize(t), V=normalize(cameraPosition-w);
 float fade=clamp(1.-fwidth(r)*45.,0.,1.);
 float groove=mix(.5,h(floor(r*70.)),fade);
 float gap=0.;
 for(int i=0;i<4;i++){float g=1.45+float(i)*.34; gap=max(gap,1.-smoothstep(.008,.018,abs(r-g)));}
 float area=step(1.22,r)*step(r,2.88);
 vec3 col=vec3(.012)+groove*.018*area;
 for(int i=0;i<2;i++){
  vec3 L=normalize(i==0?vec3(-5.,6.,3.):vec3(6.,4.,-4.));
  vec3 H=normalize(L+V);
  float th=dot(T,H), s=sqrt(max(0.,1.-th*th));
  float face=max(dot(N,L),0.);
  float sheen=pow(s,60.)*(.25+.35*groove)*area*(1.-gap)+pow(s,8.)*.04;
  float gloss=pow(max(dot(N,H),0.),90.)*(gap+1.-area)*.5;
  col+=(sheen+gloss)*face*(i==0?vec3(1.,.95,.88):vec3(.7,.82,1.));
 }
 col+=step(.9985,h(floor(r*55.)+floor(a*9.)*13.))*.07*area;
 gl_FragColor=vec4(col,1.);}`,
    });
    materials.push(vinyl);

    function createLabel(
      sideName: string,
      initialTitle: string,
      initialColor: string
    ): { material: THREE.MeshBasicMaterial; controller: LabelRenderer } {
      const c = document.createElement('canvas');
      c.width = c.height = 1024;
      const x = c.getContext('2d')!;
      let currentTitle = initialTitle;
      let currentColor = initialColor;

      const tex = new THREE.CanvasTexture(c);
      tex.anisotropy = gl.capabilities.getMaxAnisotropy();
      textures.push(tex);

      const draw = () => {
        if (disposed) return;
        x.fillStyle = currentColor;
        x.fillRect(0, 0, 1024, 1024);
        x.strokeStyle = x.fillStyle = '#f6ead2';
        x.textAlign = 'center';
        [470].forEach((r) => {
          x.lineWidth = 3;
          x.beginPath();
          x.arc(512, 512, r, 0, 7);
          x.stroke();
        });
        const text = (s: string, y: number, z: number) => {
          x.font = `600 ${z}px Fraunces, Georgia, serif`;
          x.fillText(s, 512, y);
        };
        text(currentTitle, 300, 72);
        text('Side ' + sideName, 780, 48);
        tex.needsUpdate = true;
      };

      draw();
      document.fonts
        .load('600 40px Fraunces')
        .then(draw)
        .catch(() => {});

      const material = new THREE.MeshBasicMaterial({ map: tex });
      materials.push(material);

      return {
        material,
        controller: {
          update: (nextTitle: string, nextColor: string) => {
            currentTitle = nextTitle;
            currentColor = nextColor;
            draw();
          },
          dispose: () => {
            tex.dispose();
          },
        },
      };
    }

    const tilt = new THREE.Group();
    const disc = new THREE.Group();
    tilt.add(disc);
    scene.add(tilt);

    const black = new THREE.MeshBasicMaterial({
      color: 0x151515,
      side: THREE.DoubleSide,
    });
    materials.push(black);

    // Lathe profile: spindle hole, flat faces, rounded raised rim
    const profile = [
      [0.07, -0.04],
      [2.9, -0.04],
      [2.96, -0.065],
      [3, -0.045],
      [3.015, 0],
      [3, 0.045],
      [2.96, 0.065],
      [2.9, 0.04],
      [0.07, 0.04],
      [0.07, -0.04],
    ].map((v) => new THREE.Vector2(v[0], v[1]));
    const latheGeo = new THREE.LatheGeometry(profile, 180);
    geometries.push(latheGeo);
    disc.add(new THREE.Mesh(latheGeo, vinyl));

    const ringGeo = new THREE.RingGeometry(0.07, 1.08, 96);
    geometries.push(ringGeo);

    const sideA = createLabel(
      'A',
      recordRef.current.title,
      recordRef.current.colorA
    );
    const sideB = createLabel(
      'B',
      recordRef.current.title,
      recordRef.current.colorB
    );
    labelARef.current = sideA.controller;
    labelBRef.current = sideB.controller;

    (
      [
        [sideA.material, 1],
        [sideB.material, -1],
      ] as const
    ).forEach(([matLabel, d]) => {
      const m = new THREE.Mesh(ringGeo, matLabel);
      m.rotation.x = (-d * Math.PI) / 2;
      m.position.y = d * 0.043;
      disc.add(m);
    });

    const holeGeo = new THREE.CylinderGeometry(0.071, 0.071, 0.087, 32, 1, true);
    geometries.push(holeGeo);
    const hole = new THREE.Mesh(holeGeo, black);
    disc.add(hole);

    // Turntable
    scene.add(new THREE.HemisphereLight(0xffffff, 0x333333, 0.75));
    const sun = new THREE.DirectionalLight(0xfff0dd, 0.8);
    sun.position.set(-5, 8, 4);
    scene.add(sun);

    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.001;
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });

    const mat = (color: number, metalness: number, roughness: number) => {
      const m = new THREE.MeshStandardMaterial({ color, metalness, roughness });
      materials.push(m);
      return m;
    };

    const grain = document.createElement('canvas');
    grain.width = grain.height = 512;
    const g = grain.getContext('2d')!;
    g.fillStyle = '#6b3a22';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 220; i++) {
      const y = Math.random() * 512;
      const ph = Math.random() * 7;
      g.strokeStyle =
        Math.random() < 0.65 ? 'rgba(40,16,6,.3)' : 'rgba(190,120,70,.2)';
      g.lineWidth = 0.5 + Math.random() * 3;
      g.beginPath();
      for (let x = 0; x <= 512; x += 16) {
        g.lineTo(
          x,
          y + Math.sin(x / 90 + ph) * 5 + Math.sin(y / 40 + x / 200) * 9
        );
      }
      g.stroke();
    }

    const wood = mat(0xffffff, 0.1, 0.42);
    const steel = mat(0xc9c5bc, 0.55, 0.38);
    const dark = mat(0x34302b, 0.2, 0.6);
    const ivory = mat(0xe9e1cf, 0, 0.7);
    const woodTex = new THREE.CanvasTexture(grain);
    woodTex.anisotropy = 8;
    textures.push(woodTex);
    wood.map = woodTex;

    const add = (
      geo: THREE.BufferGeometry,
      m: THREE.Material,
      x: number,
      y: number,
      z: number,
      parent: THREE.Object3D = scene
    ) => {
      geometries.push(geo);
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      parent.add(o);
      return o;
    };

    const cyl = (r: number, h: number) => new THREE.CylinderGeometry(r, r, h, 96);
    const box = (w: number, h: number, d: number) =>
      new THREE.BoxGeometry(w, h, d);

    const slab = (
      w: number,
      d: number,
      h: number,
      rad: number,
      m: THREE.Material,
      y: number
    ) => {
      const x = w / 2;
      const z = d / 2;
      const q = new THREE.Shape();
      q.moveTo(-x + rad, -z);
      q.lineTo(x - rad, -z);
      q.quadraticCurveTo(x, -z, x, -z + rad);
      q.lineTo(x, z - rad);
      q.quadraticCurveTo(x, z, x - rad, z);
      q.lineTo(-x + rad, z);
      q.quadraticCurveTo(-x, z, -x, z - rad);
      q.lineTo(-x, -z + rad);
      q.quadraticCurveTo(-x, -z, -x + rad, -z);
      const geo = new THREE.ExtrudeGeometry(q, {
        depth: h - 0.16,
        bevelThickness: 0.08,
        bevelSize: 0.08,
        bevelOffset: -0.08,
        bevelSegments: 4,
        curveSegments: 12,
      });
      geo.rotateX(-Math.PI / 2);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) / 9, uv.getY(i) / 7);
      }
      return add(geo, m, 0.8, y + 0.08, 0);
    };

    slab(9.4, 7.2, 0.5, 0.3, wood, -1.14);
    slab(9.4, 7.2, 0.34, 0.3, ivory, -0.64);
    add(cyl(3.12, 0.24), steel, 0, -0.19, 0);
    add(cyl(0.065, 0.3), steel, 0, 0.05, 0);
    for (const x of [-3, 4.6]) {
      for (const z of [-2.8, 2.8]) {
        add(cyl(0.35, 0.3), dark, x, -1.29, z);
      }
    }
    add(cyl(0.28, 0.08), mat(0xb9602f, 0.2, 0.5), -3.2, -0.27, 3);
    const lampMat = new THREE.MeshBasicMaterial();
    materials.push(lampMat);
    add(cyl(0.08, 0.05), lampMat, 4.9, -0.27, 3);
    add(cyl(0.55, 0.14), dark, 3.8, -0.23, -2.2);
    add(cyl(0.2, 0.7), steel, 3.8, 0.1, -2.2);

    const floorMat = new THREE.ShadowMaterial({ opacity: 0.25 });
    materials.push(floorMat);
    const floor = add(new THREE.PlaneGeometry(40, 40), floorMat, 0, -1.45, 0);
    floor.rotation.x = -Math.PI / 2;

    // Tonearm points along +z from its pivot
    const arm = new THREE.Group();
    arm.position.set(3.8, 0.5, -2.2);
    scene.add(arm);
    add(cyl(0.065, 4.9), steel, 0, 0, 1.55, arm).rotation.x = Math.PI / 2;
    add(cyl(0.27, 0.55), dark, 0, 0, -0.85, arm).rotation.x = Math.PI / 2;
    add(box(0.32, 0.16, 0.6), dark, 0, -0.1, 4.15, arm);
    add(
      box(0.22, 0.14, 0.3),
      mat(0xa8322d, 0.2, 0.4),
      0,
      -0.24,
      4.27,
      arm
    );
    add(cyl(0.018, 0.16), steel, 0, -0.37, 4.3, arm);

    scene.traverse((o) => {
      if (o instanceof THREE.Mesh && o !== floor) {
        o.castShadow = true;
        o.receiveShadow = o.material instanceof THREE.MeshStandardMaterial;
      }
    });

    let swing = 0;
    let lift = 1;
    let progress = 0;
    let yaw = 0;
    let pitch = 1;
    let dist = 18;
    let speed = 0;
    let flip = 0;

    resetProgressRef.current = () => {
      progress = 0;
    };

    const pts = new Map<number, [number, number]>();
    const zoom = (f: number) => {
      dist = Math.max(8, Math.min(28, dist * f));
    };
    const spread = () => {
      const [a, b] = [...pts.values()];
      return Math.hypot(a[0] - b[0], a[1] - b[1]);
    };

    const onPointerDown = (e: PointerEvent) => {
      stage.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, [e.clientX, e.clientY]);
    };
    const onPointerUpOrCancel = (e: PointerEvent) => {
      pts.delete(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      const o = pts.get(e.pointerId);
      if (!o) return;
      const before = pts.size > 1 ? spread() : 0;
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      if (pts.size > 1) {
        zoom(before / (spread() || 1));
        return;
      }
      yaw -= (e.clientX - o[0]) * 0.008;
      pitch = Math.max(0.05, Math.min(1.55, pitch + (e.clientY - o[1]) * 0.008));
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom(1 + e.deltaY * 0.001);
    };

    stage.addEventListener('pointerdown', onPointerDown);
    stage.addEventListener('pointerup', onPointerUpOrCancel);
    stage.addEventListener('pointercancel', onPointerUpOrCancel);
    stage.addEventListener('pointermove', onPointerMove);
    stage.addEventListener('wheel', onWheel, { passive: false });

    const resizeObserver = new ResizeObserver(() => {
      const W = stage.clientWidth;
      const H = stage.clientHeight;
      if (W === 0 || H === 0) return;
      gl.setSize(W, H);
      cam.aspect = W / H;
      cam.zoom = Math.min(1, (W / H) * 0.85);
      cam.updateProjectionMatrix();
    });
    resizeObserver.observe(stage);

    const clock = new THREE.Clock();
    let rafId = 0;

    const loop = () => {
      rafId = requestAnimationFrame(loop);
      const dt = Math.min(clock.getDelta(), 0.05);
      const isSpinning = spinningRef.current;
      const targetRpm = rpmRef.current;
      const isFlipped = flippedRef.current;

      speed +=
        ((isSpinning ? (targetRpm / 60) * Math.PI * 2 : 0) - speed) *
        Math.min(1, dt * 2.5);
      disc.rotation.y -= speed * dt;

      const flipTarget = isFlipped ? Math.PI : 0;
      flip += (flipTarget - flip) * Math.min(1, dt * 5);
      tilt.rotation.z = flip;
      tilt.position.y = Math.sin(flip) * 3.3;

      // arm: raise, swing over, then lower
      const flipping = Math.abs(flipTarget - flip) > 0.02;
      const play = isSpinning && !flipping;
      const goal = play ? -0.378 - 0.368 * progress : 0;
      const there = Math.abs(goal - swing) < 0.015;
      const up = there && (play || goal === 0) ? 0 : 1;
      lift += (up - lift) * Math.min(1, dt * 4);
      if (lift > 0.85 || there) swing += (goal - swing) * Math.min(1, dt * 2.2);
      if (play && lift < 0.1) progress = (progress + dt / 180) % 1;
      if (flipping) progress = 0;
      arm.rotation.y = swing;
      arm.position.y = 0.5 + lift * 0.3;

      lampMat.color.set(isSpinning ? 0xff8a3d : 0x6b5f52);

      cam.position
        .set(
          Math.sin(yaw) * Math.cos(pitch),
          Math.sin(pitch),
          Math.cos(yaw) * Math.cos(pitch)
        )
        .multiplyScalar(dist);
      cam.position.x += 0.8;
      cam.lookAt(0.8, -0.3, 0);
      gl.render(scene, cam);
    };

    loop();

    return () => {
      disposed = true;
      labelARef.current = null;
      labelBRef.current = null;
      resetProgressRef.current = null;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      stage.removeEventListener('pointerdown', onPointerDown);
      stage.removeEventListener('pointerup', onPointerUpOrCancel);
      stage.removeEventListener('pointercancel', onPointerUpOrCancel);
      stage.removeEventListener('pointermove', onPointerMove);
      stage.removeEventListener('wheel', onWheel);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      gl.dispose();
      if (gl.domElement.parentNode === stage) {
        stage.removeChild(gl.domElement);
      }
    };
  }, []);

  return (
    <section className="pane" aria-label="3D record player turntable">
      <div
        ref={stageRef}
        className="stage stage--turntable"
        role="img"
        aria-label={`3D record player playing ${record.title}. Drag to rotate, scroll to zoom.`}
      />
      <nav className="turntable-nav">
        <button type="button" onClick={() => setSpinning((s) => !s)}>
          {spinning ? 'Stop' : 'Play'}
        </button>
        <button
          type="button"
          onClick={() => setRpm((r) => (r < 40 ? 45 : 33.333))}
        >
          {`Switch to ${rpm < 40 ? 45 : 33} rpm`}
        </button>
        <button type="button" onClick={() => setFlipped((f) => !f)}>
          {`Flip to side ${flipped ? 'A' : 'B'}`}
        </button>
      </nav>
    </section>
  );
};

export default TurntablePlayer;
