import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { VinylRecord } from '../data/records';

interface PhonographStackProps {
  records: VinylRecord[];
  pickedIndex: number;
  onPickRecord: (index: number) => void;
}

const ease = (a: number, b: number, t: number) => {
  const clamped = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return clamped * clamped * (3 - 2 * clamped);
};

const PhonographStack: React.FC<PhonographStackProps> = ({
  records,
  pickedIndex,
  onPickRecord,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pickedRef = useRef(pickedIndex);
  const onPickRef = useRef(onPickRecord);

  useEffect(() => {
    pickedRef.current = pickedIndex;
  }, [pickedIndex]);

  useEffect(() => {
    onPickRef.current = onPickRecord;
  }, [onPickRecord]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    const gl = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    gl.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    stage.appendChild(gl.domElement);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x554a40, 0.8));
    const sun = new THREE.DirectionalLight(0xfff0dd, 0.9);
    sun.position.set(-5, 10, 4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.001;
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
    scene.add(sun);

    const textures: THREE.CanvasTexture[] = [];
    const materials: THREE.Material[] = [];
    const geometries: THREE.BufferGeometry[] = [];
    let disposed = false;

    const canvasTex = (draw: (x: CanvasRenderingContext2D) => void) => {
      const c = document.createElement('canvas');
      c.width = c.height = 1024;
      const x = c.getContext('2d')!;
      const tex = new THREE.CanvasTexture(c);
      tex.anisotropy = gl.capabilities.getMaxAnisotropy();
      const run = () => {
        if (disposed) return;
        draw(x);
        tex.needsUpdate = true;
      };
      run();
      document.fonts
        .load('600 40px Fraunces')
        .then(run)
        .catch(() => {});
      textures.push(tex);
      return tex;
    };

    const face = (title: string, color: string) =>
      canvasTex((x) => {
        x.fillStyle = '#161412';
        x.fillRect(0, 0, 1024, 1024);
        for (let r = 200; r < 495; r += 5) {
          x.strokeStyle =
            r % 85 < 5
              ? '#4a443d'
              : `rgba(255,240,220,${0.035 + Math.random() * 0.06})`;
          x.lineWidth = r % 85 < 5 ? 5 : 1.5;
          x.beginPath();
          x.arc(512, 512, r, 0, 7);
          x.stroke();
        }
        x.fillStyle = color;
        x.beginPath();
        x.arc(512, 512, 180, 0, 7);
        x.fill();
        x.fillStyle = '#f3ead8';
        x.textAlign = 'center';
        x.font = '600 36px Fraunces, Georgia, serif';
        x.fillText(title, 512, 440);
        x.font = '600 26px Fraunces, Georgia, serif';
        x.fillText('33\u2153 rpm', 512, 610);
        x.fillStyle = '#161412';
        x.beginPath();
        x.arc(512, 512, 14, 0, 7);
        x.fill();
      });

    const side = new THREE.MeshStandardMaterial({
      color: 0x1b1917,
      roughness: 0.35,
    });
    materials.push(side);

    const cylGeo = new THREE.CylinderGeometry(3, 3, 0.11, 128);
    geometries.push(cylGeo);

    const meshes = records.map((rec, i) => {
      const top = new THREE.MeshStandardMaterial({
        map: face(rec.title, rec.colorA),
        roughness: 0.38,
        metalness: 0.15,
      });
      materials.push(top);
      const m = new THREE.Mesh(cylGeo, [side, top, side]);
      m.userData = {
        x: Math.sin(i * 2.4) * 0.32,
        z: Math.cos(i * 1.7) * 0.28,
        y: i * 0.14,
        out: 0,
        i,
      };
      m.rotation.y = Math.sin(i * 3.1) * 0.5;
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
      return m;
    });

    const floorGeo = new THREE.PlaneGeometry(40, 40);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.22 });
    geometries.push(floorGeo);
    materials.push(floorMat);
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.06;
    floor.receiveShadow = true;
    scene.add(floor);

    let yaw = 0;
    let down: { x: number; last: number; moved: boolean } | null = null;
    const ray = new THREE.Raycaster();
    const pointer = new THREE.Vector2();

    const onPointerDown = (e: PointerEvent) => {
      stage.setPointerCapture(e.pointerId);
      down = { x: e.clientX, last: e.clientX, moved: false };
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!down) return;
      if (Math.abs(e.clientX - down.x) > 6) down.moved = true;
      yaw -= (e.clientX - down.last) * 0.008;
      down.last = e.clientX;
    };

    const onPointerCancel = () => {
      down = null;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (down && !down.moved) {
        const b = stage.getBoundingClientRect();
        pointer.set(
          ((e.clientX - b.left) / b.width) * 2 - 1,
          1 - ((e.clientY - b.top) / b.height) * 2
        );
        ray.setFromCamera(pointer, cam);
        const hit = ray.intersectObjects(meshes)[0];
        const hitIdx = hit ? (hit.object.userData.i as number) : -1;
        onPickRef.current(hit && hitIdx !== pickedRef.current ? hitIdx : -1);
      }
      down = null;
    };

    stage.addEventListener('pointerdown', onPointerDown);
    stage.addEventListener('pointermove', onPointerMove);
    stage.addEventListener('pointercancel', onPointerCancel);
    stage.addEventListener('pointerup', onPointerUp);

    const resizeObserver = new ResizeObserver(() => {
      const W = stage.clientWidth;
      const H = stage.clientHeight;
      if (W === 0 || H === 0) return;
      gl.setSize(W, H);
      cam.aspect = W / H;
      cam.zoom = Math.min(1, (W / H) * 0.9);
      cam.updateProjectionMatrix();
    });
    resizeObserver.observe(stage);

    const clock = new THREE.Clock();
    let rafId = 0;

    const loop = () => {
      rafId = requestAnimationFrame(loop);
      const dt = Math.min(clock.getDelta(), 0.05);
      const currentPicked = pickedRef.current;

      meshes.forEach((m) => {
        const u = m.userData as {
          x: number;
          y: number;
          z: number;
          out: number;
          i: number;
        };
        u.out = Math.max(
          0,
          Math.min(1, u.out + (u.i === currentPicked ? dt : -dt) * 1.2)
        );
        // slide clear of the pile first, then rise and tilt toward the viewer
        const slide = ease(0, 0.5, u.out);
        const rise = ease(0.5, 1, u.out);
        const d = slide * 6.2 * (1 - rise) + rise * 0.4;
        m.position.set(
          u.x + Math.cos(yaw) * d,
          u.y + Math.sqrt(rise) * 3,
          u.z - Math.sin(yaw) * d
        );
        m.rotation.order = 'YXZ';
        m.rotation.set(
          rise * 0.75,
          u.i === currentPicked
            ? m.rotation.y + (yaw - m.rotation.y) * rise * 0.15
            : m.rotation.y,
          0
        );
      });

      cam.position.set(Math.sin(yaw) * 13, 10, Math.cos(yaw) * 13);
      cam.lookAt(0, 1.4, 0);
      gl.render(scene, cam);
    };

    loop();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      stage.removeEventListener('pointerdown', onPointerDown);
      stage.removeEventListener('pointermove', onPointerMove);
      stage.removeEventListener('pointercancel', onPointerCancel);
      stage.removeEventListener('pointerup', onPointerUp);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      gl.dispose();
      if (gl.domElement.parentNode === stage) {
        stage.removeChild(gl.domElement);
      }
    };
  }, [records]);

  const handlePullNext = () => {
    const len = records.length;
    onPickRecord(pickedIndex < 0 ? len - 1 : (pickedIndex + len - 1) % len);
  };

  return (
    <section className="pane" aria-label="Phonograph disc stack">
      <div
        ref={stageRef}
        className="stage stage--stack"
        role="img"
        aria-label="3D stack of vinyl records"
      />
      <p className="stack-caption" aria-live="polite">
        {pickedIndex < 0 ? 'Tap a record to pull it out' : records[pickedIndex].title}
      </p>
      <button type="button" className="stack-next" onClick={handlePullNext}>
        Pull out the next record
      </button>
    </section>
  );
};

export default PhonographStack;
