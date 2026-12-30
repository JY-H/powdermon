import assert from 'node:assert/strict';
import test from 'node:test';
import { collectStatus } from '../build.js';
import { parseTrails } from '../lib/trails.js';
import { readSensors, readWeather, sum } from '../public/conditions.js';
import { matchTrails } from '../public/match.js';
import { degrees, lineStats, uphill } from '../public/slope.js';

test('splits weather at today', () => {
  const time = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'];
  const w = readWeather({ daily: { time, snowfall_sum: [1, 2.25, null, 4], temperature_2m_max: time.map(() => 30), temperature_2m_min: time.map(() => 10) } }, '2026-12-30');
  assert.deepEqual(w.past.map((d) => d.date), time.slice(0, 2));
  assert.equal(sum(w.past), 3.3);
  assert.equal(sum(w.next), 4);
});

test('takes the last real sensor reading and skips silent sensors', () => {
  const values = [{ date: '2026-12-28', value: 31 }, { date: '2026-12-29', value: 30 }, { date: '2026-12-30', value: null }];
  assert.deepEqual(readSensors([{ stationTriplet: 'a', data: [{ values }] }, { stationTriplet: 'b', data: [] }]), { a: { inches: 30, date: '2026-12-29' } });
});

test('measures gradient downhill whichever way the line was drawn', () => {
  const elev = [500, 480, 460, 400, 340, 280, 220, 160, 150, 140, 130]; // 1,000 m long, steep in the middle
  const down = lineStats({ elev, length: 1000 });
  assert.deepEqual(lineStats({ elev: [...elev].reverse(), length: 1000 }), down);
  assert.equal(down.average, 37);
  assert.equal(down.steepest, 60);
  assert.equal(down.drop, 1214);
  assert.equal(degrees(100), 45);
  assert.equal(lineStats({}), null);
});

test('matches trail names that the two sources write differently', () => {
  const list = [
    { name: 'East Fall - Upper', status: 'open' }, { name: 'East Fall - Lower', status: 'closed' },
    { name: 'Whiteway', status: 'open' }, { name: 'Cruiser', status: 'hold' }, { name: 'Secret', status: 'open' },
  ];
  const { statuses, unmapped } = matchTrails(['Upper East Fall', 'East Fall', 'White Way', 'Lower Cruiser', 'Middle East Fall', null], list);
  assert.deepEqual(statuses, { 'Upper East Fall': 'open', 'East Fall': 'partly open', 'White Way': 'open', 'Lower Cruiser': 'hold' });
  assert.deepEqual(unmapped.map((t) => t.name), ['Secret']);
});

test('reads trail lists, leaves out lifts, and refuses a page without a list', () => {
  const row = (n, s) => `<span class="snow-dashboard__status-name">${n}</span></div><div class="circle-status ${s}">`;
  assert.deepEqual(parseTrails('windham', row('Whisper Run', 'open') + row('What&#8217;s Next', 'closed') + row('Westside Six (F-Lift)', 'open')),
    [{ name: 'Whisper Run', status: 'open' }, { name: 'What’s Next', status: 'closed' }]);
  const item = (kind, name, status) => `<article class="SnowReport-${kind} SnowReport-feature"><h3 class="t">${name}</h3><span class="SnowReport-item-status"><i></i><span class="SnowReport-sr-label">${status}</span></span><span class="SnowReport-sr-label">Groomed</span></article>`;
  assert.deepEqual(parseTrails('camelback', [item('Lift', 'Meadows', 'Closed'), item('Trail', 'Meadows', 'Open'), item('Trail', 'Marjie&#039;s Delight', 'Closed')].join('\n')),
    [{ name: 'Meadows', status: 'open' }, { name: "Marjie's Delight", status: 'closed' }]);
  assert.throws(() => parseTrails('windham', '<html></html>'), /No trails/);
});

test('a failed status check keeps the earlier list and says so', async () => {
  const resorts = [{ id: 'a', name: 'A', trails: {} }, { id: 'b', name: 'B' }];
  const earlier = { a: { trails: [{ name: 'X', status: 'open' }], checkedAt: '2026-12-29T12:00:00Z', error: null } };
  const status = await collectStatus(resorts, earlier, async () => { throw new Error('down'); });
  assert.deepEqual(status, { a: { ...earlier.a, error: 'down' } });
});

test('finds which way is up the mountain, whichever way a trail was drawn', () => {
  // Two trails climb south, one drawn from the bottom and one from the top; a small one climbs north.
  const trails = [
    { line: [[-111, 40.02], [-111, 40]], elev: [2000, 2500] },
    { line: [[-111, 40], [-111, 40.02]], elev: [2500, 2000] },
    { line: [[-111, 40], [-111, 40.01]], elev: [2400, 2500] },
    { area: true, line: [[-111, 40], [-110, 41]] },
  ];
  const { bearing, share } = uphill(trails);
  assert.equal(Math.round(Math.abs(bearing)), 180);
  assert.equal(share.toFixed(2), '0.91');
  assert.deepEqual(uphill([]), { bearing: 0, share: 0 });
});
