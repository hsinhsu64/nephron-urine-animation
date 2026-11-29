"""Blender：腎絲球濾過屏障特寫（第 4 段）。一支腳本從零建出整個場景，可重跑。

建場景＋標籤錨點：blender -b --factory-startup --python tools/blender_barrier.py [-- --stills 秒,秒 --pct 50]
算整段：python tools/render_barrier.py（MCP 安全模式不能 exec 外部檔，所以一律用背景模式）

尺度：1 單位 ≈ 100 nm（示意，未依比例）。X 沿管壁、Y 深度（前方剖面在 Y = FRONT）、Z 往上 = 血液側。
各層由上而下：微血管腔（紅血球、血漿）→ 有窗孔的內皮 → 基底膜（帶負電）→ 足細胞足突＋裂孔隔膜 → 鮑氏囊腔。
時間取自 timeline.json 的 barrier 段（句子起訖），鏡頭與粒子都跟著旁白；另輸出每格的標籤錨點螢幕座標。
"""
import json
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
WORK = Path.home() / "nephron-work" / "barrier"
FPS = 30
FRONT = -3.85            # 剖面位置
Z_ENDO = (1.6, 1.9)      # 內皮
Z_GBM = (0.75, 1.55)     # 基底膜
FOOT_R = 0.31            # 足突半徑（寬 0.62）
SLIT = 0.34              # 裂孔寬
PITCH = 2 * FOOT_R + SLIT
Z_FOOT = 0.36            # 足突中心高度
Z_SLIT = 0.62            # 裂孔隔膜高度（靠近基底膜）
FEN_R = 0.4              # 窗孔半徑（直徑 0.8 ≈ 80 nm）
FRONT_FEN_X = [-4.4, -2.2, 0.0, 2.2, 4.4]
SEED = 7

# ───────── 時間 ─────────
tl = json.loads((ROOT / "timeline.json").read_text(encoding="utf-8"))
shot = next(s for s in tl["shots"] if s["id"] == "barrier")
DUR = shot["dur"]
S = shot["sentences"]
NFR = int(round(DUR * FPS))


def at(si, p):
    """第 si 句、句內比例 p → 段內秒數。"""
    s = S[min(si, len(S) - 1)]
    return s["start"] + p * (s["end"] - s["start"])


# 三層的句子：若「濾過屏障有三層：」被切成獨立一句，層次在第 2 句
LAYER_S = 1 if len(S) >= 3 else 0
PASS_S = len(S) - 1
T_CUT = at(LAYER_S, 0.0) - 0.4          # 鏡頭到達剖面
T_ENDO, T_GBM, T_SLIT = at(LAYER_S, 0.12), at(LAYER_S, 0.4), at(LAYER_S, 0.68)
T_BLOCK = at(PASS_S, 0.0)
fr = lambda t: 1 + t * FPS  # noqa: E731

# ───────── 清空場景 ─────────
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.curves, bpy.data.cameras, bpy.data.lights, bpy.data.textures, bpy.data.node_groups):
    for x in list(coll):
        if x.users == 0:
            coll.remove(x)
sc = bpy.context.scene
sc.frame_start, sc.frame_end = 1, NFR
sc.render.fps = FPS
sc.render.resolution_x, sc.render.resolution_y = 1920, 1080
sc.render.resolution_percentage = 100
random.seed(SEED)


# ───────── 材質工具 ─────────
def principled(mat):
    return next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def sock(node, ident):
    return next(s for s in node.inputs if s.identifier == ident)


