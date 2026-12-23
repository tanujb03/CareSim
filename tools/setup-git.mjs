// Run once per copy of the repository: node tools/setup-git.mjs
// Ties this folder to Tanuj Bhide's name and GitHub account, and turns the guard on. Changes only this folder's git settings.
import { chmodSync } from 'node:fs';
import { git, OWNER, accountProblems } from './guard.mjs';
const set = (k, v) => git('config', '--local', k, v);
set('user.name', OWNER.name);
set('user.email', OWNER.email);
set('user.useConfigOnly', 'true');
set('core.hooksPath', '.githooks');
set('push.default', 'simple');
set('push.autoSetupRemote', 'true');
// Pushes use the account signed in to "gh", and no other saved password.
const key = 'credential.https://github.com.helper';
try { git('config', '--local', '--unset-all', key); } catch {}
git('config', '--local', '--add', key, '');
git('config', '--local', '--add', key, '!gh auth git-credential');
for (const h of ['pre-commit', 'commit-msg', 'pre-push']) try { chmodSync(new URL(`../.githooks/${h}`, import.meta.url), 0o755); } catch {}
const url = `https://github.com/${OWNER.repo}.git`;
try { git('remote', 'set-url', 'origin', url); } catch { git('remote', 'add', 'origin', url); }
const p = accountProblems();
console.log(`This folder now commits as ${OWNER.name} <${OWNER.email}>.`);
console.log(p.length ? `Before pushing: ${p[0]}` : `GitHub account confirmed: ${OWNER.login}.`);
