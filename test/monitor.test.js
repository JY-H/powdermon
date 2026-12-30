import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { extractResort, normalize } from '../lib/onthesnow.js';
import { matchTrails } from '../lib/match.js';
import { Store } from '../lib/store.js';
import { parseTrails } from '../lib/trails.js';

const NOW = Date.parse('2026-12-30T16:00:00Z');
const cam = (date, image = 'https://ots-webcams.s3.amazonaws.com/1/2/xl.jpg') => ({ title: ' Peak ', date, image });
const raw = (over = {}) => ({
  title: 'Test "Peak" {x}',
  snow: { base: 0, middle: null, summit: 93.98, last24: 2.54, last48: 25.4, last72: null },
  lifts: { open: 3, total: 8 },
  runs: { open: null, total: 60 },
  status: { openFlag: 1, openingDate: '2026-11-25' },
  updatedAt: '2026-12-30T12:00:00+00:00',
  currentWeather: { summit: { min: -10, max: 0 } },
  recent: [{ date: '2026-12-30', snow: 2.54 }],
  forecast: [{ date: '2026-12-31', snow: 34.6 }],
  webcams: [],
  ...over,
});

test('extracts the resort from data split across script chunks', () => {
  const flight = `x:{"fullResort":${JSON.stringify(raw())},"after":1}`;
  const cut = flight.indexOf('snow');
  const html = [flight.slice(0, cut), flight.slice(cut)]
    .map((s) => `<script>self.__next_f.push(${JSON.stringify([1, s])})</script>`).join('');
  assert.deepEqual(extractResort(html), raw());
});

test('a page without resort data is an error, not an empty report', () => {
  assert.throws(() => extractResort('<html></html>'), /No resort data/);
});

test('converts units and keeps missing values missing', () => {
  const r = normalize(raw(), NOW);
  assert.equal(r.new24, 1);
  assert.equal(r.new48, 10);
  assert.equal(r.new72, null);
  assert.equal(r.runs.open, null);
  assert.equal(r.forecast[0].inches, 13.6);
  assert.deepEqual(r.summitTemp, { low: 14, high: 32 });
});

test('drops a zero depth only when another level has snow', () => {
  assert.deepEqual(normalize(raw(), NOW).depth, { summit: 37 });
  assert.deepEqual(normalize(raw({ snow: { base: 0, middle: null, summit: null } }), NOW).depth, { base: 0 });
  assert.deepEqual(normalize(raw({ snow: { base: null } }), NOW).depth, {});
});

test('hides stale webcam images and images from other hosts', () => {
  const webcams = [cam('2026-07-06T20:00:00Z'), cam('2026-12-30T15:30:00Z'), cam('2026-12-30T15:30:00Z', 'https://example.com/a.jpg')];
  const { cams } = normalize(raw({ webcams }), NOW);
  assert.equal(cams.length, 1);
  assert.equal(cams[0].title, 'Peak');
});

test('a failed fetch keeps the last good report and records the error', async () => {
  const file = join(await mkdtemp(join(tmpdir(), 'snow-')), 'cache.json');
  let fail = false;
  const fetcher = async () => { if (fail) throw new Error('down'); return { new24: 5 }; };
  const store = new Store({ resorts: [{ id: 'a', name: 'A', source: 's' }], file, fetcher });
  await store.refresh();
  fail = true;
  await store.refresh();
  assert.equal(store.reports.a.data.new24, 5);
  assert.equal(store.reports.a.error, 'down');
  assert.equal(JSON.parse(await readFile(file, 'utf8')).reports.a.data.new24, 5);
});

test('matches trail names that the two sources write differently', () => {
  const list = [
    { name: 'East Fall - Upper', status: 'open' }, { name: 'East Fall - Lower', status: 'closed' },
    { name: 'Whiteway', status: 'open' }, { name: 'Cruiser', status: 'hold' }, { name: 'Secret', status: 'open' },
  ];
  const { statuses, unmapped, onMap } = matchTrails(['Upper East Fall', 'East Fall', 'White Way', 'Lower Cruiser', 'Middle East Fall', null], list);
  assert.deepEqual(statuses, { 'Upper East Fall': 'open', 'East Fall': 'partly open', 'White Way': 'open', 'Lower Cruiser': 'hold' });
  assert.deepEqual(unmapped.map((t) => t.name), ['Secret']);
  assert.deepEqual(onMap.Whiteway, ['White Way']);
});

test('reads trail lists and refuses a page without one', () => {
  const powdr = JSON.stringify([
    { name: 'Far East', status: 'expected', season: 'winter', type: 'alpine_trail', include: true },
    { name: 'Bike', status: 'open', season: 'summer', type: 'mountain_bike_trail', include: true },
  ]);
  assert.deepEqual(parseTrails('powdr', powdr), [{ name: 'Far East', status: 'closed' }]);
  const row = (n, s, type = 'alpine_trail') => `<div class="trail-row" data-type="${type}" data-trail-status="${s}"><b></b><span class="trail-name">${n}</span></div>`;
  assert.deepEqual(parseTrails('killington', row('Bob&#8217;s', 'open') + row('Cat', 'hold') + row('Skin track', 'open', 'uphill_trail')), [{ name: 'Bob’s', status: 'open' }, { name: 'Cat', status: 'hold' }]);
  assert.throws(() => parseTrails('killington', '<html></html>'), /No trails/);
});
