/**
 * NEXUS — Business Systems & Commercial Intelligence Adapter
 * Adapters for RoboLed Partner, AutoDetail ERP, GrowthOS, and Personal Finance.
 * Strictly enforces telemetry integrity: in PRODUCTION (isMock=false), never fabricates
 * financial metrics when live read-only ERP connectors are not configured.
 */
import { TELEMETRY_SOURCES } from '../../../packages/contracts/src/index.js';

export class BusinessSystemsAdapter {
  constructor({ maskConfidential = false, isMock = true } = {}) {
    this.maskConfidential = maskConfidential;
    this.isMock = isMock;
  }

  formatCurrency(value) {
    if (value === null || value === undefined) return 'N/D';
    if (this.maskConfidential) {
      return 'R$ •••••••';
    }
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  }

  async getRoboLedMetrics() {
    if (!this.isMock) {
      return {
        domain: 'ROBOLED_PARTNER',
        configured: false,
        status: 'UNAVAILABLE',
        source: TELEMETRY_SOURCES.UNAVAILABLE,
        collectedAt: new Date().toISOString(),
        monthlyRevenue: null,
        revenueTarget: null,
        revenuePct: null,
        activeQuotations: null,
        signedContracts: null,
        conversionRatePct: null,
        upcomingEvents: []
      };
    }

    const rawRevenue = 48500.00;
    const rawTarget = 60000.00;
    return {
      domain: 'ROBOLED_PARTNER',
      configured: true,
      status: 'DEMO',
      source: TELEMETRY_SOURCES.DEMO,
      collectedAt: new Date().toISOString(),
      monthlyRevenue: this.formatCurrency(rawRevenue),
      revenueTarget: this.formatCurrency(rawTarget),
      revenuePct: Math.round((rawRevenue / rawTarget) * 100),
      activeQuotations: 14,
      signedContracts: 9,
      conversionRatePct: 64.2,
      upcomingEvents: [
        { id: 'evt-1', client: 'Casamento Marina & Rafael', date: '2026-12-19', status: 'CONFIRMED' },
        { id: 'evt-2', client: 'Corporate Year-End Gala', date: '2026-12-22', status: 'CONFIRMED' }
      ]
    };
  }

  async getAutoDetailMetrics() {
    if (!this.isMock) {
      return {
        domain: 'AUTODETAIL_ERP',
        configured: false,
        status: 'UNAVAILABLE',
        source: TELEMETRY_SOURCES.UNAVAILABLE,
        collectedAt: new Date().toISOString(),
        dailyRevenue: null,
        averageTicket: null,
        completedServicesToday: null,
        scheduledTomorrow: null,
        stockAlerts: null
      };
    }

    const rawTicket = 420.00;
    const rawDaily = 3360.00;
    return {
      domain: 'AUTODETAIL_ERP',
      configured: true,
      status: 'DEMO',
      source: TELEMETRY_SOURCES.DEMO,
      collectedAt: new Date().toISOString(),
      dailyRevenue: this.formatCurrency(rawDaily),
      averageTicket: this.formatCurrency(rawTicket),
      completedServicesToday: 8,
      scheduledTomorrow: 11,
      stockAlerts: 1
    };
  }

  async getGrowthOsMetrics() {
    if (!this.isMock) {
      return {
        domain: 'GROWTH_OS',
        configured: false,
        status: 'UNAVAILABLE',
        source: TELEMETRY_SOURCES.UNAVAILABLE,
        collectedAt: new Date().toISOString(),
        activeCampaigns: null,
        scheduledPosts: null,
        engagementRatePct: null,
        weeklyImpressions: null
      };
    }

    return {
      domain: 'GROWTH_OS',
      configured: true,
      status: 'DEMO',
      source: TELEMETRY_SOURCES.DEMO,
      collectedAt: new Date().toISOString(),
      activeCampaigns: 4,
      scheduledPosts: 12,
      engagementRatePct: 4.8,
      weeklyImpressions: 48900
    };
  }

  async getPersonalFinanceMetrics() {
    if (!this.isMock) {
      return {
        domain: 'PERSONAL_FINANCE',
        configured: false,
        status: 'UNAVAILABLE',
        source: TELEMETRY_SOURCES.UNAVAILABLE,
        collectedAt: new Date().toISOString(),
        emergencyFund: null,
        monthlyExpenses: null,
        budgetHealth: null
      };
    }

    const rawSavings = 125000.00;
    const rawMonthlyExpenses = 8450.00;
    return {
      domain: 'PERSONAL_FINANCE',
      configured: true,
      status: 'DEMO',
      source: TELEMETRY_SOURCES.DEMO,
      collectedAt: new Date().toISOString(),
      emergencyFund: this.formatCurrency(rawSavings),
      monthlyExpenses: this.formatCurrency(rawMonthlyExpenses),
      budgetHealth: 'HEALTHY'
    };
  }

  async getAllMetrics() {
    const [roboled, autodetail, growth, personal] = await Promise.all([
      this.getRoboLedMetrics(),
      this.getAutoDetailMetrics(),
      this.getGrowthOsMetrics(),
      this.getPersonalFinanceMetrics()
    ]);

    return {
      roboled,
      autodetail,
      growth,
      personal,
      source: this.isMock ? TELEMETRY_SOURCES.DEMO : TELEMETRY_SOURCES.UNAVAILABLE,
      collectedAt: new Date().toISOString()
    };
  }
}
