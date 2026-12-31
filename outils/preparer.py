# Prépare un objet pour le site : axes principaux, taille, matières, export .glb
# blender -b --factory-startup -P preparer.py -- <nom> <dossier de sortie>
import sys, os, json, math
ICI = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, ICI)
from formes import *
from mathutils import Matrix
nom, sortie = sys.argv[-2], sys.argv[-1]
NASA = os.path.join(ICI, "..", "modeles_nasa")
ASTEROIDES = {"toutatis": ((.035, .026, .019), (.25, .185, .13)), "kleopatra": ((.03, .029, .03), (.19, .175, .165))}
asteroide = nom in ASTEROIDES

if nom == "cubesat":
    # même CubeSat que dans la vidéo, panneaux ouverts
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sys.path.insert(0, os.environ["SCRIPTS_VIDEO"])
    import blender_sat
    blender_sat.build_satellite(True)
    bpy.context.view_layer.update()
    objets = [o for o in bpy.context.scene.objects if o.type == "MESH"]
else:
    objets = charger(os.path.join(NASA, nom + (".stl" if asteroide else ".glb")))

# un seul maillage, en coordonnées du monde
for o in objets:
    M = o.matrix_world.copy(); o.parent = None
    o.data = o.data.copy(); o.data.transform(M); o.matrix_world = Matrix()
    if M.determinant() < 0: o.data.flip_normals()
bpy.ops.object.select_all(action="DESELECT")
for o in objets: o.select_set(True)
bpy.context.view_layer.objects.active = objets[0]
if len(objets) > 1: bpy.ops.object.join()
o = bpy.context.view_layer.objects.active
for autre in list(bpy.context.scene.objects):
    if autre is not o: bpy.data.objects.remove(autre)

# repère principal : x = petite inertie, z = grande inertie
T = triangles([o])
val, axes, centre, _ = inerties(T, asteroide)
o.data.transform(Matrix(axes.T.tolist()).to_4x4() @ Matrix.Translation((-centre).tolist()))
R = np.linalg.norm((T.reshape(-1, 3) - centre), axis=1).max()
o.data.transform(Matrix.Scale(1 / R, 4))

