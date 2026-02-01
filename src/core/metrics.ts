/**
 * Pipeline Dashboard Metrics
 * US-007: Comprehensive pipeline analytics and statistics
 */

import { Investor, Stage } from './types.js';
import { listInvestors } from './investors.js';

/** Pipeline stages in order (excluding 'lost') */
const STAGE_ORDER: Stage[] = ['lead', 'intro', 'meeting', 'dd', 'term_sheet', 'close'];

/** Default expected amounts by stage (weighted probability) */
const STAGE_EXPECTED_MULTIPLIER: Record<Stage, number> = {
  lead: 0.05,
  intro: 0.10,
  meeting: 0.20,
  dd: 0.40,
  term_sheet: 0.70,
  close: 1.0,
  lost: 0,
};

/** Base check size estimate by heat level ($) */
const HEAT_TO_CHECK_SIZE: Record<number, number> = {
  1: 50_000,
  2: 100_000,
  3: 250_000,
  4: 500_000,
  5: 1_000_000,
};

/** Count of investors by stage */
export interface StageCount {
  stage: Stage;
  count: number;
  percentage: number;
}

/** Average time spent in each stage (in days) */
export interface StageTime {
  stage: Stage;
  averageDays: number;
  medianDays: number;
  investorCount: number;
}

/** Conversion rate between consecutive stages */
export interface ConversionRate {
  fromStage: Stage;
  toStage: Stage;
  rate: number;
  converted: number;
  total: number;
}

/** Expected close amount calculation */
export interface ExpectedClose {
  totalExpected: number;
  byStage: {
    stage: Stage;
    count: number;
    expectedAmount: number;
  }[];
  weightedPipeline: number;
}

/** Follow-up compliance stats */
export interface FollowUpCompliance {
  totalWithFollowUp: number;
  completedOnTime: number;
  overdue: number;
  complianceRate: number;
  overdueInvestors: {
    id: string;
    name: string;
    fund: string;
    daysOverdue: number;
    action: string;
  }[];
}

/** Full pipeline metrics */
export interface PipelineMetrics {
  totalInvestors: number;
  activeInvestors: number;
  lostInvestors: number;
  countByStage: StageCount[];
  timeByStage: StageTime[];
  conversionRates: ConversionRate[];
  expectedClose: ExpectedClose;
  followUpCompliance: FollowUpCompliance;
  velocityMetrics: {
    averageDaysInPipeline: number;
    averageDaysToClose: number;
    closedThisMonth: number;
    closedThisQuarter: number;
  };
}

/**
 * Calculate days between two ISO date strings
 */
