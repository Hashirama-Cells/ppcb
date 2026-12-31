"""Trace a free animated figure into flat 2D drawings.

python3 tools/bake.py fighter.glb art/motion.json

The source file (KayKit Adventurers, CC0) is used only for how it moves. Its joints are rebuilt with
grown-up human proportions, viewed from a fixed camera, and saved as 2D points. The game never loads it.
"""
import json, math, struct, sys
import numpy as np

blob = open(sys.argv[1], 'rb').read()
size = struct.unpack('<I', blob[12:16])[0]
g = json.loads(blob[20:20 + size])
data = blob[20 + size + 8:]
TYPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}

def acc(i):
    a = g['accessors'][i]
    v = g['bufferViews'][a['bufferView']]
    t, k = TYPES[a['componentType']], WIDTH[a['type']]
    off = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    step = v.get('byteStride') or k * np.dtype(t).itemsize
    out = np.stack([np.frombuffer(data, t, k, off + j * step) for j in range(a['count'])]).astype(float)
    return np.clip(out / np.iinfo(t).max, -1, 1) if a.get('normalized') else out

nodes = g['nodes']
named = {n.get('name'): i for i, n in enumerate(nodes)}
parent = {c: i for i, n in enumerate(nodes) for c in n.get('children', [])}

def turn(q):
    x, y, z, w = q / np.linalg.norm(q)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])

def local(i, pose):
    n, o = nodes[i], pose.get(i, {})
    if 'matrix' in n and not o:
        return np.array(n['matrix'], float).reshape(4, 4).T
    m = np.eye(4)
    m[:3, :3] = turn(np.array(o.get('rotation', n.get('rotation', [0, 0, 0, 1])), float)) * np.array(o.get('scale', n.get('scale', [1, 1, 1])), float)
    m[:3, 3] = o.get('translation', n.get('translation', [0, 0, 0]))
    return m

def world(pose):
    done = {}
    def get(i):
        if i not in done:
            done[i] = get(parent[i]) @ local(i, pose) if i in parent else local(i, pose)
        return done[i]
    return get

def tracks(anim):
    out = []
    for ch in anim['channels']:
        s, path = anim['samplers'][ch['sampler']], ch['target']['path']
        if path == 'weights':
            continue
        values = acc(s['output'])
        if s.get('interpolation') == 'CUBICSPLINE':
            values = values[1::3]
        out.append((ch['target']['node'], path, acc(s['input'])[:, 0], values, s.get('interpolation', 'LINEAR')))
    return out

def pose_at(tr, t):
    pose = {}
    for node, path, times, values, how in tr:
        j = int(np.searchsorted(times, t, 'right')) - 1
        if j < 0:
            v = values[0]
        elif j >= len(times) - 1:
            v = values[-1]
        elif how == 'STEP':
            v = values[j]
        else:
            u = (t - times[j]) / (times[j + 1] - times[j])
            a, b = values[j], values[j + 1]
            if path == 'rotation' and np.dot(a, b) < 0:
                b = -b
            v = a * (1 - u) + b * u
        pose.setdefault(node, {})[path] = v
    return pose

# which way the weapon points inside the right hand, measured from the pack's own two-handed axe
axe = named['2H_Axe']
print('axe hangs from', nodes[parent[axe]]['name'])
pts = np.concatenate([acc(p['attributes']['POSITION']) for p in g['meshes'][nodes[axe]['mesh']]['primitives']])
m = local(axe, {})
pts = pts @ m[:3, :3].T + m[:3, 3]
far = pts[np.argsort(np.linalg.norm(pts, axis=1))[-12:]].mean(0)
along_local = far / np.linalg.norm(far)
print('weapon axis in the hand', np.round(along_local, 2))

L = dict(hipsY=1.3, hip=0.14, thigh=0.64, shin=0.62, foot=0.24, belly=0.3, chest=0.34, neck=0.16, shoulder=0.31, upper=0.45, fore=0.41)
UP = np.array([0.0, 1.0, 0.0])

def unit(v):
    n = np.linalg.norm(v)
    return v / n if n > 1e-9 else UP.copy()

rest_hip = world({})(named['hips'])[1, 3]

