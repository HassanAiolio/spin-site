import sys, os; sys.path.insert(0, os.path.dirname(__file__))
from formes import *
import mathutils, math
f = sys.argv[-1]
obj = charger(os.path.join(os.path.dirname(__file__), "..", "modeles_nasa", f))
print("RES", f, [(o.name, len(o.data.polygons), len(o.data.materials)) for o in obj][:12], len(obj), "images", [(i.name, tuple(i.size)) for i in bpy.data.images][:8])
T = triangles(obj).reshape(-1, 3); c = (T.max(0) + T.min(0)) / 2; R = np.linalg.norm(T - c, axis=1).max()
s = bpy.context.scene
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); s.collection.objects.link(cam); s.camera = cam
d = mathutils.Vector((1, -1.4, .7)).normalized(); cam.location = mathutils.Vector(c) + d * R * 3.2; cam.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
cam.data.clip_end = R * 20; cam.data.clip_start = R / 100
l = bpy.data.objects.new("l", bpy.data.lights.new("l", "SUN")); l.data.energy = 4; l.rotation_euler = (.9, .2, .5); s.collection.objects.link(l)
w = bpy.data.worlds.new("w"); s.world = w; w.color = (.15, .15, .18)
s.render.engine = "BLENDER_EEVEE"; s.render.resolution_x = s.render.resolution_y = 480; s.render.filepath = os.path.join(sys.argv[-2], f + ".png")
bpy.ops.render.render(write_still=True)