function daysBetween(dateA: string, dateB: string): number {
  const a = new Date(dateA);
  const b = new Date(dateB);
  const diffMs = Math.abs(b.getTime() - a.getTime());
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * Calculate median of an array of numbers
 */
function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Get investor counts by stage
 */
function calculateCountByStage(investors: Investor[]): StageCount[] {
  const counts: Record<Stage, number> = {
    lead: 0,
    intro: 0,
    meeting: 0,
    dd: 0,
    term_sheet: 0,
    close: 0,
    lost: 0,
  };

  for (const inv of investors) {
    counts[inv.stage]++;
  }

  const total = investors.length || 1; // Avoid division by zero

  return Object.entries(counts).map(([stage, count]) => ({
    stage: stage as Stage,
    count,
    percentage: Math.round((count / total) * 100 * 10) / 10,
  }));
}

/**
 * Calculate average time spent in each stage
 * Uses the time from stage entry (approximated from interaction history) to now or stage exit
 */
function calculateTimeByStage(investors: Investor[]): StageTime[] {
  const stageData: Record<Stage, number[]> = {
    lead: [],
    intro: [],
    meeting: [],
    dd: [],
    term_sheet: [],
    close: [],
    lost: [],
  };

  const now = new Date().toISOString();

  for (const inv of investors) {
    // Estimate time in current stage as days since last update or creation
    const stageEntryDate = inv.interactions.length > 0
      ? inv.interactions[inv.interactions.length - 1].date  // Most recent interaction as proxy
      : inv.created_at;
    
    const daysInStage = daysBetween(stageEntryDate, now);
    stageData[inv.stage].push(daysInStage);
  }

  return Object.entries(stageData).map(([stage, days]) => ({
    stage: stage as Stage,
    averageDays: days.length > 0
      ? Math.round((days.reduce((a, b) => a + b, 0) / days.length) * 10) / 10
      : 0,
    medianDays: Math.round(median(days) * 10) / 10,
    investorCount: days.length,
  }));
}

/**
 * Calculate conversion rates between consecutive pipeline stages
 */
function calculateConversionRates(investors: Investor[]): ConversionRate[] {
  const rates: ConversionRate[] = [];
  
  // Calculate historical progression through stages
  // An investor "passed through" a stage if their current stage index is >= that stage index
  const getStageIndex = (stage: Stage): number => {
    const idx = STAGE_ORDER.indexOf(stage);
    return idx === -1 ? -1 : idx; // lost returns -1
  };

  for (let i = 0; i < STAGE_ORDER.length - 1; i++) {
    const fromStage = STAGE_ORDER[i];
    const toStage = STAGE_ORDER[i + 1];

    // Count investors who reached or passed fromStage (excluding lost before reaching it)
    const reachedFrom = investors.filter(inv => {
      const currentIdx = getStageIndex(inv.stage);
      const fromIdx = i;
      // If lost, they didn't convert beyond their last active stage
      if (inv.stage === 'lost') return false;
      return currentIdx >= fromIdx;
    }).length;

    // Count investors who reached or passed toStage
    const reachedTo = investors.filter(inv => {
      const currentIdx = getStageIndex(inv.stage);
      const toIdx = i + 1;
      if (inv.stage === 'lost') return false;
      return currentIdx >= toIdx;
    }).length;

    rates.push({
      fromStage,
      toStage,
      rate: reachedFrom > 0 ? Math.round((reachedTo / reachedFrom) * 100 * 10) / 10 : 0,
      converted: reachedTo,
      total: reachedFrom,
    });
  }

  return rates;
}

/**
 * Calculate expected close amounts based on stage and heat level
 */
function calculateExpectedClose(investors: Investor[]): ExpectedClose {
  const activeInvestors = investors.filter(inv => inv.stage !== 'lost');
  
  const byStage: ExpectedClose['byStage'] = [];
  let totalExpected = 0;
  let weightedPipeline = 0;

  for (const stage of STAGE_ORDER) {
    const stageInvestors = activeInvestors.filter(inv => inv.stage === stage);
    const count = stageInvestors.length;
    
    // Calculate expected amount: sum of (heat-based check size * stage probability)
    let expectedAmount = 0;
    for (const inv of stageInvestors) {
      const checkSize = HEAT_TO_CHECK_SIZE[inv.heat_level] || HEAT_TO_CHECK_SIZE[3];
      const probability = STAGE_EXPECTED_MULTIPLIER[stage];
      expectedAmount += checkSize * probability;
      weightedPipeline += checkSize; // Total pipeline value without probability weighting
    }

    byStage.push({
      stage,
      count,
      expectedAmount: Math.round(expectedAmount),
    });

    totalExpected += expectedAmount;
  }

  return {
    totalExpected: Math.round(totalExpected),
    byStage,
    weightedPipeline: Math.round(weightedPipeline),
  };
}

/**
 * Calculate follow-up compliance rate
 */
function calculateFollowUpCompliance(investors: Investor[]): FollowUpCompliance {
  const now = new Date();
  const activeInvestors = investors.filter(inv => inv.stage !== 'lost' && inv.stage !== 'close');
  
  const withFollowUp = activeInvestors.filter(inv => inv.follow_up !== null);
  const completed = withFollowUp.filter(inv => inv.follow_up?.completed === true);
  
  const overdueList: FollowUpCompliance['overdueInvestors'] = [];
  
  for (const inv of withFollowUp) {
    if (!inv.follow_up || inv.follow_up.completed) continue;
    
    const dueDate = new Date(inv.follow_up.date);
    if (dueDate < now) {
      const daysOverdue = daysBetween(inv.follow_up.date, now.toISOString());
      overdueList.push({
        id: inv.id,
        name: inv.name,
        fund: inv.fund,
        daysOverdue,
        action: inv.follow_up.action,
      });
    }
  }

  // Sort by most overdue first
  overdueList.sort((a, b) => b.daysOverdue - a.daysOverdue);

  const totalWithFollowUp = withFollowUp.length;
  const completedOnTime = completed.length;
  const overdue = overdueList.length;

  return {
    totalWithFollowUp,
    completedOnTime,
    overdue,
    complianceRate: totalWithFollowUp > 0
      ? Math.round(((totalWithFollowUp - overdue) / totalWithFollowUp) * 100 * 10) / 10
      : 100,
    overdueInvestors: overdueList,
  };
}

/**
 * Calculate velocity metrics (time-based performance)
 */
function calculateVelocityMetrics(investors: Investor[]): PipelineMetrics['velocityMetrics'] {
  const now = new Date();
  const thisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const thisQuarter = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);

  const activeInvestors = investors.filter(inv => inv.stage !== 'lost');
  const closedInvestors = investors.filter(inv => inv.stage === 'close');

  // Average days in pipeline (from created_at to now for active, to updated_at for closed)
  const pipelineDays = activeInvestors.map(inv => 
    daysBetween(inv.created_at, now.toISOString())
  );
  
  const avgDaysInPipeline = pipelineDays.length > 0
    ? Math.round((pipelineDays.reduce((a, b) => a + b, 0) / pipelineDays.length) * 10) / 10
    : 0;

  // Average days to close
  const closeDays = closedInvestors.map(inv => 
    daysBetween(inv.created_at, inv.updated_at)
  );
  
  const avgDaysToClose = closeDays.length > 0
    ? Math.round((closeDays.reduce((a, b) => a + b, 0) / closeDays.length) * 10) / 10
    : 0;

  // Closed this month/quarter
  const closedThisMonth = closedInvestors.filter(inv => 
    new Date(inv.updated_at) >= thisMonth
  ).length;

  const closedThisQuarter = closedInvestors.filter(inv => 
    new Date(inv.updated_at) >= thisQuarter
  ).length;

  return {
    averageDaysInPipeline: avgDaysInPipeline,
    averageDaysToClose: avgDaysToClose,
    closedThisMonth,
    closedThisQuarter,
  };
}

