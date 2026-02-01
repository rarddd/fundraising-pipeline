/**
 * Stale Deal Detection System
 * US-006: Identify deals going cold and provide recommendations
 */

import { Investor, Stage, Sentiment } from '../core/types.js';
import { listInvestors } from '../core/investors.js';
import { calculateDaysSinceContact } from '../core/interactions.js';

/** Deal temperature status */
export type DealTemperature = 'warming' | 'cooling' | 'likely_lost';

/** Stale deal alert with recommendations */
export interface StaleDealAlert {
  investor: Investor;
  temperature: DealTemperature;
  days_since_contact: number;
  days_in_stage: number;
  response_time_trend: 'improving' | 'stable' | 'degrading';
  reasons: string[];
  recommendations: string[];
  urgency: 'low' | 'medium' | 'high' | 'critical';
}

/** Thresholds for detecting stale deals */
interface StaleThresholds {
  /** Days without contact before concern (by stage) */
  stageDays: Record<Stage, number>;
  /** Days in same stage before alert (except close) */
  stageStagnation: number;
  /** Negative sentiment count to trigger cooling */
  negativeSentimentThreshold: number;
}

const DEFAULT_THRESHOLDS: StaleThresholds = {
  stageDays: {
    lead: 14,
    intro: 10,
    meeting: 7,
    dd: 14,
    term_sheet: 5,
    close: 30, // Close stage is more lenient
    lost: 999, // Don't alert on lost deals
  },
  stageStagnation: 7,
  negativeSentimentThreshold: 2,
};

/**
 * Calculate days since investor entered current stage
 * Uses updated_at as proxy for stage change
 */
function calculateDaysInStage(investor: Investor): number {
  const updated = new Date(investor.updated_at);
  const now = new Date();
  const diffMs = now.getTime() - updated.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * Analyze response time trend from interactions
 * Compares average response time in first half vs second half of interactions
 */
function analyzeResponseTimeTrend(
  investor: Investor
): 'improving' | 'stable' | 'degrading' {
  const interactions = investor.interactions;
  
  if (interactions.length < 4) {
    return 'stable'; // Not enough data
  }

  // Sort by date ascending
  const sorted = [...interactions].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );

  // Calculate average days between interactions for first and second half
  const midpoint = Math.floor(sorted.length / 2);
  
  const calculateAvgGap = (subset: typeof sorted): number => {
    if (subset.length < 2) return 0;
    let totalGap = 0;
    for (let i = 1; i < subset.length; i++) {
      const gap = new Date(subset[i].date).getTime() - new Date(subset[i - 1].date).getTime();
      totalGap += gap / (1000 * 60 * 60 * 24);
    }
    return totalGap / (subset.length - 1);
  };

  const firstHalfAvg = calculateAvgGap(sorted.slice(0, midpoint));
  const secondHalfAvg = calculateAvgGap(sorted.slice(midpoint));

  // If second half has larger gaps, response time is degrading
  const ratio = secondHalfAvg / firstHalfAvg;
  
  if (ratio > 1.5) return 'degrading';
  if (ratio < 0.7) return 'improving';
  return 'stable';
}

/**
 * Count recent negative sentiments
 */
function countRecentNegativeSentiments(investor: Investor, lastN: number = 3): number {
  const sorted = [...investor.interactions].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
  
  const recent = sorted.slice(0, lastN);
  return recent.filter(i => i.sentiment === 'negative').length;
}

/**
 * Determine deal temperature based on various signals
 */
function determineDealTemperature(
  investor: Investor,
  daysSinceContact: number,
  daysInStage: number,
  responseTimeTrend: 'improving' | 'stable' | 'degrading',
  thresholds: StaleThresholds
): DealTemperature {
  const negativeCount = countRecentNegativeSentiments(investor);
  const stageThreshold = thresholds.stageDays[investor.stage];

  // Likely lost indicators
  if (
    daysSinceContact > stageThreshold * 2 ||
    negativeCount >= thresholds.negativeSentimentThreshold ||
    (responseTimeTrend === 'degrading' && daysSinceContact > stageThreshold)
  ) {
    return 'likely_lost';
  }

  // Cooling indicators
  if (
    daysSinceContact > stageThreshold ||
    daysInStage > thresholds.stageStagnation ||
    responseTimeTrend === 'degrading'
  ) {
    return 'cooling';
  }

  // Warming - has positive signals despite some stale indicators
  const recentInteractions = investor.interactions.slice(-3);
  const positiveRecent = recentInteractions.filter(i => i.sentiment === 'positive').length;
  
  if (positiveRecent >= 2 || responseTimeTrend === 'improving') {
    return 'warming';
  }

  return 'cooling';
}

