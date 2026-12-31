import * as THREE from "three";
import { GLTFLoader } from "./vendor/loaders/GLTFLoader.js";
import { DRACOLoader } from "./vendor/loaders/DRACOLoader.js";
import { RoomEnvironment } from "./vendor/environments/RoomEnvironment.js";
import { DT, N_PAS } from "./calcul.js";

const $ = id => document.getElementById(id);
const couleur = nom => getComputedStyle(document.documentElement).getPropertyValue("--" + nom).trim();
const fr = (x, n = 1) => x.toFixed(n).replace(".", ",");
const DUREE = N_PAS * DT;

const RESEAUX = {
  hnn: { titre: "Hamiltonien", c: "hnn" },
  node: { titre: "Neural ODE", c: "node" },
  mlpK1: { titre: "MLP", c: "mlp" },
};
// zone : inerties simplifiées. forme : inerties mesurées sur le modèle 3D (outils/preparer.py)
// axe : direction de l'objet mise à la verticale au départ. vitesse en rad/s.
const OBJETS = {
  cubesat: { titre: "CubeSat", zone: [0.38, 0.72], forme: [0.1317, 0.8931], axe: [0.08, 1, 0.15], vitesse: 1.2 },
  hubble: { titre: "Hubble", zone: [0.48, 0.84], forme: [0.6753, 0.9043], axe: [0.2, 1, 0.3], vitesse: 0.9 },
  landsat8: { titre: "Landsat 8", zone: [0.36, 0.84], forme: [0.1212, 0.9424], axe: [0.5, 1, 0.2], vitesse: 1 },
  toutatis: { titre: "Toutatis", zone: [0.40, 0.66], forme: [0.3135, 0.9446], axe: [0.6, 0.5, 0.6], vitesse: 0.7, roche: true },
  kleopatra: { titre: "Kleopatra", zone: [0.36, 0.78], forme: [0.1454, 0.9918], axe: [0.15, 1, 0.07], vitesse: 1.4, roche: true },
};

const calme = matchMedia("(prefers-reduced-motion: reduce)").matches;
const etat = { objet: "cubesat", vraieForme: false, vol: false, joue: false, t: 0, lecture: 3, montre: { hnn: true, node: true, mlpK1: true } };
const pose = new THREE.Quaternion(), HAUT = new THREE.Vector3(0, 1, 0);
let resultats = {};
const inertie = () => { const o = OBJETS[etat.objet]; return [...(etat.vraieForme ? o.forme : o.zone), 1]; };
// l'axe de rotation est vertical : je cherche où il tombe dans le repère de l'objet
const axeObjet = () => HAUT.clone().applyQuaternion(pose.clone().invert());

function alerte(texte) { $("aide").textContent = texte; $("aide").dataset.erreur = 1; }

// ---------- calcul
const ouvriers = Object.fromEntries(["vrai", ...Object.keys(RESEAUX)].map(nom => [nom, new Worker("calcul-worker.js", { type: "module" })]));
let demande = 0, attente;
const pret = () => Object.keys(ouvriers).every(n => resultats[n]);
function calculer() {
  clearTimeout(attente); demande++; resultats = {};
  attente = setTimeout(() => {
    const id = demande, x0 = axeObjet().multiplyScalar(OBJETS[etat.objet].vitesse).toArray();
    for (const nom in ouvriers) ouvriers[nom].postMessage({ id, nom, x0, I: inertie(), q0: pose.toArray() });
  }, 80);
}
for (const o of Object.values(ouvriers)) {
  o.onmessage = ({ data }) => {
    if (data.erreur) return alerte("Les réseaux n'ont pas pu être chargés. Rechargez la page.");
    if (data.id === demande) { resultats[data.nom] = data; if (pret()) marquerPertes(); }
  };
  o.onerror = () => alerte("Le calcul n'a pas pu démarrer. Essayez un navigateur plus récent.");
}

// ---------- scène
let rendu, camera, soleil;
const fondEtoiles = new THREE.Scene(), scene = new THREE.Scene(), sceneFantome = new THREE.Scene();
const vrai = new THREE.Group(), guide = new THREE.Group(), fantomes = {}, modeles = {};
const chargeur = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath(new URL("vendor/draco/", location.href).href));
const sansCouleur = new THREE.MeshBasicMaterial({ colorWrite: false });

