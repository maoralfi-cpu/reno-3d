#!/usr/bin/env python3
"""Inline vendor/three.min.js + room_spec.json + src/app.js into a single offline index.html."""
import json, os
D = os.path.dirname(os.path.abspath(__file__))
spec = json.load(open(f'{D}/room_spec.json'))
html = open(f'{D}/src/template.html').read()
html = (html.replace('__VERSION__', spec['version'])
            .replace('__SPEC__', json.dumps(spec, ensure_ascii=False))
            .replace('<script>__THREE__</script>', '<script>' + open(f'{D}/vendor/three.min.js').read() + '</script>')
            .replace('<script>__APP__</script>', '<script>' + open(f'{D}/src/app.js').read() + '</script>'))
open(f'{D}/index.html', 'w').write(html)
print('index.html', len(html) // 1024, 'KB')
