// Les équations et les réseaux du projet, recopiés en JavaScript.
// Vérifié contre PyTorch avec outils/comparer.mjs.
export const DT = 0.05, N_PAS = 2000;

const croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const softplus = x => x > 30 ? x : Math.log1p(Math.exp(x));

// équations d'Euler
export function penteVraie(w, I) {
  const p = croix([I[0] * w[0], I[1] * w[1], I[2] * w[2]], w);
  return [p[0] / I[0], p[1] / I[1], p[2] / I[2]];
}

// remet les poids à plat dans des couches prêtes à l'emploi
export function charger(info, poids) {
  return {
    ...info,
    couches: info.couches.map(({ s, e, debut }) => ({
      s, e, W: poids.subarray(debut, debut + s * e), b: poids.subarray(debut + s * e, debut + s * e + s),
      sortie: new Float64Array(s), pente: new Float64Array(s), recul: new Float64Array(e),
    })),
  };
}

// produit d'une ligne de poids par x, quatre termes à la fois pour aller plus vite
function ligne(W, p, x, e) {
  let a = 0, b = 0, c = 0, d = 0, j = 0;
  for (; j + 3 < e; j += 4, p += 4) { a += W[p] * x[j]; b += W[p + 1] * x[j + 1]; c += W[p + 2] * x[j + 2]; d += W[p + 3] * x[j + 3]; }
  for (; j < e; j++) a += W[p++] * x[j];
  return a + b + c + d;
}

function reseau(r, entree) {
  let x = Float64Array.from(entree);
  const n = r.couches.length;
  r.couches.forEach(({ s, e, W, b, sortie, pente }, k) => {
    for (let i = 0; i < s; i++) {
      const z = b[i] + ligne(W, i * e, x, e);
      if (k === n - 1) sortie[i] = z;
      else if (r.activation === "tanh") { const t = Math.tanh(z); sortie[i] = t; pente[i] = 1 - t * t; }
      else { sortie[i] = softplus(z); pente[i] = 1 / (1 + Math.exp(-z)); }
    }
    x = sortie;
  });
  return x;
}

// gradient de la sortie (l'énergie H) par rapport à l'entrée
function gradient(r) {
  let g = Float64Array.of(1);
  for (let k = r.couches.length - 1; k >= 0; k--) {
    const { s, e, W, recul } = r.couches[k];
    recul.fill(0);
    for (let i = 0; i < s; i++) {
      const v = k === r.couches.length - 1 ? g[i] : g[i] * r.couches[k].pente[i];
      if (v) for (let j = 0, p = i * e; j < e; j++) recul[j] += v * W[p++];
    }
    g = recul;
  }
  return g;
}

export function pentePredite(nom, r, x, I) {
  const suite = r.cond_I ? I.map((v, i) => (v - r.I_moyenne[i]) / r.I_ecart[i]) : [];
  if (nom === "mlpK1" || nom === "node") return Array.from(reseau(r, [...x, ...suite]));
  const L = x.map((v, i) => v * I[i]);
  reseau(r, [...L, ...suite]);
  const dL = croix(L, gradient(r));
  return [dL[0] / I[0], dL[1] / I[1], dL[2] / I[2]];
}

function rk4(f, x) {
  const plus = (k, h) => [x[0] + h * k[0], x[1] + h * k[1], x[2] + h * k[2]];
  const k1 = f(x), k2 = f(plus(k1, DT / 2)), k3 = f(plus(k2, DT / 2)), k4 = f(plus(k3, DT));
  return [0, 1, 2].map(i => x[i] + DT / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
}

function derouler(pas, x0) {
  const w = new Float64Array(3 * (N_PAS + 1));
  let x = x0;
  w.set(x);
  for (let n = 1; n <= N_PAS; n++) { x = pas(x); w.set(x, 3 * n); }
  return w;
}

export const vraie = (x0, I) => derouler(x => rk4(y => penteVraie(y, I), x), x0);

export function predite(nom, r, x0, I) {
  const f = x => pentePredite(nom, r, x, I);
  // le MLP avance d'un pas simple, les deux autres passent par RK4
  return derouler(nom === "mlpK1" ? x => { const p = f(x); return x.map((v, i) => v + DT * p[i]); } : x => rk4(f, x), x0);
}

// indice du premier pas où l'erreur relative dépasse 10 %
export function pasValides(w, v) {
  for (let n = 0; n <= N_PAS; n++) {
    const i = 3 * n;
    const e = Math.hypot(w[i] - v[i], w[i + 1] - v[i + 1], w[i + 2] - v[i + 2]);
    if (!(e <= 0.1 * Math.hypot(v[i], v[i + 1], v[i + 2]))) return n;
  }
  return N_PAS;
}

// orientation de l'objet à chaque pas, à partir de celle choisie à la main
export function orientations(w, q0) {
  const q = new Float32Array(4 * (N_PAS + 1));
  let a = q0, m;
  q.set(a);
  for (let k = 1; k <= N_PAS; k++) {
    const i = 3 * k, r = [0, 1, 2].map(j => (w[i - 3 + j] + w[i + j]) / 2 * DT), t = Math.hypot(...r);
    const s = t > 1e-9 ? Math.sin(t / 2) / t : 0.5, [bx, by, bz, bw] = [r[0] * s, r[1] * s, r[2] * s, Math.cos(t / 2)];
    const [x, y, z, c] = a;
    a = [c * bx + x * bw + y * bz - z * by, c * by - x * bz + y * bw + z * bx, c * bz + x * by - y * bx + z * bw, c * bw - x * bx - y * by - z * bz];
    m = Math.hypot(...a);
    a = a.map(v => v / m);
    q.set(a, 4 * k);
  }
  return q;
}
