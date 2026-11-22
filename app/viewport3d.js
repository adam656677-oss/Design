// Three.js viewport. Feeds on buildProjectNodes() (the same meshes the GLB export uses): inches, plan x/y, z up.
// Three.js is Y-up in metres here, so (x, y, z) inches -> (x, z, -y) * 0.0254, matching the GLB writer.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildProjectNodes } from '../src/export/projectExport.js';
import { createTextureCache } from './materialTextures.js';
import { feetToInches } from '../src/core/scale.js';

const M = 0.0254;
// a point in plan feet (x east, y north, z up) to the scene's metres (y up, z toward the viewer)
const toThree = (p) => new THREE.Vector3(feetToInches(p.x) * M, feetToInches(p.z) * M, -feetToInches(p.y) * M);

export function createViewport(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.domElement.className = 'three';
  container.append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 200);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(6, 10, 4);
  scene.add(sun);
  scene.add(sun.target);
  const grid = new THREE.GridHelper(30, 30, 0x889, 0xbbc);
  grid.material.transparent = true;
  grid.material.opacity = 0.35;
  grid.position.y = -0.2;
  scene.add(grid);
  const css = (v, d) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || d;
  scene.background = new THREE.Color(css('--canvas', '#f7f7f4'));
  const content = new THREE.Group();
  scene.add(content);
  const bounds = new THREE.Box3();
  const textures = createTextureCache(THREE);
  let selectedId = null,
    raf = 0,
    disposed = false,
    hasContent = false,
    recording = false;
  const look = { on: false, azimuth: 225, elevation: 45 },
    ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xc9cdc0, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.visible = false;
  scene.add(ground);
  const bg0 = scene.background.clone();

  const dispose = (obj) =>
    obj.traverse((o) => {
      o.geometry?.dispose();
      o.material?.dispose?.();
    });
  function resize() {
    const w = container.clientWidth || 1,
      h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  function loop() {
    if (disposed) return;
    if (!recording) {
      controls.update();
      renderer.render(scene, camera);
    }
    raf = requestAnimationFrame(loop);
  }

  // Render mode: a sun with soft shadows, a sky and a ground that catches them, film-like tone mapping. This is a lit and shaded view, not ray tracing: no reflections, no bounced light.
  function applyLook() {
    const on = look.on;
    renderer.shadowMap.enabled = on;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = on ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    renderer.toneMappingExposure = 1;
    hemi.intensity = on ? 0.55 : 1.1;
    hemi.color.set(on ? 0xcfe3ff : 0xffffff);
    sun.intensity = on ? 3.2 : 1.6;
    sun.castShadow = on;
    grid.visible = !on;
    ground.visible = on && hasContent;
    scene.background = on ? new THREE.Color(0xbcd4ea) : bg0;
    const c = hasContent ? bounds.getCenter(new THREE.Vector3()) : new THREE.Vector3(),
      s = hasContent ? bounds.getSize(new THREE.Vector3()) : new THREE.Vector3(10, 4, 10),
      R = Math.max(s.x, s.y, s.z, 4);
    const az = (look.azimuth * Math.PI) / 180,
      el = (Math.max(0.5, look.elevation) * Math.PI) / 180; // azimuth clockwise from north, which is plan +y and so three -z
    sun.position.set(c.x + Math.sin(az) * Math.cos(el) * R * 2, c.y + Math.sin(el) * R * 2, c.z - Math.cos(az) * Math.cos(el) * R * 2);
    sun.target.position.copy(c);
    sun.target.updateMatrixWorld();
    const sh = sun.shadow,
      ext = R * 1.2;
    sh.mapSize.set(2048, 2048);
    Object.assign(sh.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 0.1, far: R * 6 });
    sh.camera.updateProjectionMatrix();
    sh.bias = -0.0004;
    sh.normalBias = 0.02;
    sh.radius = 3;
    ground.scale.set(R * 6, R * 6, 1);
    ground.position.set(c.x, hasContent ? bounds.min.y - 0.01 : -0.2, c.z);
    ground.receiveShadow = true;
    content.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = on && !(o.material.transparent && o.material.opacity < 0.9);
        o.receiveShadow = on;
        o.material.needsUpdate = true;
      }
    });
    ground.material.needsUpdate = true;
  }

  function applySelection() {
    content.traverse((o) => {
      if (!o.isMesh) return;
      const on = selectedId && o.userData.id === selectedId;
      o.material.emissive.setHex(on ? 0x0f766e : 0x000000);
      o.material.emissiveIntensity = on ? 0.7 : 0;
    });
  }

  function setCamera(kind) {
    if (!hasContent) return;
    const c = bounds.getCenter(new THREE.Vector3()),
      s = bounds.getSize(new THREE.Vector3());
    const r = Math.max(s.x, s.z, 2) * 1.1;
    const dir = { persp: [0.9, 0.8, 1.1], iso: [1, 1, 1], top: [0, 1, 0.001], front: [0, 0.15, 1] }[kind] ?? [1, 1, 1];
    const v = new THREE.Vector3(...dir).normalize().multiplyScalar(r * 1.6);
    camera.position.copy(c).add(v);
    controls.target.copy(c);
    controls.update();
  }

  function update(project, runs, surfaces = null, trim = null, extraNodes = [], materials = null, wallTypes = {}, roomProps = {}) {
    content.children.slice().forEach((ch) => {
      content.remove(ch);
      dispose(ch);
    });
    let nodes,
      failure = null;
    try {
      nodes = buildProjectNodes(project, {
        roomProps,
        wallTypes,
        runs,
        surfaces,
        trim,
        extraNodes,
        materials,
        openingParts: true,
        cornerCheck: 'off',
        ceilings: false,
      }).nodes;
    } catch (e) {
      nodes = [];
      failure = e.message;
    }
    for (const n of nodes) {
      const g = new THREE.BufferGeometry(),
        p = n.mesh.positions,
        out = new Float32Array(p.length);
      for (let i = 0; i < p.length; i += 3) {
        out[i] = p[i] * M;
        out[i + 1] = p[i + 2] * M;
        out[i + 2] = -p[i + 1] * M;
      }
      g.setAttribute('position', new THREE.BufferAttribute(out, 3));
      if (n.mesh.normals) {
        const nm = n.mesh.normals,
          no = new Float32Array(nm.length);
        for (let i = 0; i < nm.length; i += 3) {
          no[i] = nm[i];
          no[i + 1] = nm[i + 2];
          no[i + 2] = -nm[i + 1];
        }
        g.setAttribute('normal', new THREE.BufferAttribute(no, 3));
      }
      g.setIndex(n.mesh.indices);
      if (!n.mesh.normals) g.computeVertexNormals();
      const [r, gg, b, a = 1] = n.color ?? [0.8, 0.8, 0.8, 1];
      const spec = n.material,
        patterned = spec && spec.pattern && spec.pattern !== 'none';
      const mat = new THREE.MeshStandardMaterial({
        color: patterned ? new THREE.Color(1, 1, 1) : new THREE.Color(r, gg, b),
        roughness: spec?.roughness ?? 0.8,
        metalness: spec?.metalness ?? 0,
        transparent: a < 1,
        opacity: a,
        side: THREE.DoubleSide,
      });
      let geo = g;
      if (patterned) {
        // pattern coordinates from the face's direction: a flat face is mapped on the two axes it lies along, so a pattern keeps its real size
        geo = g.toNonIndexed();
        geo.computeVertexNormals();
        const pos = geo.attributes.position,
          nor = geo.attributes.normal,
          uv = new Float32Array(pos.count * 2),
          tile = (spec.scale ?? 24) * M;
        for (let i = 0; i < pos.count; i++) {
          const ax = Math.abs(nor.getX(i)),
            ay = Math.abs(nor.getY(i)),
            az = Math.abs(nor.getZ(i));
          const [u, v] = ay >= ax && ay >= az ? [pos.getX(i), pos.getZ(i)] : ax >= az ? [pos.getZ(i), pos.getY(i)] : [pos.getX(i), pos.getY(i)];
          uv[i * 2] = u / tile;
          uv[i * 2 + 1] = v / tile;
        }
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        mat.map = textures.get(spec.pattern, spec.hex);
        g.dispose();
      }
      const mesh = new THREE.Mesh(geo, mat);
      mesh.userData.material = spec?.id ?? null;
      mesh.userData.id = n.extras?.id;
      content.add(mesh);
    }
    hasContent = nodes.length > 0;
    const first = !bounds.isEmpty() ? false : true;
    bounds.makeEmpty();
    if (hasContent) bounds.setFromObject(content);
    if (hasContent && first) setCamera('persp');
    applySelection();
    if (look.on) applyLook();
    return failure; // why the model could not be built, if it could not, so the person can be told
  }
  loop();
  resize();
  return {
    update,
    setCamera,
    resize,
    // look: { on, azimuth, elevation } (degrees); returns nothing. image(scale): the current view as a PNG data URL at scale times the pane size
    setLook(next) {
      Object.assign(look, next);
      applyLook();
    },
    get look() {
      return { ...look };
    },
    image(scale = 2) {
      const w = renderer.domElement.width,
        h = renderer.domElement.height,
        pr = renderer.getPixelRatio();
      renderer.setPixelRatio(pr * scale);
      renderer.setSize(w / pr, h / pr, false);
      renderer.render(scene, camera);
      const url = renderer.domElement.toDataURL('image/png');
      renderer.setPixelRatio(pr);
      resize();
      return url;
    },
    // a 360 panorama from a point (plan feet, z feet above plan zero): the six views of a cube camera turned into one 2:1
    // equirectangular PNG that panorama viewers open; width in pixels
    panorama(at, width = 4096) {
      // no bigger than this graphics card (or software renderer) can draw
      const cap = renderer.capabilities,
        W = Math.max(512, Math.min(8192, cap.maxTextureSize, Math.round(width / 2) * 2)),
        H = W / 2,
        rt = new THREE.WebGLCubeRenderTarget(Math.min(2048, cap.maxCubemapSize, W / 4)),
        cc = new THREE.CubeCamera(0.05, 400, rt);
      cc.position.copy(toThree(at));
      scene.add(cc);
      grid.visible = false;
      cc.update(renderer, scene);
      scene.remove(cc);
      grid.visible = !look.on;
      // the cube to the picture: each pixel's direction, longitude round the horizon and latitude up and down (src/core/walkthrough.js equirectDir)
      const quad = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.ShaderMaterial({
          uniforms: { map: { value: rt.texture } },
          vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
          fragmentShader: [
            'uniform samplerCube map;',
            'varying vec2 vUv;',
            'void main() {',
            '  float lon = (vUv.x - 0.5) * 6.283185307;',
            '  float lat = (vUv.y - 0.5) * 3.141592654;',
            '  vec3 d = vec3(cos(lat) * sin(lon), sin(lat), -cos(lat) * cos(lon));',
            '  gl_FragColor = textureCube(map, d);',
            '  #include <tonemapping_fragment>',
            '  #include <colorspace_fragment>',
            '}',
          ].join('\n'),
          depthTest: false,
        }),
      );
      const flat = new THREE.Scene(),
        cam2 = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
        pr = renderer.getPixelRatio();
      flat.add(quad);
      renderer.setPixelRatio(1);
      renderer.setSize(W, H, false);
      renderer.render(flat, cam2);
      const url = renderer.domElement.toDataURL('image/png'),
        size = { width: renderer.domElement.width, height: renderer.domElement.height };
      renderer.setPixelRatio(pr);
      resize();
      quad.geometry.dispose();
      quad.material.dispose();
      rt.dispose();
      return { url, ...size };
    },
    // a walkthrough as a WebM video: frames from walkFrames (plan feet; z already includes the floor's height), played at fps in
    // real time while the canvas is recorded; resolves to the video Blob. onProgress(0..1) after each frame.
    async recordWalk(frames, { fps = 30, onProgress = () => {} } = {}) {
      if (!frames.length) throw new Error('The walkthrough has no frames');
      if (typeof MediaRecorder === 'undefined' || !renderer.domElement.captureStream) throw new Error('This window cannot record video');
      // frames are handed to the recorder one by one (captureStream(0) + requestFrame), so a slow renderer still records every frame
      // VP8 first: far cheaper to encode than VP9, so a slow machine keeps up
      const stream = renderer.domElement.captureStream(0),
        track = stream.getVideoTracks()[0],
        type = ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) ?? '',
        rec = new MediaRecorder(stream, type ? { mimeType: type } : {}),
        chunks = [],
        saved = { pos: camera.position.clone(), target: controls.target.clone() };
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const done = new Promise((res) => (rec.onstop = res));
      recording = true;
      grid.visible = false;
      rec.start(250);
      try {
        for (let i = 0; i < frames.length; i++) {
          camera.position.copy(toThree(frames[i].pos));
          camera.lookAt(toThree(frames[i].look));
          renderer.render(scene, camera);
          track.requestFrame?.();
          onProgress((i + 1) / frames.length);
          await new Promise((r) => setTimeout(r, 1000 / fps));
        }
        await new Promise((r) => setTimeout(r, 300)); // let the last frames reach the recorder
      } finally {
        rec.stop();
        await done;
        recording = false;
        grid.visible = !look.on;
        camera.position.copy(saved.pos);
        controls.target.copy(saved.target);
        controls.update();
      }
      return new Blob(chunks, { type: rec.mimeType || 'video/webm' });
    },
    select(id) {
      selectedId = id;
      applySelection();
    },
    get canvas() {
      return renderer.domElement;
    },
    dispose() {
      disposed = true;
      textures.dispose();
      cancelAnimationFrame(raf);
      ro.disconnect();
      dispose(scene);
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
