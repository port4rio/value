/**
 * Cloudflare Worker (Free Plan) - GitHub Actions exact-time dispatcher
 *
 * Cron Triggers (UTC):
 * - "20 7 * * MON-FRI" -> Monday-Friday 16:20 JST
 * - "20 0 * * SAT"     -> Saturday      09:20 JST
 *
 * Required Cloudflare Secret:
 * - GITHUB_TOKEN : GitHub Fine-grained PAT with Actions (Read & write) on port4rio/value
 */
export default {
  async scheduled(controller, env, _ctx) {
    const owner = env.GITHUB_OWNER || 'port4rio';
    const repo = env.GITHUB_REPO || 'value';
    const workflow = env.GITHUB_WORKFLOW || 'daily-update.yml';
    const ref = env.GITHUB_BRANCH || 'main';

    if (!env.GITHUB_TOKEN) {
      throw new Error('GITHUB_TOKEN secret is not configured in Cloudflare Worker.');
    }

    const endpoint = `https://api.github.com/repos/${owner}/${repo}/actions/workflows/${workflow}/dispatches`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'value-alumni-cloudflare-cron',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ref }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(
        `GitHub workflow_dispatch failed (${res.status}) for cron "${controller.cron}": ${body}`,
      );
    }

    console.log(
      `Dispatched ${owner}/${repo}/${workflow} (${ref}) via cron "${controller.cron}"`,
    );
  },

  async fetch(_request, _env) {
    return new Response(
      'OK - Cloudflare Cron Trigger dispatcher for port4rio/value (Weekdays 16:20 JST, Sat 09:20 JST)',
      {
        status: 200,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      },
    );
  },
};
