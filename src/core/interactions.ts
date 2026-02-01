/**
 * Interaction Logging System
 * US-003: Track all investor interactions with sentiment analysis
 */

import { Interaction, InteractionType, Sentiment, Investor } from './types.js';
import { getInvestor, updateInvestor } from './investors.js';
import { promises as fs } from 'fs';
import path from 'path';

const DATA_DIR = path.join(__dirname, '../../data/investors');

/**
 * Input data for logging a new interaction
 */
export interface LogInteractionInput {
  type: InteractionType;
  summary: string;
  next_steps: string;
  sentiment: Sentiment;
  date?: string; // Optional, defaults to now
}

/**
 * Result of logging an interaction
 */
export interface LogInteractionResult {
  interaction: Interaction;
  investor: Investor;
  days_since_contact: number;
}

/**
 * Write investor data to file
 */
async function writeInvestor(investor: Investor): Promise<void> {
  const filePath = path.join(DATA_DIR, `${investor.id}.json`);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(investor, null, 2));
}

/**
 * Calculate days since the last contact with an investor
 */
export function calculateDaysSinceContact(investor: Investor): number {
  if (investor.interactions.length === 0) {
    // If no interactions, calculate from created_at
    const created = new Date(investor.created_at);
    const now = new Date();
    const diffMs = now.getTime() - created.getTime();
    return Math.floor(diffMs / (1000 * 60 * 60 * 24));
  }

  // Find the most recent interaction
  const sortedInteractions = [...investor.interactions].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  const lastContact = new Date(sortedInteractions[0].date);
  const now = new Date();
  const diffMs = now.getTime() - lastContact.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * Log a new interaction with an investor
 * Automatically updates the investor's last_contact (updated_at) timestamp
 */
export async function logInteraction(
  investorId: string,
  data: LogInteractionInput
): Promise<LogInteractionResult | null> {
  const investor = await getInvestor(investorId);
  if (!investor) {
    return null;
  }

  const now = new Date().toISOString();

  // Create the interaction record
  const interaction: Interaction = {
    date: data.date ?? now,
    type: data.type,
    summary: data.summary,
    next_steps: data.next_steps,
    sentiment: data.sentiment,
  };

  // Add interaction to the investor's history
  investor.interactions.push(interaction);

  // Auto-update last_contact date (using updated_at)
  investor.updated_at = now;

  // Save the updated investor
  await writeInvestor(investor);

  // Calculate days since contact (will be 0 for a new interaction today)
  const days_since_contact = calculateDaysSinceContact(investor);

  return {
    interaction,
    investor,
    days_since_contact,
  };
}

/**
 * Get all interactions for an investor, sorted by date (most recent first)
 */
export async function getInteractions(investorId: string): Promise<Interaction[] | null> {
  const investor = await getInvestor(investorId);
  if (!investor) {
    return null;
  }

  // Return interactions sorted by date descending (most recent first)
  return [...investor.interactions].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
}

/**
 * Get interaction statistics for an investor
 */
export interface InteractionStats {
  total_interactions: number;
  days_since_contact: number;
  last_interaction: Interaction | null;
  interaction_frequency: number; // Average days between interactions
  sentiment_breakdown: {
    positive: number;
    neutral: number;
    negative: number;
  };
  type_breakdown: Record<InteractionType, number>;
}

/**
 * Calculate interaction statistics for an investor
 */
export async function getInteractionStats(investorId: string): Promise<InteractionStats | null> {
  const investor = await getInvestor(investorId);
  if (!investor) {
    return null;
  }

  const interactions = investor.interactions;
  const sortedInteractions = [...interactions].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  // Calculate sentiment breakdown
  const sentiment_breakdown = {
    positive: 0,
    neutral: 0,
    negative: 0,
  };
  for (const i of interactions) {
    sentiment_breakdown[i.sentiment]++;
  }

  // Calculate type breakdown
  const type_breakdown: Record<InteractionType, number> = {
    email: 0,
    call: 0,
    meeting: 0,
    intro: 0,
    follow_up: 0,
    due_diligence: 0,
    other: 0,
  };
  for (const i of interactions) {
    type_breakdown[i.type]++;
  }

  // Calculate interaction frequency (average days between interactions)
  let interaction_frequency = 0;
  if (sortedInteractions.length >= 2) {
    const oldest = new Date(sortedInteractions[sortedInteractions.length - 1].date);
    const newest = new Date(sortedInteractions[0].date);
    const totalDays = Math.floor((newest.getTime() - oldest.getTime()) / (1000 * 60 * 60 * 24));
    interaction_frequency = Math.round(totalDays / (sortedInteractions.length - 1));
  }

  return {
    total_interactions: interactions.length,
    days_since_contact: calculateDaysSinceContact(investor),
    last_interaction: sortedInteractions.length > 0 ? sortedInteractions[0] : null,
    interaction_frequency,
    sentiment_breakdown,
    type_breakdown,
  };
}
