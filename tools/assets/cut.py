"""Cuts the sculptures and the terrace into the pieces the scene animates.

Usage: python cut.py <source dir> <raw output dir>

Sources (see ../../CREDITS.md):
  marble_bust_01/marble_bust_01.gltf, horse_head/horse_head.gltf   Poly Haven, CC0
  athena/Athena.obj                                               Three D Scans

Every piece keeps its original UVs, gets real capped cut faces, and has ambient
occlusion baked per vertex. `pack.mjs` turns the raw output into .glb files.
"""
import json, sys
from pathlib import Path
import fast_simplification
import numpy as np
import trimesh
from manifold3d import Manifold, Mesh, OpType
from scipy import ndimage
from skimage import measure

SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(7)
files = {}


# ---------- helpers

def solid(v, f, uv=None, n=None):
    """A Manifold whose vertices carry position, uv and normal."""
    uv = np.zeros((len(v), 2)) if uv is None else uv
    n = trimesh.Trimesh(v, f, process=False).vertex_normals if n is None else n
    key = np.unique(np.round(v, 6), axis=0, return_inverse=True)[1].ravel()
    first = np.full(key.max() + 1, -1); order = np.arange(len(v))[::-1]; first[key[order]] = order
    dup = np.flatnonzero(first[key] != np.arange(len(v)))
    m = Mesh(np.hstack([v, uv, n]).astype('f4'), np.asarray(f, 'u4'), merge_from_vert=dup.astype('u4'), merge_to_vert=first[key[dup]].astype('u4'))
    out = Manifold(m)
    assert not out.is_empty(), out.status()
    return out.as_original()


def box(lo, hi):
    lo, hi = np.array(lo, float), np.array(hi, float)
    return Manifold.cube((hi - lo).tolist()).translate(lo.tolist()).as_original()


BIG = 50.0
def above(y): return box([-BIG, y, -BIG], [BIG, BIG, BIG])
def between(a, b): return box([-BIG, a, -BIG], [BIG, b, BIG])
def right_of(x): return box([x, -BIG, -BIG], [BIG, BIG, BIG])
def left_of(x): return box([-BIG, -BIG, -BIG], [x, BIG, BIG])


