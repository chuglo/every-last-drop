# Every Last Drop

An input-first production planner for the game Satisfactory. Enter the resource nodes or item rates you have, and it ranks everything you can make and draws the build with the highest possible output: buildings, clock speeds, belts and pipes, splitters and mergers, power, Power Shards and Somersloops.

It also works the other way round: pick an item and a rate, and it works out the raw resources and the build that makes it, spending the scarcest resources most carefully.

A second page, Load balancers, shows drawn examples of even splits (1 to 2 up to 1 to 12), multi-belt balancers, manifolds and overflow.

Open `index.html` in a browser. It is a single self-contained file.

## Changing it

`index.html` is generated. Edit the sources in `build/` and rebuild:

    python3 build/build.py

- `build/template.html`: page, styles and interface code
- `build/core.js`: recipe data model and the solver (a small simplex)
- `build/data.json`: compact recipe table, checked against game version 1.2
- `build/make_data.py`: regenerates `data.json` from the SatisfactoryTools `data.json` dump
- `build/test.js`: `node build/test.js` runs the solver on a few cases

Recipe data comes from the community SatisfactoryTools dataset (github.com/greeny/SatisfactoryTools). Unofficial fan tool.
