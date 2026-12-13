import { createRequire } from 'node:module';
const require = createRequire('/home/user/process4/service/package.json');
const { Miniflare } = require('miniflare');
const dir = '/tmp/claude-0/s/370817698961/scratchpad/store-plan/pitr';
const mf = new Miniflare({ modules: true, scriptPath: `${dir}/worker.js`, modulesRoot: dir, compatibilityDate: '2025-09-01', durableObjects: { OBJ: { className: 'P', useSQLite: true } } });
await mf.ready; console.log(await (await mf.dispatchFetch('http://x/')).text()); await mf.dispose();