// silhouette transparente, plus vive sur les bords
function matiereFantome(c, invisible) {
  return new THREE.ShaderMaterial({
    uniforms: { c: { value: new THREE.Color(c).convertLinearToSRGB() }, force: { value: 0 } },
    vertexShader: "varying vec3 n, v; void main() { vec4 p = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; v = -p.xyz; gl_Position = projectionMatrix * p; }",
    fragmentShader: "uniform vec3 c; uniform float force; varying vec3 n, v; void main() { float f = abs(dot(normalize(n), normalize(v))); float bord = pow(1. - f, 2.); gl_FragColor = vec4(c * (.8 + .4 * f) + bord * .3, mix(.10, .60, force) + bord * .4); }",
    transparent: !invisible, colorWrite: !invisible, depthWrite: !!invisible, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
}
function flecheAxe(matiere) {
  const g = new THREE.Group(), tige = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.96, 10), matiere), pointe = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.15, 18), matiere);
  pointe.position.y = 1.03; g.add(tige, pointe); return g;
}
function preparerScene() {
  rendu = new THREE.WebGLRenderer({ canvas: $("toile"), antialias: true });
  rendu.setClearColor(couleur("fond")); rendu.autoClear = false;
  rendu.setPixelRatio(Math.min(devicePixelRatio, 2));
  rendu.toneMapping = THREE.ACESFilmicToneMapping;
  scene.environment = new THREE.PMREMGenerator(rendu).fromScene(new RoomEnvironment(), 0.04).texture;
  soleil = new THREE.DirectionalLight(0xfff1dc, 3.4); soleil.position.set(-4, 3.2, 3); scene.add(soleil);
  camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  const p = new Float32Array(2100), h = new THREE.Vector3();
  for (let i = 0; i < 700; i++) h.randomDirection().multiplyScalar(45).toArray(p, 3 * i);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  fondEtoiles.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0.6 })));
  const rose = new THREE.MeshBasicMaterial({ color: couleur("rose"), toneMapped: false });
  vrai.userData.fleche = flecheAxe(rose); vrai.add(vrai.userData.fleche); scene.add(vrai);
  // anneau qui montre le sens de rotation avant le lancement
  const anneau = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.012, 8, 60, 5), rose); anneau.rotation.x = Math.PI / 2; anneau.position.y = 0.93;
  const bout = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.12, 16), rose); bout.position.set(0.24, 0.93, -0.02); bout.rotation.x = -Math.PI / 2;
  guide.add(anneau, bout); guide.rotation.y = -Math.PI / 2; scene.add(guide);
  for (const nom in RESEAUX) {
    const f = new THREE.Group(), c = couleur(RESEAUX[nom].c);
    f.userData = { matiere: matiereFantome(c), profondeur: matiereFantome(c, true) };
    f.userData.fleche = flecheAxe(f.userData.matiere); f.add(f.userData.fleche);
    fantomes[nom] = f; sceneFantome.add(f);
  }
}
async function montrerObjet() {
  if (!rendu) return;
  const nom = etat.objet;
  try { modeles[nom] ??= (await chargeur.loadAsync(`modeles/${nom}.glb`)).scene; }
  catch { return alerte(`Le modèle 3D de ${OBJETS[nom].titre} n'a pas pu être chargé. Rechargez la page.`); }
  if (nom !== etat.objet) return;
  for (const g of [vrai, ...Object.values(fantomes)]) if (g.userData.corps) g.remove(g.userData.corps);
  vrai.add(vrai.userData.corps = modeles[nom]);
  for (const f of Object.values(fantomes)) {
    const copie = modeles[nom].clone(); copie.traverse(o => { if (o.isMesh) o.material = f.userData.matiere; });
    f.add(f.userData.corps = copie);
  }
  // la roche vit de ses ombres, le métal a besoin de reflets
  scene.environmentIntensity = OBJETS[nom].roche ? 0.16 : 0.6;
  soleil.intensity = OBJETS[nom].roche ? 5.5 : 3.4;
}
const qa = new THREE.Quaternion();
function placer(groupe, r) {
  if (!r) return groupe.quaternion.copy(pose);
  const p = etat.t / DT, n = Math.min(Math.floor(p), N_PAS - 1);
  groupe.quaternion.fromArray(r.q, 4 * n).slerp(qa.fromArray(r.q, 4 * n + 4), p - n);
}
function dessiner() {
  if (!rendu) return;
  const l = innerWidth, h = innerHeight, taille = rendu.getSize(new THREE.Vector2());
  if (taille.x !== l || taille.y !== h) rendu.setSize(l, h, false);
  // l'objet reste entier dans la zone libre, entre les boutons du haut et ceux du bas
  const libre = h - $("aide").getBoundingClientRect().bottom - (h - $("modeles").getBoundingClientRect().top);
  const D = 1.16 * h / Math.min(l, Math.max(libre, 120)) / Math.tan(Math.PI / 12);
  camera.aspect = l / h; camera.position.set(0, 0.2 * D, 0.98 * D); camera.lookAt(0, 0, 0);
  camera.setViewOffset(l, h, 0, h / 2 - ($("aide").getBoundingClientRect().bottom + libre / 2), l, h); camera.updateProjectionMatrix();
  const vol = etat.vol && pret();
  placer(vrai, vol && resultats.vrai); guide.visible = !vol;
  rendu.clear(); rendu.render(fondEtoiles, camera); rendu.clearDepth(); rendu.render(scene, camera);
  if (!vol) return;
  for (const nom in fantomes) {
    if (!etat.montre[nom]) continue;
    for (const k in fantomes) fantomes[k].visible = k === nom;
    const f = fantomes[nom]; placer(f, resultats[nom]);
    // plus le réseau s'écarte de la vraie rotation, plus sa silhouette se remplit
    f.userData.matiere.uniforms.force.value = Math.min(1, f.quaternion.angleTo(vrai.quaternion) / 0.6);
    // une passe de profondeur par silhouette, sinon on voit les pièces à l'intérieur du satellite
    rendu.clearDepth();
    scene.overrideMaterial = sansCouleur; rendu.render(scene, camera); scene.overrideMaterial = null;
    sceneFantome.overrideMaterial = f.userData.profondeur; rendu.render(sceneFantome, camera); sceneFantome.overrideMaterial = null;
    rendu.render(sceneFantome, camera);
  }
}

