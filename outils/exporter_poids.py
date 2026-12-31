# Copie les poids entraînés (seed 1) dans des fichiers que le navigateur sait lire
import json, sys, numpy as np, torch, yaml
from pathlib import Path
sys.path.insert(0, ".")
from src.train import creer_modele
sortie = Path(sys.argv[1]); jeux = {}
for groupe in ("e4",):
    blocs, infos, debut = [], {}, 0
    for nom in ("hnn", "node", "mlpK1") + (("hnndiss",) if groupe == "dissipation" else ()):
        d = Path(f"runs/{groupe}_{nom}_seed1"); cfg = yaml.safe_load(open(d / "config.yaml"))
        etat = torch.load(d / "best.pt", map_location="cpu", weights_only=True)
        couches = []
        for i in sorted({int(k.split(".")[1]) for k in etat if k.startswith("g.")}):
            W, b = etat[f"g.{i}.weight"].numpy(), etat[f"g.{i}.bias"].numpy()
            couches.append({"s": W.shape[0], "e": W.shape[1], "debut": debut}); debut += W.size + b.size
            blocs += [W.astype("<f4").ravel(), b.astype("<f4").ravel()]
        infos[nom] = {"activation": cfg["activation"], "couches": couches, "cond_I": bool(cfg["cond_I"]),
                      "I_moyenne": etat["I_moyenne"].tolist(), "I_ecart": etat["I_ecart"].tolist()}
    np.concatenate(blocs).tofile(sortie / f"{groupe}.bin"); jeux[groupe] = infos
json.dump(jeux, open(sortie / "reseaux.json", "w"))
print({g: {n: (i["activation"], [(c["e"], c["s"]) for c in i["couches"]]) for n, i in j.items()} for g, j in jeux.items()})