def skeleton(clip, pose):
    w = world(pose)
    at = lambda n: w(named[n])[:3, 3]
    d = lambda a, b: unit(at(b) - at(a))
    J = {}
    h, s = at('hips'), L['hipsY'] / rest_hip
    J['hips'] = np.array([h[0] * s, max(0.16, h[1] * s), h[2] * s])
    J['spine'] = J['hips'] + d('hips', 'chest') * L['belly']
    J['chest'] = J['spine'] + d('spine', 'head') * L['chest']
    J['neck'] = J['chest'] + d('chest', 'head') * L['neck']
    J['head'] = J['chest'] + d('chest', 'head') * (L['neck'] + 0.15)
    for x in 'lr':
        J[x + 'up'] = J['hips'] + d('hips', 'upperleg.' + x) * L['hip']
        J[x + 'knee'] = J[x + 'up'] + d('upperleg.' + x, 'lowerleg.' + x) * L['thigh']
        J[x + 'ankle'] = J[x + 'knee'] + d('lowerleg.' + x, 'foot.' + x) * L['shin']
        J[x + 'toe'] = J[x + 'ankle'] + d('foot.' + x, 'toes.' + x) * L['foot']
        J[x + 'sh'] = J['chest'] + d('chest', 'upperarm.' + x) * L['shoulder'] + np.array([0, -0.03, 0])
        J[x + 'el'] = J[x + 'sh'] + d('upperarm.' + x, 'lowerarm.' + x) * L['upper']
        J[x + 'wr'] = J[x + 'el'] + d('lowerarm.' + x, 'wrist.' + x) * L['fore']
    # keep the lowest point on the ground unless the figure is in the air
    low = min(J['lankle'][1], J['rankle'][1], J['ltoe'][1], J['rtoe'][1], J['hips'][1] - 0.1, J['head'][1] - 0.1)
    if h[1] * s < L['hipsY'] * 1.25:
        for p in J.values():
            p[1] += 0.075 - low
    rot = w(named['handslot.r'])[:3, :3]
    along = unit((rot / np.linalg.norm(rot, axis=0)) @ along_local)
    if clip.startswith('2H') or clip.startswith('Block'):       # the second hand really holds the handle
        want, S = J['rwr'] - along * 0.27, J['lsh']
        to = want - S
        dist = min(np.linalg.norm(to), L['upper'] + L['fore'] - 0.01)
        n = unit(to)
        x = (L['upper'] ** 2 - L['fore'] ** 2 + dist ** 2) / (2 * dist)
        r = math.sqrt(max(0.0, L['upper'] ** 2 - x * x))
        bend = J['lel'] - S
        bend = unit(bend - n * np.dot(bend, n))
        J['lel'] = S + n * x + bend * r
        J['lwr'] = S + n * dist
    up = unit(J['chest'] - J['spine'])
    side = J['lsh'] - J['rsh']
    side = unit(side - up * np.dot(side, up))
    fwd = unit(np.cross(side, up))
    head_up = unit(J['head'] - J['neck'])
    J['face'] = J['head'] + fwd * 0.15
    J['back'] = J['chest'] - fwd * 0.19 - up * 0.08
    for x, sgn in (('l', 1), ('r', -1)):
        J[x + 'eye'] = J['head'] + fwd * 0.14 + side * (0.062 * sgn) + head_up * 0.01
        J[x + 'wing'] = J['back'] + unit(side * sgn * 0.86 - fwd * 0.45 + up * 0.5)     # tip of a wing one unit long
        J[x + 'low'] = J['back'] + unit(side * sgn * 0.55 - fwd * 0.45 - up * 0.72)    # tip of the lower wing
        J[x + 'ant0'] = J['head'] + head_up * 0.14 + side * (0.06 * sgn) + fwd * 0.05
        J[x + 'ant1'] = J[x + 'ant0'] + head_up * 0.42 + side * (0.12 * sgn) + fwd * 0.12
        J[x + 'ant2'] = J[x + 'ant0'] + head_up * 0.5 + side * (0.46 * sgn) - fwd * 0.16
    J['butt'] = J['rwr'] - along * 0.45
    J['tip'] = J['rwr'] + along * 0.92
    J['lamp'] = J['hips'] - fwd * 0.3 - up * 0.12
    J['tail'] = J['hips'] - fwd * 0.55 - up * 0.55
    return J, fwd

POINTS = ['hips', 'spine', 'chest', 'neck', 'head', 'lup', 'lknee', 'lankle', 'ltoe', 'rup', 'rknee', 'rankle', 'rtoe',
          'lsh', 'lel', 'lwr', 'rsh', 'rel', 'rwr', 'face', 'back', 'leye', 'reye', 'lwing', 'rwing', 'llow', 'rlow',
          'lant0', 'lant1', 'lant2', 'rant0', 'rant1', 'rant2', 'butt', 'tip', 'lamp', 'tail']
CAMERA_HEIGHT = 2.1
VIEWS = {'back': (145, 1800 / 342), 'front': (-35, 1800 / 221)}      # (turn in degrees, distance)

def project(J, fwd, view):
    yaw, dist = VIEWS[view]
    c, s = math.cos(math.radians(yaw)), math.sin(math.radians(yaw))
    R = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    out = []
    for name in POINTS:
        x, y, z = R @ J[name]
        k = dist / (dist - z)
        out += [round(float(x * k), 3), round(float(CAMERA_HEIGHT + (y - CAMERA_HEIGHT) * k), 3), round(float(k), 3), round(float(z), 2)]
    out.append(round(float((R @ fwd)[2]), 2))      # how much the chest faces us
    return out

CLIPS = ['2H_Melee_Idle', '2H_Melee_Attack_Chop', '2H_Melee_Attack_Slice', '2H_Melee_Attack_Stab', 'Blocking', 'Block_Hit',
         'Dodge_Left', 'Dodge_Right', 'Hit_A', 'Hit_B', 'Death_A', 'Lie_StandUp', 'Cheer']
FPS = 24
anims = {a['name']: a for a in g['animations']}
out = {'fps': FPS, 'points': POINTS, 'clips': {}}
for clip in CLIPS:
    tr = tracks(anims[clip])
    dur = max(float(t[-1]) for _, _, t, _, _ in tr)
    frames = {'back': [], 'front': []}
    tips = []
    for i in range(int(math.ceil(dur * FPS)) + 1):
        J, fwd = skeleton(clip, pose_at(tr, min(i / FPS, dur)))
        tips.append(J['tip'].copy())
        for view in frames:
            frames[view].append(project(J, fwd, view))
    speed = [np.linalg.norm(tips[i] - tips[i - 1]) for i in range(1, len(tips))]
    strike = (int(np.argmax(speed)) + 1) / FPS if 'Attack' in clip else 0
    out['clips'][clip] = {'dur': round(dur, 3), 'strike': round(strike, 3), **frames}
    print(f'{clip:24s} {dur:5.2f}s strike {strike:.2f}')
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'))
