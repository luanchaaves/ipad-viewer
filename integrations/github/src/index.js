/**
 * NEXUS — GitHub & DevOps Pipeline Supervision Adapter
 * Tracks authorized repositories (automatic ALL discovery incl. private & future repos, or SELECTED list),
 * GitHub Actions workflows, commits, pagination, TTL caching, rate-limit protection, and authentic DORA computation.
 */
import { TELEMETRY_SOURCES } from '../../../packages/contracts/src/index.js';

const DEFAULT_SUPERVISED_REPOS = [
  'ipad-viewer',
  'sistema-cotacao',
  'sistema-contrato',
  'hub-roboled',
  'estetica-automotiva',
  'page-roboled',
  'marketing-robodeled',
  'my-portifolio'
];

export function isAllReposSelector(input) {
  if (input === null || input === undefined) return false;
  if (typeof input === 'string') {
    const s = input.trim().toUpperCase();
    return s === 'ALL' || s === '*' || s === 'TODOS' || s === 'TODOS OS REPOSITÓRIOS' || s === 'TODOS OS REPOSITORIOS';
  }
  if (Array.isArray(input)) {
    return input.length === 1 && isAllReposSelector(input[0]);
  }
  return false;
}

export class GitHubAdapter {
  constructor({
    token,
    org = 'luanchaaves',
    owner = null,
    repos = null,
    repoMode = null,
    isMock = true,
    cacheTtlMs = 60000,
    repoDiscoveryTtlMs = 5 * 60 * 1000,
    apiBaseUrl = 'https://api.github.com'
  } = {}) {
    this.token = token || null;
    this.org = owner || org || 'luanchaaves';
    this.apiBaseUrl = String(apiBaseUrl || 'https://api.github.com').replace(/\/+$/, '');
    this.isMock = isMock;
    this.cacheTtlMs = cacheTtlMs;
    this.repoDiscoveryTtlMs = repoDiscoveryTtlMs;
    this.excludedRepos = [];

    const envReposRaw = process.env.GITHUB_REPOS;
    const rawRepos = repos !== null && repos !== undefined ? repos : envReposRaw;

    if (repoMode === 'ALL' || isAllReposSelector(rawRepos)) {
      this.repoMode = 'ALL';
      this.repos = [];
    } else if (Array.isArray(rawRepos) && rawRepos.length > 0) {
      this.repoMode = 'SELECTED';
      this.repos = rawRepos.map(r => String(r).trim()).filter(Boolean);
    } else if (typeof rawRepos === 'string' && rawRepos.trim().length > 0) {
      this.repoMode = 'SELECTED';
      this.repos = rawRepos.split(',').map(r => r.trim()).filter(Boolean);
    } else {
      this.repoMode = repoMode || 'SELECTED';
      this.repos = [...DEFAULT_SUPERVISED_REPOS];
    }

    this._cache = {
      pipelines: null,
      fetchedAt: 0,
      discoveredRepos: null,
      discoveredAt: 0,
      rateLimitRemaining: null,
      rateLimitReset: null
    };
  }

  updateConfig({ token, owner, repos, repoMode, excludedRepos } = {}) {
    if (token !== undefined) this.token = token || null;
    if (owner !== undefined) this.org = owner || this.org;
    if (Array.isArray(excludedRepos)) {
      this.excludedRepos = excludedRepos.map(r => String(r).trim().toLowerCase()).filter(Boolean);
    }

    if (repoMode === 'ALL' || isAllReposSelector(repos)) {
      this.repoMode = 'ALL';
      this.repos = [];
    } else if (repoMode === 'SELECTED' || (Array.isArray(repos) && repos.length > 0)) {
      this.repoMode = 'SELECTED';
      if (Array.isArray(repos) && repos.length > 0) {
        this.repos = repos.map(r => String(r).trim()).filter(Boolean);
      } else if (typeof repos === 'string' && repos.trim().length > 0) {
        this.repos = repos.split(',').map(r => r.trim()).filter(Boolean);
      }
    }

    this._cache = {
      pipelines: null,
      fetchedAt: 0,
      discoveredRepos: null,
      discoveredAt: 0,
      rateLimitRemaining: null,
      rateLimitReset: null
    };
  }

  _headers() {
    const h = {
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'NEXUS-DevOps-Supervisor/1.4'
    };
    if (this.token) {
      h['Authorization'] = `Bearer ${this.token}`;
    }
    return h;
  }