def make_mat(name, color, rough=0.5, sss=0.0, emit=None, emit_str=0.0, alpha=1.0, trans=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = principled(m)
    sock(p, "Base Color").default_value = (*color, 1)
    sock(p, "Roughness").default_value = rough
    if sss:
        sock(p, "Subsurface Weight").default_value = sss
        sock(p, "Subsurface Radius").default_value = (0.6, 0.25, 0.2)
        sock(p, "Subsurface Scale").default_value = 0.15
    if emit:
        sock(p, "Emission Color").default_value = (*emit, 1)
        sock(p, "Emission Strength").default_value = emit_str
    if trans:
        sock(p, "Transmission Weight").default_value = trans
    if alpha < 1:
        sock(p, "Alpha").default_value = alpha
        try:
            m.surface_render_method = "BLENDED"
        except Exception:
            pass
    return m


def hexc(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)  # sRGB → linear


def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def mesh_obj(name, bm, mat=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = link(bpy.data.objects.new(name, me))
    if mat:
        ob.data.materials.append(mat)
    for poly in me.polygons:
        poly.use_smooth = True
    return ob


def pulse(mat, t_on, base=0.0, peak=1.2, hold=1.6):
    """標籤出現時，該層發光一下再退回微亮。"""
    s = sock(principled(mat), "Emission Strength")
    for t, v in ((t_on - 0.3, base), (t_on + 0.25, peak), (t_on + hold, base + 0.12)):
        s.default_value = v
        s.keyframe_insert("default_value", frame=fr(t))


# ───────── 世界與算圖設定 ─────────
world = sc.world or bpy.data.worlds.new("World")
sc.world = world
world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (*hexc("#0b0707"), 1)
bg.inputs[1].default_value = 1.0
try:
    sc.render.engine = "BLENDER_EEVEE_NEXT"
except TypeError:
    sc.render.engine = "BLENDER_EEVEE"
ee = sc.eevee
for attr, val in (("use_raytracing", True), ("taa_render_samples", 48), ("volumetric_tile_size", "4"),
                  ("volumetric_samples", 64), ("use_shadows", True), ("volumetric_end", 40.0)):
    try:
        setattr(ee, attr, val)
    except Exception:
        pass
sc.render.use_motion_blur = True
sc.view_settings.view_transform = "AgX"
try:
    sc.view_settings.look = "AgX - Medium High Contrast"
except TypeError:
    pass
sc.render.film_transparent = False
sc.use_nodes = True
cnt = sc.node_tree
for n in list(cnt.nodes):
    cnt.nodes.remove(n)
rl = cnt.nodes.new("CompositorNodeRLayers")
gl = cnt.nodes.new("CompositorNodeGlare")
gl.glare_type = "FOG_GLOW"
gl.quality = "HIGH"
try:
    gl.threshold = 0.7
    gl.size = 7
except Exception:
    pass
comp = cnt.nodes.new("CompositorNodeComposite")
cnt.links.new(rl.outputs["Image"], gl.inputs["Image"])
cnt.links.new(gl.outputs["Image"], comp.inputs["Image"])

# ───────── 內皮（2D 曲線：外框＋窗孔圓，擠出成厚度） ─────────
mat_endo = make_mat("Endothelium", hexc("#c8545a"), rough=0.45, sss=0.35, emit=hexc("#ff8f86"))
_nt = mat_endo.node_tree
_n = _nt.nodes.new("ShaderNodeTexNoise")
_n.inputs["Scale"].default_value = 3.0
_n.inputs["Detail"].default_value = 8.0
_r = _nt.nodes.new("ShaderNodeValToRGB")
_r.color_ramp.elements[0].color = (*hexc("#a8343c"), 1)
_r.color_ramp.elements[1].color = (*hexc("#e07a72"), 1)
_nt.links.new(_n.outputs["Fac"], _r.inputs["Fac"])
_nt.links.new(_r.outputs["Color"], sock(principled(mat_endo), "Base Color"))
_b = _nt.nodes.new("ShaderNodeBump")
_b.inputs["Strength"].default_value = 0.35
_n2 = _nt.nodes.new("ShaderNodeTexNoise")
_n2.inputs["Scale"].default_value = 25.0
_nt.links.new(_n2.outputs["Fac"], _b.inputs["Height"])
_nt.links.new(_b.outputs["Normal"], sock(principled(mat_endo), "Normal"))
cu = bpy.data.curves.new("endo_curve", "CURVE")
cu.dimensions = "2D"
cu.fill_mode = "BOTH"
cu.extrude = (Z_ENDO[1] - Z_ENDO[0]) / 2
cu.bevel_depth = 0.04
cu.bevel_resolution = 3
cu.resolution_u = 16


def poly(points, closed=True):
    sp = cu.splines.new("POLY")
    sp.points.add(len(points) - 1)
    for i, (x, y) in enumerate(points):
        sp.points[i].co = (x, y, 0, 1)
    sp.use_cyclic_u = closed


poly([(-7.5, -4.6), (7.5, -4.6), (7.5, 4.5), (-7.5, 4.5)])
fens = [(x, FRONT) for x in FRONT_FEN_X]
for row in range(6):
    y = -2.7 + row * 1.25
    for col in range(8):
        x = -7.0 + col * 2.0 + (1.0 if row % 2 else 0.0) + random.uniform(-0.3, 0.3)
        if abs(x) < 7.0:
            fens.append((x, y + random.uniform(-0.2, 0.2)))
for (x, y) in fens:
    r = FEN_R * random.uniform(0.85, 1.1) if y != FRONT else FEN_R
    poly([(x + r * math.cos(a), y + r * math.sin(a)) for a in [i / 28 * 2 * math.pi for i in range(28)]])
endo = link(bpy.data.objects.new("Endothelium", cu))
endo.location.z = sum(Z_ENDO) / 2
endo.data.materials.append(mat_endo)
# 轉成網格，再以方塊切出前方剖面（前排窗孔變成缺口）
bpy.context.view_layer.objects.active = endo
dg = bpy.context.evaluated_depsgraph_get()
me = bpy.data.meshes.new_from_object(endo.evaluated_get(dg))
bpy.data.objects.remove(endo, do_unlink=True)
endo = link(bpy.data.objects.new("Endothelium", me))
endo.location.z = sum(Z_ENDO) / 2
cutter = link(bpy.data.objects.new("cutter", bpy.data.meshes.new("cutter")))
bm = bmesh.new()
bmesh.ops.create_cube(bm, size=1.0)
bm.to_mesh(cutter.data)
bm.free()
cutter.scale = (30, 4, 10)
cutter.location = (0, FRONT - 2.0, 0)
mod = endo.modifiers.new("cut", "BOOLEAN")
mod.operation = "DIFFERENCE"
mod.object = cutter
mod.solver = "EXACT"
cutter.hide_render = True
cutter.hide_viewport = True
rm = endo.modifiers.new("remesh", "REMESH")
rm.mode = "VOXEL"
rm.voxel_size = 0.045
rm.use_smooth_shade = True
sm = endo.modifiers.new("smooth", "SMOOTH")
sm.iterations = 6
sm.factor = 0.8
tex_endo = bpy.data.textures.new("endo_bumps", "CLOUDS")
tex_endo.noise_scale = 0.6
dp = endo.modifiers.new("disp", "DISPLACE")
dp.texture = tex_endo
dp.strength = 0.07
dp.texture_coords = "GLOBAL"
# 內皮細胞核：表面幾個大隆起
for k, (nx, ny) in enumerate(((-5.2, 1.0), (-1.2, 2.6), (3.3, 0.2), (6.0, 2.8), (1.0, -1.6))):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1.0)
    nuc = mesh_obj(f"EndoNucleus{k}", bm, mat_endo)
    nuc.location = (nx, ny, Z_ENDO[1] - 0.05)
    nuc.scale = (1.5, 1.1, 0.32)

# ───────── 基底膜（半透明凝膠＋體積散射＋負電荷） ─────────
mat_gbm = bpy.data.materials.new("GBM")
mat_gbm.use_nodes = True
nt = mat_gbm.node_tree
p = principled(mat_gbm)
sock(p, "Base Color").default_value = (*hexc("#a88fb0"), 1)
sock(p, "Roughness").default_value = 0.35
sock(p, "Alpha").default_value = 0.6
sock(p, "Emission Color").default_value = (*hexc("#b8a6ff"), 1)
sock(p, "Emission Strength").default_value = 0.0
try:
    mat_gbm.surface_render_method = "BLENDED"
except Exception:
    pass
vol = nt.nodes.new("ShaderNodeVolumePrincipled")
vol.inputs["Color"].default_value = (*hexc("#9c8cc8"), 1)
noise = nt.nodes.new("ShaderNodeTexNoise")
noise.inputs["Scale"].default_value = 9.0
noise.inputs["Detail"].default_value = 6.0
ramp = nt.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].position = 0.45
ramp.color_ramp.elements[1].position = 0.7
math_n = nt.nodes.new("ShaderNodeMath")
math_n.operation = "MULTIPLY"
math_n.inputs[1].default_value = 6.0
nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
nt.links.new(ramp.outputs["Color"], math_n.inputs[0])
nt.links.new(math_n.outputs[0], vol.inputs["Density"])
out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
nt.links.new(vol.outputs[0], out.inputs["Volume"])
bm = bmesh.new()
bmesh.ops.create_cube(bm, size=1.0)
gbm = mesh_obj("GBM", bm, mat_gbm)
gbm.scale = (15, 8.35, Z_GBM[1] - Z_GBM[0])
gbm.location = (0, FRONT + 8.35 / 2, sum(Z_GBM) / 2)
mat_minus = make_mat("Minus", hexc("#7fd0ff"), emit=hexc("#7fd0ff"), emit_str=4.0)
minus_me = bpy.data.meshes.new("minus")
bm = bmesh.new()
bmesh.ops.create_cube(bm, size=1.0)
bm.to_mesh(minus_me)
bm.free()
minus_me.materials.append(mat_minus)
for i in range(70):
    ob = link(bpy.data.objects.new(f"minus{i}", minus_me))
    front = i < 22
    ob.location = (random.uniform(-6.8, 6.8), FRONT - 0.03 if front else random.uniform(FRONT + 0.3, 3.8), random.uniform(Z_GBM[0] + 0.12, Z_GBM[1] - 0.12))
    ob.scale = (0.16, 0.03 if not front else 0.01, 0.035)

