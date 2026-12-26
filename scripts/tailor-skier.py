"""After node scripts/build-skier.mjs, run Blender -b -t 4 -P scripts/tailor-skier.py."""
import bpy
import json
import math
import struct
from pathlib import Path

root = Path(__file__).resolve().parents[1]
asset = root / 'public/assets/skier-complete.glb'
raw = asset.read_bytes()
size = struct.unpack_from('<I', raw, 12)[0]
doc = json.loads(raw[20:20 + size])
payload = bytearray(raw[28 + size:])
if doc['asset'].get('extras', {}).get('tailored'):
    raise RuntimeError('Regenerate the base skier with node scripts/build-skier.mjs first')


def accessor(index):
    info = doc['accessors'][index]
    view = doc['bufferViews'][info['bufferView']]
    start = view.get('byteOffset', 0) + info.get('byteOffset', 0)
    return info, start, view


def band(distance, width):
    return math.exp(-(distance / width)**2)


def tailor(x, y, z):
    # glTF is Y up. Keep the inner thighs and the boot openings clear.
    side = 1 if x >= 0 else -1
    u = abs(x)
    if y < .86:
        outside = max(0, min(1, (u - .13) / .1))
        drape = .016*band(y-.39, .13) + .012*band(y-.69, .12)
        knee = band(y-.51-.11*z, .045)
        x += side*outside*(drape-.006*knee)
        z += (.013*knee-.008*band(y-.40, .07))*band(u-.14, .14)
    elif u > .30 and y > 1.23:
        # Ease at the elbow and a narrow elastic cuff.
        sleeve = band(u-.47, .115)
        cuff = band(u-.628, .023)
        ease = min(1, max(0, (u-.30)/.08))
        taper = ease*(.15+.09*cuff)
        y += (1.445-y)*taper - .012*sleeve*ease
        z += (-.065-z)*taper
        z += (z+.065)*(.055*sleeve-.095*cuff)*ease
    else:
        # A dropped rear hem, curved waist and a folded hood resting on the back.
        back = min(1, max(0, (-z-.04)/.10))
        y -= .034*back*band(y-.90, .078)*band(x,.24)
        z -= .023*back*band(y-1.44,.067)*band(x,.145)
        x *= 1-.032*band(y-1.14,.09)
    return x,y,z


def shape(name):
    node = next(n for n in doc['nodes'] if n.get('name') == name)
    primitive = doc['meshes'][node['mesh']]['primitives'][0]
    position, offset, view = accessor(primitive['attributes']['POSITION'])
    assert position['componentType'] == 5126 and view.get('byteStride',12)==12
    points = [tailor(*struct.unpack_from('<3f', payload, offset+12*i)) for i in range(position['count'])]
    indices, start, _ = accessor(primitive['indices'])
    fmt = {5123:'H',5125:'I'}[indices['componentType']]
    ids = struct.unpack_from(f"<{indices['count']}{fmt}",payload,start)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], list(zip(ids[::3],ids[1::3],ids[2::3])))
    mesh.update()
    # Preserve the original vertex order, inverse bind matrices and custom equipment sockets.
    for attr, values in [('POSITION',points),('NORMAL',[tuple(v.normal) for v in mesh.vertices])]:
        spec, start, view = accessor(primitive['attributes'][attr])
        assert view.get('byteStride',12)==12 and len(values)==spec['count']
        for i,value in enumerate(values):
            struct.pack_into('<3f',payload,start+12*i,*value)
        spec['min'] = list(map(min,zip(*values)))
        spec['max'] = list(map(max,zip(*values)))
    if name == 'Unified ski suit':
        colors, start, view = accessor(primitive['attributes']['COLOR_0'])
        assert colors['componentType']==5126
        for i,(x,y,z) in enumerate(points):
            u=abs(x)
            if y>1.345+.075*u or (u>.52 and y>1.2):
                tint=(.022,.063,.115)
                if .52<u<.555:
                    tint=(.67,.81,.87)
                struct.pack_into('<3f',payload,start+i*view.get('byteStride',12),*tint)
        colors.pop('min',None)
        colors.pop('max',None)
    bpy.data.meshes.remove(mesh)


bpy.ops.wm.read_factory_settings(use_empty=True)
shape('Unified ski suit')
shape('Jacket seams and pockets')
doc['asset'].setdefault('extras',{})['tailored'] = True
header = json.dumps(doc,separators=(',',':')).encode()
header += b' '*(-len(header)%4)
result = struct.pack('<4sIII4s',b'glTF',2,28+len(header)+len(payload),len(header),b'JSON')
result += header+struct.pack('<I4s',len(payload),b'BIN\0')+payload
temporary = asset.with_suffix('.tailored.glb')
temporary.write_bytes(result)
bpy.ops.import_scene.gltf(filepath=str(temporary))
assert any(o.type=='ARMATURE' and len(o.data.bones)>=60 for o in bpy.context.scene.objects)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(root.parent/'Crystal-Skier.blend'),compress=True)
temporary.replace(asset)
