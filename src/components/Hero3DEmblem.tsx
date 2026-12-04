import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GRAB_ASSETS } from '../lib/assets';

interface Hero3DEmblemProps {
  className?: string;
  interactive?: boolean;
  size?: 'compact' | 'hero';
}

// Reusable scratch objects to keep zero garbage collection in the render loop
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
 * Interactive Three.js 3D Ghrab Obsidian Command Core.
 * Composite multi-part PBR sculpture (faceted obsidian crystal, beveled raven-wing
 * vanes, brushed titanium & crimson gyro rings, sculpted collar, and instanced embers)
 * that tracks pointer motion smoothly with exponential damping.
 */
export const Hero3DEmblem: React.FC<Hero3DEmblemProps> = ({
  className = '',
  interactive = true,
  size = 'hero',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef<{ x: number; y: number; hovered: boolean }>({
    x: 0,
    y: 0,
    hovered: false,
  });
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
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);

    const canvas = renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    const initialW = Math.max(container.clientWidth, 240);
    const initialH = Math.max(container.clientHeight, 200);
    const camera = new THREE.PerspectiveCamera(38, initialW / initialH, 0.1, 60);
    camera.position.set(0, 0.12, size === 'compact' ? 6.4 : 6.75);
    renderer.setSize(initialW, initialH, false);

    // Mandatory studio environment map for realistic metallic & obsidian specular highlights
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Balanced 3-point studio lighting with warm/cool contrast & crimson rim accent
    const hemiLight = new THREE.HemisphereLight(0xd8e2ff, 0x16090c, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1e6, 2.2);
    keyLight.position.set(4.5, 5.2, 5.0);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdc2626, 3.0);
    rimLight.position.set(-4.5, -1.5, -3.5);
    scene.add(rimLight);

    const accentPoint = new THREE.PointLight(0xef4444, 2.4, 12, 1.6);
    accentPoint.position.set(1.6, 1.4, 2.8);
    scene.add(accentPoint);

    // Track disposable resources
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    // Shared calibrated PBR materials with distinct roughness/metalness contrast
    const obsidianMat = new THREE.MeshPhysicalMaterial({
      color: 0x111118,
      metalness: 0.78,
      roughness: 0.18,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.35,
    });
    const brushedTitaniumMat = new THREE.MeshStandardMaterial({
      color: 0x3b3b49,
      metalness: 0.92,
      roughness: 0.34,
      envMapIntensity: 1.25,
    });
    const crimsonMetalMat = new THREE.MeshStandardMaterial({
      color: 0xc81e1e,
      metalness: 0.82,
      roughness: 0.24,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.65,
      envMapIntensity: 1.2,
    });
    const crimsonWireMat = new THREE.MeshStandardMaterial({
      color: 0xf87171,
      metalness: 0.5,
      roughness: 0.35,
      emissive: 0xdc2626,
      emissiveIntensity: 0.85,
      wireframe: true,
      transparent: true,
      opacity: 0.42,
    });
    const matteSlateMat = new THREE.MeshStandardMaterial({
      color: 0x1b1b24,
      metalness: 0.28,
      roughness: 0.68,
    });
    materials.push(obsidianMat, brushedTitaniumMat, crimsonMetalMat, crimsonWireMat, matteSlateMat);

    // Root composite assembly (Ghrab Command Core)
    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // 1. Primary Silhouette: Faceted Obsidian Octahedron Core + Crimson Lattice Shell
    const coreGeo = new THREE.OctahedronGeometry(0.92, 0);
    const coreMesh = new THREE.Mesh(coreGeo, obsidianMat);
    rootGroup.add(coreMesh);
    geometries.push(coreGeo);

    const latticeGeo = new THREE.OctahedronGeometry(1.06, 0);
    const latticeMesh = new THREE.Mesh(latticeGeo, crimsonWireMat);
    rootGroup.add(latticeMesh);
    geometries.push(latticeGeo);

    // 2. Sculpted Lathe Collar Ring (precision metallic equator)
    const lathePoints = [
      new THREE.Vector2(1.12, -0.09),
      new THREE.Vector2(1.24, -0.045),
      new THREE.Vector2(1.28, 0.0),
      new THREE.Vector2(1.24, 0.045),
      new THREE.Vector2(1.12, 0.09),
      new THREE.Vector2(1.08, 0.0),
      new THREE.Vector2(1.12, -0.09),
    ];
    const collarGeo = new THREE.LatheGeometry(lathePoints, 48);
    const collarMesh = new THREE.Mesh(collarGeo, brushedTitaniumMat);
    collarMesh.rotation.z = Math.PI * 0.08;
    rootGroup.add(collarMesh);
    geometries.push(collarGeo);

    // 3. Secondary Read: 4 Symmetrical Beveled Raven-Wing Vanes (ExtrudeGeometry)
    const vaneShape = new THREE.Shape();
    vaneShape.moveTo(0, -0.34);
    vaneShape.lineTo(0.74, -0.14);
    vaneShape.lineTo(0.98, 0.04);
    vaneShape.lineTo(0.46, 0.24);
    vaneShape.lineTo(0.06, 0.14);
    vaneShape.closePath();

    const vaneGeo = new THREE.ExtrudeGeometry(vaneShape, {
      depth: 0.06,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    vaneGeo.center();
    geometries.push(vaneGeo);

    const vanesGroup = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * Math.PI * 2;
      const pivot = new THREE.Group();
      pivot.rotation.y = angle;
      const vane = new THREE.Mesh(vaneGeo, i % 2 === 0 ? obsidianMat : matteSlateMat);
      vane.position.set(1.42, 0.04, 0);
      vane.rotation.z = 0.22;
      vane.rotation.x = 0.18;
      pivot.add(vane);

      // Crimson tip accent bar on each vane
      const tipGeo = new THREE.BoxGeometry(0.18, 0.035, 0.09);
      geometries.push(tipGeo);
      const tip = new THREE.Mesh(tipGeo, crimsonMetalMat);
      tip.position.set(1.86, 0.14, 0);
      tip.rotation.z = 0.22;
      pivot.add(tip);

      vanesGroup.add(pivot);
    }
    rootGroup.add(vanesGroup);

    // 4. Outer Crimson Gyro Ring
    const outerRingGeo = new THREE.TorusGeometry(1.78, 0.032, 16, 84);
    const outerRing = new THREE.Mesh(outerRingGeo, crimsonMetalMat);
    outerRing.rotation.x = Math.PI * 0.38;
    outerRing.rotation.y = Math.PI * 0.12;
    rootGroup.add(outerRing);
    geometries.push(outerRingGeo);

    // 5. Tilted Brushed Titanium Orbital Ring
    const innerRingGeo = new THREE.TorusGeometry(1.46, 0.024, 14, 72);
    const innerRing = new THREE.Mesh(innerRingGeo, brushedTitaniumMat);
    innerRing.rotation.x = -Math.PI * 0.34;
    innerRing.rotation.y = -Math.PI * 0.22;
    rootGroup.add(innerRing);
    geometries.push(innerRingGeo);

    // 6. Instanced Orbiting Embers / Data Nodes (44 particles, single draw call)
    const particleCount = 44;
    const sparkGeo = new THREE.OctahedronGeometry(0.032, 0);
    const sparkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.4,
      roughness: 0.25,
      emissive: 0xdc2626,
      emissiveIntensity: 0.9,
    });
    geometries.push(sparkGeo);
    materials.push(sparkMat);

    const sparks = new THREE.InstancedMesh(sparkGeo, sparkMat, particleCount);
    sparks.frustumCulled = false;

    const orbitParams = Array.from({ length: particleCount }, (_, i) => {
      const seed = (i * 1.61803398875) % 1;
      const radius = 1.6 + seed * 0.95;
      const speed = (i % 2 === 0 ? 1 : -1) * (0.18 + ((i * 17) % 10) * 0.03);
      const phase = (i / particleCount) * Math.PI * 2;
      const yAmp = 0.22 + ((i * 13) % 7) * 0.1;
      const scale = 0.72 + ((i * 29) % 10) * 0.055;
      return { radius, speed, phase, yAmp, scale };
    });

    for (let i = 0; i < particleCount; i++) {
      _tmpColor.setHex(i % 3 === 0 ? 0xf87171 : i % 3 === 1 ? 0xdc2626 : 0xe4e4e7);
      sparks.setColorAt(i, _tmpColor);
    }
    if (sparks.instanceColor) sparks.instanceColor.needsUpdate = true;
    rootGroup.add(sparks);

    // Soft contact ground glow shadow disc below assembly
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 128;
    shadowCanvas.height = 128;
    const sctx = shadowCanvas.getContext('2d');
    if (sctx) {
      const grad = sctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      grad.addColorStop(0, 'rgba(220, 38, 38, 0.34)');
      grad.addColorStop(0.5, 'rgba(127, 29, 29, 0.14)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 128, 128);
    }
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    shadowTex.colorSpace = THREE.SRGBColorSpace;
    const shadowGeo = new THREE.PlaneGeometry(3.6, 3.6);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -1.72;
    scene.add(shadowPlane);
    geometries.push(shadowGeo);
    materials.push(shadowMat);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Pointer tracking scoped to parent section for responsive parallax
    const handlePointerMove = (e: PointerEvent) => {
      if (!interactive) return;
      const rect = container.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const nx = THREE.MathUtils.clamp((e.clientX - cx) / Math.max(rect.width * 1.1, 240), -1, 1);
      const ny = THREE.MathUtils.clamp((e.clientY - cy) / Math.max(rect.height * 1.1, 240), -1, 1);
      pointerRef.current.x = nx;
      pointerRef.current.y = ny;
    };

    const handlePointerEnter = () => {
      pointerRef.current.hovered = true;
    };
    const handlePointerLeave = () => {
      pointerRef.current.hovered = false;
      pointerRef.current.x = 0;
      pointerRef.current.y = 0;
    };

    if (interactive) {
      window.addEventListener('pointermove', handlePointerMove, { passive: true });
      container.addEventListener('pointerenter', handlePointerEnter, { passive: true });
      container.addEventListener('pointerleave', handlePointerLeave, { passive: true });
    }

    // Responsive ResizeObserver (re-renders immediately so drawing buffer never flashes empty)
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(entry.contentRect.width, 180);
        const h = Math.max(entry.contentRect.height, 160);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        if (!contextLost && !disposed) {
          renderer.render(scene, camera);
        }
      }
    });
    resizeObserver.observe(container);

    // WebGL context loss resilience
    let contextLost = false;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    // Render loop with proper Software-WebGL GPU fence pacing (performance.now avoids deprecated THREE.Clock)
    let frameId = 0;
    let disposed = false;
    const startMs = performance.now();
    let prevMs = startMs;

    const updateParticles = (elapsed: number) => {
      for (let i = 0; i < particleCount; i++) {
        const p = orbitParams[i];
        const a = p.phase + elapsed * p.speed;
        _dummy.position.set(
          Math.cos(a) * p.radius,
          Math.sin(a * 1.5 + p.phase) * p.yAmp,
          Math.sin(a) * p.radius
        );
        _dummy.rotation.set(a, a * 0.7, 0);
        _dummy.scale.setScalar(p.scale);
        _dummy.updateMatrix();
        sparks.setMatrixAt(i, _dummy.matrix);
      }
      sparks.instanceMatrix.needsUpdate = true;
    };

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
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
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const renderFrame = (delta: number, elapsed: number) => {
      const clampedDelta = Math.min(delta, 0.08);
      const targetRotY = pointerRef.current.x * 0.65;
      const targetRotX = pointerRef.current.y * 0.42;

      rootGroup.rotation.y = THREE.MathUtils.damp(rootGroup.rotation.y, targetRotY, 4.2, clampedDelta);
      rootGroup.rotation.x = THREE.MathUtils.damp(rootGroup.rotation.x, targetRotX, 4.2, clampedDelta);
      rootGroup.position.y = Math.sin(elapsed * 1.15) * 0.08;

      const targetScale = pointerRef.current.hovered ? 1.04 : 1.0;
      const nextScale = THREE.MathUtils.damp(rootGroup.scale.x, targetScale, 5.5, clampedDelta);
      rootGroup.scale.setScalar(nextScale);

      coreMesh.rotation.y = elapsed * 0.42;
      coreMesh.rotation.x = Math.sin(elapsed * 0.55) * 0.22;
      latticeMesh.rotation.y = -elapsed * 0.28;
      latticeMesh.rotation.z = elapsed * 0.18;
      vanesGroup.rotation.y = elapsed * 0.24;
      collarMesh.rotation.y = -elapsed * 0.35;
      outerRing.rotation.z = elapsed * 0.32;
      innerRing.rotation.z = -elapsed * 0.46;

      accentPoint.position.x = 1.6 + pointerRef.current.x * 1.4;
      accentPoint.position.y = 1.2 - pointerRef.current.y * 1.1;

      updateParticles(elapsed);
      renderer.render(scene, camera);
    };

    if (reducedMotion || isSoftwareGl) {
      updateParticles(0.8);
      rootGroup.rotation.set(0.18, -0.32, 0);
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
        container.removeEventListener('pointerenter', handlePointerEnter);
        container.removeEventListener('pointerleave', handlePointerLeave);
      }
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      shadowTex.dispose();
      envTarget.dispose();
      renderer.dispose();
    };
  }, [interactive, size]);

  if (webglFailed) {
    return (
      <div className={`relative flex items-center justify-center ${className}`}>
        <div className="w-28 h-28 rounded-2xl bg-[#0B0B0F] border border-[#DC2626]/35 flex items-center justify-center shadow-2xl">
          <img
            src={GRAB_ASSETS.logo}
            alt="Ghrab 3D Emblem Fallback"
            referrerPolicy="no-referrer"
            className="w-20 h-20 rounded-xl object-cover"
          />
        </div>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      data-testid="hero-3d-emblem"
      aria-label="Interactive 3D Ghrab Obsidian Command Core"
      className={`relative select-none cursor-grab active:cursor-grabbing ${className}`}
    />
  );
};