# ───────── 足細胞：足突（兩個細胞交錯）＋裂孔隔膜＋細胞本體 ─────────
mat_podA = make_mat("PodocyteA", hexc("#e8b4b0"), rough=0.4, sss=0.5, emit=hexc("#ffd7cf"))
mat_podB = make_mat("PodocyteB", hexc("#d99a9a"), rough=0.4, sss=0.5, emit=hexc("#ffd7cf"))
tex = bpy.data.textures.new("bumps", "CLOUDS")
tex.noise_scale = 0.35
foot_x, slit_x = [], []
n_foot = int(14.4 / PITCH)
x0 = -n_foot * PITCH / 2 + PITCH / 2
for i in range(n_foot):
    x = x0 + i * PITCH
    foot_x.append(x)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=28, radius1=FOOT_R, radius2=FOOT_R, depth=8.35)
    side = [e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > 1.0]
    bmesh.ops.subdivide_edges(bm, edges=side, cuts=60, use_grid_fill=True)
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=__import__("mathutils").Matrix.Rotation(math.pi / 2, 3, "X"))
    ob = mesh_obj(f"Foot{i}", bm, mat_podA if i % 2 == 0 else mat_podB)
    ob.location = (x, FRONT + 8.35 / 2, Z_FOOT)
    ob.scale = (1, 1, 1.18)
    d = ob.modifiers.new("disp", "DISPLACE")
    d.texture = tex
    d.strength = 0.07
    d.texture_coords = "GLOBAL"
    if i:
        slit_x.append(x - PITCH / 2)