  async _fetchJson(url) {
    const res = await fetch(url, {
      headers: this._headers(),
      redirect: 'error',
      signal: AbortSignal.timeout(6000)
    });
    const rem = res.headers.get('x-ratelimit-remaining');
    const rst = res.headers.get('x-ratelimit-reset');
    if (rem !== null) this._cache.rateLimitRemaining = Number(rem);
    if (rst !== null) this._cache.rateLimitReset = Number(rst) * 1000;
    const linkHeader = res.headers.get('link') || '';
    if (!res.ok) {
      return { ok: false, status: res.status, data: null, linkHeader };
    }
    return { ok: true, status: res.status, data: await res.json(), linkHeader };
  }

  /**
   * Discover ALL repositories authorized by the configured PAT (public, private, org, and newly added future repos)
   * with full pagination, TTL caching, and rate-limit protection.
   */
  async discoverAuthorizedRepos({ forceRefresh = false, maxPages = 5 } = {}) {
    if (this.isMock) {
      return {
        ok: true,
        repos: DEFAULT_SUPERVISED_REPOS.map(name => ({
          fullName: `${this.org}/${name}`,
          name,
          owner: this.org,
          private: false,
          defaultBranch: 'main',
          updatedAt: new Date().toISOString()
        })),
        fromCache: false,
        rateLimitRemaining: 5000,
        source: TELEMETRY_SOURCES.DEMO
      };
    }

    if (!this.token) {
      return { ok: false, status: 401, error: 'MISSING_TOKEN', repos: [] };
    }

    const now = Date.now();
    if (!forceRefresh && Array.isArray(this._cache.discoveredRepos) && (now - this._cache.discoveredAt < this.repoDiscoveryTtlMs)) {
      return {
        ok: true,
        repos: this._cache.discoveredRepos,
        fromCache: true,
        discoveredAt: new Date(this._cache.discoveredAt).toISOString(),
        rateLimitRemaining: this._cache.rateLimitRemaining,
        source: TELEMETRY_SOURCES.LIVE_API
      };
    }

    // Protect against rate-limit exhaustion by serving cached discovery if quota is critically low
    if (this._cache.rateLimitRemaining !== null && this._cache.rateLimitRemaining < 15 && Array.isArray(this._cache.discoveredRepos)) {
      return {
        ok: true,
        repos: this._cache.discoveredRepos,
        fromCache: true,
        rateLimited: true,
        discoveredAt: new Date(this._cache.discoveredAt).toISOString(),
        rateLimitRemaining: this._cache.rateLimitRemaining,
        source: TELEMETRY_SOURCES.LIVE_API
      };
    }

    const allRepos = [];
    const seen = new Set();

    for (let page = 1; page <= maxPages; page++) {
      const url = `${this.apiBaseUrl}/user/repos?affiliation=owner,collaborator,organization_member&sort=pushed&direction=desc&per_page=100&page=${page}`;
      const res = await this._fetchJson(url);
      if (!res.ok) {
        if (page === 1) {
          return {
            ok: false,
            status: res.status,
            error: res.status === 401 ? 'AUTH_FAILED' : (res.status === 403 ? 'RATE_LIMIT_OR_FORBIDDEN' : `HTTP_${res.status}`),
            repos: this._cache.discoveredRepos || [],
            rateLimitRemaining: this._cache.rateLimitRemaining
          };
        }
        break;
      }

      const items = Array.isArray(res.data) ? res.data : [];
      for (const r of items) {
        const fullName = r.full_name || `${r.owner?.login || this.org}/${r.name}`;
        if (!fullName || seen.has(fullName)) continue;
        seen.add(fullName);
        allRepos.push({
          id: r.id,
          fullName,
          name: r.name,
          owner: r.owner?.login || this.org,
          private: Boolean(r.private),
          archived: Boolean(r.archived),
          defaultBranch: r.default_branch || 'main',
          language: r.language || null,
          pushedAt: r.pushed_at || r.updated_at || null,
          updatedAt: r.updated_at || null,
          htmlUrl: r.html_url || null
        });
      }

      const hasNext = /rel="next"/i.test(res.linkHeader || '') || items.length === 100;
      if (!hasNext || items.length === 0) break;
      if (this._cache.rateLimitRemaining !== null && this._cache.rateLimitRemaining < 15) break;
    }

    this._cache.discoveredRepos = allRepos;
    this._cache.discoveredAt = Date.now();

    return {
      ok: true,
      repos: allRepos,
      fromCache: false,
      discoveredAt: new Date(this._cache.discoveredAt).toISOString(),
      rateLimitRemaining: this._cache.rateLimitRemaining,
      source: TELEMETRY_SOURCES.LIVE_API
    };
  }

