// One guard for every way work can leave this computer. Used by .githooks and by CI.
// Rule: all GitHub activity is Tanuj Bhide's, through account tanujb03, with no AI trailers.
// Source: docs/02-system-design.md, section 4.4.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

export const OWNER = {
  name: 'Tanuj Bhide',
  login: 'tanujb03',
  email: '184581777+tanujb03@users.noreply.github.com',
  repo: 'tanujb03/CareSim',
};

const BAD_MESSAGE = [
  [/^\s*co-?authored-by\s*:/im, 'a Co-Authored-By line'],
  [/^\s*(claude|anthropic|ai)[\w-]*\s*:\s*\S*https?:/im, 'an AI session link'],
  [/^\s*(claude|anthropic)-[\w-]+\s*:/im, 'a Claude trailer'],
  [/^\s*(assisted|generated|made|written|created)-(by|with)\s*:/im, 'an "assisted by" trailer'],
  [/\b(generated|co-?written|co-?authored|made|created|written|built|assisted)\s+(with|by|using)\s+\[?\s*(claude|anthropic|chatgpt|copilot|an? ai\b|ai\b)/i, 'an AI credit'],
  [/noreply@anthropic\.com/i, 'an Anthropic address'],
  [/https?:\/\/(www\.)?claude\.(ai|com)/i, 'a Claude link'],
  [/\u{1F916}/u, 'a robot sign'],
];
export const messageProblems = (text) => BAD_MESSAGE.filter(([re]) => re.test(text)).map(([, what]) => what);

const PRIVATE_PATH = [
  [/^private\//i, 'private files'],
  [/^Claude outputs\//i, 'chat exports'],
  [/(^|\/)\.env(?!\.example$)(\.|$)/i, 'a settings file with secrets'],
  [/\.(pem|key|p12|pfx)$/i, 'a key file'],
  [/(^|\/)(id_rsa|id_ed25519|credentials\.json|service-account.*\.json)$/i, 'a credentials file'],
  [/^\.claude\/settings\.local\.json$/i, 'personal settings'],
];
export const pathProblems = (paths) =>
  paths.flatMap((p) => PRIVATE_PATH.filter(([re]) => re.test(p)).map(([, what]) => `${p} (${what})`));

const SECRET = [
  [/\bgh[pousr]_[A-Za-z0-9]{36,}/, 'GitHub token'],
  [/\bgithub_pat_[A-Za-z0-9_]{50,}/, 'GitHub token'],
  [/\bsk-[A-Za-z0-9_-]{24,}/, 'API key'],
  [/\bgsk_[A-Za-z0-9]{30,}/, 'Groq key'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, 'Google key'],
  [/\bhf_[A-Za-z0-9]{30,}/, 'Hugging Face token'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'AWS key'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
  [/mongodb(\+srv)?:\/\/[^\s:/@"'<>{}$]+:(?!<|\$|\{|password|pass\b|example)[^\s@"']{6,}@/i, 'database password'],
];
export const secretProblems = (text) => SECRET.filter(([re]) => re.test(text)).map(([, what]) => what);

export const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
const lines = (s) => s.split('\0').filter(Boolean);
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const isOwner = (name, email) => name.trim() === OWNER.name && same(email, OWNER.email);
const isGitHubMerge = (name, email) => name.trim() === 'GitHub' && same(email, 'noreply@github.com');

export function identityProblems() {
  const out = [];
  for (const who of ['GIT_AUTHOR_IDENT', 'GIT_COMMITTER_IDENT']) {
    let v = '';
    try { v = git('var', who); } catch { out.push('git has no name or email set'); continue; }
    const m = v.match(/^(.*) <(.*)> /);
    if (!m || !isOwner(m[1], m[2])) out.push(`${who === 'GIT_AUTHOR_IDENT' ? 'author' : 'committer'} is ${m ? `${m[1]} <${m[2]}>` : 'unknown'}`);
  }
  return out;
}

/** What is wrong with these commits. Two programs for all of them: one for each commit took minutes on a slow day. */
export function commitProblems(shas) {
  if (!shas.length) return [];
  const ask = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28, input: `${shas.join('\n')}\n`, stdio: ['pipe', 'pipe', 'pipe'] });
  // A commit can hold no NUL, so nothing in a name or a message can pass for the next field.
  const fields = ask('log', '--stdin', '--no-walk=unsorted', '--no-show-signature', '-z', '--format=%H%x00%an%x00%ae%x00%cn%x00%ce%x00%B').split('\0');
  const files = new Map(shas.map((sha) => [sha, []]));
  let at;
  for (const part of lines(ask('diff-tree', '--stdin', '--root', '-c', '--name-only', '-r', '-z', '--diff-filter=ACMR'))) {
    if (files.has(part)) at = files.get(part);
    else if (at) at.push(part);
    else throw new Error('git named a file without its commit');
  }
  if (fields.length !== shas.length * 6 + 1) throw new Error('git did not answer for every commit');
  return shas.flatMap((sha, i) => {
    const [hash, an, ae, cn, ce, body] = fields.slice(i * 6, i * 6 + 6);
    if (hash !== sha) throw new Error('git answered for another commit');
    const short = sha.slice(0, 8);
    const out = [];
    if (!isOwner(an, ae)) out.push(`${short}: author is ${an} <${ae}>`);
    if (!isOwner(cn, ce) && !isGitHubMerge(cn, ce)) out.push(`${short}: committer is ${cn} <${ce}>`);
    for (const w of messageProblems(body)) out.push(`${short}: message has ${w}`);
    for (const p of pathProblems(files.get(sha))) out.push(`${short}: contains ${p}`);
    return out;
  });
}

export function accountProblems() {
  let login = '';
  try {
    login = execFileSync('gh', ['api', 'user', '--jq', '.login'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 20000 }).trim();
  } catch {
    return ['the signed-in GitHub account could not be confirmed with "gh". Run: gh auth status'];
  }
  return same(login, OWNER.login) ? [] : [`GitHub is signed in as ${login}, not ${OWNER.login}`];
}

export function remoteProblems(url) {
  const m = url.trim().match(/^https:\/\/github\.com\/([^/]+\/[^/]+?)(\.git)?\/?$/i);
  return m && same(m[1], OWNER.repo) ? [] : [`the address is ${url.replace(/\/\/[^/@]*@/, '//***@')}, not https://github.com/${OWNER.repo}`];
}

function stop(title, problems) {
  if (!problems.length) return;
  console.error(`\nStopped: ${title}`);
  for (const p of [...new Set(problems)].slice(0, 20)) console.error(`  - ${p}`);
  console.error('Rule: docs/02-system-design.md, section 4.4. Fix the cause. Never skip this check.\n');
  process.exit(1);
}

const ZERO = /^0+$/;
const modes = {
  'pre-commit'() {
    stop('this commit would not be Tanuj Bhide\'s.', identityProblems());
    const files = lines(git('diff', '--cached', '--name-only', '-z', '--diff-filter=ACMR'));
    stop('files that must never be public.', pathProblems(files));
    const added = git('diff', '--cached', '--unified=0', '--no-color', '--diff-filter=ACMR').split('\n').filter((l) => l.startsWith('+')).join('\n');
    stop('something that looks like a secret.', secretProblems(added));
  },
  'commit-msg'(file) {
    const text = readFileSync(file, 'utf8').split('\n').filter((l) => !l.startsWith('#')).join('\n');
    stop('the message credits an AI tool or a co-author.', messageProblems(text));
  },
  'pre-push'(_remote, url) {
    stop('wrong repository.', remoteProblems(url ?? ''));
    stop('wrong GitHub account.', accountProblems());
    const problems = [];
    for (const l of readFileSync(0, 'utf8').split('\n').filter(Boolean)) {
      const [, localSha, remoteRef, remoteSha] = l.split(' ');
      if (ZERO.test(localSha)) { if (/\/main$/.test(remoteRef)) problems.push('deleting main'); continue; }
      let list;
      if (ZERO.test(remoteSha)) list = git('rev-list', localSha, '--not', '--remotes=origin');
      else {
        try { git('merge-base', '--is-ancestor', remoteSha, localSha); } catch { if (/\/main$/.test(remoteRef)) problems.push('rewriting the history of main'); }
        try { list = git('rev-list', `${remoteSha}..${localSha}`); } catch { list = git('rev-list', localSha); }
      }
      problems.push(...commitProblems(list.split('\n').filter(Boolean)));
    }
    stop('this push breaks the rules.', problems);
  },
  history() {
    const all = git('rev-list', 'HEAD').split('\n').filter(Boolean);
    stop('history breaks the rules.', commitProblems(all));
    console.log(`${all.length} commits: every one by ${OWNER.name}, no AI credits, no private files.`);
  },
};

if (process.argv[1] && import.meta.url.endsWith('/tools/guard.mjs') && /guard\.mjs$/.test(process.argv[1])) {
  const [mode, ...rest] = process.argv.slice(2);
  if (!modes[mode]) { console.error(`Use: node tools/guard.mjs ${Object.keys(modes).join(' | ')}`); process.exit(2); }
  modes[mode](...rest);
}