# 裂孔隔膜：拉鍊狀細絲（波紋貼圖當透明度）
mat_sd = bpy.data.materials.new("SlitDiaphragm")
mat_sd.use_nodes = True
nt = mat_sd.node_tree
p = principled(mat_sd)
sock(p, "Base Color").default_value = (*hexc("#fff3e6"), 1)
sock(p, "Emission Color").default_value = (*hexc("#fff3e6"), 1)
sock(p, "Emission Strength").default_value = 0.9
wave = nt.nodes.new("ShaderNodeTexWave")
wave.inputs["Scale"].default_value = 18.0
wave.inputs["Distortion"].default_value = 2.0
wave.bands_direction = "Y"
rp = nt.nodes.new("ShaderNodeValToRGB")
rp.color_ramp.elements[0].position = 0.55
rp.color_ramp.elements[1].position = 0.75
nt.links.new(wave.outputs["Fac"], rp.inputs["Fac"])
nt.links.new(rp.outputs["Color"], sock(p, "Alpha"))
try:
    mat_sd.surface_render_method = "BLENDED"
except Exception:
    pass
for i, sx in enumerate(slit_x):
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5)
    ob = mesh_obj(f"Slit{i}", bm, mat_sd)
    ob.location = (sx, FRONT + 8.35 / 2, Z_SLIT)
    ob.scale = (SLIT * 1.35, 8.35, 1)
