import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export type SculptureVariant =
  | 'citadel_crown'
  | 'voice_resonance'
  | 'medal_emblem'
  | 'ticket_beacon'
  | 'bot_reactor';

interface Sculpture3DStageProps {
  variant: SculptureVariant;
  className?: string;
  interactive?: boolean;
  label?: string;
}

const _dummy = new THREE.Object3D();
const _tmpColor = new THREE.Color();

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Multi-variant interactive Three.js PBR sculpture renderer for Ghrab Dashboard.
 * Builds distinct multi-part composite procedural meshes per domain with studio
 * RoomEnvironment IBL, pointer parallax, and Software-WebGL GPU fence pacing.
 */
export const Sculpture3DStage: React.FC<Sculpture3DStageProps> = ({
  variant,
  className = '',
  interactive = true,
  label,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef({ x: 0, y: 0, hovered: false });
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const isSoftwareGl = detectSoftwareWebGL();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    const initialW = Math.max(container.clientWidth, 180);
    const initialH = Math.max(container.clientHeight, 160);
    const camera = new THREE.PerspectiveCamera(36, initialW / initialH, 0.1, 60);
    camera.position.set(0, 0.15, 6.2);
    renderer.setSize(initialW, initialH, false);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Accent palette per sculpture (maintaining Ghrab obsidian + metallic + crisp accent cohesion)
    const accentHex =
      variant === 'voice_resonance'
        ? 0x34d399
        : variant === 'medal_emblem'
          ? 0xf59e0b
          : variant === 'ticket_beacon'
            ? 0xef4444
            : variant === 'bot_reactor'
              ? 0xf43f5e
              : 0xdc2626;

    const hemiLight = new THREE.HemisphereLight(0xdde6ff, 0x12090c, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4eb, 2.3);
    keyLight.position.set(4.2, 5.4, 4.8);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(accentHex, 2.8);
    rimLight.position.set(-4.4, -1.8, -3.2);
    scene.add(rimLight);

    const accentPoint = new THREE.PointLight(accentHex, 2.2, 12, 1.5);
    accentPoint.position.set(1.5, 1.3, 2.7);
    scene.add(accentPoint);

    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    const obsidianMat = new THREE.MeshPhysicalMaterial({
      color: 0x101017,
      metalness: 0.8,
      roughness: 0.18,
      clearcoat: 0.88,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.4,
    });
    const brushedSilverMat = new THREE.MeshStandardMaterial({
      color: 0xc4c8d4,
      metalness: 0.94,
      roughness: 0.28,
      envMapIntensity: 1.3,
    });
    const darkTitaniumMat = new THREE.MeshStandardMaterial({
      color: 0x2c2c38,
      metalness: 0.88,
      roughness: 0.36,
      envMapIntensity: 1.2,
    });
    const accentMetalMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      metalness: 0.78,
      roughness: 0.22,
      emissive: accentHex,
      emissiveIntensity: 0.55,
      envMapIntensity: 1.2,
    });
    const matteSlateMat = new THREE.MeshStandardMaterial({
      color: 0x1a1a23,
      metalness: 0.25,
      roughness: 0.72,
    });
    const glassGlowMat = new THREE.MeshPhysicalMaterial({
      color: accentHex,
      metalness: 0.15,
      roughness: 0.08,
      emissive: accentHex,
      emissiveIntensity: 0.72,
      transparent: true,
      opacity: 0.88,
    });
    materials.push(obsidianMat, brushedSilverMat, darkTitaniumMat, accentMetalMat, matteSlateMat, glassGlowMat);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const animators: Array<(elapsed: number) => void> = [];

    if (variant === 'citadel_crown') {
      // Sculpted Sovereign Citadel Crown: stepped plinth + 6 radial spires + floating prism + twin halo bands
      const baseGeo = new THREE.CylinderGeometry(1.18, 1.38, 0.28, 6);
      const baseMesh = new THREE.Mesh(baseGeo, darkTitaniumMat);
      baseMesh.position.y = -0.78;
      rootGroup.add(baseMesh);
      geometries.push(baseGeo);

      const collarGeo = new THREE.TorusGeometry(1.16, 0.045, 16, 60);
      const collarMesh = new THREE.Mesh(collarGeo, accentMetalMat);
      collarMesh.rotation.x = Math.PI / 2;
      collarMesh.position.y = -0.62;
      rootGroup.add(collarMesh);
      geometries.push(collarGeo);

      const spireGeo = new THREE.ConeGeometry(0.22, 1.25, 4);
      geometries.push(spireGeo);
      const crownRing = new THREE.Group();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const spire = new THREE.Mesh(spireGeo, i % 2 === 0 ? obsidianMat : brushedSilverMat);
        spire.position.set(Math.cos(a) * 1.02, -0.04, Math.sin(a) * 1.02);
        spire.rotation.y = -a + Math.PI / 4;
        spire.rotation.z = -Math.cos(a) * 0.14;
        spire.rotation.x = Math.sin(a) * 0.14;
        crownRing.add(spire);
      }
      rootGroup.add(crownRing);

      const coreGeo = new THREE.OctahedronGeometry(0.56, 0);
      const coreMesh = new THREE.Mesh(coreGeo, glassGlowMat);
      coreMesh.position.y = 0.25;
      rootGroup.add(coreMesh);
      geometries.push(coreGeo);

      const haloGeo = new THREE.TorusGeometry(1.62, 0.026, 12, 72);
      const haloMesh = new THREE.Mesh(haloGeo, brushedSilverMat);
      haloMesh.rotation.x = Math.PI * 0.38;
      haloMesh.rotation.y = 0.25;
      rootGroup.add(haloMesh);
      geometries.push(haloGeo);

      animators.push((t) => {
        crownRing.rotation.y = t * 0.26;
        coreMesh.rotation.y = -t * 0.65;
        coreMesh.position.y = 0.25 + Math.sin(t * 2.1) * 0.12;
        haloMesh.rotation.z = t * 0.35;
      });
    } else if (variant === 'voice_resonance') {
      // Acoustic Resonator Monolith + 12 Equalizer Bars + 3 Pulsing Soundwave Rings
      const capsuleGeo = new THREE.CapsuleGeometry(0.46, 0.72, 12, 24);
      const capsuleMesh = new THREE.Mesh(capsuleGeo, obsidianMat);
      rootGroup.add(capsuleMesh);
      geometries.push(capsuleGeo);

      const grillGeo = new THREE.TorusGeometry(0.49, 0.025, 10, 40);
      geometries.push(grillGeo);
      [-0.22, 0, 0.22].forEach((yOff) => {
        const band = new THREE.Mesh(grillGeo, brushedSilverMat);
        band.rotation.x = Math.PI / 2;
        band.position.y = yOff;
        rootGroup.add(band);
      });

      const barGeo = new THREE.BoxGeometry(0.08, 0.65, 0.08);
      geometries.push(barGeo);
      const eqGroup = new THREE.Group();
      const bars: THREE.Mesh[] = [];
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const bar = new THREE.Mesh(barGeo, i % 3 === 0 ? accentMetalMat : darkTitaniumMat);
        bar.position.set(Math.cos(a) * 1.18, 0, Math.sin(a) * 1.18);
        bar.rotation.y = -a;
        eqGroup.add(bar);
        bars.push(bar);
      }
      rootGroup.add(eqGroup);

      const waveRings: THREE.Mesh[] = [];
      [1.36, 1.62, 1.88].forEach((r, idx) => {
        const wGeo = new THREE.TorusGeometry(r, 0.022, 10, 64);
        geometries.push(wGeo);
        const wMesh = new THREE.Mesh(wGeo, idx === 1 ? accentMetalMat : brushedSilverMat);
        wMesh.rotation.x = Math.PI * 0.45 + idx * 0.16;
        wMesh.rotation.y = idx * 0.35;
        rootGroup.add(wMesh);
        waveRings.push(wMesh);
      });

      animators.push((t) => {
        eqGroup.rotation.y = t * 0.35;
        bars.forEach((b, i) => {
          const s = 0.55 + Math.abs(Math.sin(t * 2.8 + i * 0.65)) * 1.25;
          b.scale.y = s;
        });
        waveRings.forEach((w, i) => {
          w.rotation.z = t * (i % 2 === 0 ? 0.32 : -0.4);
          const pulse = 1 + Math.sin(t * 2.2 - i * 0.8) * 0.04;
          w.scale.setScalar(pulse);
        });
      });
    } else if (variant === 'medal_emblem') {
      // Ceremonial Hexagonal Crest + Star Medallion + Dual Interlocking Laurel Arcs
      const hexShape = new THREE.Shape();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
        const x = Math.cos(a) * 1.15;
        const y = Math.sin(a) * 1.15;
        if (i === 0) hexShape.moveTo(x, y);
        else hexShape.lineTo(x, y);
      }
      hexShape.closePath();

      const shieldGeo = new THREE.ExtrudeGeometry(hexShape, {
        depth: 0.24,
        bevelEnabled: true,
        bevelThickness: 0.07,
        bevelSize: 0.06,
        bevelSegments: 3,
      });
      shieldGeo.center();
      const shieldMesh = new THREE.Mesh(shieldGeo, obsidianMat);
      rootGroup.add(shieldMesh);
      geometries.push(shieldGeo);

      const starGeo = new THREE.OctahedronGeometry(0.54, 0);
      const starMesh = new THREE.Mesh(starGeo, accentMetalMat);
      starMesh.scale.set(1, 1, 0.55);
      starMesh.position.z = 0.24;
      rootGroup.add(starMesh);
      geometries.push(starGeo);

      const backStar = new THREE.Mesh(starGeo, accentMetalMat);
      backStar.scale.set(1, 1, 0.55);
      backStar.position.z = -0.24;
      rootGroup.add(backStar);

      const rimGeo = new THREE.TorusGeometry(1.48, 0.036, 14, 72);
      const rimMesh = new THREE.Mesh(rimGeo, brushedSilverMat);
      rootGroup.add(rimMesh);
      geometries.push(rimGeo);

      const arcGeo = new THREE.TorusGeometry(1.74, 0.028, 12, 56, Math.PI * 1.3);
      geometries.push(arcGeo);
      const arcA = new THREE.Mesh(arcGeo, accentMetalMat);
      arcA.rotation.z = 0.4;
      arcA.rotation.y = 0.35;
      rootGroup.add(arcA);

      const arcB = new THREE.Mesh(arcGeo, brushedSilverMat);
      arcB.rotation.z = Math.PI + 0.4;
      arcB.rotation.y = -0.35;
      rootGroup.add(arcB);

      animators.push((t) => {
        shieldMesh.rotation.y = Math.sin(t * 0.7) * 0.38;
        starMesh.rotation.z = t * 0.55;
        backStar.rotation.z = -t * 0.55;
        arcA.rotation.z = 0.4 + t * 0.35;
        arcB.rotation.z = Math.PI + 0.4 - t * 0.28;
      });
    } else if (variant === 'ticket_beacon') {
      // Precision Support Relay Tower + Stacked Signal Plates + Twin Radar Wings
      const spineGeo = new THREE.CylinderGeometry(0.18, 0.32, 2.0, 8);
      const spineMesh = new THREE.Mesh(spineGeo, obsidianMat);
      rootGroup.add(spineMesh);
      geometries.push(spineGeo);

      const plateGeo = new THREE.CylinderGeometry(0.86, 0.86, 0.08, 6);
      geometries.push(plateGeo);
      const plates: THREE.Mesh[] = [];
      [-0.55, 0.0, 0.55].forEach((y, i) => {
        const plate = new THREE.Mesh(plateGeo, i === 1 ? accentMetalMat : darkTitaniumMat);
        plate.position.y = y;
        plate.scale.setScalar(1 - i * 0.14);
        rootGroup.add(plate);
        plates.push(plate);
      });

      const beaconGeo = new THREE.IcosahedronGeometry(0.34, 0);
      const beaconMesh = new THREE.Mesh(beaconGeo, glassGlowMat);
      beaconMesh.position.y = 1.24;
      rootGroup.add(beaconMesh);
      geometries.push(beaconGeo);

      const wingGeo = new THREE.BoxGeometry(0.95, 0.09, 0.36);
      geometries.push(wingGeo);
      const wingsGroup = new THREE.Group();
      [-1, 1].forEach((dir) => {
        const wing = new THREE.Mesh(wingGeo, brushedSilverMat);
        wing.position.set(dir * 1.12, 0.18, 0);
        wing.rotation.z = dir * 0.32;
        wingsGroup.add(wing);
      });
      rootGroup.add(wingsGroup);

      const ringGeo = new THREE.TorusGeometry(1.56, 0.024, 12, 64);
      const ringMesh = new THREE.Mesh(ringGeo, accentMetalMat);
      ringMesh.rotation.x = Math.PI * 0.42;
      rootGroup.add(ringMesh);
      geometries.push(ringGeo);

      animators.push((t) => {
        plates.forEach((p, idx) => {
          p.rotation.y = t * (idx % 2 === 0 ? 0.42 : -0.58);
        });
        beaconMesh.rotation.y = t * 0.9;
        beaconMesh.position.y = 1.24 + Math.sin(t * 2.5) * 0.09;
        wingsGroup.rotation.y = Math.sin(t * 0.85) * 0.4;
        ringMesh.rotation.z = -t * 0.36;
      });
    } else {
      // bot_reactor: Multi-Axis Cybernetic Gyroscopic Reactor Core + 8 Cooling Fins
      const coreGeo = new THREE.IcosahedronGeometry(0.68, 1);
      const coreMesh = new THREE.Mesh(coreGeo, obsidianMat);
      rootGroup.add(coreMesh);
      geometries.push(coreGeo);

      const filamentGeo = new THREE.IcosahedronGeometry(0.76, 1);
      const wireMat = new THREE.MeshStandardMaterial({
        color: accentHex,
        emissive: accentHex,
        emissiveIntensity: 0.95,
        wireframe: true,
        transparent: true,
        opacity: 0.48,
      });
      materials.push(wireMat);
      const filamentMesh = new THREE.Mesh(filamentGeo, wireMat);
      rootGroup.add(filamentMesh);
      geometries.push(filamentGeo);

      const g1Geo = new THREE.TorusGeometry(1.12, 0.04, 14, 68);
      const g2Geo = new THREE.TorusGeometry(1.42, 0.034, 14, 72);
      const g3Geo = new THREE.TorusGeometry(1.72, 0.026, 12, 80);
      geometries.push(g1Geo, g2Geo, g3Geo);

      const gimbal1 = new THREE.Mesh(g1Geo, accentMetalMat);
      const gimbal2 = new THREE.Mesh(g2Geo, brushedSilverMat);
      const gimbal3 = new THREE.Mesh(g3Geo, darkTitaniumMat);
      gimbal1.rotation.x = Math.PI * 0.25;
      gimbal2.rotation.y = Math.PI * 0.3;
      gimbal3.rotation.x = -Math.PI * 0.38;
      rootGroup.add(gimbal1, gimbal2, gimbal3);

      const finGeo = new THREE.BoxGeometry(0.24, 0.06, 0.14);
      geometries.push(finGeo);
      const finsGroup = new THREE.Group();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const fin = new THREE.Mesh(finGeo, i % 2 === 0 ? accentMetalMat : brushedSilverMat);
        fin.position.set(Math.cos(a) * 1.42, 0, Math.sin(a) * 1.42);
        fin.rotation.y = -a;
        finsGroup.add(fin);
      }
      rootGroup.add(finsGroup);

      animators.push((t) => {
        coreMesh.rotation.y = t * 0.5;
        filamentMesh.rotation.y = -t * 0.35;
        filamentMesh.rotation.x = t * 0.25;
        gimbal1.rotation.x = t * 0.62;
        gimbal1.rotation.y = t * 0.34;
        gimbal2.rotation.y = -t * 0.48;
        gimbal2.rotation.z = t * 0.3;
        gimbal3.rotation.z = -t * 0.32;
        finsGroup.rotation.y = t * 0.28;
      });
    }

    // Shared orbiting micro-sparks (single InstancedMesh draw call)
    const particleCount = 26;
    const sparkGeo = new THREE.OctahedronGeometry(0.032, 0);
    const sparkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: accentHex,
      emissiveIntensity: 0.85,
      metalness: 0.35,
      roughness: 0.25,
    });
    geometries.push(sparkGeo);
    materials.push(sparkMat);

    const sparks = new THREE.InstancedMesh(sparkGeo, sparkMat, particleCount);
    sparks.frustumCulled = false;
    const orbits = Array.from({ length: particleCount }, (_, i) => ({
      radius: 1.55 + ((i * 1.618) % 1) * 0.72,
      speed: (i % 2 === 0 ? 1 : -1) * (0.22 + (i % 6) * 0.045),
      phase: (i / particleCount) * Math.PI * 2,
      yAmp: 0.24 + (i % 5) * 0.12,
      scale: 0.75 + (i % 4) * 0.15,
    }));
    for (let i = 0; i < particleCount; i++) {
      _tmpColor.setHex(i % 2 === 0 ? accentHex : 0xe4e4e7);
      sparks.setColorAt(i, _tmpColor);
    }
    if (sparks.instanceColor) sparks.instanceColor.needsUpdate = true;
    rootGroup.add(sparks);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const handlePointerMove = (e: PointerEvent) => {
      if (!interactive) return;
      const rect = container.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      pointerRef.current.x = THREE.MathUtils.clamp((e.clientX - cx) / Math.max(rect.width, 220), -1, 1);
      pointerRef.current.y = THREE.MathUtils.clamp((e.clientY - cy) / Math.max(rect.height, 220), -1, 1);
    };
    const handleEnter = () => {
      pointerRef.current.hovered = true;
    };
    const handleLeave = () => {
      pointerRef.current.hovered = false;
      pointerRef.current.x = 0;
      pointerRef.current.y = 0;
    };

    if (interactive) {
      window.addEventListener('pointermove', handlePointerMove, { passive: true });
      container.addEventListener('pointerenter', handleEnter, { passive: true });
      container.addEventListener('pointerleave', handleLeave, { passive: true });
    }

    let contextLost = false;
    let disposed = false;

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 160);
        const h = Math.max(entry.contentRect.height, 140);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        if (!contextLost && !disposed) {
          renderer.render(scene, camera);
        }
      }
    });
    resizeObserver.observe(container);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    let frameId = 0;
    const startMs = performance.now();
    let prevMs = startMs;

    const updateParticles = (elapsed: number) => {
      for (let i = 0; i < particleCount; i++) {
        const p = orbits[i];
        const a = p.phase + elapsed * p.speed;
        _dummy.position.set(
          Math.cos(a) * p.radius,
          Math.sin(a * 1.4 + p.phase) * p.yAmp,
          Math.sin(a) * p.radius
        );
        _dummy.rotation.set(a, a * 0.6, 0);
        _dummy.scale.setScalar(p.scale);
        _dummy.updateMatrix();
        sparks.setMatrixAt(i, _dummy.matrix);
      }
      sparks.instanceMatrix.needsUpdate = true;
    };

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 90);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 90);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const renderFrame = (delta: number, elapsed: number) => {
      const dt = Math.min(delta, 0.08);
      rootGroup.rotation.y = THREE.MathUtils.damp(rootGroup.rotation.y, pointerRef.current.x * 0.65, 4.2, dt);
      rootGroup.rotation.x = THREE.MathUtils.damp(rootGroup.rotation.x, pointerRef.current.y * 0.42, 4.2, dt);
      rootGroup.position.y = Math.sin(elapsed * 1.2) * 0.07;

      const targetScale = pointerRef.current.hovered ? 1.05 : 1.0;
      const nextScale = THREE.MathUtils.damp(rootGroup.scale.x, targetScale, 5.2, dt);
      rootGroup.scale.setScalar(nextScale);

      animators.forEach((fn) => fn(elapsed));
      updateParticles(elapsed);
      renderer.render(scene, camera);
    };

    if (reducedMotion || isSoftwareGl) {
      animators.forEach((fn) => fn(0.8));
      updateParticles(0.8);
      rootGroup.rotation.set(0.16, -0.28, 0);
      renderer.render(scene, camera);
    } else {
      const tick = () => {
        if (disposed) return;
        if (!contextLost && document.visibilityState !== 'hidden') {
          const nowMs = performance.now();
          const delta = Math.max(0.001, (nowMs - prevMs) * 0.001);
          const elapsed = (nowMs - startMs) * 0.001;
          prevMs = nowMs;
          renderFrame(delta, elapsed);
        }
        frameId = requestAnimationFrame(tick);
      };
      tick();
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      if (interactive) {
        window.removeEventListener('pointermove', handlePointerMove);
        container.removeEventListener('pointerenter', handleEnter);
        container.removeEventListener('pointerleave', handleLeave);
      }
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      envTarget.dispose();
      renderer.dispose();
    };
  }, [variant, interactive]);

  if (webglFailed) {
    return (
      <div
        data-testid={`sculpture-3d-fallback-${variant}`}
        className={`relative flex items-center justify-center rounded-xl border border-white/[0.08] bg-[#0B0B0F] ${className}`}
      >
        <div className="w-16 h-16 rounded-xl border border-[#DC2626]/40 bg-[#DC2626]/10" />
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      data-testid={`sculpture-3d-${variant}`}
      aria-label={label || `Interactive 3D Sculpture: ${variant}`}
      className={`relative select-none cursor-grab active:cursor-grabbing ${className}`}
    />
  );
};