/**
 * Get comprehensive pipeline metrics
 * Main entry point for dashboard data
 */
export async function getPipelineMetrics(): Promise<PipelineMetrics> {
  const investors = await listInvestors();
  
  const activeInvestors = investors.filter(inv => inv.stage !== 'lost');
  const lostInvestors = investors.filter(inv => inv.stage === 'lost');

  return {
    totalInvestors: investors.length,
    activeInvestors: activeInvestors.length,
    lostInvestors: lostInvestors.length,
    countByStage: calculateCountByStage(investors),
    timeByStage: calculateTimeByStage(investors),
    conversionRates: calculateConversionRates(investors),
    expectedClose: calculateExpectedClose(investors),
    followUpCompliance: calculateFollowUpCompliance(investors),
    velocityMetrics: calculateVelocityMetrics(investors),
  };
}

/**
 * Get quick summary stats (lightweight version for frequent polling)
 */
export async function getQuickStats(): Promise<{
  total: number;
  active: number;
  byStage: Record<Stage, number>;
  overdueFollowUps: number;
  expectedClose: number;
}> {
  const investors = await listInvestors();
  
  const byStage: Record<Stage, number> = {
    lead: 0,
    intro: 0,
    meeting: 0,
    dd: 0,
    term_sheet: 0,
    close: 0,
    lost: 0,
  };

  for (const inv of investors) {
    byStage[inv.stage]++;
  }

  const now = new Date();
  let overdueFollowUps = 0;
  
  for (const inv of investors) {
    if (inv.follow_up && !inv.follow_up.completed && new Date(inv.follow_up.date) < now) {
      overdueFollowUps++;
    }
  }

  const expectedClose = calculateExpectedClose(investors).totalExpected;

  return {
    total: investors.length,
    active: investors.filter(inv => inv.stage !== 'lost').length,
    byStage,
    overdueFollowUps,
    expectedClose,
  };
}
