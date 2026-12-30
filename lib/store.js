import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fetchResort } from './onthesnow.js';
import { fetchDailySheet, fetchTrails } from './trails.js';

const CONCURRENCY = 3;

/** Keeps the latest report per resort. A failed fetch keeps the last good report. */
export class Store {
  constructor({ resorts, file, fetcher = fetchResort, trailFetcher = fetchTrails, sheetFetcher = fetchDailySheet }) {
    Object.assign(this, { resorts, file, fetcher, trailFetcher, sheetFetcher });
    this.reports = {}; // id -> { data, fetchedAt, error }
    this.trails = {}; // id -> the same, where data is a trail list or a picture address
    this.lastRefresh = 0;
    this.running = null;
  }

  async load() {
    try {
      const saved = JSON.parse(await readFile(this.file, 'utf8'));
      this.reports = saved.reports ?? {};
      this.trails = saved.trails ?? {};
      this.lastRefresh = saved.lastRefresh ?? 0;
    } catch (err) {
      if (err.code !== 'ENOENT') console.warn(`Ignoring unreadable cache: ${err.message}`);
    }
  }

  /** Refresh every resort. Calls made during a refresh share it. */
  refresh() {
    this.running ??= this.#refresh().finally(() => { this.running = null; });
    return this.running;
  }

  async #refresh() {
    const jobs = this.resorts.flatMap((r) => [
      [this.reports, r, () => this.fetcher(r.source)],
      ...(r.trails ? [[this.trails, r, () => this.trailFetcher(r.trails)]] : []),
      ...(r.dailySheet ? [[this.trails, r, () => this.sheetFetcher(r.dailySheet)]] : []),
    ]);
    const worker = async () => {
      for (let job; (job = jobs.shift()); ) {
        const [saved, r, run] = job;
        try {
          saved[r.id] = { data: await run(), fetchedAt: new Date().toISOString(), error: null };
        } catch (err) {
          console.warn(`${r.name}: ${err.message}`);
          saved[r.id] = { data: null, fetchedAt: null, ...saved[r.id], error: err.message };
        }
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    this.lastRefresh = Date.now();
    await mkdir(dirname(this.file), { recursive: true });
    await writeFile(`${this.file}.tmp`, JSON.stringify({ lastRefresh: this.lastRefresh, reports: this.reports, trails: this.trails }));
    await rename(`${this.file}.tmp`, this.file);
  }
}
