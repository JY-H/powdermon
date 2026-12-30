import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fetchResort } from './onthesnow.js';

const CONCURRENCY = 3;

/** Keeps the latest report per resort. A failed fetch keeps the last good report. */
export class Store {
  constructor({ resorts, file, fetcher = fetchResort }) {
    Object.assign(this, { resorts, file, fetcher });
    this.reports = {}; // id -> { data, fetchedAt, error }
    this.lastRefresh = 0;
    this.running = null;
  }

  async load() {
    try {
      const saved = JSON.parse(await readFile(this.file, 'utf8'));
      this.reports = saved.reports ?? {};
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
    const queue = [...this.resorts];
    const worker = async () => {
      for (let r; (r = queue.shift()); ) {
        try {
          const data = await this.fetcher(r.source);
          this.reports[r.id] = { data, fetchedAt: new Date().toISOString(), error: null };
        } catch (err) {
          console.warn(`${r.name}: ${err.message}`);
          this.reports[r.id] = { data: null, fetchedAt: null, ...this.reports[r.id], error: err.message };
        }
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    this.lastRefresh = Date.now();
    await mkdir(dirname(this.file), { recursive: true });
    await writeFile(`${this.file}.tmp`, JSON.stringify({ lastRefresh: this.lastRefresh, reports: this.reports }));
    await rename(`${this.file}.tmp`, this.file);
  }
}
