/**
 * NEXUS — GitHub & DevOps Pipeline Supervision Adapter
 * Tracks authorized repositories, GitHub Actions workflows, commits, PRs, releases,
 * with TTL caching, rate-limit protection, and authentic DORA metric computation.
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

export class GitHubAdapter {
  constructor({ token, org = 'luanchaaves', owner = null, repos = null, isMock = true, cacheTtlMs = 60000 } = {}) {
    this.token = token || null;
    this.org = owner || org || 'luanchaaves';
    this.repos = Array.isArray(repos) && repos.length > 0
      ? repos
      : (process.env.GITHUB_REPOS ? process.env.GITHUB_REPOS.split(',').map(r => r.trim()).filter(Boolean) : DEFAULT_SUPERVISED_REPOS);
    this.isMock = isMock;
    this.cacheTtlMs = cacheTtlMs;
    this._cache = { pipelines: null, fetchedAt: 0, rateLimitRemaining: null, rateLimitReset: null };
  }

  updateConfig({ token, owner, repos } = {}) {
    if (token !== undefined) this.token = token || null;
    if (owner !== undefined) this.org = owner || this.org;
    if (Array.isArray(repos) && repos.length > 0) this.repos = repos;
    this._cache = { pipelines: null, fetchedAt: 0, rateLimitRemaining: null, rateLimitReset: null };
  }

  _headers() {
    const h = {
      'Accept': 'application/vnd.github+json',
      'User-Agent': 'NEXUS-DevOps-Supervisor/1.3'
    };
    if (this.token) {
      h['Authorization'] = `Bearer ${this.token}`;
    }
    return h;
  }

  async _fetchJson(url) {
    const res = await fetch(url, { headers: this._headers(), signal: AbortSignal.timeout(5000) });
    const rem = res.headers.get('x-ratelimit-remaining');
    const rst = res.headers.get('x-ratelimit-reset');
    if (rem !== null) this._cache.rateLimitRemaining = Number(rem);
    if (rst !== null) this._cache.rateLimitReset = Number(rst) * 1000;
    if (!res.ok) {
      return { ok: false, status: res.status, data: null };
    }
    return { ok: true, status: res.status, data: await res.json() };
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

    // Serve cached results within TTL or when rate-limit budget is nearly exhausted
    const now = Date.now();
    if (!forceRefresh && this._cache.pipelines && (now - this._cache.fetchedAt < this.cacheTtlMs)) {
      return this._cache.pipelines;
    }
    if (this._cache.rateLimitRemaining !== null && this._cache.rateLimitRemaining < 10 && this._cache.pipelines) {
      return this._cache.pipelines;
    }

    const results = [];
    for (const repoName of this.repos) {
      try {
        const runsRes = await this._fetchJson(`https://api.github.com/repos/${this.org}/${repoName}/actions/runs?per_page=3`);
        if (runsRes.ok && Array.isArray(runsRes.data?.workflow_runs)) {
          for (const run of runsRes.data.workflow_runs) {
            const started = run.run_started_at ? new Date(run.run_started_at).getTime() : null;
            const updated = run.updated_at ? new Date(run.updated_at).getTime() : null;
            const durationSeconds = (started && updated && updated >= started) ? Math.round((updated - started) / 1000) : null;
            results.push({
              id: `gh-run-${run.id}`,
              repository: `${this.org}/${repoName}`,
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
            });
          }
        }
      } catch {
        // Isolate per-repo errors without dropping other repositories
      }
    }

    this._cache.pipelines = results;
    this._cache.fetchedAt = Date.now();
    return results;
  }

  /**
   * Compute DORA Engineering Metrics strictly from real workflow samples (never invent numbers)
   */
  async getDoraMetrics() {
    if (this.isMock) {
      return {
        deploymentFrequency: '2.4 / day (Demo)',
        leadTimeForChanges: '42 minutes (Demo)',
        changeFailureRate: '1.8% (Demo)',
        timeToRestoreService: '18 minutes (Demo)',
        source: TELEMETRY_SOURCES.DEMO
      };
    }

    const runs = await this.getPipelines();
    const completed = runs.filter(r => r.conclusion === 'success' || r.conclusion === 'failure');
    if (completed.length < 5) {
      return {
        status: 'INSUFFICIENT_DATA',
        sampleSize: completed.length,
        minimumRequired: 5,
        deploymentFrequency: null,
        leadTimeForChanges: null,
        changeFailureRate: null,
        timeToRestoreService: null,
        source: TELEMETRY_SOURCES.UNAVAILABLE,
        collectedAt: new Date().toISOString()
      };
    }

    const failed = completed.filter(r => r.conclusion === 'failure').length;
    const cfrPct = Number(((failed / completed.length) * 100).toFixed(1));
    const durations = completed.map(r => r.durationSeconds).filter(d => typeof d === 'number' && d >= 0);
    const avgDurationSec = durations.length > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null;

    return {
      status: 'COMPUTED',
      sampleSize: completed.length,
      deploymentFrequency: `${completed.length} runs observed`,
      leadTimeForChanges: avgDurationSec !== null ? `${avgDurationSec}s avg pipeline` : null,
      changeFailureRate: `${cfrPct}%`,
      timeToRestoreService: null, // Requires incident-to-recovery window history
      rateLimitRemaining: this._cache.rateLimitRemaining,
      source: TELEMETRY_SOURCES.LIVE_API,
      collectedAt: new Date().toISOString()
    };
  }
}
