// Used by .github/workflows/deploy.yml: deploys one commit of the API to Render, and waits until that very version runs
// and reaches its database. If it does not, this fails, Render keeps the version before it, and the web app is not
// deployed. Settings: RENDER_API_KEY, RENDER_SERVICE_ID, API_ORIGIN, GITHUB_SHA.

const FAILED = ['build_failed', 'update_failed', 'pre_deploy_failed', 'canceled', 'deactivated'];

export async function deployApi(
  { key, service, origin, commit },
  { render = 'https://api.render.com/v1', pause = 10_000, minutes = 25, say = console.log } = {},
) {
  const until = Date.now() + minutes * 60_000;
  const wait = () => new Promise((later) => setTimeout(later, pause));
  const ask = async (path, init) => {
    const res = await fetch(`${render}/services/${service}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      signal: AbortSignal.timeout(30_000),
    });
    return { status: res.status, body: res.ok ? await res.json().catch(() => undefined) : undefined };
  };

  const started = await ask('/deploys', { method: 'POST', body: JSON.stringify({ commitId: commit }) });
  const id = started.body?.id;
  if (started.status === 202)
    throw new Error('Another deployment is running at Render. This one waits behind it, and may still go live there.');
  if (!id) throw new Error(`Render did not start a deployment. It answered ${started.status}.`);
  say(`Render deploys ${commit.slice(0, 7)} as ${id}.`);

  let before;
  for (;;) {
    // One lost answer says nothing about the deployment, so it is asked again.
    const { body } = await ask(`/deploys/${id}`).catch(() => ({ body: undefined }));
    const status = body?.status;
    if (status && status !== before) say(status);
    before = status ?? before;
    if (status === 'live') break;
    if (FAILED.includes(status)) throw new Error(`The new API does not run: ${status}. The one before it still does.`);
    if (Date.now() > until) throw new Error(`The new API was not live after ${minutes} minutes.`);
    await wait();
  }

  for (;;) {
    const res = await fetch(`${origin}/ready`, { signal: AbortSignal.timeout(90_000) }).catch(() => undefined);
    if (res?.ok) return say('The new API is ready.');
    if (Date.now() > until) throw new Error('The new API is live, but it is not ready: does it reach its database?');
    await wait();
  }
}

if (process.argv[1]?.endsWith('deploy-api.mjs')) {
  const NAMES = ['RENDER_API_KEY', 'RENDER_SERVICE_ID', 'API_ORIGIN', 'GITHUB_SHA'];
  const [key, service, origin, commit] = NAMES.map((name) => process.env[name]);
  try {
    const missing = NAMES.filter((name) => !process.env[name]);
    if (missing.length > 0) throw new Error(`Missing: ${missing.join(', ')}`);
    await deployApi({ key, service, origin, commit });
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
