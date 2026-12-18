"""
Helpers for building the game's models in Blender, by script only.

Run through tools/blender/build.py, never by hand: every model is made from
the definitions in these files, so the same script always gives the same
file, and anyone can rebuild or change them.

Conventions (match the game, see CLAUDE.md):
- A figure faces +X and stands on the ground (z = 0 in Blender, y = 0 in
  the game after glTF's Y-up conversion).
- Sizes are in "body units": the game scales each model to its footprint.
- Materials named "accent" glow; the game pulses and flashes them.
"""
import math
import random

import bpy
import bmesh
from mathutils import Vector

FPS = 30


def reset():
    """An empty scene, and nothing left over from the last model."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS


def material(name, color, rough=0.8, metal=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*hex_rgb(color), 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emit is not None:
        bsdf.inputs["Emission Color"].default_value = (*hex_rgb(emit), 1)
        bsdf.inputs["Emission Strength"].default_value = strength
    return m


def hex_rgb(h):
    """sRGB hex to linear RGB, as Blender's colour inputs expect."""
    def lin(c):
        c /= 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (lin((h >> 16) & 255), lin((h >> 8) & 255), lin(h & 255))


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def select_only(*objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[-1]


def armature(name, bones):
    """
    An armature from a list of (bone, head, tail, parent, radius_head,
    radius_tail). Heads and tails are (x, y, z) in body units.
    """
    data = bpy.data.armatures.new(name)
    arm = link(bpy.data.objects.new(name, data))
    select_only(arm)
    bpy.ops.object.mode_set(mode="EDIT")
    for b in bones:
        eb = data.edit_bones.new(b[0])
        eb.head = Vector(b[1])
        eb.tail = Vector(b[2])
        if b[3]:
            eb.parent = data.edit_bones[b[3]]
            eb.use_connect = (Vector(b[1]) - data.edit_bones[b[3]].tail).length < 1e-4
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


def blob_body(name, bones, mat, blobs=(), res=0.045, bumps=0.0, keep=0.5, seed=1):
    """
    A body of soft metaballs that melt into one another: a chain of balls
    along each bone, from its head radius to its tail radius, plus any extra
    `blobs` ((x, y, z), (rx, ry, rz)) for humps, bellies and brows. Turned
    into a mesh, roughened with noise and thinned to a game-sized mesh.
    """
    mb = bpy.data.metaballs.new(name)
    mb.resolution = res
    mb.render_resolution = res
    mb.threshold = 0.6
    obj = link(bpy.data.objects.new(name, mb))
    for b in bones:
        if len(b) > 6 and b[6] is False:
            continue  # a bone that carries no flesh (a control bone)
        h, t = Vector(b[1]), Vector(b[2])
        r0, r1 = b[4], b[5]
        n = max(2, int((t - h).length / (min(r0, r1) * 0.45)) + 1)
        for i in range(n):
            k = i / (n - 1)
            el = mb.elements.new()
            el.co = h.lerp(t, k)
            el.radius = (r0 + (r1 - r0) * k) * 1.25
            el.stiffness = 2.0
    for centre, radii in blobs:
        el = mb.elements.new()
        el.type = "ELLIPSOID"
        el.co = Vector(centre)
        el.radius = 1.0
        # A metaball's surface sits well inside its reach; this makes the
        # given radii the surface's own, so parts placed on it touch it.
        el.size_x, el.size_y, el.size_z = (r * 1.4 for r in radii)
        el.stiffness = 2.0
    select_only(obj)
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.active_object
    obj.name = name
    if bumps > 0:
        tex = bpy.data.textures.new(name + "_noise", "CLOUDS")
        tex.noise_scale = 0.25
        disp = obj.modifiers.new("bumps", "DISPLACE")
        disp.texture = tex
        disp.strength = bumps
        disp.mid_level = 0.5
        bpy.ops.object.modifier_apply(modifier=disp.name)
    if keep < 1:
        dec = obj.modifiers.new("thin", "DECIMATE")
        dec.ratio = keep
        bpy.ops.object.modifier_apply(modifier=dec.name)
    bpy.ops.object.shade_smooth()
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    global surface
    surface = obj
    return obj


def bind(body, arm):
    """Weight the body to the skeleton automatically (bone heat)."""
    select_only(body, arm)
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")


# The last body built: parts asked to sit on the skin are moved onto it.
surface = None


def on_skin(loc, sink=0.85, size=0.0):
    """The point of the body's surface nearest `loc`, sunk a little into it."""
    if surface is None:
        return Vector(loc)
    inv = surface.matrix_world.inverted()
    ok, co, normal, _ = surface.closest_point_on_mesh(inv @ Vector(loc))
    if not ok:
        return Vector(loc)
    return surface.matrix_world @ (co + normal * size * (1 - sink))


def part(mesh_fn, mat, arm, bone, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), name="part", skin=0.0):
    """
    A rigid piece (an eye, a horn, a rune) that rides on one bone. With
    `skin` (the piece's own size), it is moved onto the body's surface so it
    never floats off it or sinks out of sight.
    """
    if skin:
        loc = on_skin(loc, size=skin)
    mesh_fn()
    obj = bpy.context.active_object
    obj.name = name
    obj.location = Vector(loc)
    obj.rotation_euler = rot
    obj.scale = scale
    obj.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    # Keep its place in the world while it takes the bone as its parent.
    world = obj.matrix_world.copy()
    obj.parent = arm
    obj.parent_type = "BONE"
    obj.parent_bone = bone
    obj.matrix_world = world
    return obj