if asteroide:
    sombre, clair = ASTEROIDES[nom]
    # le modèle de la NASA est lisse : j'ajoute des triangles, puis des bosses et des creux
    d = o.modifiers.new("sub", "SUBSURF"); d.levels = 1 if nom == "toutatis" else 2; bpy.ops.object.modifier_apply(modifier=d.name)
    for genre, taille, force in (("CLOUDS", .35, .07), ("VORONOI", .30, -.06), ("CLOUDS", .10, .028)):
        t = bpy.data.textures.new(genre, genre); t.noise_scale = taille
        if genre == "CLOUDS": t.noise_depth = 4
        d = o.modifiers.new(genre, "DISPLACE"); d.texture = t; d.strength = force; d.mid_level = .5; bpy.ops.object.modifier_apply(modifier=d.name)
    d = o.modifiers.new("alleger", "DECIMATE"); d.ratio = min(1, 26000 / len(o.data.polygons) / 2); bpy.ops.object.modifier_apply(modifier=d.name)
    bpy.ops.object.shade_smooth()
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=.01); bpy.ops.object.mode_set(mode="OBJECT")
    m = bpy.data.materials.new("roche"); m.use_nodes = True; o.data.materials.clear(); o.data.materials.append(m)
    N, L = m.node_tree.nodes, m.node_tree.links; b = N["Principled BSDF"]; b.inputs["Roughness"].default_value = 1
    pos = N.new("ShaderNodeTexCoord").outputs["Object"]
    def bruit(echelle, detail=10):
        n = N.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = echelle; n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = .62; L.new(pos, n.inputs["Vector"]); return n.outputs[0]
    def calcul(op, a, c):
        n = N.new("ShaderNodeMath"); n.operation = op
        for i, v in enumerate((a, c)):
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L.new(v, n.inputs[i])
        return n.outputs[0]
    def crateres(echelle, rayon):
        # un creux rond avec un petit rebord, autour de chaque point de Voronoï
        v = N.new("ShaderNodeTexVoronoi"); v.inputs["Scale"].default_value = echelle; L.new(pos, v.inputs["Vector"])
        r = N.new("ShaderNodeValToRGB"); e = r.color_ramp.elements
        e[0].position, e[0].color = 0, (.1, .1, .1, 1); e[1].position, e[1].color = rayon, (.75, .75, .75, 1)
        for p, c in ((rayon * .6, .2), (rayon * 1.35, .5)):
            k = e.new(p); k.color = (c, c, c, 1)
        L.new(v.outputs["Distance"], r.inputs[0]); return r.outputs[0]
    relief = calcul("ADD", calcul("MULTIPLY", bruit(5), .55), calcul("MULTIPLY", bruit(28), .16))
    for e, r, f in ((3.2, .20, .40), (7, .22, .20), (17, .26, .08)): relief = calcul("ADD", relief, calcul("MULTIPLY", crateres(e, r), f))
    bosse = N.new("ShaderNodeBump"); bosse.inputs["Strength"].default_value = 1; bosse.inputs["Distance"].default_value = .17
    L.new(relief, bosse.inputs["Height"]); L.new(bosse.outputs[0], b.inputs["Normal"])
    teinte = N.new("ShaderNodeValToRGB"); teinte.color_ramp.elements[0].position = .40; teinte.color_ramp.elements[1].position = .68
    teinte.color_ramp.elements[0].color = (*sombre, 1); teinte.color_ramp.elements[1].color = (*clair, 1)
    L.new(calcul("ADD", calcul("ADD", calcul("MULTIPLY", bruit(3.5), .35), calcul("MULTIPLY", bruit(45, 6), .35)), calcul("MULTIPLY", relief, .27)), teinte.inputs[0]); L.new(teinte.outputs[0], b.inputs["Base Color"])
    # je cuis la couleur et le relief dans deux images, le navigateur ne connaît pas ces nœuds
    s = bpy.context.scene; s.render.engine = "CYCLES"; s.cycles.samples = 4; s.render.bake.margin = 8
    s.render.bake.use_pass_direct = s.render.bake.use_pass_indirect = False
    images = {}
    for genre in ("DIFFUSE", "NORMAL"):
        im = bpy.data.images.new(genre, 2048, 2048); 
        if genre == "NORMAL": im.colorspace_settings.name = "Non-Color"
        t = N.new("ShaderNodeTexImage"); t.image = im; N.active = t
        bpy.ops.object.bake(type=genre, **({"pass_filter": {"COLOR"}} if genre == "DIFFUSE" else {}))
        im.file_format = "PNG"; im.pack(); images[genre] = t
    L.new(images["DIFFUSE"].outputs[0], b.inputs["Base Color"])
    nm = N.new("ShaderNodeNormalMap"); L.new(images["NORMAL"].outputs[0], nm.inputs["Color"]); L.new(nm.outputs[0], b.inputs["Normal"])
else:
    n = len(o.data.polygons)
    if n > 45000:
        d = o.modifiers.new("alleger", "DECIMATE"); d.ratio = 45000 / n
        bpy.ops.object.modifier_apply(modifier=d.name)

o.name = nom
bpy.ops.export_scene.gltf(filepath=os.path.join(sortie, nom + ".glb"), export_format="GLB", export_yup=False,
    export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6, export_image_format="JPEG", export_image_quality=72,
    export_animations=False, export_cameras=False, export_lights=False)
print("RES", json.dumps({"nom": nom, "I": [round(float(v), 4) for v in val / val[2]], "triangles": len(o.data.loop_triangles),
      "Mo": round(os.path.getsize(os.path.join(sortie, nom + ".glb")) / 1e6, 2), "boite": [round(float(x), 2) for x in o.dimensions]}))