  _resolveTargetRepoFullNames(discoveredRepos = []) {
    const excluded = new Set((this.excludedRepos || []).map(x => x.toLowerCase()));
    if (this.repoMode === 'ALL') {
      // Automatically include all non-archived, non-excluded repos authorized by PAT (prioritizing most recently pushed, capped per cycle to protect quota)
      const active = discoveredRepos.filter(r => !r.archived && !excluded.has(r.fullName.toLowerCase()) && !excluded.has(r.name.toLowerCase()));
      return active.slice(0, 30).map(r => r.fullName);
    }
    return this.repos
      .map(r => (r.includes('/') ? r : `${this.org}/${r}`))
      .filter(full => !excluded.has(full.toLowerCase()));
  }

  _classifyRunCategory(run) {
    const branch = String(run.head_branch || '').toLowerCase();
    const wf = String(run.name || '').toLowerCase();
    const actor = String(run.triggering_actor?.login || run.actor?.login || '').toLowerCase();
    if (branch.startsWith('dependabot/') || actor.includes('dependabot') || wf.includes('dependabot')) {
      return 'DEPENDABOT';
    }
    if (branch === 'main' || branch === 'master' || branch === 'production' || branch.startsWith('release/')) {
      return 'PRODUCTION';
    }
    return 'DEVELOPMENT';
  }

