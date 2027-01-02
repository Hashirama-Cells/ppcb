// node test/all.mjs : every test, the timing one alone at the end so that nothing disturbs it.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
const dir = new URL('.', import.meta.url).pathname, files = readdirSync(dir).filter(f => f.endsWith('.test.mjs') && f !== 'cost.test.mjs').map(f => dir + f), t0 = Date.now();
const run = (...a) => spawnSync(process.execPath, ['--test', '--test-reporter=spec', ...a], { stdio: 'inherit' }).status;
const bad = run('--test-concurrency=4', ...files) | run(dir + 'cost.test.mjs');
console.log(`${bad ? 'NOT ALL PASSED' : 'all passed'}, ${((Date.now() - t0) / 1000).toFixed(0)} s`); process.exit(bad ? 1 : 0);
