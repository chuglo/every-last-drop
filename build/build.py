# Assembles ../index.html from template.html + core.js + data.json
import os
d = os.path.dirname(os.path.abspath(__file__))
r = lambda n: open(os.path.join(d, n), encoding='utf-8').read()
html = r('template.html').replace('/*DATA*/null', r('data.json')).replace('/*CORE*/', r('core.js'))
open(os.path.join(d, '..', 'index.html'), 'w', encoding='utf-8').write(html)
print(len(html))
