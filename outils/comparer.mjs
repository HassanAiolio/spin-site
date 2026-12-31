// node outils/comparer.mjs <reference.json>
import fs from "node:fs";
import { charger, predite, vraie, pasValides } from "../public/calcul.js";
const racine = new URL("../public/poids/", import.meta.url), infos = JSON.parse(fs.readFileSync(new URL("reseaux.json", racine)));
const poids = {}; for (const g in infos) { const b = fs.readFileSync(new URL(g + ".bin", racine)); poids[g] = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }
const bilan = {};
for (const c of JSON.parse(fs.readFileSync(process.argv[2]))) {
  const t0 = performance.now(), w = predite(c.nom, charger(infos[c.groupe][c.nom], poids[c.groupe]), c.x0, c.I), ms = performance.now() - t0;
  const v = vraie(c.x0, c.I);
  const b = bilan[c.groupe + " " + c.nom] ??= { ecart10s: 0, ecartVrai: 0, ecartPas: 0, pas: [], ms: 0 };
  b.ecart10s = Math.max(b.ecart10s, ...c.a200.map((a, i) => Math.abs(a - w[600 + i])));
  b.ecartVrai = Math.max(b.ecartVrai, ...c.vrai.map((a, i) => Math.abs(a - v[6000 + i])));
  const p = pasValides(w, v); b.ecartPas = Math.max(b.ecartPas, Math.abs(p - c.pas)); b.pas.push(p); b.ms = Math.max(b.ms, Math.round(ms));
}
for (const k in bilan) console.log(k.padEnd(20), JSON.stringify(bilan[k]));
