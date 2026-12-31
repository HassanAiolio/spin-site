// Le calcul tourne à part, avec un ouvrier par réseau, pour que l'image reste fluide
import { charger, predite, vraie, pasValides, orientations, N_PAS } from "./calcul.js";

let reseaux, derniere = 0;
async function lire() {
  const [infos, poids] = await Promise.all([fetch("poids/reseaux.json").then(r => r.json()), fetch("poids/e4.bin").then(r => r.arrayBuffer())]);
  return Object.fromEntries(Object.entries(infos.e4).map(([nom, info]) => [nom, charger(info, new Float32Array(poids))]));
}

onmessage = async ({ data: { id, nom, x0, I, q0 } }) => {
  derniere = id;
  try {
    const v = vraie(x0, I);
    if (nom === "vrai") return postMessage({ id, nom, w: v, q: orientations(v, q0), pas: N_PAS });
    reseaux ??= await lire();
    // une demande plus récente est peut-être arrivée : dans ce cas j'abandonne celle-ci
    await new Promise(r => setTimeout(r));
    if (derniere !== id) return;
    const w = predite(nom, reseaux[nom], x0, I);
    postMessage({ id, nom, w, q: orientations(w, q0), pas: pasValides(w, v) });
  } catch (e) {
    postMessage({ id, erreur: String(e) });
  }
};
