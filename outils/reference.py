# Trajectoires PyTorch de référence, pour vérifier le calcul du navigateur
import json, sys, numpy as np, torch, yaml
sys.path.insert(0, ".")
from src.train import creer_modele
from src.physics import simuler
import inspect
cas = []
rng = np.random.default_rng(0)
for groupe, noms in (("e4", ("hnn", "node", "mlpK1")),):
    d = np.load("data/inerties.npz")
    te = d["test"][rng.choice(len(d["test"]), 6, replace=False)]
    x0, I, v = d["omega"][te, 0], d["inerties"][te], d["omega"][te]
    for nom in noms:
        dossier = f"runs/{groupe}_{nom}_seed1"; cfg = yaml.safe_load(open(dossier + "/config.yaml"))
        m = creer_modele(cfg, torch.tensor(d["inerties"][d["train"]], dtype=torch.float32)); m.load_state_dict(torch.load(dossier + "/best.pt", map_location="cpu", weights_only=True)); m.eval().double()
        with torch.no_grad(): p = m.rollout(torch.tensor(x0), torch.tensor(I), 2000, .05).numpy()
        e = np.linalg.norm(p - v, axis=-1) / np.linalg.norm(v, axis=-1)
        for k in range(len(te)):
            t = e[k] > .1
            cas.append({"groupe": groupe, "nom": nom, "x0": x0[k].tolist(), "I": I[k].tolist(), "a200": p[k, 200].tolist(), "vrai": v[k, -1].tolist(), "pas": int(t.argmax()) if t.any() else 2000})
json.dump(cas, open(sys.argv[1], "w")); print(len(cas), "cas")