# 足細胞本體與主突起（在鮑氏囊腔裡，增加縱深）
for k, (cx, cy, cz, mat, rad) in enumerate(((-3.4, 1.8, -2.6, mat_podA, 1.5), (3.1, 0.4, -2.9, mat_podB, 1.35))):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=4, radius=rad)
    ob = mesh_obj(f"PodoBody{k}", bm, mat)
    ob.location = (cx, cy, cz)
    ob.scale = (1.2, 1.0, 0.8)
    d = ob.modifiers.new("disp", "DISPLACE")
    d.texture = tex
    d.strength = 0.35
    # 主突起：曲線管子連到自己的足突
    for j, fx in enumerate(foot_x[k::2][1::2][:4]):
        c = bpy.data.curves.new(f"proc{k}{j}", "CURVE")
        c.dimensions = "3D"
        c.bevel_depth = 0.12
        c.bevel_resolution = 6
        sp = c.splines.new("BEZIER")
        sp.bezier_points.add(2)
        a, m_, b = sp.bezier_points
        a.co = (cx + (fx - cx) * 0.3, cy + 0.6, cz + rad * 0.55)
        m_.co = (cx + (fx - cx) * 0.75, cy + 1.4 + random.uniform(-0.4, 0.4), cz + rad * 0.55 + 1.2)
        b.co = (fx, cy + 2.2 + random.uniform(-0.6, 0.6), Z_FOOT - 0.15)
        for q in (a, m_, b):
            q.handle_left_type = q.handle_right_type = "AUTO"
        a.radius, m_.radius, b.radius = 2.0, 1.2, 0.8
        po = link(bpy.data.objects.new(f"Process{k}{j}", c))
        po.data.materials.append(mat)

# ───────── 微血管腔：血漿霧＋巨大的紅血球 ─────────
mat_plasma = bpy.data.materials.new("Plasma")
mat_plasma.use_nodes = True
nt = mat_plasma.node_tree
for n in list(nt.nodes):
    if n.type == "BSDF_PRINCIPLED":
        nt.nodes.remove(n)
