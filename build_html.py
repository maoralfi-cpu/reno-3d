#!/usr/bin/env python3
"""Compose the combined scene and inline Three.js + app.js into one offline index.html."""
import json, os
from compose_spec import compose

D = os.path.dirname(os.path.abspath(__file__))
THREE = open(f'{D}/vendor/three.min.js').read()
APP = open(f'{D}/src/app.js').read()
TPL = open(f'{D}/src/template.html').read()

spec = compose(D)
html = (TPL.replace('__TITLE__', 'גן יבנה – שירותים וחדר כביסה · תלת-ממד')
           .replace('__HEADING__', 'שירותים וחדר כביסה – גן יבנה')
           .replace('__BLURB__', 'דגם משותף בקנה מידה אמיתי: חדר השירותים, הדלת האחורית, הריצוף בחצר (<span dir="ltr">210×280</span>) וחדר הכביסה החיצוני. כתום = ניחוש.')
           .replace('__VERSION__', spec['version'])
           .replace('__SPEC__', json.dumps(spec, ensure_ascii=False))
           .replace('<script>__THREE__</script>', '<script>' + THREE + '</script>')
           .replace('<script>__APP__</script>', '<script>' + APP + '</script>'))
out = f'{D}/index.html'
open(out, 'w').write(html)
print('index.html', len(html) // 1024, 'KB', 'v' + spec['version'])
