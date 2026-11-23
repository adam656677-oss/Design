// @ts-check
// A client viewer: one HTML file holding the 3D model and a small viewer, to send to a client by email or a shared drive. It opens in
// any current browser with no install and no internet: drag to turn, wheel or pinch to zoom, right-drag to move. It is a copy at the
// moment it is made, not a live link. The model is the same meshes the 3D view and the GLB export use (inches, plan x/y, z up), turned
// into the viewer's metres; Three.js and its orbit controls are carried inside the file. Pure: the scripts are passed in as text.
const M = 0.0254;
const r4 = (v) => Math.round(v * 10000) / 10000 + 0; // + 0 turns -0 into 0

// the meshes as compact JSON: positions in metres, y up (Three.js), a colour per mesh
export function viewerModel(nodes) {
  return nodes
    .filter((n) => n.mesh?.positions?.length && n.mesh?.indices?.length)
    .map((n) => {
      const p = n.mesh.positions,
        out = [];
      for (let i = 0; i < p.length; i += 3) out.push(r4(p[i] * M), r4(p[i + 2] * M), r4(-p[i + 1] * M));
      const [r, g, b, a = 1] = n.color ?? [0.8, 0.8, 0.8, 1];
      return { name: String(n.name ?? ''), p: out, i: Array.from(n.mesh.indices), c: [r4(r), r4(g), r4(b), r4(a)] };
    });
}

const b64 = (text) => (typeof Buffer !== 'undefined' ? Buffer.from(text, 'utf8').toString('base64') : btoa(unescape(encodeURIComponent(text))));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// The job-site version adds tabs for the printed sheets (each scaled to the screen width, pinch to zoom) and the comments, so a phone or
// tablet on site has the drawings, the model and the open questions without the app or a connection.
/** @param {{ name?: string, nodes: any[], threeSrc: string, orbitSrc: string, date?: string, note?: string, sheets?: {title: string, html: string}[], sheetCss?: string, comments?: {number: number, text: string, author: string, date: string, status: string, replies: any[]}[] }} o */
export function clientViewerHtml({ name = 'Project', nodes, threeSrc, orbitSrc, date = '', note = '', sheets = null, sheetCss = '', comments = null }) {
  const model = viewerModel(nodes);
  if (!model.length) throw new Error('There is nothing to show in 3D yet');
  const importMap = {
    imports: {
      three: `data:text/javascript;base64,${b64(threeSrc)}`,
      'three/addons/controls/OrbitControls.js': `data:text/javascript;base64,${b64(orbitSrc)}`,
    },
  };
  // the model text goes in a JSON script block; '</' is escaped so a name cannot end the block
  const data = JSON.stringify({ name, date, model }).replace(/<\//g, '<\\/');
  const site = !!(sheets || comments),
    tabs = site
      ? `<nav id="tabs"><button type="button" data-tab="3d" class="on">3D</button>${sheets ? `<button type="button" data-tab="sheets">Sheets (${sheets.length})</button>` : ''}${comments ? `<button type="button" data-tab="comments">Comments (${comments.filter((c) => c.status === 'open').length} open)</button>` : ''}</nav>`
      : '',
    sheetPane = sheets
      ? `<section id="pane-sheets" class="pane" hidden><select id="jump" aria-label="Go to sheet">${sheets.map((p, i) => `<option value="${i}">${i + 1}. ${esc(p.title)}</option>`).join('')}</select>${sheets.map((p, i) => `<div class="fit" id="s${i}">${p.html}</div>`).join('')}</section>`
      : '',
    commentPane = comments
      ? `<section id="pane-comments" class="pane" hidden>${
          comments.length
            ? comments
                .map(
                  (c) =>
                    `<article class="cm ${c.status}"><h3>${c.number}. ${c.status === 'open' ? 'Open' : 'Resolved'}</h3><p>${esc(c.text)}</p><p class="by">${esc([c.author, c.date].filter(Boolean).join(', '))}</p>${c.replies.map((r) => `<p class="re"><b>${esc(r.author || 'Reply')}:</b> ${esc(r.text)}</p>`).join('')}</article>`,
                )
                .join('')
            : '<p>No comments.</p>'
        }</section>`
      : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<link rel="icon" href="data:,">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)} - 3D view</title>
