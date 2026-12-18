# Converts the SatisfactoryTools data.json dump into the compact table embedded in index.html
import json, sys
d = json.load(open(sys.argv[1]))
R = [r for r in d['recipes'].values() if r['inMachine'] and r['producedIn']]
# Alternates whose in-game name has no 'Alternate:' prefix, so the source dump does not flag them
for r in R:
    if r['name'] in ('Pure Aluminum Ingot',): r['alternate'] = True
    if r['name'] in ('Turbofuel', 'Alternate: Turbofuel'): r['alternate'] = False  # MAM research, not a hard drive alternate
R.sort(key=lambda r: (r['alternate'], r['name']))
raw = [r['item'] for r in d['resources'].values()]
ids = []
def iid(c):
    if c not in ids: ids.append(c)
    return ids.index(c)
for c in raw: iid(c)
blds = []
recs = []
for r in R:
    b = r['producedIn'][0]
    if b not in blds: blds.append(b)
    meta = d['buildings'][b]['metadata']
    p = (r['minPower'] + r['maxPower']) / 2 if r['isVariablePower'] and r['maxPower'] > 1 else meta['powerConsumption']
    f = 60.0 / r['time']
    q = lambda l: [[iid(x['item']), round(x['amount'] * f, 4)] for x in l]
    recs.append([r['name'].replace('Alternate: ', ''), 1 if r['alternate'] else 0, blds.index(b), q(r['ingredients']), q(r['products']), p])
gens = {'Desc_GeneratorCoal_C': ('Coal-Powered Generator', 45), 'Desc_GeneratorFuel_C': ('Fuel-Powered Generator', 0), 'Desc_GeneratorNuclear_C': ('Nuclear Power Plant', 240)}
genrecs = []
for g in d['generators'].values():
    if g['className'] not in gens: continue
    bname, water = gens[g['className']]
    for f in g['fuels']:
        if f['item'] not in ids: continue
        mw = g['powerProduction']
        burn = mw * 60.0 / d['items'][f['item']]['energyValue']
        ins = [[iid(f['item']), round(burn, 4)]]
        if water: ins.append([iid('Desc_Water_C'), water])
        outs = [[-1, mw]]
        if f['byproduct']: outs.append([iid(f['byproduct']), round(burn * f['byproductAmount'], 4)])
        genrecs.append(['Burn ' + d['items'][f['item']]['name'], 0, bname, ins, outs, 0])
items = [[d['items'][c]['name'], d['items'][c]['sinkPoints'], 1 if d['items'][c]['liquid'] else 0] for c in ids]
items.append(['Power', 0, 0])
bn = [d['buildings'][b]['name'] for b in blds]
for g in genrecs:
    if g[2] not in bn: bn.append(g[2])
    g[2] = bn.index(g[2])
    for o in g[4]:
        if o[0] == -1: o[0] = len(items) - 1
    recs.append(g)
out = {'raw': len(raw), 'items': items, 'buildings': bn, 'recipes': recs}
json.dump(out, open(sys.argv[2], 'w'), separators=(',', ':'))
print(len(items), len(recs), [i[0] for i in items[:13]])
