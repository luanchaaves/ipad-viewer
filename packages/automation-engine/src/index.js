/**
 * NEXUS — Event-Driven Automation Engine
 * Trigger -> Condition -> Action Execution Pipeline with Circuit Breaker & Safety Locks
 */

export class CircuitBreaker {
  constructor({ maxExecutions = 10, windowMs = 60000, cooldownMs = 300000 } = {}) {
    this.maxExecutions = maxExecutions;
    this.windowMs = windowMs;
    this.cooldownMs = cooldownMs;
    this.executionHistory = new Map(); // ruleId -> timestamp[]
    this.trippedUntil = new Map();     // ruleId -> timestamp
  }

  canExecute(ruleId) {
    const now = Date.now();
    // Check if currently tripped
    const tripped = this.trippedUntil.get(ruleId);
    if (tripped && now < tripped) {
      return { allowed: false, reason: `Circuit breaker tripped until ${new Date(tripped).toISOString()}` };
    }

    // Get execution timestamps within window
    const history = (this.executionHistory.get(ruleId) || []).filter(ts => now - ts < this.windowMs);
    if (history.length >= this.maxExecutions) {
      this.trippedUntil.set(ruleId, now + this.cooldownMs);
      return { allowed: false, reason: `Exceeded max executions (${this.maxExecutions}/${this.windowMs}ms). Tripped.` };
    }

    return { allowed: true };
  }

  recordExecution(ruleId) {
    const now = Date.now();
    const history = (this.executionHistory.get(ruleId) || []).filter(ts => now - this.windowMs < ts);
    history.push(now);
    this.executionHistory.set(ruleId, history);
  }

  reset(ruleId) {
    this.executionHistory.delete(ruleId);
    this.trippedUntil.delete(ruleId);
  }
}

/**
 * Condition Evaluator
 */
export function evaluateCondition(condition, context = {}) {
  if (!condition) return true;
  const { field, operator, value } = condition;
  const targetVal = context[field];

  if (targetVal === undefined) return false;

  switch (operator) {
    case 'gt':
    case '>':
      return Number(targetVal) > Number(value);
    case 'gte':
    case '>=':
      return Number(targetVal) >= Number(value);
    case 'lt':
    case '<':
      return Number(targetVal) < Number(value);
    case 'lte':
    case '<=':
      return Number(targetVal) <= Number(value);
    case 'eq':
    case '===':
    case '==':
      return targetVal === value;
    case 'neq':
    case '!==':
    case '!=':
      return targetVal !== value;
    case 'contains':
      return String(targetVal).toLowerCase().includes(String(value).toLowerCase());
    default:
      return false;
  }
}

/**
 * Execute or Dry-Run an Automation Rule
 */
export async function executeRule(rule, context, { circuitBreaker, actionDispatcher, dryRun = false }) {
  if (!rule.isEnabled) {
    return { status: 'SKIPPED', reason: 'Rule is disabled' };
  }

  // 1. Circuit breaker safety check
  if (circuitBreaker) {
    const check = circuitBreaker.canExecute(rule.id);
    if (!check.allowed) {
      return { status: 'TRIPPED', reason: check.reason };
    }
  }

  // 2. Evaluate condition
  if (rule.condition && !evaluateCondition(rule.condition, context)) {
    return { status: 'CONDITION_NOT_MET', reason: 'Condition evaluated to false' };
  }

  // 3. Dry-run simulation
  if (dryRun) {
    return {
      status: 'DRY_RUN_PASSED',
      ruleId: rule.id,
      actionKey: rule.actionKey,
      params: rule.actionParams
    };
  }

  // 4. Record execution in circuit breaker
  if (circuitBreaker) {
    circuitBreaker.recordExecution(rule.id);
  }

  // 5. Dispatch action
  if (actionDispatcher) {
    const result = await actionDispatcher(rule.actionKey, rule.actionParams);
    return { status: 'EXECUTED', result };
  }

  return { status: 'NO_DISPATCHER' };
}