vol = nt.nodes.new("ShaderNodeVolumePrincipled")
vol.inputs["Color"].default_value = (*hexc("#ff6a4a"), 1)
vol.inputs["Density"].default_value = 0.05
nt.links.new(vol.outputs[0], next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL").inputs["Volume"])
bm = bmesh.new()
bmesh.ops.create_cube(bm, size=1.0)
pl = mesh_obj("PlasmaHaze", bm, mat_plasma)
pl.scale = (20, 14, 6)
pl.location = (0, 2.5, Z_ENDO[1] + 3.05)

mat_rbc = make_mat("RBC", hexc("#b3122e"), rough=0.35, sss=0.6, emit=hexc("#ff3040"), emit_str=0.05)


def rbc_mesh(radius=3.6):
    bm = bmesh.new()
    prof = []
    for i in range(25):
        r = radius * i / 24
        q = r / radius
        h = radius * (0.06 + 0.2 * q * q * (1 - q ** 6))
        prof.append((r, h))
    verts_top = [bm.verts.new((r, 0, h)) for r, h in prof]
    verts_bot = [bm.verts.new((r, 0, -h)) for r, h in reversed(prof)]
    edges = verts_top + verts_bot
    for a, b in zip(edges, edges[1:]):
        bm.edges.new((a, b))
    bmesh.ops.spin(bm, geom=bm.verts[:] + bm.edges[:], cent=(0, 0, 0), axis=(0, 0, 1), steps=48, angle=2 * math.pi)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    return bm


RBCS = []
for k, (t0, y, z, tilt) in enumerate(((-4.0, 0.4, 7.2, 0.6), (1.5, -1.2, 5.0, 0.5), (1.4, 1.6, 6.2, -0.3), (5.5, -0.2, 5.6, 0.25), (10.0, 0.9, 6.0, 0.4), (14.5, -0.6, 5.4, -0.2))):
    ob = mesh_obj(f"RBC{k}", rbc_mesh(), mat_rbc)
    ob.rotation_euler = (1.25 + tilt, 0.2 * tilt, 0.3)
    span = 34.0
    for t, x in ((t0, -17.0), (t0 + 9.0, 17.0)):
        ob.location = (x, y, z)
        ob.keyframe_insert("location", frame=fr(t))
    for fc in ob.animation_data.action.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"
        fc.extrapolation = "LINEAR"
    RBCS.append(ob)

# ───────── 粒子：水、Na⁺、葡萄糖穿過；白蛋白被擋 ─────────
def ico(r, sub=2):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    return bm


mats = {
    "water": make_mat("Water", hexc("#8fd3f4"), emit=hexc("#8fd3f4"), emit_str=3.0),
    "na": make_mat("Na", hexc("#f5f5f5"), emit=hexc("#ffffff"), emit_str=3.5),
    "glucose": make_mat("Glucose", hexc("#5bc27a"), emit=hexc("#5bc27a"), emit_str=2.5),
    "albumin": make_mat("Albumin", hexc("#f1e3a0"), rough=0.5, sss=0.3, emit=hexc("#f1e3a0"), emit_str=0.4),
}
meshes = {}
for name, bmf in (("water", lambda: ico(0.06)), ("na", lambda: ico(0.075, 1)), ("albumin", lambda: ico(0.22, 3))):
    meshes[name] = bpy.data.meshes.new(name)
    b = bmf()
    b.to_mesh(meshes[name])
    b.free()
    meshes[name].materials.append(mats[name])
    for poly_ in meshes[name].polygons:
        poly_.use_smooth = True
bm = bmesh.new()
bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.13, radius2=0.13, depth=0.06)
meshes["glucose"] = bpy.data.meshes.new("glucose")
bm.to_mesh(meshes["glucose"])
bm.free()
meshes["glucose"].materials.append(mats["glucose"])


def keypath(ob, pts, scale=1.0):
    """pts: [(t, (x,y,z)), ...]；第一與最後一點縮放為 0（淡入淡出）。"""
    for i, (t, xyz) in enumerate(pts):
        ob.location = xyz
        ob.keyframe_insert("location", frame=fr(t))
        s = 0.0 if i in (0, len(pts) - 1) else scale
        ob.scale = (s, s, s)
        ob.keyframe_insert("scale", frame=fr(t))
    ob.scale = (0, 0, 0)
    ob.keyframe_insert("scale", frame=fr(pts[0][0] - 0.05))


def nearest_slit(x):
    return min(slit_x, key=lambda s: abs(s - x))


count = {"water": 70, "na": 32, "glucose": 16}
pid = 0
for name, n in count.items():
    for j in range(n):
        t0 = random.uniform(-6.0, DUR - 1.0)
        fx = random.choice(FRONT_FEN_X)
        y = FRONT + random.uniform(0.04, 0.32)
        sx = nearest_slit(fx + random.uniform(-1.3, 1.3)) + random.uniform(-0.05, 0.05)
        zl = Z_ENDO[1] + random.uniform(0.5, 1.6)
        xs = fx + random.uniform(-2.5, -0.8)
        pts = [
            (t0, (xs, y, zl)),
            (t0 + 0.25, (xs + 0.15, y, zl)),
            (t0 + 1.1, (fx + random.uniform(-0.15, 0.15), y, Z_ENDO[1] + 0.05)),
            (t0 + 1.5, (fx + random.uniform(-0.15, 0.15), y, Z_ENDO[0] - 0.05)),
            (t0 + 2.6, (sx, y + random.uniform(-0.03, 0.05), Z_GBM[0] + 0.02)),
            (t0 + 3.0, (sx, y, Z_SLIT - 0.12)),
            (t0 + 3.5, (sx + random.uniform(-0.1, 0.1), y, -0.25)),
            (t0 + 5.2, (sx + random.uniform(-1.2, 1.2), y + random.uniform(-0.2, 0.6), -2.6)),
        ]
        ob = link(bpy.data.objects.new(f"{name}{j}", meshes[name]))
        ob.rotation_euler = (random.uniform(0, 3), random.uniform(0, 3), 0)
        keypath(ob, pts)
        pid += 1
