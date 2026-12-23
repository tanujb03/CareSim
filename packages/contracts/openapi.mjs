// pnpm openapi: writes openapi.json from the route list. A test fails when the file is old.
import { writeFileSync } from 'node:fs';
import { openApi } from './src/openapi.ts';

writeFileSync(new URL('openapi.json', import.meta.url), `${JSON.stringify(openApi(), null, 2)}\n`);
console.log('packages/contracts/openapi.json is written.');
