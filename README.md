# Powdermon

A local page that shows snow conditions, a 7-day snowfall forecast and webcam stills for the ski resorts I care about.

```bash
npm start
```

Then open http://localhost:8787. It needs Node 20 or later and has no dependencies.

## Changing the resorts

Edit `resorts.json` and restart. `source` is the `state/resort` part of the resort's OnTheSnow address, such as `utah/alta-ski-area`. `report` and `cams` are links to the resort's own pages; `cams` is optional.

## Trail maps

Each resort has a drawer with its own trail map and a second map that marks which trails are open. The second one is drawn from OpenStreetMap trail lines, because the resorts' painted maps have no positions to mark. Open trails are matched by name.

Trail-by-trail status needs a resort that publishes it openly. `trails` in `resorts.json` says which reader in `lib/trails.js` to use. Resorts without it show the trail lines unmarked.

To add a resort's trail lines, set `osm` to its boundary on OpenStreetMap and run `node tools/build-trails.js resort-id`. Trail lines are © OpenStreetMap contributors, under the ODbL.

## How it works

- Every 30 minutes the server reads each resort's OnTheSnow page, which carries the resort's own report. If a page can't be read, the last good report stays up with a warning.
- Webcam stills more than a day old are hidden.
- Reports are cached in `data/cache.json`.
- The server only answers on this computer. To reach it from a phone on the same Wi-Fi, start it with `HOST=0.0.0.0 npm start`. There is no password.
- `PORT` changes the port.

If every resort starts failing at once, OnTheSnow has probably changed its page layout; the parser is `lib/onthesnow.js`.

```bash
npm test
```
