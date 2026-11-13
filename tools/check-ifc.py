"""Checks an IFC file with ifcopenshell, a separate IFC toolkit: schema and EXPRESS rule validation, geometry for every product, and a list of what each product is, where it is and which storey holds it.
Usage:  python -m venv /tmp/ifcenv && /tmp/ifcenv/bin/pip install ifcopenshell pytest
        node tools/make-sample-ifc.mjs /tmp/sample.ifc && /tmp/ifcenv/bin/python tools/check-ifc.py /tmp/sample.ifc
Exit code 1 if validation reports anything or a product has no geometry."""
import logging, sys
import ifcopenshell, ifcopenshell.geom, ifcopenshell.validate as validate, ifcopenshell.util.element as ue

f = ifcopenshell.open(sys.argv[1]); print('schema', f.schema)
class Collect(logging.Handler):
    def __init__(s): super().__init__(); s.m = []
    def emit(s, r): s.m.append(r.getMessage())
log = logging.getLogger('ifc'); h = Collect(); log.addHandler(h); log.setLevel(logging.INFO)
validate.validate(f, log, express_rules=True); print(len(h.m), 'validation messages'); [print(' ', m[:240]) for m in h.m[:20]]
st = ifcopenshell.geom.settings(); st.set('use-world-coords', True); bad = 0
for e in f.by_type('IfcProduct'):
    if e.is_a() in ('IfcSite', 'IfcBuilding', 'IfcBuildingStorey') or not e.Representation: continue
    try:
        v = ifcopenshell.geom.create_shape(st, e).geometry.verts; cont = ue.get_container(e)
        print('%-22s %-28s storey=%-10s x[%.2f,%.2f] y[%.2f,%.2f] z[%.2f,%.2f] m' % (e.is_a(), e.Name, cont.Name if cont else '-', min(v[0::3]), max(v[0::3]), min(v[1::3]), max(v[1::3]), min(v[2::3]), max(v[2::3])))
    except Exception as ex: bad += 1; print('NO GEOMETRY', e.is_a(), e.Name, ex)
sys.exit(1 if h.m or bad else 0)