def runs(m):
    """Split a manifold's triangles by the solid they came from."""
    mesh = m.to_mesh()
    vp, tri = np.asarray(mesh.vert_properties), np.asarray(mesh.tri_verts)
    out = {}
    ri, ro = list(mesh.run_index), list(mesh.run_original_id)
    for k, oid in enumerate(ro):
        out.setdefault(oid, []).append(tri[ri[k] // 3:ri[k + 1] // 3])
    return vp, {k: np.vstack(t) for k, t in out.items()}


def flat(v, f):
    """Unshared vertices with face normals."""
    p = v[f].reshape(-1, 3)
    n = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-20
    return p, np.repeat(n, 3, 0), np.arange(len(p)).reshape(-1, 3)


def ao(p, n, scene, reach, rays=96):
    """Cosine-weighted ambient occlusion from the full scene mesh."""
    u1, u2 = (np.arange(rays) + .5) / rays, (np.arange(rays) * 0.618034) % 1
    r, a = np.sqrt(u1), 2 * np.pi * u2
    d = np.stack([r * np.cos(a), r * np.sin(a), np.sqrt(1 - u1)], 1)
    t = np.where(np.abs(n[:, :1]) > .9, [[0, 1, 0]], [[1, 0, 0]])
    b1 = np.cross(n, t); b1 /= np.linalg.norm(b1, axis=1, keepdims=True)
    b2 = np.cross(n, b1)
    out = np.zeros(len(p))
    for k in range(rays):
        w = d[k, 0] * b1 + d[k, 1] * b2 + d[k, 2] * n
        hit, dist = np.zeros(len(p), bool), np.full(len(p), np.inf)
        loc, ri, _ = scene.ray.intersects_location(p + n * reach * .004, w, multiple_hits=False)
        dist[ri] = np.linalg.norm(loc - p[ri], axis=1)
        out += np.clip(dist / reach, 0, 1)
    return out / rays


def core_of(v, f, t, voxel):
    """The volume more than `t` inside a closed mesh."""
    m = trimesh.Trimesh(v, f)
    lo = m.bounds[0] - voxel * 3
    dim = np.ceil((m.bounds[1] + voxel * 3 - lo) / voxel).astype(int)
    gx, gy = np.meshgrid(np.arange(dim[0]), np.arange(dim[1]), indexing='ij')
    o = np.stack([lo[0] + gx.ravel() * voxel + 1e-6, lo[1] + gy.ravel() * voxel + 1e-6, np.full(gx.size, lo[2] - 1)], 1)
    loc, ri, _ = m.ray.intersects_location(o, np.tile([0, 0, 1.], (len(o), 1)), multiple_hits=True)
    grid = np.zeros((gx.size, dim[2]), int)
    np.add.at(grid, (ri, np.clip(np.ceil((loc[:, 2] - lo[2]) / voxel).astype(int), 0, dim[2] - 1)), 1)
    inside = (np.cumsum(grid, 1) % 2 == 1).reshape(dim)
    d = ndimage.gaussian_filter(ndimage.distance_transform_edt(inside) * voxel, 1.2)
    vv, ff, _, _ = measure.marching_cubes(d, t, spacing=(voxel,) * 3)
    c = solid(vv + lo, ff[:, ::-1])
    if c.volume() < 0: c = solid(vv + lo, ff)
    return max(c.decompose(), key=lambda q: q.volume()).simplify(voxel * .18).as_original()


def add(file, name, material, p, n, f, uv=None, extra=None, a=None, attrs=None):
    files.setdefault(file, []).append(dict(name=name, material=material, p=p, n=n, f=f, uv=uv, a=a, extra=extra or {}, attrs=attrs or {}))


def as_tm(m):
    q = m.to_mesh()
    return trimesh.Trimesh(np.asarray(q.vert_properties)[:, :3], np.asarray(q.tri_verts), process=False)


def load(name):
    g = list(trimesh.load(SRC / name / f'{name}.gltf').geometry.values())[0]
    return np.array(g.vertices), np.array(g.faces), np.array(g.visual.uv), np.array(g.vertex_normals)


# ---------- the figure at the centre

def bust():
    v, f, uv, n = load('marble_bust_01')
    lo, hi = v.min(0), v.max(0)
    H = hi[1] - lo[1]
    v = (v - [0.013, lo[1], 0.005]) / H   # height 1, standing on y = 0
    whole = solid(v, f, uv, n)
    wid = whole.original_id()
    core = core_of(v, f, .026, .0065)
    cid = core.original_id()
    shell = whole - core
    X = .034                               # just outside the eye: the long vertical cut
    ys = [.155, .315, .487, .655, .838, 1.2]
    names = ['chest', 'shoulders', 'jaw', 'eyes', 'crown']
    lift = [0, .022, .052, .082, .122]
    slide = [.035, .085, .125, .150, .120]
    pieces = [('base', shell ^ between(-1, ys[0]), [0, 0, 0])]
    for k, nm in enumerate(names):
        band = shell ^ between(ys[k], ys[k + 1])
        pieces.append((nm + '_l', band ^ left_of(X), [0, lift[k], 0]))
        pieces.append((nm + '_r', band ^ right_of(X), [slide[k], lift[k], 0]))
    # Hardware: the hollow, re-cut as a stack of boards that follow its outline.
    up = core.rotate([90, 0, 0])           # y -> z so it can be sliced
    step, th = .0165, .0052
    boards = []
    for i, y in enumerate(np.arange(ys[0] + .03, .955, step)):
        cs = up.slice(float(y)).offset(-.006, quality=16).simplify(.0012)
        if cs.area() < .0012: continue
        k = int(np.searchsorted(ys, y)) - 1
        metal = i % 5 == 2
        t = th * (1.7 if metal else 1)
        c = cs if not metal else cs.offset(.0035)
        b = c.extrude(t).translate([0, 0, float(y)]).rotate([-90, 0, 0])
        boards.append((k, metal, b))
    scene = trimesh.util.concatenate([as_tm(m.translate(o)) for _, m, o in pieces] + [as_tm(b.translate([0, lift[k], 0])) for k, _, b in boards])
    for nm, m, off in pieces:
        if m.is_empty(): continue
        vp, parts = runs(m)
        outer = parts.pop(wid, None)
        if outer is not None:
            u, inv = np.unique(outer, return_inverse=True)
            q = vp[u]
            nn = q[:, 5:8] / (np.linalg.norm(q[:, 5:8], axis=1, keepdims=True) + 1e-9)
            add('bust', nm, 'skin', q[:, :3], nn, inv.reshape(-1, 3), q[:, 3:5], dict(offset=off), ao(q[:, :3] + off, nn, scene, .22))
        inner = parts.pop(cid, None)
        if inner is not None:
            u, inv = np.unique(inner, return_inverse=True)
            p = vp[u][:, :3]; t = trimesh.Trimesh(p, inv.reshape(-1, 3), process=False)
            nn = np.array(t.vertex_normals)
            add('bust', nm, 'inner', p, nn, inv.reshape(-1, 3), None, dict(offset=off), ao(p + off, nn, scene, .22))
        if parts:
            p, nn, ff = flat(vp[:, :3], np.vstack(list(parts.values())))
            add('bust', nm, 'cut', p, nn, ff, None, dict(offset=off), ao(p + off, nn, scene, .22))
    for k in range(len(names)):
        for metal in (False, True):
            P, N, A = [], [], []
            for kk, mm, b in boards:
                if kk != k or mm != metal: continue
                t = as_tm(b); p, nn, _ = flat(np.array(t.vertices), np.array(t.faces)); P.append(p); N.append(nn)
            if P:
                p, nn = np.vstack(P), np.vstack(N)
                add('bust', names[k] + ('_frames' if metal else '_boards'), 'frame' if metal else 'board', p, nn, np.arange(len(p)).reshape(-1, 3), None,
                    dict(offset=[0, lift[k], 0]), ao(p + [0, lift[k], 0], nn, scene, .16, 48))
    print('bust', len(pieces), 'pieces', len(boards), 'boards')


# ---------- KnightForge

def knight():
    v, f, uv, n = load('horse_head')
    H = v[:, 1].max()
    w = trimesh.Trimesh(v, f, process=False); w.merge_vertices(merge_tex=True, merge_norm=True)
    lab = trimesh.graph.connected_component_labels(w.face_adjacency, node_count=len(w.faces))
    keep = lab == max(set(lab), key=lambda q: w.triangles_center[lab == q][:, 1].mean())
    f = f[keep]
    v = v / H
    # close the few holes in the source
    key = np.unique(v.round(6), axis=0, return_inverse=True)[1].ravel()
    kf = key[f]; ed = np.vstack([kf[:, [0, 1]], kf[:, [1, 2]], kf[:, [2, 0]]]); raw = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]])
    have = {tuple(e) for e in ed}
    nxt = {a: (b, ra) for (a, b), (ra, rb) in zip(ed, raw) if (b, a) not in have}
    fill = []
    while nxt:
        s = next(iter(nxt)); loop = []; c = s
        while c in nxt:
            b, r = nxt.pop(c); loop.append(r); c = b
        fill += [[loop[0], loop[i + 1], loop[i]] for i in range(1, len(loop) - 1)]
    f2 = np.vstack([f, fill]) if fill else f
    whole = solid(v, f2, uv, n); wid = whole.original_id()
    Y, X = .335, .012
    q = as_tm(whole)
    core = core_of(np.array(q.vertices), np.array(q.faces), .030, .0075); cid = core.original_id()
    left = (whole - core) ^ left_of(X) ^ above(Y)
    vp, parts = runs(left); scene = as_tm(left)
    for mat, key_ in (('skin', wid), ('inner', cid)):
        t = parts.pop(key_); u, inv = np.unique(t, return_inverse=True); z = vp[u]; ff = inv.reshape(-1, 3)
        nn = z[:, 5:8] if mat == 'skin' else np.array(trimesh.Trimesh(z[:, :3], ff, process=False).vertex_normals)
        nn = nn / (np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9)
        add('knight', 'half', mat, z[:, :3], nn, ff, z[:, 3:5] if mat == 'skin' else None, None, ao(z[:, :3], nn, scene, .25))
    p, nn, ff = flat(vp[:, :3], np.vstack(list(parts.values())))
    add('knight', 'half', 'cut', p, nn, ff, None, None, ao(p, nn, scene, .25))
    # The other half: the sculptor's own quads, as edges, and a ghost of the surface.
    rm = whole ^ right_of(X) ^ above(Y)
    vp, parts = runs(rm); t = parts[wid]; u, inv = np.unique(t, return_inverse=True); z = vp[u]
    nn = z[:, 5:8] / (np.linalg.norm(z[:, 5:8], axis=1, keepdims=True) + 1e-9)
    add('knight', 'ghost', 'ghost', z[:, :3], nn, inv.reshape(-1, 3))
    m = trimesh.Trimesh(v, f, process=False); m.merge_vertices(merge_tex=True, merge_norm=True)
    L = np.linalg.norm(m.vertices[m.edges_unique[:, 0]] - m.vertices[m.edges_unique[:, 1]], axis=1)
    longest = m.faces_unique_edges[np.arange(len(m.faces)), L[m.faces_unique_edges].argmax(1)]
    cnt = np.bincount(longest, minlength=len(L)); e = m.edges_unique[cnt < 2]
    a, b = np.array(m.vertices[e[:, 0]]), np.array(m.vertices[e[:, 1]])
    seg = []
    for p0, p1 in zip(a, b):
        for ax, lim in ((0, X), (1, Y)):
            if p0[ax] < lim and p1[ax] < lim: break
            if p0[ax] < lim: p0 = p1 + (p0 - p1) * (p1[ax] - lim) / (p1[ax] - p0[ax])
            if p1[ax] < lim: p1 = p0 + (p1 - p0) * (p0[ax] - lim) / (p0[ax] - p1[ax])
        else: seg += [p0, p1]
    add('knight', 'wire', 'wire', np.array(seg), None, None)
    print('knight', len(seg) // 2, 'wire edges, collar y', Y, 'bounds', np.array(seg).min(0), np.array(seg).max(0), scene.bounds.tolist())


# ---------- SmartDoorBell's visitor

def visitor():
    m = trimesh.load(SRC / 'athena/Athena.obj', process=True)
    v, f = fast_simplification.simplify(np.array(m.vertices, 'f4'), np.array(m.faces, 'i4'), target_count=15000)
    hv, hf = fast_simplification.simplify(np.array(m.vertices, 'f4'), np.array(m.faces, 'i4'), target_count=160000)
    c, ax = hv.mean(0), np.linalg.svd((hv - hv.mean(0))[::7], full_matrices=False)[2][0]
    if ax[1] > 0: ax = -ax                                   # the scan stands on its head
    z = np.array([0, 0, -1.]); z = z - ax * (z @ ax); z /= np.linalg.norm(z)
    R = np.stack([np.cross(ax, z), ax, z])
    hv, v = (hv - c) @ R.T, (v - c) @ R.T
    lo, hi = hv.min(0), hv.max(0); H = hi[1] - lo[1]
    fit = lambda q: (q - [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]) / H
    hv, v = fit(hv), fit(v)
    hi_m, lo_m = trimesh.Trimesh(hv, hf), trimesh.Trimesh(v, f)
    from scipy.spatial import cKDTree
    n = np.array(hi_m.vertex_normals)[cKDTree(hv).query(np.array(lo_m.vertices))[1]]
    add('visitor', 'visitor', 'stone', np.array(lo_m.vertices), n, np.array(lo_m.faces), None, None, ao(np.array(lo_m.vertices), n, lo_m, .25))
    lo_m.export(OUT / 'visitor.ply'); print('visitor', len(lo_m.faces))


# ---------- Project Ley's terrace

def terrace():
    W, D, T = 5.4, 6.0, .42
    GF, FF, SF, EAVE = 3.6, 3.3, 2.7, 9.9
    n = 3; L = W * n; x0 = -L / 2
    stone, glass, metal = [], [], []
    front = box([x0, 0, -T], [x0 + L, EAVE, 0])
    holes, proud = [], []
    grooves = [box([x0 - 1, y, -.045], [x0 + L + 1, y + .045, 1]) for y in np.arange(.45, GF - .3, .45)]
    for h in range(n):
        hx = x0 + h * W
        for lvl, (y, hh, ww) in enumerate(((.95, 1.95, 1.15), (GF + .55, 2.25, 1.1), (GF + FF + .5, 1.55, 1.05))):
            for c in range(3):
                cx = hx + W * (c + .5) / 3 + (0 if c == 1 else (.08 if c == 0 else -.08))
                door = lvl == 0 and c == 0
                if door:
                    holes.append(box([cx - .62, .3, -1], [cx + .62, 2.55, 1]))
                    arch = Manifold.cylinder(2, .62, .62, 28).translate([cx, 2.55, -1]); holes.append(arch)
                    metal.append(box([cx - .62, .3, -.34], [cx + .62, 2.45, -.24]))
                    for py in (.55, 1.5):
                        for px in (-.42, .06): metal.append(box([cx + px, py, -.26], [cx + px + .36, py + .75, -.2]))
                    glass.append(Manifold.cylinder(.05, .6, .6, 28).translate([cx, 2.55, -.3]) ^ box([cx - 1, 2.52, -1], [cx + 1, 4, 1]))
                    for s in (-1, 1):
                        proud.append(box([cx + s * .85 - .13, .3, 0], [cx + s * .85 + .13, 3.2, .16]))
                    proud.append(box([cx - 1.12, 3.2, 0], [cx + 1.12, 3.42, .3]))
                    for st in range(3): proud.append(box([cx - .95, 0, 0], [cx + .95, .3 - st * .1, .35 + st * .3]))
                    continue
                holes.append(box([cx - ww / 2, y, -1], [cx + ww / 2, y + hh, 1]))
                glass.append(box([cx - ww / 2, y, -.31], [cx + ww / 2, y + hh, -.27]))
                fr = box([cx - ww / 2, y, -.33], [cx + ww / 2, y + hh, -.22])
                for a in range(2):
                    for b in range(2 if lvl == 2 else 3):
                        nb = 2 if lvl == 2 else 3
                        gx0, gy0 = cx - ww / 2 + .06 + a * (ww - .06) / 2, y + .06 + b * (hh - .06) / nb
                        fr = fr - box([gx0, gy0, -1], [gx0 + (ww - .06) / 2 - .06, gy0 + (hh - .06) / nb - .06, 1])
                metal.append(fr)
                proud.append(box([cx - ww / 2 - .12, y - .14, -.1], [cx + ww / 2 + .12, y, .14]))
                if lvl == 1:
                    proud.append(box([cx - ww / 2 - .18, y + hh + .16, 0], [cx + ww / 2 + .18, y + hh + .32, .2]))
    for y, d, h in ((GF - .1, .16, .22), (EAVE - .75, .1, .14), (EAVE - .5, .3, .2), (EAVE - .3, .42, .14)):
        proud.append(box([x0 - .05, y, -.1], [x0 + L + .05, y + h, d]))
    for k in range(int(L / .42)): proud.append(box([x0 + .1 + k * .42, EAVE - .62, 0], [x0 + .3 + k * .42, EAVE - .5, .24]))
    for g in grooves: front = front - g
    for h in holes: front = front - h
    stone.append(front)
    stone += proud
    stone.append(box([x0, 0, -D], [x0 + L, EAVE - .4, -D + .35]))
    for k in range(n + 1):
        px = x0 + k * W; a, b = (px, px + .35) if k == 0 else ((px - .35, px) if k == n else (px - .18, px + .18))
        stone.append(box([a, 0, -D], [b, EAVE, -T]))
        stone.append(box([a - .05, EAVE - .3, -D / 2 - 1.1], [b + .05, EAVE + 3.0, -D / 2 + 1.1]))
        stone.append(box([a - .15, EAVE + 2.75, -D / 2 - 1.2], [b + .15, EAVE + 2.95, -D / 2 + 1.2]))
        for q in range(4): metal.append(Manifold.cylinder(.55, .16, .12, 12).rotate([-90, 0, 0]).translate([(a + b) / 2, EAVE + 3.0, -D / 2 - .8 + q * .53]))
    for y in (.0, GF - .12, GF + FF - .12): stone.append(box([x0, y, -D], [x0 + L, y + .25, -T]))
    # pitched roof, as a wedge with its underside hollowed out
    prof = lambda dz, dy: [(-D + .1 + dz, EAVE - .35), (-.15 - dz, EAVE - .35), (-D / 2, EAVE + 2.15 - dy)]
    wedge = lambda dz, dy: Manifold.hull_points([[x, y, z] for x in (x0 + .02, x0 + L - .02) for z, y in prof(dz, dy)])
    stone.append(wedge(0, 0) - wedge(.4, .32).scale([1.2, 1, 1]))
    U = lambda parts: Manifold.batch_boolean(parts, OpType.Add).as_original()
    S, G, M = U(stone), U(glass), U(metal)
    gid, mid = G.original_id(), M.original_id()
    house = (S - G - M) + M + (G - M)
    # stress starts at the ground-floor pier between the first two houses
    origin = np.array([x0 + W * .98, 1.6, 0.])
    lo, hi = np.array([x0 - 1.5, -.5, -D - .5]), np.array([x0 + L + 1.5, EAVE + 4, 1.6])
    N = 78
    pts = rng.uniform(lo, hi, (4000, 3)); pts = pts[(pts[:, 2] > -1.2) | (rng.random(4000) < .3)]
    d = np.linalg.norm((pts - origin) * [1, .9, .6], axis=1)
    pts = pts[rng.random(len(pts)) < np.exp(-d / 6.5)]
    pick = [pts[0]]
    for p in pts[1:]:
        gap = .75 + .11 * np.linalg.norm(p - origin)
        if all(np.linalg.norm((p - q) * [1, 1.25, .8]) > gap for q in pick): pick.append(p)
        if len(pick) >= N: break
    seeds = np.array(pick); W8 = np.array([1, 1.25, .8])
    chunks = []
    for i, s in enumerate(seeds):
        cell = box(lo, hi)
        for j in np.argsort(np.linalg.norm(seeds - s, axis=1))[1:45]:
            nrm = (s - seeds[j]) * W8 ** 2; l = np.linalg.norm(nrm)
            cell = cell.trim_by_plane((nrm / l).tolist(), float(((s + seeds[j]) / 2) @ nrm / l))
        cell = cell.as_original()
        c = house ^ cell
        if c.is_empty(): continue
        comps = sorted(c.decompose(), key=lambda q: -q.volume())
        groups = [[comps[0]]]
        for q in comps[1:]: (groups.append([q]) if q.volume() > .12 else groups[0].append(q))
        chunks += [(g, cell.original_id()) for g in groups]
    scene = as_tm(house)
    buf = {k: [[], [], [], []] for k in ('stone', 'break', 'glass', 'metal')}; lines, meta = [], []
    for ci, (g, cellid) in enumerate(chunks):
        allp = np.vstack([np.asarray(q.to_mesh().vert_properties)[:, :3] for q in g])
        cen = (allp.min(0) + allp.max(0)) / 2; vol = sum(q.volume() for q in g)
        hull = trimesh.convex.convex_hull(allp)
        meta.append(dict(c=cen.round(4).tolist(), v=round(vol, 4), hull=(np.array(hull.vertices) - cen).round(3).ravel().tolist()))
        for q in g:
            vp, parts = runs(q); v = vp[:, :3]; tag = []
            tris = []
            for oid, t in parts.items():
                kind = 'glass' if oid == gid else 'metal' if oid == mid else 'break' if oid == cellid else 'stone'
                p, nn, _ = flat(v, t); b = buf[kind]; b[0].append(p); b[1].append(nn); b[2].append(np.full(len(p), ci)); tris.append(t); tag += [oid == cellid] * len(t)
            T_ = np.vstack(tris); tag = np.array(tag); wm = trimesh.Trimesh(v, T_, process=False); wm.merge_vertices()
            adj = wm.face_adjacency; mix = tag[adj[:, 0]] != tag[adj[:, 1]]
            for (a, b_) in wm.face_adjacency_edges[mix]:
                pa, pb = wm.vertices[a], wm.vertices[b_]
                if max(pa[2], pb[2]) > -.12 or min(pa[1], pb[1]) > EAVE: lines += [(pa, ci), (pb, ci)]
    for k, (P, Nn, C, _) in buf.items():
        p, nn, c = np.vstack(P), np.vstack(Nn), np.concatenate(C)
        a = np.full(len(p), .6) if k == 'break' else ao(p, nn, scene, 1.6, 48)
        add('terrace', k, k, p, nn, np.arange(len(p)).reshape(-1, 3), None, None, a, dict(chunk=c.astype('f4')))
    add('terrace', 'stress', 'stress', np.array([l[0] for l in lines]), None, None, None, dict(origin=origin.tolist()), None, dict(chunk=np.array([l[1] for l in lines], 'f4')))
    (OUT / 'chunks.json').write_text(json.dumps(dict(origin=origin.tolist(), chunks=meta)))
    print('terrace', len(chunks), 'chunks', {k: sum(map(len, b[0])) for k, b in buf.items()}, len(lines) // 2, 'stress segments')


for fn in (bust, knight, visitor, terrace):
    if len(sys.argv) < 4 or fn.__name__ in sys.argv[3:]: fn()

for name, prims in files.items():
    blob, man = b'', []
    def put(a, dt):
        global blob
        off = len(blob); blob += np.ascontiguousarray(a, dt).tobytes(); return [off, int(np.asarray(a).size)]
    for q in prims:
        man.append(dict(name=q['name'], material=q['material'], extra=q['extra'], p=put(q['p'], 'f4'),
                        n=put(q['n'], 'f4') if q['n'] is not None else None, f=put(q['f'], 'u4') if q['f'] is not None else None,
                        uv=put(q['uv'], 'f4') if q['uv'] is not None else None, a=put(q['a'], 'f4') if q['a'] is not None else None,
                        attrs={k: put(x, 'f4') for k, x in q['attrs'].items()}))
    (OUT / f'{name}.bin').write_bytes(blob); (OUT / f'{name}.json').write_text(json.dumps(man))
    print(name, len(blob) // 1024, 'KB raw')
