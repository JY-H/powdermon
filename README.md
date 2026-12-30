# Powdermon

Snow, forecasts and trail maps for the ski resorts I care about: https://jy-h.github.io/powdermon/

## Running it here

```bash
npm start
```

Then open http://localhost:8787. It needs Node 20 or later and has no dependencies. `npm test` runs the tests, and `PORT` changes the port.

## How it works

The page is plain files in `public/`. The visitor's browser loads the numbers itself:

- **Snowfall and forecast:** [Open-Meteo](https://open-meteo.com/), for a point near the top of each mountain. Past snowfall is the weather model's estimate, not the resort's measurement. Open-Meteo is free for non-commercial use.
- **Snow depth:** the nearest [USDA SNOTEL](https://www.nrcs.usda.gov/wps/portal/wcc/home/) sensor, for western resorts that have one close by.

`build.js` copies `public/` to `dist/` and adds `status.json`, which says which trails are open. GitHub Actions runs it on every push and hourly during lift hours, then publishes `dist/`. If a resort's page can't be read, its last list stays up with a warning. GitHub pauses scheduled workflows in a public repository after 60 days without activity; turn it back on under Actions.

## Which trails are open

Only Alta, Snowbasin, Windham and Camelback are marked. Many resorts publish a list but forbid automated reading in their terms, and OnTheSnow does too, so they aren't used. Read a resort's terms before adding a reader to `lib/trails.js`, and get its permission if they rule it out.

## Webcams

`live` in `public/resorts.json` lists a resort's cameras, shown on its card. They load only near the screen, muted. YouTube's rules let only one of its players start by itself, so the page starts the one nearest the middle, and "Play all" starts the rest when a visitor asks. Snowbasin's player waits for a click because the resort has autoplay turned off. `type` is `wetmet`, `hdrelay` or `image`; without one, `id` is a video on the resort's own YouTube channel. If a resort restarts a YouTube stream, its ID changes and needs updating from the channel's Live tab.

Resorts whose terms or camera provider rule out showing webcams on other sites only get a link.

## Trail maps

`node tools/build-trails.js resort-id` downloads a resort's trails and lifts from OpenStreetMap and works out slopes from open elevation data. Set `osm` for the resort in `public/resorts.json` first, and use `rename` for trail names misspelled on OpenStreetMap. OpenStreetMap's difficulty scale is converted like this: novice and easy are green, intermediate is blue, advanced is black, and expert and freeride are double black.

A map opens turned so that most of the skiing, counted by vertical drop, runs down it (`uphill` in `public/slope.js`).

The steepest stretch is measured over about 100 m (330 ft), so a short pitch can be steeper than the number shown.

Trail data © OpenStreetMap contributors, under the [ODbL](https://opendatacommons.org/licenses/odbl/). Elevation is from [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), which uses USGS 3DEP data in the United States.