for j in range(12):  # 白蛋白：過了窗孔，到基底膜表面就被推回
    t0 = T_BLOCK - 2.6 + j * (DUR - T_BLOCK + 1.5) / 12 + random.uniform(-0.3, 0.3)
    fx = random.choice(FRONT_FEN_X)
    y = FRONT + random.uniform(0.1, 0.3)
    zl = Z_ENDO[1] + random.uniform(0.7, 1.4)
    xs = fx + random.uniform(-2.6, -1.2)
    pts = [
        (t0, (xs, y, zl)),
        (t0 + 0.3, (xs + 0.2, y, zl)),
        (t0 + 1.3, (fx, y, Z_ENDO[1] + 0.1)),
        (t0 + 1.8, (fx + 0.05, y, Z_GBM[1] + 0.2)),
        (t0 + 2.25, (fx + 0.1, y, Z_GBM[1] + 0.24)),
        (t0 + 2.9, (fx + 0.3, y, Z_ENDO[1] + 0.25)),
        (t0 + 4.2, (fx + 1.8, y, zl + 0.6)),
        (t0 + 4.6, (fx + 2.2, y, zl + 0.7)),
    ]
    ob = link(bpy.data.objects.new(f"albumin{j}", meshes["albumin"]))
    keypath(ob, pts)

# ───────── 燈光 ─────────
def light(name, kind, loc, rot, energy, color, size=None):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = energy
    ld.color = color
    if size is not None:
        ld.size = size
    ob = link(bpy.data.objects.new(name, ld))
    ob.location = loc
    ob.rotation_euler = rot
    return ob


mat_bs = bpy.data.materials.new("BowmanFog")
mat_bs.use_nodes = True
_nt = mat_bs.node_tree
for n in list(_nt.nodes):
    if n.type == "BSDF_PRINCIPLED":
        _nt.nodes.remove(n)
_v = _nt.nodes.new("ShaderNodeVolumePrincipled")
_v.inputs["Color"].default_value = (*hexc("#6f8fb0"), 1)
_v.inputs["Density"].default_value = 0.03
_nt.links.new(_v.outputs[0], next(n for n in _nt.nodes if n.type == "OUTPUT_MATERIAL").inputs["Volume"])
bm = bmesh.new()
bmesh.ops.create_cube(bm, size=1.0)
bsf = mesh_obj("BowmanFog", bm, mat_bs)
bsf.scale = (22, 14, 5)
bsf.location = (0, 3.0, -2.6)
light("Under", "AREA", (0, 6, -4), (math.radians(-60), 0, math.radians(180)), 900, hexc("#9fc4ff"), size=10)
light("Key", "AREA", (-6, -9, 9), (math.radians(50), 0, math.radians(-30)), 2600, hexc("#ffe2cf"), size=6)
light("Rim", "AREA", (5, 8, 4), (math.radians(-110), 0, math.radians(160)), 1800, hexc("#7fa8ff"), size=5)
light("Fill", "AREA", (0, -10, -3), (math.radians(100), 0, 0), 500, hexc("#ffb0a0"), size=8)
light("Shaft", "SPOT", (-3, 0, 12), (0, 0, 0), 6000, hexc("#ffd0b0"))