  async getPipelines({ forceRefresh = false } = {}) {
    if (this.isMock) {
      return [
        {
          id: 'pipe-ipad-viewer',
          repository: `${this.org}/ipad-viewer`,
          branch: 'feature/nexus-foundation',
          workflow: 'NEXUS CI Quality Gate',
          status: 'SUCCESS',
          conclusion: 'success',
          runNumber: 42,
          commitHash: '7b2a8f9',
          commitMessage: 'feat(core): implement 16 nexus modules and ipad pwa',
          durationSeconds: 94,
          source: TELEMETRY_SOURCES.DEMO,
          updatedAt: new Date().toISOString()
        },
        {
          id: 'pipe-roboled-cotacao',
          repository: `${this.org}/sistema-cotacao`,
          branch: 'main',
          workflow: 'Production Build & Smoke Tests',
          status: 'SUCCESS',
          conclusion: 'success',
          runNumber: 128,
          commitHash: 'a10b3c4',
          durationSeconds: 145,
          source: TELEMETRY_SOURCES.DEMO,
          updatedAt: new Date(Date.now() - 3600000).toISOString()
        },
        {
          id: 'pipe-brunowash-erp',
          repository: `${this.org}/estetica-automotiva`,
          branch: 'feature/erp-foundation',
          workflow: 'Docker Container Build & Deploy',
          status: 'SUCCESS',
          conclusion: 'success',
          runNumber: 89,
          commitHash: 'd4e5f60',
          durationSeconds: 180,
          source: TELEMETRY_SOURCES.DEMO,
          updatedAt: new Date(Date.now() - 7200000).toISOString()
        }
      ];
    }

    if (!this.token) {
      return [];
    }

    const now = Date.now();
    if (!forceRefresh && this._cache.pipelines && (now - this._cache.fetchedAt < this.cacheTtlMs)) {
      return this._cache.pipelines;
    }
    if (this._cache.rateLimitRemaining !== null && this._cache.rateLimitRemaining < 15 && this._cache.pipelines) {
      return this._cache.pipelines;
    }

    let discoveredList = this._cache.discoveredRepos || [];
    if (this.repoMode === 'ALL') {
      const disc = await this.discoverAuthorizedRepos({ forceRefresh });
      if (disc.ok) discoveredList = disc.repos;
    }

    const targetRepos = this._resolveTargetRepoFullNames(discoveredList);
    const repoMetaMap = new Map(discoveredList.map(r => [r.fullName, r]));
    const results = [];

    // Bounded concurrent batches of 6 to avoid slow sequential waits while honoring GitHub rate limits
    const batchSize = 6;
    for (let i = 0; i < targetRepos.length; i += batchSize) {
      if (this._cache.rateLimitRemaining !== null && this._cache.rateLimitRemaining < 15) break;
      const batch = targetRepos.slice(i, i + batchSize);
      const batchRuns = await Promise.all(batch.map(async (fullName) => {
        try {
          const runsRes = await this._fetchJson(`${this.apiBaseUrl}/repos/${fullName}/actions/runs?per_page=2`);
          if (!runsRes.ok || !Array.isArray(runsRes.data?.workflow_runs)) return [];
          const meta = repoMetaMap.get(fullName);
          return runsRes.data.workflow_runs.map((run) => {
            const started = run.run_started_at ? new Date(run.run_started_at).getTime() : null;
            const updated = run.updated_at ? new Date(run.updated_at).getTime() : null;
            const durationSeconds = (started && updated && updated >= started) ? Math.round((updated - started) / 1000) : null;
            return {
              id: `gh-run-${run.id}`,
              repository: fullName,
              private: Boolean(meta?.private ?? run.repository?.private),
              category: this._classifyRunCategory(run),
              branch: run.head_branch,
              workflow: run.name,
              status: run.conclusion ? run.conclusion.toUpperCase() : (run.status || 'UNKNOWN').toUpperCase(),
              conclusion: run.conclusion || null,
              runNumber: run.run_number,
              commitHash: (run.head_sha || '').slice(0, 7),
              commitMessage: run.head_commit?.message?.split('\n')[0] || null,
              durationSeconds,
              htmlUrl: run.html_url,
              source: TELEMETRY_SOURCES.LIVE_API,
              updatedAt: run.updated_at
            };
          });
        } catch {
          return [];
        }
      }));
      for (const list of batchRuns) results.push(...list);
    }

    // Sort newest runs first across all discovered repositories
    results.sort((a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime());

    this._cache.pipelines = results;
    this._cache.fetchedAt = Date.now();
    return results;
  }

  /**
   * Compute HONEST CI/CD indicators separate from DORA.
   * NEVER equates CI runs to production deployments or CI failure rate to DORA Change Failure Rate!
   */
  async getDoraMetrics() {
    if (this.isMock) {
      return {
        status: 'DEMO',
        deploymentFrequency: '2.4 / day (Demo)',
        leadTimeForChanges: '42 minutes (Demo)',
        changeFailureRate: '1.8% (Demo)',
        timeToRestoreService: '18 minutes (Demo)',
        ciMetrics: { runsObserved: 3, successRatePct: 100, failureRatePct: 0, avgDurationSec: 139 },
        source: TELEMETRY_SOURCES.DEMO
      };
    }

    const runs = await this.getPipelines();
    const completed = runs.filter(r => r.conclusion === 'success' || r.conclusion === 'failure');
    const failed = completed.filter(r => r.conclusion === 'failure');
    const succeeded = completed.filter(r => r.conclusion === 'success');
    const durations = completed.map(r => r.durationSeconds).filter(d => typeof d === 'number' && d >= 0);
    const avgDurationSec = durations.length > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null;
    const ciSuccessRatePct = completed.length > 0 ? Number(((succeeded.length / completed.length) * 100).toFixed(1)) : null;
    const ciFailureRatePct = completed.length > 0 ? Number(((failed.length / completed.length) * 100).toFixed(1)) : null;

    const byCategory = {
      PRODUCTION: runs.filter(r => r.category === 'PRODUCTION').length,
      DEVELOPMENT: runs.filter(r => r.category === 'DEVELOPMENT').length,
      DEPENDABOT: runs.filter(r => r.category === 'DEPENDABOT').length
    };

    const failureAlerts = failed.slice(0, 10).map(r => ({
      id: r.id,
      repository: r.repository,
      workflow: r.workflow,
      branch: r.branch,
      category: r.category,
      updatedAt: r.updatedAt,
      htmlUrl: r.htmlUrl
    }));

    return {
      // Honest DORA discipline: GitHub Actions CI runs alone are NOT production deployments or DORA CFR!
      status: 'CI_ONLY_DORA_UNAVAILABLE',
      doraNote: 'Execuções de CI não equivalem a deployments de produção nem a DORA Change Failure Rate. DORA requer fonte dedicada de releases/deployments e incidentes.',
      deploymentFrequency: null,
      leadTimeForChanges: null,
      changeFailureRate: null,
      timeToRestoreService: null,
      ciMetrics: {
        runsObserved: runs.length,
        completedRuns: completed.length,
        succeededRuns: succeeded.length,
        failedRuns: failed.length,
        ciSuccessRatePct,
        ciFailureRatePct,
        avgDurationSec,
        byCategory,
        failureAlerts
      },
      rateLimitRemaining: this._cache.rateLimitRemaining,
      source: completed.length > 0 ? TELEMETRY_SOURCES.LIVE_API : TELEMETRY_SOURCES.UNAVAILABLE,
      collectedAt: new Date().toISOString()
    };
  }
}
