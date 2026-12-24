# skyvaint R6: animate a Roblox R6 character in Blender and bring it back to Roblox.
#
# How to run it: WORK > ANIMATING in skyvaint utility opens Blender with it. By hand: Blender > Scripting > Open > Run.
# Then look at the "skyvaint" tab on the right side of the 3D view (press N if it is hidden).
#
# It reads .rbxm and .rbxmx files by itself. No Roblox sign-in, no Studio plugin, nothing is sent anywhere.
bl_info = {"name": "skyvaint R6 animating", "author": "skyvaint", "version": (0, 1, 0), "blender": (4, 2, 0),
           "location": "3D view > side panel > skyvaint", "category": "Animation",
           "description": "Roblox R6: .rbxm in, animate, .rbxmx out"}

import bpy, os, sys, re
from mathutils import Matrix, Vector, Quaternion, Euler
from bpy.props import StringProperty, EnumProperty, IntProperty, BoolProperty
from bpy_extras.io_utils import ImportHelper

# ------------------------------------------------------------------------------------------------ reading Roblox files
import struct, math, base64
import xml.etree.ElementTree as ET


class Inst:
    __slots__ = ("cls", "props", "kids", "parent", "ref")

    def __init__(self, cls, ref=None):
        self.cls, self.props, self.kids, self.parent, self.ref = cls, {}, [], None, ref

    @property
    def name(self):
        return self.props.get("Name", self.cls)

    def walk(self):
        yield self
        for k in self.kids:
            yield from k.walk()

    def child(self, name):
        return next((k for k in self.kids if k.name == name), None)


def lz4(src, size):
    out, i, n = bytearray(), 0, len(src)
    while i < n:
        t = src[i]; i += 1
        ln = t >> 4
        if ln == 15:
            while True:
                b = src[i]; i += 1; ln += b
                if b != 255: break
        out += src[i:i + ln]; i += ln
        if i >= n: break
        off = src[i] | src[i + 1] << 8; i += 2
        if not 0 < off <= len(out): raise ValueError("This file is damaged.")
        ln = t & 15
        if ln == 15:
            while True:
                b = src[i]; i += 1; ln += b
                if b != 255: break
        ln += 4; at = len(out) - off
        if off >= ln: out += out[at:at + ln]
        else:
            for k in range(ln): out.append(out[at + k])
        if len(out) > size: raise ValueError("This file is damaged.")
    return bytes(out)


def unzstd(src, size):
    try:
        from compression import zstd            # Python 3.14
        return zstd.decompress(src)
    except ImportError: pass
    for mod in ("backports.zstd", "zstandard"):
        try: m = __import__(mod, fromlist=["x"])
        except ImportError: continue
        return m.decompress(src) if mod != "zstandard" else m.ZstdDecompressor().decompress(src, max_output_size=size)
    raise ValueError("This file uses a newer packing. In Studio, save it as .rbxmx instead and pick that one.")


class Rd:
    def __init__(self, b): self.b, self.i = b, 0
    def take(self, n):
        if n < 0 or self.i + n > len(self.b): raise ValueError("This file is damaged.")
        v = self.b[self.i:self.i + n]; self.i += n; return v
    def u8(self): return self.take(1)[0]
    def u32(self): return struct.unpack("<I", self.take(4))[0]
    def text(self): return self.take(self.u32())
    def planes(self, n, w):                    # numbers are stored a byte column at a time
        d = self.take(n * w); return [bytes(d[k * n + j] for k in range(w)) for j in range(n)]
    def ints(self, n):
        out = []
        for c in self.planes(n, 4):
            v = int.from_bytes(c, "big"); out.append((v >> 1) ^ -(v & 1))
        return out
    def refs(self, n):
        s, out = 0, []
        for v in self.ints(n): s += v; out.append(s)
        return out
    def floats(self, n):
        out = []
        for c in self.planes(n, 4):
            v = int.from_bytes(c, "big"); out.append(struct.unpack("<f", struct.pack("<I", (v >> 1) | (v & 1) << 31))[0])
        return out


def _snap(k):
    ax = [(1, 0, 0), (0, 1, 0), (0, 0, 1), (-1, 0, 0), (0, -1, 0), (0, 0, -1)]
    x, y = ax[(k - 1) // 6], ax[(k - 1) % 6]
    z = (x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0])
    return (x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2])


def _cframes(r, n):
    rot = []
    for _ in range(n):
        k = r.u8(); rot.append(struct.unpack("<9f", r.take(36)) if k == 0 else _snap(k))
    x, y, z = r.floats(n), r.floats(n), r.floats(n)
    return [(x[i], y[i], z[i]) + tuple(rot[i]) for i in range(n)]


def _values(kind, r, n):
    if kind == 0x01: return [r.text() for _ in range(n)]
    if kind == 0x02: return [bool(b) for b in r.take(n)]
    if kind == 0x03: return r.ints(n)
    if kind == 0x04: return r.floats(n)
    if kind == 0x05: return list(struct.unpack("<%dd" % n, r.take(8 * n)))
    if kind == 0x0B: return r.ints(n)
    if kind == 0x0C: return list(zip(r.floats(n), r.floats(n), r.floats(n)))
    if kind == 0x0E: return list(zip(r.floats(n), r.floats(n), r.floats(n)))
    if kind == 0x10: return _cframes(r, n)
    if kind == 0x12: return [int.from_bytes(c, "big") for c in r.planes(n, 4)]
    if kind == 0x13: return r.refs(n)
    if kind == 0x1A:
        a, b, c = r.take(n), r.take(n), r.take(n); return [(a[i] / 255, b[i] / 255, c[i] / 255) for i in range(n)]
    if kind == 0x1E:                            # CFrame that may be missing
        r.u8(); v = _cframes(r, n); r.u8(); has = r.take(n); return [v[i] if has[i] else None for i in range(n)]
    return None


def read_binary(data):
    r = Rd(data); r.take(16); r.take(16)
    types, all_, roots = {}, {}, []
    while r.i < len(data):
        tag = r.take(4); packed, size = r.u32(), r.u32(); r.take(4)
        if size > 1 << 29: raise ValueError("This file is too big.")
        raw = r.take(packed or size)
        if packed: raw = unzstd(raw, size) if raw[:4] == b"\x28\xb5\x2f\xfd" else lz4(raw, size)
        c = Rd(raw)
        if tag == b"INST":
            tid, cls, svc, n = c.u32(), c.text().decode("utf8", "replace"), c.u8(), c.u32()
            ids = c.refs(n); types[tid] = ids
            for i in ids: all_[i] = Inst(cls, i)
        elif tag == b"PROP":
            tid = c.u32(); name = c.text().decode("utf8", "replace")
            if c.i >= len(raw): continue
            ids = types.get(tid, []); v = _values(c.u8(), c, len(ids))
            if v is None: continue
            for i, x in zip(ids, v):
                if isinstance(x, bytes):
                    try: x = x.decode("utf8")
                    except UnicodeDecodeError: pass
                all_[i].props[name] = x
        elif tag == b"PRNT":
            c.u8(); n = c.u32(); a, b = c.refs(n), c.refs(n)
            for k, p in zip(a, b):
                if p == -1 or p not in all_: roots.append(all_[k])
                else: all_[k].parent = all_[p]; all_[p].kids.append(all_[k])
        elif tag[:3] == b"END": break
    for o in all_.values():
        for k in ("Part0", "Part1", "PrimaryPart"):
            if isinstance(o.props.get(k), int): o.props[k] = all_.get(o.props[k])
    return roots


def read_xml(data):
    if b"<!DOCTYPE" in data[:4096] or b"<!ENTITY" in data: raise ValueError("This is not a Roblox model.")
    top, by, links = ET.fromstring(data), {}, []

    def num(e, t, d=0.0):
        x = e.find(t); return float(x.text) if x is not None and x.text else d

    def item(e, parent):
        o = Inst(e.get("class", "?"), e.get("referent")); o.parent = parent; by[o.ref] = o
        for p in (e.find("Properties") if e.find("Properties") is not None else ()):
            n, t = p.get("name"), (p.text or "").strip()
            try:
                if p.tag in ("string", "ProtectedString"): v = p.text or ""
                elif p.tag == "Content" or p.tag == "ContentId": v = (p.findtext("url") or "").strip()
                elif p.tag == "bool": v = t == "true"
                elif p.tag in ("int", "int64", "token"): v = int(t)
                elif p.tag in ("float", "double"): v = float(t)
                elif p.tag == "Vector3": v = (num(p, "X"), num(p, "Y"), num(p, "Z"))
                elif p.tag in ("CoordinateFrame",): v = tuple(num(p, k) for k in ("X", "Y", "Z", "R00", "R01", "R02", "R10", "R11", "R12", "R20", "R21", "R22"))
                elif p.tag == "Color3uint8": q = int(t); v = ((q >> 16 & 255) / 255, (q >> 8 & 255) / 255, (q & 255) / 255)
                elif p.tag == "Color3": v = (num(p, "R"), num(p, "G"), num(p, "B"))
                elif p.tag == "Ref": links.append((o, n, t)); continue
                else: continue
            except ValueError: continue
            o.props[n] = v
        for k in e.findall("Item"): o.kids.append(item(k, o))
        return o
    roots = [item(e, None) for e in top.findall("Item")]
    for o, n, t in links: o.props[n] = by.get(t)
    return roots