${sheetCss ? `<style>${sheetCss.replace(/<\/style/gi, '<\\/style')}</style>` : ''}
<style>
html, body { margin: 0; height: 100%; background: #eef1f4; font-family: system-ui, sans-serif; overflow: hidden; }
#bar { position: fixed; left: 0; right: 0; top: 0; padding: 10px 14px; background: rgba(255,255,255,.85); display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
#bar h1 { font-size: 16px; margin: 0; }
#bar span { color: #555; font-size: 13px; }
#bar button { font: inherit; font-size: 13px; padding: 4px 10px; border: 1px solid #99a; background: #fff; border-radius: 4px; }
canvas { display: block; width: 100%; height: 100%; touch-action: none; }
#tabs { display: flex; gap: 6px; }
#tabs button.on { background: #1f6feb; color: #fff; border-color: #1f6feb; }
.pane { position: fixed; inset: 52px 0 0 0; overflow: auto; padding: 8px; background: #fff; -webkit-overflow-scrolling: touch; }
.pane[hidden] { display: none; }
#jump { font: inherit; margin: 4px 0 10px; max-width: 100%; }
.fit { transform-origin: 0 0; margin-bottom: 12px; }
.fit .sheet { margin: 0; box-shadow: 0 0 0 1px #ccd; }
.cm { border: 1px solid #dde; border-radius: 6px; padding: 8px 12px; margin: 0 0 10px; }
.cm.resolved { opacity: .6; }
.cm h3 { margin: 0 0 4px; font-size: 15px; }
.cm .by { color: #666; font-size: 13px; }
.cm .re { margin-left: 12px; }
</style>
<script type="importmap">${JSON.stringify(importMap)}</script>
</head>
<body>
<div id="bar"><h1>${esc(name)}</h1><span>${esc(date)}</span><span>Drag to turn, wheel or pinch to zoom, right-drag to move.</span><button id="reset" type="button">Reset view</button>${note ? `<span>${esc(note)}</span>` : ''}${tabs}</div>
${sheetPane}${commentPane}
<script id="model" type="application/json">${data}</script>
<script type="module">
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
const { model } = JSON.parse(document.getElementById('model').textContent);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xeef1f4);
scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(6, 10, 4);
scene.add(sun);
const group = new THREE.Group();
for (const m of model) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.p, 3));
  g.setIndex(m.i);
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(m.c[0], m.c[1], m.c[2]), roughness: 0.8, side: THREE.DoubleSide, transparent: m.c[3] < 1, opacity: m.c[3] });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = m.name;
  group.add(mesh);
}
scene.add(group);
const box = new THREE.Box3().setFromObject(group), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
const camera = new THREE.PerspectiveCamera(45, 1, 0.05, Math.max(200, s.length() * 10));
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
function home() {
  const r = Math.max(s.x, s.z, 2) * 1.1;
  camera.position.copy(c).add(new THREE.Vector3(0.9, 0.8, 1.1).normalize().multiplyScalar(r * 1.6));
  controls.target.copy(c);
  controls.update();
}
home();
document.getElementById('reset').onclick = home;
function size() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', size);
size();
// tabs (job-site version): show one pane; sheets are scaled to the screen width
const fit = () => document.querySelectorAll('.fit').forEach((f) => {
  const sh = f.firstElementChild;
  if (!sh) return;
  const k = Math.min(1, (innerWidth - 20) / sh.offsetWidth);
  f.style.transform = 'scale(' + k + ')';
  f.style.height = sh.offsetHeight * k + 'px';
});
document.querySelectorAll('#tabs button').forEach((b) => (b.onclick = () => {
  document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x === b));
  document.querySelectorAll('.pane').forEach((p) => (p.hidden = p.id !== 'pane-' + b.dataset.tab));
  fit();
}));
document.getElementById('jump')?.addEventListener('change', (e) => document.getElementById('s' + e.target.value).scrollIntoView());
addEventListener('resize', fit);
window.__viewer = { meshes: group.children.length, sheets: document.querySelectorAll('.fit .sheet').length, comments: document.querySelectorAll('.cm').length };
renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});
</script>
</body>
</html>
`;
}
