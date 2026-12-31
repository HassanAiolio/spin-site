# Inerties d'un maillage, calculées dans Blender
import bpy, numpy as np


def charger(chemin):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if chemin.endswith(".glb"):
        bpy.ops.import_scene.gltf(filepath=chemin)
    else:
        bpy.ops.wm.stl_import(filepath=chemin)
    bpy.context.view_layer.update()
    return [o for o in bpy.context.scene.objects if o.type == "MESH"]


def triangles(objets):
    tout = []
    for o in objets:
        me = o.data
        me.calc_loop_triangles()
        v = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", v)
        v = np.c_[v.reshape(-1, 3), np.ones(len(me.vertices))] @ np.array(o.matrix_world).T
        t = np.empty(len(me.loop_triangles) * 3, dtype=int); me.loop_triangles.foreach_get("vertices", t)
        tout.append(v[:, :3][t.reshape(-1, 3)])
    return np.concatenate(tout)


def inerties(T, plein):
    # plein : solide homogène (astéroïde). Sinon : coque d'épaisseur constante (satellite).
    a, b, c = T[:, 0], T[:, 1], T[:, 2]
    if plein:
        m = np.einsum("ij,ij->i", a, np.cross(b, c)) / 6
        somme, k = a + b + c, 20
        centre = (m[:, None] * somme / 4).sum(0) / m.sum()
    else:
        m = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
        somme, k = a + b + c, 12
        centre = (m[:, None] * somme / 3).sum(0) / m.sum()
    a, b, c = a - centre, b - centre, c - centre
    if plein:
        m = np.einsum("ij,ij->i", a, np.cross(b, c)) / 6
    s = a + b + c
    C = sum(np.einsum("i,ij,ik->jk", m, x, x) for x in (a, b, c, s)) / k
    M = m.sum()
    J = (np.trace(C) * np.eye(3) - C) / M
    val, axes = np.linalg.eigh(J)
    if np.linalg.det(axes) < 0:
        axes[:, 2] *= -1
    return val, axes, centre, M