def read(path):
    with open(path, "rb") as f: data = f.read()
    if data[:8] == b"<roblox!": return read_binary(data)
    if data.lstrip()[:7] == b"<roblox": return read_xml(data)
    raise ValueError("This is not a Roblox model. Pick a .rbxm or .rbxmx file.")


# --------------------------------------------------------------------------------------------------------- the character
# Roblox: Y is up and characters look along -Z. Blender: Z is up, and the front view looks at -Y. 1 stud = 1 unit.
AXES = Matrix(((-1, 0, 0, 0), (0, 0, 1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
BODY = ("Torso", "Head", "Left Arm", "Right Arm", "Left Leg", "Right Leg")


def cf(v):
    return Matrix(((v[3], v[4], v[5], v[0]), (v[6], v[7], v[8], v[1]), (v[9], v[10], v[11], v[2]), (0, 0, 0, 1)))


def flat(m): return [m[r][c] for r in range(4) for c in range(4)]
def unflat(v): return Matrix([list(v[i * 4:i * 4 + 4]) for i in range(4)])


UP = (-1, 0, 0, 0, 0, 1, 0, 1, 0)
RGT, LFT = (0, 0, 1, 0, 1, 0, -1, 0, 0), (0, 0, -1, 0, 1, 0, 1, 0, 0)
SKIN = BLUE = GREEN = (0.64, 0.635, 0.647)      # Medium stone grey, like the R6 rig from Studio's Rig Builder
PLAIN = [  # part, hangs on, C0, C1, size, colour: the joints every R6 character has
    ("Torso", "HumanoidRootPart", (0, 0, 0) + UP, (0, 0, 0) + UP, (2, 2, 1), BLUE),
    ("Head", "Torso", (0, 1, 0) + UP, (0, -.5, 0) + UP, (2, 1, 1), SKIN),
    ("Left Arm", "Torso", (-1, .5, 0) + LFT, (.5, .5, 0) + LFT, (1, 2, 1), SKIN),
    ("Right Arm", "Torso", (1, .5, 0) + RGT, (-.5, .5, 0) + RGT, (1, 2, 1), SKIN),
    ("Left Leg", "Torso", (-1, -1, 0) + LFT, (-.5, 1, 0) + LFT, (1, 2, 1), GREEN),
    ("Right Leg", "Torso", (1, -1, 0) + RGT, (.5, 1, 0) + RGT, (1, 2, 1), GREEN)]


class Joint:
    def __init__(self, part, parent, c0, c1, size, color, shape="box"):
        self.part, self.parent, self.c0, self.c1, self.size, self.color, self.shape = part, parent, c0, c1, size, color, shape
        self.extra, self.bone = [], part


def plain(): return "R6", [Joint(p, a, cf(c0), cf(c1), s, c) for p, a, c0, c1, s, c in PLAIN], 0


def characters(roots):
    out = []
    for r in roots:
        for o in r.walk():
            names = {k.name for k in o.kids}
            if "HumanoidRootPart" in names and set(BODY) <= names: out.append(o)
    return out


def look(o):
    p = o.props
    size, col = p.get("size") or p.get("Size") or (1, 1, 1), p.get("Color3uint8") or p.get("Color3") or (.64, .64, .65)
    shape = {0: "ball", 2: "tube"}.get(p.get("shape", p.get("Shape", 1)), "box") if o.cls == "Part" and not any(k.cls == "SpecialMesh" for k in o.kids) else "mesh"
    return size, col, shape


def from_model(model):
    """The joints of a character in a file, from the root out, and how many looks-only things were left out."""
    parts = [o for o in model.walk() if "CFrame" in o.props and ("size" in o.props or "Size" in o.props)]
    root = model.child("HumanoidRootPart"); motors, welds, left = {}, {}, 0
    for o in model.walk():
        a, b = o.props.get("Part0"), o.props.get("Part1")
        if not isinstance(a, Inst) or not isinstance(b, Inst): continue
        if o.cls == "Motor6D": motors.setdefault(id(a), []).append((o, b))
        elif o.cls in ("Weld", "WeldConstraint", "ManualWeld", "Snap"):
            welds.setdefault(id(a), []).append(b); welds.setdefault(id(b), []).append(a)
    done, joints, used, queue = {id(root)}, [], set(), [(root, None)]

    def hang(host, joint):                       # what is only welded on moves along with its part
        nonlocal left
        for p in welds.get(id(host), []):
            if id(p) in done or id(p) in {id(b) for l in motors.values() for _, b in l}: continue
            done.add(id(p)); up, worn = p.parent, False
            while up is not None and up is not model: worn = worn or up.cls in ("Accessory", "Hat"); up = up.parent
            if worn: left += 1; continue
            if joint is not None and p.props.get("Transparency", 0) < .95:
                s, c, k = look(p); rel = cf(joint.src.props["CFrame"]).inverted() @ cf(p.props["CFrame"]); joint.extra.append((p.name, rel, s, c, k))
            queue.append((p, joint)); hang(p, joint)
    while queue:
        host, j0 = queue.pop(0)
        for m, b in motors.get(id(host), []):
            if id(b) in done or b not in parts: continue
            done.add(id(b)); s, c, k = look(b)
            base = j0.src if j0 else root; c0 = cf(m.props["C0"])
            if host is not base: c0 = cf(base.props["CFrame"]).inverted() @ cf(host.props["CFrame"]) @ c0       # its host is welded on
            j = Joint(b.name, j0.bone if j0 else "HumanoidRootPart", c0, cf(m.props["C1"]), s, c, k); j.src = b
            n, i = b.name, 2
            while n in used: n = "%s %d" % (b.name, i); i += 1
            used.add(n); j.bone = n; joints.append(j); queue.append((b, j)); hang(b, j)
    have = {j.part for j in joints}
    if not set(BODY) <= have: raise ValueError("The joints of this R6 character are missing: " + ", ".join(sorted(set(BODY) - have)) + ".")
    return model.name, joints, left


def block(name, size, shape="box"):
    x, y, z = (v / 2 for v in size); me = bpy.data.meshes.new(name)
    if shape in ("box", "mesh"):
        v = [(a * x, b * y, c * z) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
        f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    else:
        import math
        n = 28; rings = {"tube": [(-1, 1), (1, 1)], "head": [(-1, .80), (-.93, .93), (-.8, 1), (.8, 1), (.93, .93), (1, .80)]}.get(shape)
        if rings is None: rings = [(-math.cos(math.pi * i / 12), max(.001, math.sin(math.pi * i / 12))) for i in range(13)]
        v = []
        for h, r in rings:
            for i in range(n):
                a = math.tau * i / n; p = (math.cos(a) * r, h, math.sin(a) * r)
                v.append((p[1] * x, p[0] * y, p[2] * z) if shape == "tube" else (p[0] * x, p[1] * y, p[2] * z))
        f = [(r * n + i, r * n + (i + 1) % n, (r + 1) * n + (i + 1) % n, (r + 1) * n + i) for r in range(len(rings) - 1) for i in range(n)]
        f += [tuple(range(n)), tuple((len(rings) - 1) * n + i for i in range(n))]
        if shape != "tube": f = [t[::-1] for t in f]
    me.from_pydata(v, [], f); me.validate(); me.update()
    import bmesh
    b = bmesh.new(); b.from_mesh(me); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(me); b.free()
    if shape not in ("box", "mesh"):
        for p in me.polygons: p.use_smooth = len(p.vertices) == 4
    return me


def face():
    """Two eyes and a smile, so the front is easy to see."""
    import math
    v, f = [], []
    def add(pts): s = len(v); v.extend(pts); f.append(tuple(range(s, s + len(pts))))
    def at(x, y): return (x, y, -math.sqrt(max(0, .625 ** 2 - x * x)) - .006)
    for s in (-1, 1): add([at(s * .17 + math.cos(a * math.tau / 14) * .045, .13 + math.sin(a * math.tau / 14) * .1) for a in range(14)])
    arc = [(-.27 + .54 * i / 12) for i in range(13)]; low = [-.13 - .13 * (1 - (x / .27) ** 2) for x in arc]
    for i in range(12): add([at(arc[i], low[i]), at(arc[i + 1], low[i + 1]), at(arc[i + 1], low[i + 1] + .045), at(arc[i], low[i] + .045)])
    me = bpy.data.meshes.new("Face"); me.from_pydata(v, [], f); me.update(); return me


def paint(ob, col):
    ob.color = (*col, 1); key = "sv %02x%02x%02x" % tuple(int(max(0, min(1, c)) * 255) for c in col); m = bpy.data.materials.get(key)
    if m is None:
        m = bpy.data.materials.new(key); m.diffuse_color = (*col, 1)
        if m.node_tree is None: m.use_nodes = True
        n = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if n: n.inputs["Base Color"].default_value = (*[c ** 2.2 for c in col], 1); n.inputs["Roughness"].default_value = .7
    ob.data.materials.append(m)


def build(scene, name, joints):
    """The bones, the parts that follow them, and an outline round each part to grab it by."""
    main = bpy.data.collections.new(name); scene.collection.children.link(main)
    rest, spot = {"HumanoidRootPart": Matrix.Identity(4)}, {}
    for j in joints:
        spot[j.bone] = rest[j.parent] @ j.c0; rest[j.bone] = spot[j.bone] @ j.c1.inverted()
    low = min((rest[j.bone] @ Vector((a * j.size[0] / 2, b * j.size[1] / 2, c * j.size[2] / 2))).y for j in joints if j.part in BODY for a in (-1, 1) for b in (-1, 1) for c in (-1, 1))
    lift = Matrix.Translation((0, -low, 0))
    data = bpy.data.armatures.new(name); arm = bpy.data.objects.new(name, data); main.objects.link(arm)
    vl = scene.view_layers[0]; vl.objects.active = arm; arm.select_set(True, view_layer=vl)
    with bpy.context.temp_override(scene=scene, view_layer=vl, object=arm, active_object=arm):
        bpy.ops.object.mode_set(mode="EDIT")
        for j in joints:
            eb = data.edit_bones.new(j.bone); at = (AXES @ lift @ spot[j.bone]).translation; down = j.part.endswith(("Arm", "Leg"))
            x, y = (Vector((-1, 0, 0)), Vector((0, 0, -1))) if down else (Vector((1, 0, 0)), Vector((0, 0, 1)))
            m = Matrix((x, y, x.cross(y))).transposed().to_4x4(); m.translation = at
            eb.head = at; eb.tail = at + y * (1.5 if down else 1); eb.matrix = m
            if j.parent in data.edit_bones: eb.parent = data.edit_bones[j.parent]
            eb.use_connect = False
        bpy.ops.object.mode_set(mode="POSE")
    data.display_type = "STICK"; arm["sv_r6"] = 1
    for j in joints:
        b, pb = data.bones[j.bone], arm.pose.bones[j.bone]; world = AXES @ lift @ rest[j.bone]
        b["sv_part"] = j.part; b["sv_joint"] = flat(AXES @ lift @ spot[j.bone]); pb.rotation_mode = "QUATERNION"
        todo = [(j.part, Matrix.Identity(4), j.size, j.color, j.shape)] + j.extra
        if j.part == "Head": todo[0] = ("Head", Matrix.Identity(4), (1.25, 1.25, 1.25), j.color, "head"); todo.append(("Face", Matrix.Identity(4), None, (.05, .05, .06), "face"))
        for n, rel, size, color, shape in todo:
            ob = bpy.data.objects.new(n, face() if shape == "face" else block(n, size, shape)); main.objects.link(ob); paint(ob, color)
            ob.parent = arm; ob.parent_type = "BONE"; ob.parent_bone = j.bone; ob.hide_select = True
            if shape == "mesh" and n not in BODY: ob.display_type = "WIRE"      # the real shape is on Roblox's servers: show where it is
            ob.matrix_parent_inverse = (b.matrix_local @ Matrix.Translation((0, b.length, 0))).inverted(); ob.matrix_basis = world @ rel
    me = bpy.data.meshes.new("Front"); me.from_pydata([(-.12, -1.6, 0), (.12, -1.6, 0), (.12, -2.3, 0), (.35, -2.3, 0), (0, -2.8, 0), (-.35, -2.3, 0), (-.12, -2.3, 0)], [], [tuple(range(7))])
    ob = bpy.data.objects.new("Front", me); main.objects.link(ob); paint(ob, (.35, .75, 1)); ob.hide_select = True
    dress(arm); return arm


STYLE = 2


def letter(size, right):
    """R or L on the front and on the outer side of a limb, so left, right and front are never a guess."""
    x, y, z = (v / 2 for v in size); v, f = [], []
    bars = [((-.13, -.2), (-.05, -.2), (-.05, .2), (-.13, .2))]
    if right: bars += [((-.05, .13), (.12, .13), (.12, .2), (-.05, .2)), ((-.05, -.03), (.12, -.03), (.12, .04), (-.05, .04)), ((.05, .04), (.13, .04), (.13, .13), (.05, .13)), ((0, -.03), (.08, -.03), (.15, -.2), (.06, -.2))]
    else: bars += [((-.05, -.2), (.14, -.2), (.14, -.12), (-.05, -.12))]
    side = 1 if right else -1
    for put in (lambda a, b: (-a, b - y * .55, -z - .012), lambda a, b: (side * (x + .012), b - y * .55, -side * a)):
        for q in bars: n = len(v); v += [put(*c) for c in q]; f.append(tuple(range(n, n + 4)))
    me = bpy.data.meshes.new("Letter"); me.from_pydata(v, [], f); me.update(); return me


def dress(arm):
    """How it looks: dark edges on every part, bright blue ones on what is picked. The whole part can be clicked."""
    store = bpy.data.collections.get("sv shapes") or bpy.data.collections.new("sv shapes"); store.use_fake_user = True
    arm.show_in_front = False
    for pb in arm.pose.bones:
        b = pb.bone; part = next((o for o in arm.children if o.parent_bone == pb.name and o.type == "MESH" and o.name.split(".")[0] == b.get("sv_part")), None)
        if part is None: continue
        for o in [o for o in arm.children if o.parent_bone == pb.name and o.get("sv_mark")]: bpy.data.objects.remove(o)
        inv, me = b.matrix_local.inverted() @ part.matrix_basis, part.data; vs = [v.co.copy() for v in me.vertices]; n = len(vs)
        big = [max(abs(v[i]) for v in vs) or 1 for i in range(3)]; caps = [p for p in me.polygons if len(p.vertices) > 4] or list(me.polygons)
        scale = lambda v, d: Vector([v[i] * (big[i] + d) / big[i] for i in range(3)])
        edges = sorted({tuple(sorted(k)) for p in caps for k in p.edge_keys})
        w = bpy.data.meshes.new(pb.name + " edges")          # filled just inside the part (that is what a click hits), lines just outside
        w.from_pydata([inv @ scale(v, -.03) for v in vs] + [inv @ scale(v, .014) for v in vs], [(a + n, c + n) for a, c in edges], [tuple(p.vertices) for p in me.polygons])
        o = bpy.data.objects.new(pb.name + " edges", w); store.objects.link(o); pb.custom_shape = o; pb.use_custom_shape_bone_size = False
        if hasattr(pb, "custom_shape_wire_width"): pb.custom_shape_wire_width = 3
        c = pb.color; c.palette = "CUSTOM"; c.custom.normal, c.custom.select, c.custom.active = (.03, .03, .04), (.1, .62, 1), (.1, .75, 1)
        if b["sv_part"].endswith(("Arm", "Leg")) and len(me.vertices) == 8:
            m = bpy.data.objects.new(pb.name + " letter", letter([v * 2 for v in big], b["sv_part"].startswith("Right"))); part.users_collection[0].objects.link(m)
            paint(m, (.06, .06, .07) if sum(part.color[:3]) > .9 else (.9, .9, .92)); m.parent, m.parent_type, m.parent_bone, m.hide_select = arm, "BONE", pb.name, True; m["sv_mark"] = 1
            m.matrix_parent_inverse = part.matrix_parent_inverse.copy(); m.matrix_basis = part.matrix_basis.copy()
    arm["sv_style"] = STYLE


# ----------------------------------------------------------------------------------- Blender's pose <-> Roblox's numbers
def rig(context=None):
    s = (context or bpy.context).scene; o = (context or bpy.context).view_layer.objects.active
    if o and o.get("sv_r6"): return o
    return next((o for o in s.objects if o.get("sv_r6")), None)


def order(arm):                                   # parents first
    return sorted(arm.pose.bones, key=lambda p: len(p.parent_recursive))


def rel_of(pb):
    b = pb.bone
    here = pb.parent.matrix @ pb.parent.bone.matrix_local.inverted() @ b.matrix_local if pb.parent else b.matrix_local
    return here.inverted() @ pb.matrix


def turn(pb): return unflat(pb.bone["sv_joint"]).inverted() @ pb.bone.matrix_local
def read_pose(arm): return {pb.name: turn(pb) @ rel_of(pb) @ turn(pb).inverted() for pb in arm.pose.bones}


def write_pose(arm, pose, rels=False):
    """Sets joints from Roblox's Transform values (or, with rels, from values in each bone's own axes)."""
    at = {}
    for pb in order(arm):
        b, p = pb.bone, pb.parent; here = at[p.name] @ p.bone.matrix_local.inverted() @ b.matrix_local if p else b.matrix_local
        if pb.name in pose: rel = pose[pb.name] if rels else turn(pb).inverted() @ pose[pb.name] @ turn(pb)
        else: rel = rel_of(pb)
        at[pb.name] = here @ rel
        if pb.name in pose:
            kw = dict(parent_matrix=at[p.name], parent_matrix_local=p.bone.matrix_local) if p else {}
            loc, q, _ = b.convert_local_to_pose(at[pb.name], b.matrix_local, invert=True, **kw).decompose()
            if q.dot(pb.rotation_quaternion) < 0: q.negate()
            pb.location, pb.rotation_quaternion, pb.scale = loc, q, (1, 1, 1)


def curves(arm):
    ad = arm.animation_data
    if not ad or not ad.action: return []
    if hasattr(ad.action, "fcurves"): return list(ad.action.fcurves)
    from bpy_extras import anim_utils
    bag = anim_utils.action_get_channelbag_for_slot(ad.action, ad.action_slot) if ad.action_slot else None
    return list(bag.fcurves) if bag else []


def key(arm, frame, only=None):
    known = {(c.data_path, c.array_index): c for c in curves(arm)}
    for pb in arm.pose.bones:
        if only is not None and pb.name not in only: continue
        cs = [known.get((pb.path_from_id("rotation_quaternion"), i)) for i in range(4)]
        if all(cs):                               # the short way round, so a limb never spins backwards
            q = Quaternion([c.evaluate(frame - .01) for c in cs])
            if q.dot(pb.rotation_quaternion) < 0: pb.rotation_quaternion.negate()
        pb.keyframe_insert("location", frame=frame, group=pb.name); pb.keyframe_insert("rotation_quaternion", frame=frame, group=pb.name)


@bpy.app.handlers.persistent
def whole(scene, _=None):
    """Blender leaves out numbers that did not change, and then an earlier pose drifts when a later one is made. Fill them in."""
    arm = next((o for o in scene.objects if o.get("sv_r6")), None)
    if arm is None: return
    by = {}
    for c in curves(arm): by.setdefault(c.data_path.rsplit(".", 1)[0], []).append(c)
    for cs in by.values():
        if len({len(c.keyframe_points) for c in cs}) < 2: continue
        times = {round(k.co.x, 3): k.interpolation for c in cs for k in c.keyframe_points}
        for c in cs:
            have = {round(k.co.x, 3) for k in c.keyframe_points}
            for t, v in [(t, c.evaluate(t)) for t in times if t not in have]: c.keyframe_points.insert(t, v, options={"FAST"}).interpolation = times[t]
            c.update()


def moments(arm): return sorted({round(k.co.x, 3) for c in curves(arm) for k in c.keyframe_points})


def refresh(context):
    context.view_layer.update()
    for w in context.window_manager.windows:
        for a in w.screen.areas: a.tag_redraw()


def loops(arm, on, first, last):
    """A loop: the last pose is the first one again, and the curves know they go round."""
    cs = curves(arm); was = arm.get("sv_loop_end")
    for c in cs:
        for m in [m for m in c.modifiers if m.type == "CYCLES"]: c.modifiers.remove(m)
        if was is not None and was != last:       # the length changed: the closing pose moves along
            for k in [k for k in c.keyframe_points if abs(k.co.x - was) < .01 and abs(k.co.x - first) > .01]: c.keyframe_points.remove(k)
        if on and len(c.keyframe_points):
            v = next((k.co.y for k in c.keyframe_points if abs(k.co.x - first) < .01), c.evaluate(first))
            c.keyframe_points.insert(first, v, options={"FAST"}); c.keyframe_points.insert(last, v, options={"FAST"}); c.modifiers.new("CYCLES")
        c.update()
    if on: arm["sv_loop_end"] = last
    elif "sv_loop_end" in arm: del arm["sv_loop_end"]


# ------------------------------------------------------------------------------------------------------------- examples
# Degrees in each part's own axes: x swings forward, y twists, z tilts to the side. The last three move it, in studs.
def pose_of(d):
    out = {}
    for k, v in d.items():
        v = tuple(v) + (0,) * (6 - len(v)); out[k] = Matrix.Translation(v[3:]) @ Euler([a * .017453293 for a in v[:3]]).to_matrix().to_4x4()
    return out


def _step(s):
    return {"Torso": (5, -6 * s, 0, 0, -.22, 0), "Head": (-4, 5 * s), "Right Leg": (34 * s,), "Left Leg": (-34 * s,), "Right Arm": (-30 * s, 0, -4), "Left Arm": (30 * s, 0, 4)}


def _pass(s):
    return {"Torso": (4, 0, 2 * s, 0, .03, 0), "Head": (-3,), "Right Leg": (12 * s, 0, 0, 0, -.28 if s < 0 else 0, 0), "Left Leg": (-12 * s, 0, 0, 0, -.28 if s > 0 else 0, 0), "Right Arm": (-6, 0, -4), "Left Arm": (-6, 0, 4)}


EXAMPLES = {
    "idle": (60, True, {0: {"Torso": (0,), "Head": (0,), "Right Arm": (2, 0, -5), "Left Arm": (2, 0, 5), "Right Leg": (0, 0, -3), "Left Leg": (0, 0, 3)},
                        30: {"Torso": (2, 0, 0, 0, -.07, 0), "Head": (3,), "Right Arm": (6, 0, -8), "Left Arm": (6, 0, 8), "Right Leg": (-2, 0, -4, 0, -.07, 0), "Left Leg": (-2, 0, 4, 0, -.07, 0)}}),
    "walk": (24, True, {0: _step(1), 6: _pass(-1), 12: _step(-1), 18: _pass(1)}),
    "punch": (20, False, {0: {"Torso": (0,), "Head": (0,), "Right Arm": (0,), "Left Arm": (0,), "Right Leg": (0,), "Left Leg": (0,)},
                          6: {"Torso": (4, -36, 0, 0, -.14, 0), "Head": (-2, 34), "Right Arm": (-42, -20, -10), "Left Arm": (74, -30, 0), "Right Leg": (-24, -30, -4), "Left Leg": (24, -34, 2)},
                          9: {"Torso": (10, 22, 0, 0, -.24, 0), "Head": (-8, -20), "Right Arm": (92, 22, 0, 0, .3, .2), "Left Arm": (-40, 14, 10), "Right Leg": (-42, 20, -6), "Left Leg": (34, 22, 4)},
                          13: {"Torso": (9, 18, 0, 0, -.2, 0), "Head": (-7, -17), "Right Arm": (82, 18, 0, 0, .12, .1), "Left Arm": (-34, 12, 10), "Right Leg": (-37, 16, -6), "Left Leg": (30, 18, 4)},
                          20: {"Torso": (0,), "Head": (0,), "Right Arm": (0,), "Left Arm": (0,), "Right Leg": (0,), "Left Leg": (0,)}}),
}


def fresh(arm):
    ad = arm.animation_data
    if ad and ad.action: ad.action = None
    for pb in arm.pose.bones: pb.matrix_basis = Matrix.Identity(4)


def example(context, arm, which):
    length, loop, poses = EXAMPLES[which]; s = context.scene; fresh(arm); s.render.fps = 30; s.sv_r6.loop = False; s.frame_start, s.frame_end = 0, length
    for f, d in poses.items(): write_pose(arm, pose_of(d), rels=True); key(arm, f)
    s.sv_r6.loop = loop; s.sv_r6.kind = {"idle": "Idle", "walk": "Movement"}.get(which, "Action"); s.frame_set(0)


# ------------------------------------------------------------------------------------------------- animations in and out
PRIORITY = {"Idle": 0, "Movement": 1, "Action": 2, "Action2": 3, "Action3": 4, "Action4": 5, "Core": 1000}
KINDS = [("Idle", "Standing still", "Plays under everything else. Priority: Idle"), ("Movement", "Walking or running", "Wins from standing still. Priority: Movement"),
         ("Action", "An action (punch, dance, reload)", "Wins from walking. Priority: Action"), ("Action2", "A strong action", "Wins from other actions. Priority: Action2")]


def sequences(roots): return [o for r in roots for o in r.walk() if o.cls == "KeyframeSequence"]


def load_sequence(context, arm, seq):
    s = context.scene; keys = sorted((k for k in seq.kids if k.cls == "Keyframe"), key=lambda k: k.props.get("Time", 0))
    if not keys: raise ValueError("That animation is empty.")
    t0 = keys[0].props.get("Time", 0); times = [k.props.get("Time", 0) - t0 for k in keys]
    has = {pb.bone.get("sv_part", pb.name) for pb in arm.pose.bones}
    if not any(p.cls == "Pose" and p.name in has for k in keys for p in k.walk()): raise ValueError("\u201c%s\u201d was made for another kind of character (R15, or a tool), not R6." % seq.name)
    s.sv_r6.loop = False; fresh(arm); s.render.fps = 30 if all(abs(t * 30 - round(t * 30)) < .02 for t in times) else 60; s.render.fps_base = 1
    byname = {}
    for pb in arm.pose.bones: byname.setdefault(pb.bone.get("sv_part", pb.name), pb.name)
    ease, lost = {}, set()
    for k, t in zip(keys, times):
        f, pose = t * s.render.fps, {}; f = round(f) if abs(f - round(f)) < .05 else f
        for p in k.walk():
            if p.cls != "Pose" or p.name == "HumanoidRootPart" or p.props.get("Weight", 1) <= 0 or "CFrame" not in p.props: continue
            b = byname.get(p.name)
            if b is None: lost.add(p.name); continue
            pose[b] = cf(p.props["CFrame"]); ease[(b, round(f, 3))] = p.props.get("EasingStyle", 0)
        write_pose(arm, pose); key(arm, f, pose)
    for c in curves(arm):
        b = c.data_path.split('"')[1]
        for k in c.keyframe_points: k.interpolation = {0: "LINEAR", 1: "CONSTANT"}.get(ease.get((b, round(k.co.x, 3)), 0), "BEZIER")
        c.update()
    s.frame_start, s.frame_end = 0, max(1, round(times[-1] * s.render.fps)); pr = seq.props.get("Priority", 2)
    s.sv_r6.kind = next((k for k, v in PRIORITY.items() if v == pr and k in {x[0] for x in KINDS}), "Action")
    s.sv_r6["loop"] = bool(seq.props.get("Loop", False)); s.sv_r6.name = clean(seq.name); s.frame_set(0)
    return lost


def clean(n): return re.sub(r'[<>:"/\\|?*\x00-\x1f]+', " ", n or "").strip(" .")[:60] or "Animation"


def close(a, b): return (a.translation - b.translation).length < .001 and 1 - abs(a.to_quaternion().dot(b.to_quaternion())) < 4e-7


def record(context, arm):
    """Every frame as Roblox's numbers, minus the frames that a straight line between their neighbours gives anyway."""
    s = context.scene; was = s.frame_current; frames = list(range(s.frame_start, s.frame_end + 1)); got = []
    for f in frames: s.frame_set(f); got.append(read_pose(arm))
    s.frame_set(was); keep, i = [0], 0
    while i < len(got) - 1:
        j = i + 1
        while j + 1 < len(got) and j + 1 - i <= 30:
            def fits(k):
                t = (k - i) / (j + 1 - i)
                return all(close(got[k][n], Matrix.Translation(got[i][n].translation.lerp(got[j + 1][n].translation, t)) @ got[i][n].to_quaternion().slerp(got[j + 1][n].to_quaternion(), t).to_matrix().to_4x4()) for n in got[k])
            if not all(fits(k) for k in range(i + 1, j + 1)): break
            j += 1
        keep.append(j); i = j
    fps = s.render.fps / s.render.fps_base
    return [(k / fps, got[k]) for k in keep]


def to_xml(arm, name, loop, kind, keys):
    e = lambda t: str(t).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")
    n, out, tag = [0], [], ("X", "Y", "Z", "R00", "R01", "R02", "R10", "R11", "R12", "R20", "R21", "R22")
    def ref(): n[0] += 1; return 'referent="RBX%d"' % n[0]
    def num(v): t = "%.7f" % v; t = t.rstrip("0").rstrip("."); return "0" if t in ("-0", "") else t
    def pose(part, m, weight, kids):
        q = m.to_quaternion().normalized().to_matrix(); v = list(m.translation) + [q[r][c] for r in range(3) for c in range(3)]
        out.append('<Item class="Pose" %s><Properties><string name="Name">%s</string><CoordinateFrame name="CFrame">%s</CoordinateFrame><token name="EasingDirection">0</token><token name="EasingStyle">0</token><float name="Weight">%d</float></Properties>'
                   % (ref(), e(part), "".join("<%s>%s</%s>" % (a, num(b), a) for a, b in zip(tag, v)), weight)); kids(); out.append("</Item>")
    out.append('<roblox version="4"><Item class="KeyframeSequence" %s><Properties><string name="Name">%s</string><bool name="Loop">%s</bool><token name="Priority">%d</token><float name="AuthoredHipHeight">2</float></Properties>'
               % (ref(), e(name), "true" if loop else "false", PRIORITY[kind]))
    def under(p, at):
        for pb in arm.pose.bones:
            if pb.parent == p: pose(pb.bone.get("sv_part", pb.name), at[pb.name], 1, lambda pb=pb: under(pb, at))
    for i, (t, at) in enumerate(keys):
        # Roblox wants the last keyframe called "End" when an animation replaces a standard one, like walking.
        out.append('<Item class="Keyframe" %s><Properties><string name="Name">%s</string><float name="Time">%s</float></Properties>' % (ref(), "End" if i == len(keys) - 1 else "Keyframe", num(t)))
        pose("HumanoidRootPart", Matrix.Identity(4), 0, lambda at=at: under(None, at)); out.append("</Item>")
    out.append("</Item></roblox>\n"); return "\n".join(out)


def to_obj(arm, path):
    """The character as it stands now, as an .obj with its colours, the right way round for Roblox."""
    dg = bpy.context.evaluated_depsgraph_get(); back, n, out, mtl = AXES.inverted(), 1, [], {}
    for o in sorted((o for o in arm.children if o.type == "MESH" and not o.get("sv_mark")), key=lambda o: o.name):
        m = back @ o.evaluated_get(dg).matrix_world; k = "c" + "".join("%02x" % int(c * 255) for c in o.color[:3]); mtl[k] = o.color[:3]
        out.append("o %s\nusemtl %s" % (o.name.replace(" ", "_"), k)); out += ["v %.5f %.5f %.5f" % tuple(m @ v.co) for v in o.data.vertices]
        out += ["f " + " ".join(str(n + i) for i in p.vertices) for p in o.data.polygons]; n += len(o.data.vertices)
    base = os.path.splitext(path)[0]
    with open(base + ".mtl", "w") as f: f.write("".join("newmtl %s\nKd %.4f %.4f %.4f\n" % (k, *c) for k, c in mtl.items()))
    with open(path, "w") as f: f.write("mtllib %s.mtl\n" % os.path.basename(base) + "\n".join(out) + "\n")


# --------------------------------------------------------------------------------------------------- setting Blender up
def home():
    d = START.get("folder") or os.path.join(os.path.expanduser("~"), "Documents", "skyvaint animations"); os.makedirs(d, exist_ok=True); return d


def views(context):
    for w in context.window_manager.windows:
        for a in w.screen.areas:
            if a.type == "VIEW_3D": yield w, a


def simple():
    """Only what is needed: the character and the timeline. Other tabs and side areas go, in this file only.
    One thing per call, with a pause in between: Blender crashes when it all happens at once. None when done."""
    w = bpy.context.window_manager.windows[0]; ws, areas = w.workspace, w.screen.areas
    if len(bpy.data.workspaces) > 1:
        with bpy.context.temp_override(window=w, workspace=ws): bpy.ops.workspace.delete_all_others()
        ws.name = "skyvaint"; return .1
    size = lambda a: a.width * a.height
    for kind in ("VIEW_3D", "DOPESHEET_EDITOR"):
        same = sorted((a for a in areas if a.type == kind), key=size)
        if len(same) > 1: gone = same[0]; break
    else: gone = next((a for a in areas if a.type not in ("VIEW_3D", "DOPESHEET_EDITOR")), None)
    if gone is None or not any(a.type == "VIEW_3D" for a in areas): return None
    n = len(areas)
    with bpy.context.temp_override(window=w, screen=w.screen, area=gone):
        try: bpy.ops.screen.area_close()
        except RuntimeError: return None
    return .1 if len(w.screen.areas) < n else None


def pick(arm, name):
    for pb in arm.pose.bones:
        on = pb.name == name or name == "*"
        if hasattr(pb, "select"): pb.select = on
        else: pb.bone.select = on
    arm.data.bones.active = arm.data.bones.get(name) or arm.data.bones["Torso"]


def ready(context):
    """Something is always picked, so the rings are there to drag."""
    arm = rig(context)
    if arm is None: return
    if arm.get("sv_style", 1) < STYLE: dress(arm)
    context.view_layer.objects.active = arm
    if context.mode != "POSE": bpy.ops.object.mode_set(mode="POSE")
    if not any(getattr(pb, "select", False) if hasattr(pb, "select") else pb.bone.select for pb in arm.pose.bones): pick(arm, "Right Arm")


def arrange(context):
    """A calm view: the character in the middle, the coloured rings on, the panel open."""
    ready(context); s = context.scene; ts = s.tool_settings; ts.use_keyframe_insert_auto = True; s.sync_mode = "FRAME_DROP"
    try: s.transform_orientation_slots[0].type = "LOCAL"
    except TypeError: pass
    for w, a in views(context):
        sp = a.spaces.active; sp.shading.type = "SOLID"; sp.shading.color_type = "OBJECT"; sp.shading.light = "STUDIO"; sp.shading.show_shadows = False; sp.shading.background_type = "VIEWPORT"; sp.shading.background_color = (.03, .032, .04)
        o = sp.overlay; o.show_relationship_lines = False; o.show_object_origins = False; o.show_cursor = False; sp.show_region_ui = True; sp.show_gizmo = True; o.show_overlays = True; o.show_bones = True
        r = sp.region_3d; r.view_perspective = "PERSP"; r.view_location = (0, 0, 2.4); r.view_distance = 11; r.view_rotation = Euler((1.36, 0, .52)).to_quaternion()
        reg = next((x for x in a.regions if x.type == "WINDOW"), None)
        try:
            with context.temp_override(window=w, area=a, region=reg): bpy.ops.wm.tool_set_by_id(name="builtin.rotate")
        except RuntimeError: pass
    refresh(context); bpy.app.timers.register(front, first_interval=.35)


def front():                                      # once the side panel has been drawn, bring our tab to the front
    for _, a in views(bpy.context):
        for x in a.regions:
            if x.type == "UI":
                try: x.active_panel_category = "skyvaint"
                except (AttributeError, TypeError): pass
        a.tag_redraw()


def begin(context, source="", name="", kind="", start="", tidy=False):
    left, found = 0, []
    if source:
        roots = read(source); all_, found = characters(roots), sequences(roots)
        if not all_:
            if not found: raise ValueError("There is no R6 character in that file. In Studio, right-click the character, Save to File, and pick that one.")
            label, joints, left = plain()
        else: label, joints, left = from_model(all_[0])
    else: label, joints, left = plain()
    old = context.scene; s = bpy.data.scenes.new(clean(name or label)); s.render.fps = 30; s.frame_start, s.frame_end = 0, 30
    arm = build(s, label, joints); context.window.scene = s if context.window else s
    if tidy and old.name in bpy.data.scenes and not old.get("sv_keep"):
        for o in list(old.objects): bpy.data.objects.remove(o)
        bpy.data.scenes.remove(old)
    p = s.sv_r6; p.name = clean(name or label); p.source = source; s.frame_set(0)
    for pb in arm.pose.bones: pb.lock_scale = (True, True, True)
    context.view_layer.update(); key(arm, 0)      # standing straight at the start, so a first pose later on is a movement
    pick(arm, "Right Arm")
    if start in EXAMPLES: example(context, arm, start)
    elif found and (start == "file" or not all_):
        load_sequence(context, arm, found[0])
        if name: p.name = clean(name)
    if kind: p.kind = kind
    p.note = ("%s not shown, but in Roblox it all moves with the body." % ("1 accessory is" if left == 1 else "%d accessories are" % left)) if left else ""
    if len(found) > 1 or (found and start != "file" and all_): p.note = (p.note + " " if p.note else "") + "The file also has %d animation%s: More, Open an animation." % (len(found), "" if len(found) == 1 else "s")
    if len(moments(arm)) == 1: s.frame_set(10)        # already a bit later: the first ring you drag is a movement
    return arm


def keep(context):
    s = context.scene
    if not bpy.data.filepath:
        d, n = home(), s.sv_r6.name; path, i = os.path.join(d, n + ".blend"), 2
        while os.path.exists(path): path = os.path.join(d, "%s %d.blend" % (n, i)); i += 1
        bpy.ops.wm.save_as_mainfile(filepath=path)
    else: bpy.ops.wm.save_mainfile()


# ------------------------------------------------------------------------------------------------------------- buttons
def loop_changed(self, context):
    a = rig(context)
    if a: loops(a, self.loop, context.scene.frame_start, context.scene.frame_end)


def length_set(self, v):
    s = self.id_data; s.frame_end = s.frame_start + max(1, v); a = next((o for o in s.objects if o.get("sv_r6")), None)
    if a and self.loop: loops(a, True, s.frame_start, s.frame_end)


class SvR6(bpy.types.PropertyGroup):
    length: IntProperty(name="Length", min=1, max=3000, get=lambda self: self.id_data.frame_end - self.id_data.frame_start, set=length_set, description="30 is one second")
    name: StringProperty(name="Name", default="Animation", description="The name it gets in Roblox")
    kind: EnumProperty(name="Kind", items=KINDS, default="Action", description="Decides which animation wins when two play at once")
    loop: BoolProperty(name="Loop", default=False, update=loop_changed, description="The last pose becomes the first one again, so it can repeat without a jump")
    source: StringProperty(); note: StringProperty(); saved: StringProperty(); more: BoolProperty(name="More", default=False)


class Op(bpy.types.Operator):
    bl_options = {"REGISTER", "UNDO"}
    @classmethod
    def poll(cls, context): return rig(context) is not None
    def execute(self, context):
        try: r = self.go(context, rig(context))
        except (ValueError, OSError, RuntimeError, KeyError, IndexError) as e: self.report({"ERROR"}, str(e) or "That did not work."); return {"CANCELLED"}
        refresh(context); return r or {"FINISHED"}


class SV_OT_new(Op):
    bl_idname, bl_label, bl_description = "sv_r6.new", "Plain R6", "Start with the plain blocky character. No file needed"
    @classmethod
    def poll(cls, context): return True
    def go(self, context, arm): begin(context); arrange(context)


class SV_OT_open(Op, ImportHelper):
    bl_idname, bl_label, bl_description = "sv_r6.open", "My character (.rbxm)", "In Studio: right-click your character, Save to File. Then pick that file here"
    filter_glob: StringProperty(default="*.rbxm;*.rbxmx", options={"HIDDEN"})
    @classmethod
    def poll(cls, context): return True
    def go(self, context, arm): begin(context, self.filepath); arrange(context)


class SV_OT_pick(Op):
    bl_idname, bl_label, bl_description = "sv_r6.pick", "Pick", "Pick this body part"
    bone: StringProperty()
    def go(self, context, arm):
        if context.mode != "POSE": context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode="POSE")
        pick(arm, self.bone)


class SV_OT_pose(Op):
    bl_idname, bl_label = "sv_r6.pose", "Pose"
    what: StringProperty()
    TIPS = {"key": "Saves how the character stands now, at this moment in time", "copy": "Remember this pose", "paste": "Put the remembered pose here",
            "mirror": "Swap left and right", "clear": "Put the picked parts back to standing straight", "delete": "Remove the pose at this moment", "ahead": "Go a little later in time, ready for the next pose", "prev": "Go to the pose before", "next": "Go to the next pose",
            "fix": "Use when a limb spins the long way round between two poses"}
    @classmethod
    def description(cls, context, p): return cls.TIPS.get(p.what, "")
    def go(self, context, arm):
        s = context.scene; f, w = s.frame_current, self.what
        if w == "copy": CLIP.clear(); CLIP.update(read_pose(arm)); self.report({"INFO"}, "Pose copied. Move in time, then paste."); return
        if w == "ahead":
            if context.screen and context.screen.is_animation_playing: bpy.ops.screen.animation_cancel(restore_frame=False); f = s.frame_current
            f = round(max([f] + [m for m in moments(arm) if m <= s.frame_end])) + 10 if f not in moments(arm) or f != 0 else 10
            if f > s.frame_end: s.sv_r6.length = f - s.frame_start
            s.frame_set(f); return
        if w == "delete":
            for c in curves(arm):
                for k in [k for k in c.keyframe_points if abs(k.co.x - f) < .5]: c.keyframe_points.remove(k)
                c.update()
            s.frame_set(f); return
        if w in ("prev", "next"):
            t = [m for m in moments(arm) if (m < f - .01 if w == "prev" else m > f + .01)]
            if t: s.frame_set(round(t[-1] if w == "prev" else t[0]))
            return
        if w == "fix":
            by = {}
            for c in curves(arm):
                if c.data_path.endswith("rotation_quaternion"): by.setdefault(c.data_path, {})[c.array_index] = c
            for cs in by.values():
                if len(cs) < 4 or len({len(c.keyframe_points) for c in cs.values()}) > 1: continue
                last = None
                for i in range(len(cs[0].keyframe_points)):
                    q = Quaternion([cs[n].keyframe_points[i].co.y for n in range(4)])
                    if last and q.dot(last) < 0:
                        q.negate()
                        for n in range(4): k = cs[n].keyframe_points[i]; k.co.y = q[n]; k.handle_left.y *= -1; k.handle_right.y *= -1
                    last = q
                for c in cs.values(): c.update()
            s.frame_set(f); return
        if w == "paste":
            if not CLIP: raise ValueError("Copy a pose first.")
            write_pose(arm, {k: v for k, v in CLIP.items() if k in arm.pose.bones})
        elif w == "mirror":
            S, now = Matrix.Diagonal((-1, 1, 1, 1)), {pb.name: pb.bone.matrix_local @ rel_of(pb) @ pb.bone.matrix_local.inverted() for pb in arm.pose.bones}
            swap = lambda n: n.replace("Left", "\0").replace("Right", "Left").replace("\0", "Right"); out = {}
            for pb in arm.pose.bones:
                o = swap(pb.name) if swap(pb.name) in now else pb.name; R = pb.bone.matrix_local; out[pb.name] = R.inverted() @ (S @ now[o] @ S) @ R
            write_pose(arm, out, rels=True)
        elif w == "clear":
            for pb in arm.pose.bones:
                if getattr(pb, "select", None) if hasattr(pb, "select") else pb.bone.select: pb.matrix_basis = Matrix.Identity(4)
        context.view_layer.update(); key(arm, f)


class SV_OT_feel(Op):
    bl_idname, bl_label, bl_description = "sv_r6.feel", "Movement", "How it moves from one pose to the next, for the whole animation"
    how: StringProperty()
    def go(self, context, arm):
        for c in curves(arm):
            for k in c.keyframe_points:
                k.interpolation = {"smooth": "BEZIER", "snappy": "QUINT", "even": "LINEAR", "steps": "CONSTANT"}[self.how]; k.easing = "EASE_OUT" if self.how == "snappy" else "AUTO"
                if self.how == "smooth": k.handle_left_type = k.handle_right_type = "AUTO_CLAMPED"
            c.update()


class SV_OT_example(Op):
    bl_idname, bl_label, bl_description = "sv_r6.example", "Example", "Replaces your poses with a finished example, to change or to learn from"
    which: StringProperty()
    def invoke(self, context, event):
        return context.window_manager.invoke_confirm(self, event) if len(moments(rig(context))) > 1 else self.execute(context)
    def go(self, context, arm): example(context, arm, self.which)


class SV_OT_anim(Op, ImportHelper):
    bl_idname, bl_label, bl_description = "sv_r6.anim", "Open an animation", "From a .rbxm with an animation in it. Replaces your poses"
    filter_glob: StringProperty(default="*.rbxm;*.rbxmx", options={"HIDDEN"}); index: IntProperty(default=-1, options={"HIDDEN", "SKIP_SAVE"})
    def go(self, context, arm):
        got = sequences(read(self.filepath)); path = self.filepath
        if not got: raise ValueError("There is no animation in that file.")
        if len(got) > 1 and self.index < 0 and not bpy.app.background:
            def draw(menu, _):
                for i, q in enumerate(got[:40]):
                    o = menu.layout.operator("sv_r6.anim_at", text="%s (%d poses)" % (q.name, len(q.kids))); o.filepath, o.index = path, i
            context.window_manager.popup_menu(draw, title="Which one?"); return
        lost = load_sequence(context, arm, got[max(0, self.index)])
        if lost: self.report({"WARNING"}, "Left out, this character has no: " + ", ".join(sorted(lost)[:6]))


class SV_OT_anim_at(Op):
    bl_idname, bl_label = "sv_r6.anim_at", "Open this animation"
    filepath: StringProperty(); index: IntProperty()
    def go(self, context, arm):
        lost = load_sequence(context, arm, sequences(read(self.filepath))[self.index])
        if lost: self.report({"WARNING"}, "Left out, this character has no: " + ", ".join(sorted(lost)[:6]))


class SV_OT_legs(Op):
    bl_idname, bl_label, bl_description = "sv_r6.legs", "Legs stay straight when the body turns", "Turning the body no longer turns the legs with it. Best chosen before you start"
    def go(self, context, arm):
        for b in arm.data.bones:
            if b.name.endswith("Leg"): b.use_inherit_rotation = not b.use_inherit_rotation


class SV_OT_send(Op):
    bl_idname, bl_label, bl_description = "sv_r6.send", "Save for Roblox", "Saves your work and writes the animation as a file Studio can open"
    bl_options = {"REGISTER"}
    def go(self, context, arm):
        s = context.scene; p = s.sv_r6; p.name = clean(p.name)
        if len(moments(arm)) < 2 and all(close(m, Matrix.Identity(4)) for m in read_pose(arm).values()): raise ValueError("There are no poses yet. Move a body part first.")
        if p.loop: loops(arm, True, s.frame_start, s.frame_end); s.frame_set(s.frame_current)
        keep(context); path = os.path.join(os.path.dirname(bpy.data.filepath), p.name + ".rbxmx"); keys = record(context, arm)
        with open(path + ".part", "w", encoding="utf8", newline="\n") as f: f.write(to_xml(arm, p.name, p.loop, p.kind, keys))
        os.replace(path + ".part", path); p.saved = path; bpy.ops.wm.save_mainfile(); self.report({"INFO"}, "Saved: " + path)


class SV_OT_obj(Op):
    bl_idname, bl_label, bl_description = "sv_r6.obj", "Save the character as .obj", "The 3D shape of the character as it stands now"
    bl_options = {"REGISTER"}
    def go(self, context, arm):
        keep(context); path = os.path.join(os.path.dirname(bpy.data.filepath), context.scene.sv_r6.name + ".obj"); to_obj(arm, path); self.report({"INFO"}, "Saved: " + path)


class SV_OT_folder(Op):
    bl_idname, bl_label, bl_description = "sv_r6.folder", "Show the file", "Opens the folder with your animation"
    bl_options = {"REGISTER"}
    def go(self, context, arm): bpy.ops.wm.path_open(filepath=os.path.dirname(context.scene.sv_r6.saved))


class SV_OT_stay(Op):
    bl_idname, bl_label, bl_description = "sv_r6.stay", "Always show this panel in Blender", "Adds it to Blender's add-ons, so it is there when you open Blender yourself. Turn it off in Preferences, Add-ons"
    bl_options = {"REGISTER"}
    def go(self, context, arm):
        bpy.ops.preferences.addon_install(filepath=HERE, overwrite=True); bpy.ops.preferences.addon_enable(module="skyvaint_r6"); bpy.ops.wm.save_userpref(); self.report({"INFO"}, "Done. It is now in Blender for good.")


class SV_PT_main(bpy.types.Panel):
    bl_idname, bl_label, bl_space_type, bl_region_type, bl_category = "SV_PT_main", "R6 animating (beta)", "VIEW_3D", "UI", "skyvaint"

    def draw(self, context):
        l, arm, s = self.layout, rig(context), context.scene; p = s.sv_r6
        if START.get("error"): b = l.box(); b.alert = True; words(b, START["error"], context)
        if arm is None:
            c = l.column(align=True); c.scale_y = 1.5; c.operator("sv_r6.new", icon="ARMATURE_DATA"); c.operator("sv_r6.open", icon="FILE_FOLDER")
            words(l, "Your character: in Studio, right-click it and choose Save to File.", context); return
        if p.note: words(l, p.note, context)
        n, playing = len(moments(arm)), context.screen.is_animation_playing; b = l.box(); b.alert = False
        b.label(text="Do this now", icon="INFO")
        if n < 2 and s.frame_current == s.frame_start: words(b, "Press Next pose.", context)
        elif n < 2: words(b, "Drag a coloured ring on the blue part. That is your first pose.", context)
        elif n == 2: words(b, "Press Play to watch it. Then press Next pose and turn something else.", context)
        else: words(b, "Next pose, turn a part, Play. Repeat. When you like it: Save for Roblox.", context)
        r = l.row(align=True); r.scale_y = 1.7; r.operator("sv_r6.pose", text="Next pose", icon="ADD").what = "ahead"; r.operator("screen.animation_play", text="Stop" if playing else "Play", icon="PAUSE" if playing else "PLAY")
        r = l.row(align=True); r.operator("sv_r6.pose", text="", icon="PREV_KEYFRAME").what = "prev"; r.prop(s, "frame_current", text="Moment"); r.operator("sv_r6.pose", text="", icon="NEXT_KEYFRAME").what = "next"
        b = l.box(); b.label(text="Body part (or click it)"); c = b.column(align=True); c.scale_y = 1.25
        def part(row, name, text):
            pb = arm.pose.bones.get(name); on = pb is not None and (pb.select if hasattr(pb, "select") else pb.bone.select); row.operator("sv_r6.pick", text=text, depress=on).bone = name
        r = c.row(align=True); part(r, "Head", "Head"); r = c.row(align=True); part(r, "Right Arm", "R arm"); part(r, "Torso", "Body"); part(r, "Left Arm", "L arm")
        r = c.row(align=True); part(r, "Right Leg", "R leg"); part(r, "Left Leg", "L leg")
        for pb in arm.pose.bones:
            if pb.name not in BODY: part(c.row(align=True), pb.name, pb.name)
        r = b.row(align=True); r.operator("ed.undo", text="Undo", icon="LOOP_BACK"); r.operator("sv_r6.pose", text="Straighten").what = "clear"
        b = l.box(); b.label(text="Finished?"); b.prop(p, "name"); b.prop(p, "kind", text=""); r = b.row(); r.scale_y = 1.6; r.operator("sv_r6.send", icon="EXPORT")
        if p.saved and os.path.exists(p.saved):
            b.operator("sv_r6.folder", icon="FILE_FOLDER")
            for t in ("In Studio, right-click Workspace:", "Insert from File, and pick it", "Right-click the animation:", "Save to Roblox. Copy its ID"): b.label(text=t)
        l.prop(p, "more", icon="TRIA_DOWN" if p.more else "TRIA_RIGHT", emboss=False)
        if p.more:
            b = l.box(); r = b.row(align=True)
            for w, i in (("copy", "COPYDOWN"), ("paste", "PASTEDOWN"), ("mirror", "MOD_MIRROR")): r.operator("sv_r6.pose", text=w.capitalize(), icon=i).what = w
            r = b.row(align=True); r.operator("sv_r6.pose", text="Keep this pose here", icon="KEY_HLT").what = "key"; r.operator("sv_r6.pose", text="", icon="TRASH").what = "delete"
            r = b.row(align=True); r.prop(p, "length"); r.label(text="%.2f seconds" % ((s.frame_end - s.frame_start) / (s.render.fps / s.render.fps_base))); b.prop(p, "loop", text="Repeat without a jump (loop)")
            r = b.row(align=True)
            for h in ("smooth", "snappy", "even", "steps"): r.operator("sv_r6.feel", text=h.capitalize()).how = h
            b = l.box(); b.label(text="Start from an example"); r = b.row(align=True)
            for w in EXAMPLES: r.operator("sv_r6.example", text=w.capitalize()).which = w
            b.operator("sv_r6.anim", icon="ACTION"); b.operator("sv_r6.pose", text="A limb spins the wrong way: fix it", icon="TOOL_SETTINGS").what = "fix"
            b.operator("sv_r6.legs", depress=not arm.data.bones["Left Leg"].use_inherit_rotation); b.operator("sv_r6.obj", icon="MESH_CUBE"); b.operator("sv_r6.open", text="Another character (.rbxm)", icon="FILE_FOLDER")
            if not __package__ and __name__ != "skyvaint_r6": b.operator("sv_r6.stay", icon="PINNED")


def words(l, text, context):
    n = max(18, int(context.region.width / (7.2 * context.preferences.system.ui_scale))) if context.region else 34; line = ""; c = l.column(align=True); c.scale_y = .8
    for w in text.split() + [None]:
        if w is None or len(line) + len(w) > n: c.label(text=line); line = w or ""
        else: line = (line + " " + w).strip()


CLIP, START = {}, {}
HERE = globals().get("__file__") or ""
CLASSES = (SvR6, SV_OT_new, SV_OT_open, SV_OT_pick, SV_OT_pose, SV_OT_feel, SV_OT_example, SV_OT_anim, SV_OT_anim_at, SV_OT_legs, SV_OT_send, SV_OT_obj, SV_OT_folder, SV_OT_stay, SV_PT_main)


def register():
    for c in CLASSES:
        old = getattr(bpy.types, c.__name__, None)
        if old is not None:
            try: bpy.utils.unregister_class(old)
            except RuntimeError: pass
        bpy.utils.register_class(c)
    bpy.types.Scene.sv_r6 = bpy.props.PointerProperty(type=SvR6); h = bpy.app.handlers.depsgraph_update_post
    for f in [f for f in h if f.__name__ == "whole" and "keyframe_points" in f.__code__.co_names]: h.remove(f)
    h.append(whole)


def unregister():
    del bpy.types.Scene.sv_r6
    if whole in bpy.app.handlers.depsgraph_update_post: bpy.app.handlers.depsgraph_update_post.remove(whole)
    for c in reversed(CLASSES): bpy.utils.unregister_class(c)


def tidy_up():
    try: again = simple()
    except Exception as e: again = None; print("skyvaint R6: screen left as it was:", e)
    if again: return again
    for _, a in views(bpy.context): sp = a.spaces.active; sp.show_region_header = sp.show_region_tool_header = sp.show_region_toolbar = False
    for a in bpy.context.window_manager.windows[0].screen.areas:
        if a.type == "DOPESHEET_EDITOR": a.spaces.active.dopesheet.show_only_selected = False
    arrange(bpy.context)
    if START.get("rig") and bpy.data.filepath: bpy.ops.wm.save_mainfile()
    return None


def started():
    """What the launcher asked for, after "--": --sv-rig plain|<file>, --sv-name, --sv-kind, --sv-start, --sv-folder."""
    if "splash" in START: bpy.context.preferences.view.show_splash = START.pop("splash")
    try:
        if START.get("rig"):
            begin(bpy.context, "" if START["rig"] == "plain" else START["rig"], START.get("name", ""), START.get("kind", ""), START.get("start", ""), tidy=True); keep(bpy.context)
        if not bpy.app.background:
            if rig(): bpy.app.timers.register(tidy_up, first_interval=.1)
            else: arrange(bpy.context)
    except Exception as e:
        START["error"] = str(e) or type(e).__name__; print("skyvaint R6:", type(e).__name__, e)
        if not bpy.app.background: arrange(bpy.context)
    return None


if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    START.update({k[5:]: v for k, v in zip(a[::2], a[1::2]) if k.startswith("--sv-")}); register()
    look_ = bpy.context.preferences.view; START["splash"] = look_.show_splash
    if START.get("rig"): look_.show_splash = False   # no welcome picture this once; your setting is put back right after
    if bpy.app.background: started()
    else: bpy.app.timers.register(started, first_interval=.4)