/**
 * Generate recommendations based on deal state
 */
function generateRecommendations(
  investor: Investor,
  temperature: DealTemperature,
  daysSinceContact: number,
  responseTimeTrend: 'improving' | 'stable' | 'degrading'
): string[] {
  const recommendations: string[] = [];

  // Stage-specific recommendations
  switch (investor.stage) {
    case 'lead':
      if (temperature === 'likely_lost') {
        recommendations.push('Consider removing from pipeline or moving to long-term nurture list');
      } else {
        recommendations.push('Send a warm intro email or find a mutual connection');
      }
      break;
    case 'intro':
      recommendations.push('Follow up with additional value (article, insight, case study)');
      if (daysSinceContact > 7) {
        recommendations.push('Try a different channel (call instead of email)');
      }
      break;
    case 'meeting':
      recommendations.push('Schedule next meeting or send meeting summary with clear next steps');
      if (temperature === 'cooling') {
        recommendations.push('Address any objections raised in last meeting');
      }
      break;
    case 'dd':
      recommendations.push('Proactively send requested materials before asked');
      recommendations.push('Offer to connect with references or existing customers');
      break;
    case 'term_sheet':
      recommendations.push('Maintain high-touch communication during negotiation');
      if (responseTimeTrend === 'degrading') {
        recommendations.push('Schedule a call to address any concerns directly');
      }
      break;
    case 'close':
      // Generally don't alert on close, but provide guidance if needed
      recommendations.push('Continue routine check-ins until close is complete');
      break;
    case 'lost':
      recommendations.push('Document lessons learned and archive');
      break;
  }

  // Temperature-based recommendations
  if (temperature === 'likely_lost') {
    recommendations.push('Consider a "break up" email to prompt response');
    recommendations.push('Evaluate if this investor is the right fit');
  } else if (temperature === 'cooling') {
    recommendations.push(`Re-engage within ${Math.max(1, 3 - daysSinceContact)} days`);
  }

  // Heat level recommendations
  if (investor.heat_level <= 2 && temperature !== 'warming') {
    recommendations.push('Reassess priority - may need to deprioritize');
  }

  return recommendations;
}

/**
 * Generate reasons why a deal is flagged as stale
 */
function generateReasons(
  investor: Investor,
  daysSinceContact: number,
  daysInStage: number,
  responseTimeTrend: 'improving' | 'stable' | 'degrading',
  thresholds: StaleThresholds
): string[] {
  const reasons: string[] = [];
  const stageThreshold = thresholds.stageDays[investor.stage];

  if (daysSinceContact > stageThreshold) {
    reasons.push(`No contact for ${daysSinceContact} days (threshold: ${stageThreshold})`);
  }

  if (investor.stage !== 'close' && investor.stage !== 'lost' && daysInStage > thresholds.stageStagnation) {
    reasons.push(`In ${investor.stage} stage for ${daysInStage} days without progress`);
  }

  if (responseTimeTrend === 'degrading') {
    reasons.push('Response time has been increasing');
  }

  const negativeCount = countRecentNegativeSentiments(investor);
  if (negativeCount >= 2) {
    reasons.push(`${negativeCount} negative interactions in recent history`);
  }

  if (investor.heat_level <= 2) {
    reasons.push(`Low heat level (${investor.heat_level}/5)`);
  }

  return reasons;
}

/**
 * Determine urgency level based on deal state
 */
function determineUrgency(
  temperature: DealTemperature,
  stage: Stage,
  heatLevel: number,
  daysSinceContact: number
): 'low' | 'medium' | 'high' | 'critical' {
  // Lost and close stages have lower urgency
  if (stage === 'lost') return 'low';
  if (stage === 'close') return 'low';

  // High-priority deals that are cooling are critical
  if (temperature === 'likely_lost') {
    return heatLevel >= 4 ? 'critical' : 'high';
  }

  if (temperature === 'cooling') {
    if (heatLevel >= 4) return 'high';
    if (heatLevel >= 3) return 'medium';
    return 'low';
  }

  // Warming deals have lower urgency
  return 'low';
}