def sphere(r=1, seg=12):
    return lambda: bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=seg, ring_count=max(6, seg // 2))


def cone(r=1, depth=2, verts=8):
    return lambda: bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=0, depth=depth, vertices=verts)


def cube(size=1):
    return lambda: bpy.ops.mesh.primitive_cube_add(size=size)


AXES = {"x": Vector((1, 0, 0)), "y": Vector((0, 1, 0)), "z": Vector((0, 0, 1))}


def clip(arm, name, frames, pose_at, scaled=()):
    """
    One animation clip. `pose_at(t)` returns, for t from 0 to 1,
    {bone: [(axis, radians), ...]} with axes in the model's own frame
    ("x" forward, "y" to the left, "z" up), so a turn means the same on every
    bone whichever way the bone points; and optionally "_root": (x, y, z),
    an offset for the root. A loop's pose_at should end where it began.

    Turning about "y" by a positive angle tips a downward limb backward and a
    forward-pointing one down: forward swings are negative.

    Bones named in `scaled` also have their size keyed, from "_scale":
    {bone: factor} (1 when left out). Every clip of a model should name the
    same bones, so a swollen part never stays swollen in the next clip.
    """
    from mathutils import Quaternion

    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data_create()
    arm.animation_data.action = act
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
    # Each bone's frame, to turn a model-frame axis into the bone's own.
    local = {b.name: b.matrix_local.to_3x3().inverted() for b in arm.data.bones}
    for f in range(0, frames + 1, 2):
        t = f / frames
        pose = pose_at(t)
        for pb in arm.pose.bones:
            q = Quaternion()
            for axis, angle in pose.get(pb.name, []):
                q = Quaternion((local[pb.name] @ AXES[axis]).normalized(), angle) @ q
            pb.rotation_quaternion = q
            pb.keyframe_insert("rotation_quaternion", frame=f + 1)
            if pb.parent is None:
                pb.location = local[pb.name] @ Vector(pose.get("_root", (0, 0, 0)))
                pb.keyframe_insert("location", frame=f + 1)
            if pb.name in scaled:
                k = pose.get("_scale", {}).get(pb.name, 1.0)
                pb.scale = (k, k, k)
                pb.keyframe_insert("scale", frame=f + 1)
    # Each clip as its own track, so the exporter writes every one by name.
    track = arm.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 1, act)
    strip.name = name
    arm.animation_data.action = None
    return act


