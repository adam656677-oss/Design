// Three.js viewport. Feeds on buildProjectNodes() (the same meshes the GLB export uses): inches, plan x/y, z up.
// Three.js is Y-up in metres here, so (x, y, z) inches -> (x, z, -y) * 0.0254, matching the GLB writer.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildProjectNodes } from '../src/export/projectExport.js';

const M = 0.0254;

export function createViewport(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.domElement.className = 'three';
  container.append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 200);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(6, 10, 4); scene.add(sun);
  const grid = new THREE.GridHelper(30, 30, 0x889, 0xbbc); grid.material.transparent = true; grid.material.opacity = 0.35; grid.position.y = -0.2; scene.add(grid);
  const css = (v, d) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || d;
  scene.background = new THREE.Color(css('--canvas', '#f7f7f4'));
  const content = new THREE.Group(); scene.add(content);
  const bounds = new THREE.Box3();
  let selectedId = null, raf = 0, disposed = false, hasContent = false;

  const dispose = (obj) => obj.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
  function resize() {
    const w = container.clientWidth || 1, h = container.clientHeight || 1;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(container);
  function loop() { if (disposed) return; controls.update(); renderer.render(scene, camera); raf = requestAnimationFrame(loop); }

  function applySelection() {
    content.traverse((o) => {
      if (!o.isMesh) return;
      const on = selectedId && o.userData.id === selectedId;
      o.material.emissive.setHex(on ? 0x0f766e : 0x000000); o.material.emissiveIntensity = on ? 0.7 : 0;
    });
  }

  function setCamera(kind) {
    if (!hasContent) return;
    const c = bounds.getCenter(new THREE.Vector3()), s = bounds.getSize(new THREE.Vector3());
    const r = Math.max(s.x, s.z, 2) * 1.1;
    const dir = { persp: [0.9, 0.8, 1.1], iso: [1, 1, 1], top: [0, 1, 0.001], front: [0, 0.15, 1] }[kind] ?? [1, 1, 1];
    const v = new THREE.Vector3(...dir).normalize().multiplyScalar(r * 1.6);
    camera.position.copy(c).add(v); controls.target.copy(c); controls.update();
  }

  function update(project, runs, surfaces = null, trim = null, extraNodes = []) {
    content.children.slice().forEach((ch) => { content.remove(ch); dispose(ch); });
    let nodes;
    try { nodes = buildProjectNodes(project, { runs, surfaces, trim, extraNodes, cornerCheck: 'off', ceilings: false }).nodes; } catch { nodes = []; }
    for (const n of nodes) {
      const g = new THREE.BufferGeometry(), p = n.mesh.positions, out = new Float32Array(p.length);
      for (let i = 0; i < p.length; i += 3) { out[i] = p[i] * M; out[i + 1] = p[i + 2] * M; out[i + 2] = -p[i + 1] * M; }
      g.setAttribute('position', new THREE.BufferAttribute(out, 3));
      if (n.mesh.normals) {
        const nm = n.mesh.normals, no = new Float32Array(nm.length);
        for (let i = 0; i < nm.length; i += 3) { no[i] = nm[i]; no[i + 1] = nm[i + 2]; no[i + 2] = -nm[i + 1]; }
        g.setAttribute('normal', new THREE.BufferAttribute(no, 3));
      }
      g.setIndex(n.mesh.indices); if (!n.mesh.normals) g.computeVertexNormals();
      const [r, gg, b, a = 1] = n.color ?? [0.8, 0.8, 0.8, 1];
      const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(r, gg, b), roughness: 0.8, metalness: 0, transparent: a < 1, opacity: a, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(g, mat); mesh.userData.id = n.extras?.id; content.add(mesh);
    }
    hasContent = nodes.length > 0;
    const first = !bounds.isEmpty() ? false : true;
    bounds.makeEmpty(); if (hasContent) bounds.setFromObject(content);
    if (hasContent && first) setCamera('persp');
    applySelection();
  }
  loop(); resize();
  return {
    update, setCamera, resize,
    select(id) { selectedId = id; applySelection(); },
    get canvas() { return renderer.domElement; },
    dispose() { disposed = true; cancelAnimationFrame(raf); ro.disconnect(); dispose(scene); renderer.dispose(); renderer.domElement.remove(); },
  };
}