# ───────── 鏡頭：血管腔內俯衝 → 穿過窗孔 → 拉開成剖面 ─────────
camd = bpy.data.cameras.new("Cam")
cam = link(bpy.data.objects.new("Cam", camd))
sc.camera = cam
focus = link(bpy.data.objects.new("Focus", None))
camd.dof.use_dof = True
camd.dof.focus_object = focus
camd.dof.aperture_fstop = 2.2
camd.clip_start = 0.02
track = cam.constraints.new("TRACK_TO")
track.target = focus
track.track_axis = "TRACK_NEGATIVE_Z"
track.up_axis = "UP_Y"
KEYS = [  # (秒, 鏡頭位置, 對焦點, 焦距 mm, 光圈)
    (0.0, (-8.5, -1.5, 6.4), (-2.0, 0.8, 1.9), 20, 3.2),
    (T_CUT * 0.5, (-3.6, -2.8, 4.0), (-0.4, -1.8, 1.8), 22, 2.8),
    (T_CUT * 0.82, (-0.6, -6.2, 3.0), (0.0, FRONT, 1.4), 26, 2.8),
    (T_CUT, (0.5, -13.5, 3.1), (0.0, FRONT, 0.75), 35, 6.3),
    (DUR, (-0.5, -12.6, 3.4), (0.0, FRONT, 0.8), 37, 6.3),
]
for t, cpos, fpos, lens, fst in KEYS:
    cam.location = cpos
    cam.keyframe_insert("location", frame=fr(t))
    focus.location = fpos
    focus.keyframe_insert("location", frame=fr(t))
    camd.lens = lens
    camd.keyframe_insert("lens", frame=fr(t))
    camd.dof.aperture_fstop = fst
    camd.dof.keyframe_insert("aperture_fstop", frame=fr(t))

# 各層隨旁白發光
pulse(mat_endo, T_ENDO)
pulse(mat_gbm, T_GBM, peak=1.0)
pulse(mat_podA, T_SLIT, peak=0.6)
pulse(mat_podB, T_SLIT, peak=0.6)

# ───────── 輸出：標籤錨點（每格螢幕座標）與 .blend ─────────
from bpy_extras.object_utils import world_to_camera_view  # noqa: E402

ANCH = {
    "fen": (FRONT_FEN_X[2], FRONT, sum(Z_ENDO) / 2),
    "endo": (-3.3, FRONT, sum(Z_ENDO) / 2),
    "gbm": (1.1, FRONT, sum(Z_GBM) / 2),
    "foot": (foot_x[4], FRONT, Z_FOOT),
    "slit": (nearest_slit(2.6), FRONT, Z_SLIT),
    "lumen": (2.8, FRONT, 3.0),
    "bowman": (2.8, FRONT, -1.3),
}
frames = []
for f in range(1, NFR + 1):
    sc.frame_set(f)
    row = {}
    for k, v in ANCH.items():
        q = world_to_camera_view(sc, cam, Vector(v))
        row[k] = [round(q.x, 4), round(1 - q.y, 4), round(q.z, 3)]
    frames.append(row)
sc.frame_set(1)
(ROOT / "video" / "assets").mkdir(parents=True, exist_ok=True)
(ROOT / "video" / "assets" / "barrier_anchors.json").write_text(
    json.dumps({"fps": FPS, "frames": frames, "events": {"cut": T_CUT, "endo": T_ENDO, "gbm": T_GBM, "slit": T_SLIT, "block": T_BLOCK}}, separators=(",", ":")),
    encoding="utf-8")
WORK.mkdir(parents=True, exist_ok=True)
(WORK / "frames").mkdir(exist_ok=True)
sc.render.filepath = str(WORK / "frames" / "f_")
sc.render.image_settings.file_format = "PNG"
bpy.ops.wm.save_as_mainfile(filepath=str(WORK / "barrier.blend"))

# 試算靜態樣張：blender -b --python 本檔 -- --stills 秒,秒,... [--pct 50]
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
if "--stills" in argv:
    secs = [float(x) for x in argv[argv.index("--stills") + 1].split(",")]
    pct = int(argv[argv.index("--pct") + 1]) if "--pct" in argv else 50
    sc.render.resolution_percentage = pct
    for s in secs:
        f = max(1, min(NFR, int(round(fr(s)))))
        sc.frame_set(f)
        sc.render.filepath = str(WORK / f"still_{s:05.1f}s.png")
        bpy.ops.render.render(write_still=True)
        print("STILL", sc.render.filepath)
    sc.render.resolution_percentage = 100
    sc.render.filepath = str(WORK / "frames" / "f_")
print(f"OK frames={NFR} dur={DUR:.2f} cut={T_CUT:.2f} endo={T_ENDO:.2f} gbm={T_GBM:.2f} slit={T_SLIT:.2f} block={T_BLOCK:.2f} foot={len(foot_x)} fens={len(fens)}")
