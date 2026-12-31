import sys, os; sys.path.insert(0, os.path.dirname(__file__))
from formes import *
d = os.path.join(os.path.dirname(__file__), "..", "modeles_nasa")
f = sys.argv[-1]
T = triangles(charger(os.path.join(d, f)))
for plein in ((True,) if f.endswith("stl") else (False,)):
    v, _, c, M = inerties(T, plein)
    v = v / v[2]
    dedans = .35 <= v[0] <= .5 and .65 <= v[1] <= .85
    print("RES", f"{f:15s} tri {len(T):7d} taille {np.round(np.ptp(T.reshape(-1,3),axis=0),2)} I/I3 {np.round(v,3)} {'DANS la zone' if dedans else 'hors zone'} M {M:.3g}")