// ---------- textes
function conseil() {
  if ($("aide").dataset.erreur) return;
  const a = axeObjet().toArray().map(Math.abs), k = a.indexOf(Math.max(...a));
  let texte = "";
  if (!etat.vol) texte = "Tournez l'objet à la main, puis lancez. " + (a[k] < 0.9 ? "Ici, il va culbuter." : k === 1 ? "Ici, il va se retourner." : "Ici, il va rester stable.");
  else if (!pret()) texte = "Les réseaux calculent…";
  if ($("aide").textContent !== texte) $("aide").textContent = texte;
}
function marquerPertes() {
  $("pertes").innerHTML = etat.vol ? Object.keys(RESEAUX).filter(n => etat.montre[n] && resultats[n]?.pas < N_PAS).map(n => `<span style="--c:var(--${RESEAUX[n].c});left:${100 * resultats[n].pas / N_PAS}%"></span>`).join("") : "";
}
function ecrire() {
  const vol = etat.vol && pret(), k = Math.round(etat.t / DT);
  for (const b of $("modeles").children) {
    const r = resultats[b.dataset.m], texte = !vol ? "prêt" : k >= r.pas && r.pas < N_PAS ? `perdu à ${fr(r.pas * DT)} s` : "suit";
    const s = b.querySelector("small"); if (s.textContent !== texte) s.textContent = texte;
  }
  $("lancer").textContent = !etat.vol ? "Lancer" : etat.t >= DUREE ? "Relancer" : etat.joue ? "Pause" : "Lecture";
  $("secondes").textContent = `${Math.floor(etat.t)} s`;
  $("temps").value = etat.t; $("temps").disabled = !vol;
  conseil();
}