def export(path):
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_apply=False,
        export_yup=True,
        export_materials="EXPORT",
        export_image_format="NONE",
        export_skins=True,
        export_morph=False,
        # A mesh's painted colours (lib.paint), once. Chosen by the active set,
        # not by the material: with no images exported the exporter does not
        # look into materials, and would leave the colours out.
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
        export_cameras=False,
        export_lights=False,
    )


def s(t, speed=1.0, phase=0.0):
    """A sine over one loop, for cycles."""
    return math.sin((t * speed + phase) * math.tau)


def export_static(path):
    """
    Export models with no skeleton or clips, carrying each object's custom
    properties as glTF extras (three.js puts them in userData), and no UVs,
    which untextured models do not need.
    """
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_animations=False,
        export_apply=False,
        export_yup=True,
        export_materials="EXPORT",
        export_image_format="NONE",
        export_texcoords=False,
        export_extras=True,
        export_skins=False,
        export_morph=False,
        export_cameras=False,
        export_lights=False,
    )


# Painted colour: a material whose colour is the mesh's own, so one body can
# be darker on the back than the belly, mottled, striped or worn at the edges
# without textures. glTF carries it as vertex colours.


def painted(name, rough=0.8, metal=0.0):
    """A material that takes its colour from the colours painted on the mesh."""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    # White, so the painted colour is the colour (the exporter writes no factor).
    bsdf.inputs["Base Color"].default_value = (1, 1, 1, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    node = nt.nodes.new("ShaderNodeVertexColor")
    node.layer_name = "Col"
    nt.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
    return m


def srgb(h):
    """A hex colour as sRGB from 0 to 1, the space painted colours are given in."""
    return (((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255)


def paint(obj, colour_at):
    """
    Paint a mesh: `colour_at(point, normal, face)` gives each face corner its
    sRGB colour (0 to 1), from the point and the face's normal in the world
    and the face's index. A colour that depends only on the point keeps a
    smooth body smooth; one that depends on the face gives cut stone its facets.
    """
    bpy.context.view_layer.update()
    me = obj.data
    mw = obj.matrix_world
    # Normals turn by the inverse transpose, so a squashed part's faces still point true.
    turn = mw.to_3x3().inverted_safe().transposed()
    clamp = lambda c: (*(min(1.0, max(0.0, x)) for x in c), 1.0)
    if all(p.use_smooth for p in me.polygons):
        # A smooth mesh is painted per point: a colour per face corner would
        # split every vertex in the file, tripling it for nothing.
        col = me.color_attributes.get("Col") or me.color_attributes.new("Col", "BYTE_COLOR", "POINT")
        for v in me.vertices:
            col.data[v.index].color_srgb = clamp(colour_at(mw @ v.co, (turn @ v.normal).normalized(), v.index))
    else:
        col = me.color_attributes.get("Col") or me.color_attributes.new("Col", "BYTE_COLOR", "CORNER")
        for poly in me.polygons:
            n = (turn @ poly.normal).normalized()
            for li in poly.loop_indices:
                p = mw @ me.vertices[me.loops[li].vertex_index].co
                col.data[li].color_srgb = clamp(colour_at(p, n, poly.index))
    me.color_attributes.active_color = col


def chisel(cut=0.22, jitter=0.07, seed=0):
    """
    A cut block of stone, two units across before scaling: a cube with its
    edges chamfered and its corners knocked a little out of true, to be shaded
    flat so every face catches the light on its own.
    """
    def make():
        bpy.ops.mesh.primitive_cube_add(size=2)
        obj = bpy.context.active_object
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=cut, segments=1, affect="EDGES")
        rnd = random.Random(seed)
        for v in bm.verts:
            v.co += Vector((rnd.uniform(-jitter, jitter), rnd.uniform(-jitter, jitter), rnd.uniform(-jitter, jitter)))
        bm.to_mesh(obj.data)
        bm.free()
    return make


def boulder(jitter=0.18, seed=0, subdiv=1):
    """A rough lump of rock, one unit in radius before scaling, to be shaded flat."""
    def make():
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=1)
        obj = bpy.context.active_object
        rnd = random.Random(seed)
        for v in obj.data.vertices:
            v.co *= 1 + rnd.uniform(-jitter, jitter)
    return make


def drop_uvs():
    """
    Nothing the game draws is textured, so texture coordinates are only
    weight in the file: take them off every mesh before export.
    """
    for obj in bpy.data.objects:
        if obj.type == "MESH":
            while obj.data.uv_layers:
                obj.data.uv_layers.remove(obj.data.uv_layers[0])


def tube(points, radii, sides=6):
    """
    A tapering tube through `points` (relative to the part's place), with a
    radius at each: horns, tusks, claws, legs of chitin, shafts. A radius of
    0 at the end makes a point.
    """
    def make():
        pts = [Vector(p) for p in points]
        verts, faces = [], []
        side = None
        for i, p in enumerate(pts):
            along = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            if side is None:
                up = Vector((0, 0, 1)) if abs(along.z) < 0.9 else Vector((1, 0, 0))
                side = along.cross(up).normalized()
            else:
                # Carried along from the last ring, so the tube does not twist.
                side = (side - along * side.dot(along)).normalized()
            other = along.cross(side)
            for k in range(sides):
                a = k / sides * math.tau
                verts.append(p + (side * math.cos(a) + other * math.sin(a)) * radii[i])
        for i in range(len(pts) - 1):
            for k in range(sides):
                a, b = i * sides + k, i * sides + (k + 1) % sides
                faces.append((a, b, b + sides, a + sides))
        faces.append(tuple(reversed(range(sides))))
        faces.append(tuple((len(pts) - 1) * sides + k for k in range(sides)))
        me = bpy.data.meshes.new("tube")
        me.from_pydata([tuple(v) for v in verts], [], faces)
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        obj = link(bpy.data.objects.new("tube", me))
        select_only(obj)
    return make


def quantize(path, keep=()):
    """
    Shrink a static .glb in place with KHR_mesh_quantization (three.js reads it
    as it is): each mesh's positions become 16-bit integers spanning its own
    bounds and its normals 8-bit, with the node's translation and scale
    taking up the difference. Halves the file for no visible change.

    Meshes whose material is named in `keep` stay as they are: the game sets
    those nodes' scale itself (a staff's swelling core), which would undo
    the node's share of the decoding.
    """
    import json
    import struct

    with open(path, "rb") as fh:
        data = fh.read()
    jlen = struct.unpack_from("<I", data, 12)[0]
    gl = json.loads(data[20:20 + jlen])
    bin_start = 20 + jlen + 8
    blob = data[bin_start:bin_start + struct.unpack_from("<I", data, 20 + jlen)[0]]
    acc, views = gl["accessors"], gl["bufferViews"]
    mats = gl.get("materials", [])

    def read(i):
        a = acc[i]
        v = views[a["bufferView"]]
        n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
        fmt = {5126: "f", 5123: "H", 5125: "I", 5122: "h", 5120: "b", 5121: "B"}[a["componentType"]]
        size = struct.calcsize(fmt)
        stride = v.get("byteStride", n * size)
        off = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        return [struct.unpack_from("<" + fmt * n, blob, off + k * stride) for k in range(a["count"])]

    # New contents per accessor: (bytes, componentType, normalized, stride, min, max, target).
    out = {}
    users = {}
    for ni, node in enumerate(gl["nodes"]):
        if "mesh" in node:
            users.setdefault(node["mesh"], []).append(ni)
    for mi, mesh in enumerate(gl["meshes"]):
        nodes = users.get(mi, [])
        if len(nodes) != 1 or gl["nodes"][nodes[0]].get("children") or gl["nodes"][nodes[0]].get("rotation"):
            continue
        if any(mats[p.get("material", 0)].get("name") in keep for p in mesh["primitives"] if "material" in p):
            continue
        pos = [read(p["attributes"]["POSITION"]) for p in mesh["primitives"]]
        pts = [q for ps in pos for q in ps]
        lo = [min(q[k] for q in pts) for k in range(3)]
        hi = [max(q[k] for q in pts) for k in range(3)]
        c = [(lo[k] + hi[k]) / 2 for k in range(3)]
        s = max(max(hi[k] - lo[k] for k in range(3)) / 2, 1e-6)
        for p, ps in zip(mesh["primitives"], pos):
            qs = [tuple(max(-32767, min(32767, round((q[k] - c[k]) / s * 32767))) for k in range(3)) for q in ps]
            raw = b"".join(struct.pack("<hhhh", *q, 0) for q in qs)
            out[p["attributes"]["POSITION"]] = (raw, 5122, True, 8, [min(q[k] for q in qs) for k in range(3)], [max(q[k] for q in qs) for k in range(3)])
            if "NORMAL" in p["attributes"]:
                ns = read(p["attributes"]["NORMAL"])
                raw = b"".join(struct.pack("<bbbb", *(max(-127, min(127, round(x * 127))) for x in q), 0) for q in ns)
                out[p["attributes"]["NORMAL"]] = (raw, 5120, True, 4, None, None)
        node = gl["nodes"][nodes[0]]
        sc = node.get("scale", [1, 1, 1])
        t = node.get("translation", [0, 0, 0])
        node["translation"] = [t[k] + sc[k] * c[k] for k in range(3)]
        node["scale"] = [sc[k] * s for k in range(3)]
    # Write every accessor's data afresh into one buffer, four-byte aligned.
    new_blob = bytearray()
    new_views = []
    for i, a in enumerate(acc):
        if i in out:
            raw, ctype, norm, stride, mn, mx = out[i]
            a["componentType"] = ctype
            a["normalized"] = norm
            if mn is not None:
                a["min"], a["max"] = mn, mx
            else:
                a.pop("min", None)
                a.pop("max", None)
            view = {"buffer": 0, "byteOffset": len(new_blob), "byteLength": len(raw), "byteStride": stride, "target": 34962}
        else:
            v = views[a["bufferView"]]
            n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
            size = {5126: 4, 5123: 2, 5125: 4, 5122: 2, 5120: 1, 5121: 1}[a["componentType"]]
            off = v.get("byteOffset", 0) + a.get("byteOffset", 0)
            stride = v.get("byteStride", n * size)
            raw = b"".join(blob[off + k * stride:off + k * stride + n * size] for k in range(a["count"]))
            view = {"buffer": 0, "byteOffset": len(new_blob), "byteLength": len(raw)}
            if "target" in v:
                view["target"] = v["target"]
        new_blob += raw
        new_blob += b"\0" * (-len(new_blob) % 4)
        a["bufferView"] = len(new_views)
        a.pop("byteOffset", None)
        new_views.append(view)
    gl["bufferViews"] = new_views
    gl["buffers"] = [{"byteLength": len(new_blob)}]
    for key in ("extensionsUsed", "extensionsRequired"):
        gl[key] = sorted(set(gl.get(key, [])) | {"KHR_mesh_quantization"})
    js = json.dumps(gl, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    total = 12 + 8 + len(js) + 8 + len(new_blob)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<4sII", b"glTF", 2, total))
        fh.write(struct.pack("<I4s", len(js), b"JSON") + js)
        fh.write(struct.pack("<I4s", len(new_blob), b"BIN\0") + bytes(new_blob))
