#!/usr/bin/env python3
"""Merge toilet room_spec.json + laundry_spec.json into one combined scene spec."""
import copy, json, os

HERE = os.path.dirname(os.path.abspath(__file__))


def compose(here=HERE):
    toilet = json.load(open(os.path.join(here, 'room_spec.json')))
    laundry = json.load(open(os.path.join(here, 'laundry_spec.json')))
    toilet = copy.deepcopy(toilet)
    laundry = copy.deepcopy(laundry)
    # Open the back door so the yard and laundry are reachable.
    for w in toilet['walls']:
        for op in w.get('openings') or []:
            if op.get('id') == 'door_out':
                # Maor 26.11: inward, hinge on the wall (east) side, not toward the toilet
                op['hinge'] = 'end'
                op['swing'] = 'in'
                op['open_deg'] = 90

    site = dict(laundry['site'])
    site.pop('toilet', None)

    pv = site['paving']
    walk = {
        'polygons': [
            toilet['room']['floor_outline'],
            # door threshold (interior face y=2.50 to paving y=2.62)
            [[0.76, 2.48], [1.56, 2.48], [1.56, 2.64], [0.76, 2.64]],
            # paved strip + laundry interior
            [[pv['x0'] + 0.02, pv['y0']], [pv['x1'] - 0.02, pv['y0']],
             [pv['x1'] - 0.02, 5.39], [pv['x0'] + 0.02, 5.39]],
        ],
        'clearance': 0.12,
        'ignore_outline_edges': True,
    }

    # Drop keys that belong on the combined root, not on a room.
    def room_entry(spec, rid, label, kind):
        r = {k: v for k, v in spec.items()
             if k not in ('site', 'view', 'walk', 'shots', 'version', 'sources')}
        r['id'] = rid
        r['label'] = label
        r['kind'] = kind
        return r

    return {
        'name': 'גן יבנה – שירותים וחדר כביסה',
        'version': toilet['version'],
        'units': 'meters',
        'coords': toilet['coords'],
        'sources': list(dict.fromkeys((toilet.get('sources') or []) + (laundry.get('sources') or []))),
        'rooms': [
            room_entry(toilet, 'toilet', 'שירותים', 'interior'),
            room_entry(laundry, 'laundry', 'כביסה', 'light'),
        ],
        'site': site,
        'views': {
            'site': {
                'center': [1.16, 2.8, 0.15],
                'orbit': {'th': 1.45, 'ph': 0.28, 'r': 13},
                'fp': {'x': 0.60, 'y': 3.20, 'yaw': 0.0, 'pitch': -0.05},
            },
            'toilet': {
                'center': [0.85, 1.35, 0.4],
                'orbit': {'th': -1.40, 'ph': 0.52, 'r': 4.8},
                'fp': {'x': 1.15, 'y': 1.85, 'yaw': 3.2, 'pitch': -0.15},
            },
            'laundry': {
                'center': [1.16, 4.50, 0.6],
                'orbit': {'th': 1.35, 'ph': 0.58, 'r': 4.2},
                'fp': {'x': 0.58, 'y': 3.50, 'yaw': 0.08, 'pitch': -0.08},
            },
        },
        'view': {
            'center': [1.16, 2.8, 0.15],
            'orbit': {'th': 1.45, 'ph': 0.28, 'r': 13},
            'orbit_min': 1.4,
            'orbit_max': 20,
            'fp': {'x': 0.60, 'y': 3.20, 'yaw': 0.0, 'pitch': -0.05},
        },
        'walk': walk,
        'shots': [
            {
                'id': '01_site_overview',
                'loc': [1.16, -0.4, 12.5],
                'target': [1.16, 2.9, 0],
                'lens': 28,
                'hide_ceiling': True,
                'res': [1080, 1350],
            },
            {
                'id': '02_laundry_interior',
                'loc': [1.05, 3.92, 1.45],
                'target': [1.16, 5.30, 0.95],
                'lens': 22,
                'hide_ceiling': False,
                'res': [1080, 1350],
            },
            {
                'id': '03_toilet',
                'loc': [1.55, 1.45, 1.55],
                'target': [0.15, 1.60, 0.70],
                'lens': 14,
                'hide_ceiling': False,
                'res': [1080, 1350],
            },
            {
                'id': '04_vitrine_front',
                'loc': [0.85, 2.66, 1.48],
                'target': [1.16, 3.90, 1.05],
                'lens': 16,
                'hide_ceiling': False,
                'res': [1080, 1350],
            },
        ],
        'dimensions': (toilet.get('dimensions') or []) + (laundry.get('dimensions') or []),
        'guesses': (toilet.get('guesses') or []) + (laundry.get('guesses') or []),
        'known': (toilet.get('known') or []) + (laundry.get('known') or []),
        'omitted': (toilet.get('omitted') or []) + (laundry.get('omitted') or []),
    }


def write(path=None, here=HERE):
    spec = compose(here)
    path = path or os.path.join(here, 'combined_spec.json')
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(spec, f, ensure_ascii=False, indent=1)
    return spec, path


if __name__ == '__main__':
    spec, path = write()
    print(path, 'v' + spec['version'], 'rooms', [r['id'] for r in spec['rooms']])