// ---------- commandes
function reprendreEnMain() {
  if (etat.vol) { if (pret()) pose.copy(vrai.quaternion); etat.vol = etat.joue = false; etat.t = 0; $("pertes").replaceChildren(); }
}
function orienterFleches() {
  const a = axeObjet();
  for (const g of [vrai, ...Object.values(fantomes)]) g.userData.fleche?.quaternion.setFromUnitVectors(HAUT, a);
}
function decoller() { etat.vol = etat.joue = true; etat.t = 0; if (pret()) marquerPertes(); }
function choisir(nom) {
  etat.objet = nom; etat.vol = etat.joue = false; etat.t = 0; $("pertes").replaceChildren();
  pose.setFromUnitVectors(new THREE.Vector3(...OBJETS[nom].axe).normalize(), HAUT).premultiply(qa.setFromAxisAngle(HAUT, 0.5));
  for (const b of $("objets").children) if (b.dataset.o) b.setAttribute("aria-pressed", b.dataset.o === nom);
  montrerObjet(); orienterFleches(); calculer();
}
function tourner(dx, dy) {
  reprendreEnMain();
  pose.premultiply(qa.setFromAxisAngle(HAUT, dx)).premultiply(qa.setFromAxisAngle(new THREE.Vector3(1, 0, 0), dy)).normalize();
  orienterFleches(); calculer();
}
const toile = $("toile");
toile.onpointerdown = e => toile.setPointerCapture(e.pointerId);
toile.onpointermove = e => { if (e.buttons && (e.movementX || e.movementY)) tourner(e.movementX * 0.008, e.movementY * 0.008); };
toile.onkeydown = e => { const d = { ArrowLeft: [-0.08, 0], ArrowRight: [0.08, 0], ArrowUp: [0, -0.08], ArrowDown: [0, 0.08] }[e.key]; if (d) { e.preventDefault(); tourner(...d); } };

for (const o in OBJETS) { const b = document.createElement("button"); b.type = "button"; b.dataset.o = o; b.textContent = OBJETS[o].titre; b.onclick = () => choisir(o); $("objets").append(b); }
{
  const b = document.createElement("label"); b.innerHTML = '<input type="checkbox" autocomplete="off">Inerties de la forme';
  b.firstChild.onchange = e => { etat.vraieForme = e.target.checked; choisir(etat.objet); };
  const aide = document.createElement("button"); aide.type = "button"; aide.id = "expliquer"; aide.textContent = "?"; aide.setAttribute("aria-label", "Que sont les inerties de la forme ?");
  aide.onclick = () => {
    const o = OBJETS[etat.objet], ligne = (titre, I) => `<tr><th scope="row">${titre}</th>${[...I, 1].map(v => `<td>${fr(v, 2)}</td>`).join("")}</tr>`;
    $("nom-objet").textContent = o.titre; $("valeurs").innerHTML = ligne("Simplifiées", o.zone) + ligne("De la forme", o.forme);
    $("inerties").showModal();
  };
  const paire = document.createElement("span"); paire.append(b, aide); $("objets").append(paire);
}
for (const m in RESEAUX) {
  const b = document.createElement("button"); b.type = "button"; b.dataset.m = m; b.style.setProperty("--c", `var(--${RESEAUX[m].c})`); b.setAttribute("aria-pressed", true);
  b.innerHTML = `<i></i>${RESEAUX[m].titre}<small></small>`;
  b.onclick = () => { etat.montre[m] = !etat.montre[m]; b.setAttribute("aria-pressed", etat.montre[m]); marquerPertes(); };
  $("modeles").append(b);
}
$("lancer").onclick = () => { if (!etat.vol || etat.t >= DUREE) decoller(); else etat.joue = !etat.joue; };
$("temps").oninput = e => { etat.t = +e.target.value; };
$("vitesse").onclick = () => { etat.lecture = { 1: 3, 3: 8, 8: 1 }[etat.lecture]; $("vitesse").textContent = `×${etat.lecture}`; };
$("ouvrir").onclick = () => $("apropos").showModal();

// ---------- boucle
let avant = performance.now();
function boucle(maintenant) {
  const d = Math.min(0.1, (maintenant - avant) / 1000); avant = maintenant;
  if (etat.joue && pret()) etat.t = Math.min(DUREE, etat.t + d * etat.lecture);
  ecrire(); dessiner();
  requestAnimationFrame(boucle);
}
try { preparerScene(); } catch { rendu = null; alerte("La 3D n'est pas disponible dans ce navigateur."); }
choisir("cubesat");
if (!calme) decoller();
requestAnimationFrame(boucle);