/**
 * Check if an investor deal is stale and needs attention
 */
function isStale(
  investor: Investor,
  thresholds: StaleThresholds
): boolean {
  // Skip lost deals
  if (investor.stage === 'lost') return false;

  const daysSinceContact = calculateDaysSinceContact(investor);
  const daysInStage = calculateDaysInStage(investor);
  const stageThreshold = thresholds.stageDays[investor.stage];
  const responseTimeTrend = analyzeResponseTimeTrend(investor);

  // Check various stale conditions
  if (daysSinceContact > stageThreshold) return true;
  if (investor.stage !== 'close' && daysInStage > thresholds.stageStagnation) return true;
  if (responseTimeTrend === 'degrading') return true;
  if (countRecentNegativeSentiments(investor) >= thresholds.negativeSentimentThreshold) return true;

  return false;
}

/**
 * Detect all stale deals in the pipeline
 * Returns a list of stale deal alerts with temperature, reasons, and recommendations
 */
export async function detectStaleDeals(
  customThresholds?: Partial<StaleThresholds>
): Promise<StaleDealAlert[]> {
  const thresholds: StaleThresholds = {
    ...DEFAULT_THRESHOLDS,
    ...customThresholds,
    stageDays: {
      ...DEFAULT_THRESHOLDS.stageDays,
      ...customThresholds?.stageDays,
    },
  };

  const investors = await listInvestors();
  const alerts: StaleDealAlert[] = [];

  for (const investor of investors) {
    if (!isStale(investor, thresholds)) continue;

    const daysSinceContact = calculateDaysSinceContact(investor);
    const daysInStage = calculateDaysInStage(investor);
    const responseTimeTrend = analyzeResponseTimeTrend(investor);

    const temperature = determineDealTemperature(
      investor,
      daysSinceContact,
      daysInStage,
      responseTimeTrend,
      thresholds
    );

    const reasons = generateReasons(
      investor,
      daysSinceContact,
      daysInStage,
      responseTimeTrend,
      thresholds
    );

    const recommendations = generateRecommendations(
      investor,
      temperature,
      daysSinceContact,
      responseTimeTrend
    );

    const urgency = determineUrgency(
      temperature,
      investor.stage,
      investor.heat_level,
      daysSinceContact
    );

    alerts.push({
      investor,
      temperature,
      days_since_contact: daysSinceContact,
      days_in_stage: daysInStage,
      response_time_trend: responseTimeTrend,
      reasons,
      recommendations,
      urgency,
    });
  }

  // Sort by urgency (critical first) then by temperature
  const urgencyOrder = { critical: 0, high: 1, medium: 2, low: 3 };
  const tempOrder = { likely_lost: 0, cooling: 1, warming: 2 };

  return alerts.sort((a, b) => {
    const urgencyDiff = urgencyOrder[a.urgency] - urgencyOrder[b.urgency];
    if (urgencyDiff !== 0) return urgencyDiff;
    return tempOrder[a.temperature] - tempOrder[b.temperature];
  });
}

/**
 * Get a summary of stale deals by temperature
 */
export async function getStaleDealSummary(): Promise<{
  warming: number;
  cooling: number;
  likely_lost: number;
  total: number;
  critical_count: number;
}> {
  const alerts = await detectStaleDeals();
  
  return {
    warming: alerts.filter(a => a.temperature === 'warming').length,
    cooling: alerts.filter(a => a.temperature === 'cooling').length,
    likely_lost: alerts.filter(a => a.temperature === 'likely_lost').length,
    total: alerts.length,
    critical_count: alerts.filter(a => a.urgency === 'critical').length,
  };
}

/**
 * Get stale deals filtered by temperature
 */
export async function getStaleByTemperature(
  temperature: DealTemperature
): Promise<StaleDealAlert[]> {
  const alerts = await detectStaleDeals();
  return alerts.filter(a => a.temperature === temperature);
}

/**
 * Get the most critical stale deals that need immediate attention
 */
export async function getCriticalStaleDeals(limit: number = 5): Promise<StaleDealAlert[]> {
  const alerts = await detectStaleDeals();
  return alerts
    .filter(a => a.urgency === 'critical' || a.urgency === 'high')
    .slice(0, limit);
}
