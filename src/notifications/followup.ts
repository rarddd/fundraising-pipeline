/**
 * Follow-up Scheduling System
 * US-005: Schedule and track investor follow-ups with intelligent reminders
 */

import { Investor, FollowUp, Sentiment } from '../core/types.js';
import { getInvestor, updateInvestor, listInvestors } from '../core/investors.js';
import { calculateDaysSinceContact } from '../core/interactions.js';
import { promises as fs } from 'fs';
import path from 'path';

/** Default days to schedule follow-up after last contact */
const DEFAULT_FOLLOWUP_DAYS = 3;

/** Days threshold after which we alert for stale contact */
const STALE_CONTACT_DAYS = 5;

const DATA_DIR = path.join(__dirname, '../../data/investors');

/**
 * Write investor data to file
 */
async function writeInvestor(investor: Investor): Promise<void> {
  const filePath = path.join(DATA_DIR, `${investor.id}.json`);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(investor, null, 2));
}

/**
 * Result of scheduling a follow-up
 */
export interface ScheduleFollowUpResult {
  investor: Investor;
  follow_up: FollowUp;
  days_until_due: number;
}

/**
 * Schedule a follow-up reminder for an investor
 * @param investorId - The investor's ID
 * @param days - Days from now to schedule (default: 3)
 * @param action - Optional custom action description
 */
export async function scheduleFollowUp(
  investorId: string,
  days: number = DEFAULT_FOLLOWUP_DAYS,
  action?: string
): Promise<ScheduleFollowUpResult | null> {
  const investor = await getInvestor(investorId);
  if (!investor) {
    return null;
  }

  const now = new Date();
  const followUpDate = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

  // Generate action based on last interaction if not provided
  const followUpAction = action ?? generateActionFromLastInteraction(investor);

  const followUp: FollowUp = {
    date: followUpDate.toISOString(),
    action: followUpAction,
    completed: false,
  };

  // Update investor with new follow-up
  investor.follow_up = followUp;
  investor.updated_at = new Date().toISOString();
  await writeInvestor(investor);

  return {
    investor,
    follow_up: followUp,
    days_until_due: days,
  };
}

/**
 * Generate action text based on the last interaction
 */
function generateActionFromLastInteraction(investor: Investor): string {
  if (investor.interactions.length === 0) {
    return 'Initial outreach - send intro email';
  }

  const lastInteraction = investor.interactions
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0];

  // Use next_steps from last interaction if available
  if (lastInteraction.next_steps && lastInteraction.next_steps.trim()) {
    return lastInteraction.next_steps;
  }

  // Generate based on interaction type
  switch (lastInteraction.type) {
    case 'email':
      return 'Follow up on previous email';
    case 'call':
      return 'Send follow-up email summarizing call';
    case 'meeting':
      return 'Send thank you and next steps';
    case 'intro':
      return 'Check if intro was made, follow up';
    case 'due_diligence':
      return 'Provide additional DD materials';
    default:
      return 'Check in and maintain relationship';
  }
}

/**
 * Overdue follow-up record
 */
export interface OverdueFollowUp {
  investor: Investor;
  follow_up: FollowUp;
  days_overdue: number;
  is_stale_contact: boolean;
}

/**
 * Get all investors with overdue follow-ups
 * Also flags investors with >5 days since last contact (stale)
 */
export async function getOverdueFollowUps(): Promise<OverdueFollowUp[]> {
  const investors = await listInvestors();
  const now = new Date();
  const overdue: OverdueFollowUp[] = [];

  for (const investor of investors) {
    // Skip investors marked as 'lost' or 'close'
    if (investor.stage === 'lost' || investor.stage === 'close') {
      continue;
    }

    const daysSinceContact = calculateDaysSinceContact(investor);
    const isStaleContact = daysSinceContact > STALE_CONTACT_DAYS;

    // Check if there's a scheduled follow-up that's overdue
    if (investor.follow_up && !investor.follow_up.completed) {
      const followUpDate = new Date(investor.follow_up.date);
      if (followUpDate < now) {
        const diffMs = now.getTime() - followUpDate.getTime();
        const daysOverdue = Math.floor(diffMs / (1000 * 60 * 60 * 24));

        overdue.push({
          investor,
          follow_up: investor.follow_up,
          days_overdue: daysOverdue,
          is_stale_contact: isStaleContact,
        });
      }
    } else if (isStaleContact && !investor.follow_up) {
      // No follow-up scheduled but contact is stale - create a synthetic overdue entry
      overdue.push({
        investor,
        follow_up: {
          date: now.toISOString(),
          action: 'ALERT: No contact in ' + daysSinceContact + ' days - schedule follow-up',
          completed: false,
        },
        days_overdue: daysSinceContact - STALE_CONTACT_DAYS,
        is_stale_contact: true,
      });
    }
  }

  // Sort by days overdue (most overdue first)
  return overdue.sort((a, b) => b.days_overdue - a.days_overdue);
}

/**
 * Generated follow-up message
 */
export interface FollowUpMessage {
  subject: string;
  body: string;
  tone: 'warm' | 'professional' | 'urgent';
  suggested_channel: 'email' | 'call' | 'meeting';
}

/**
 * Generate a suggested follow-up message based on last interaction
 * @param investorId - The investor's ID
 */
export async function generateFollowUpMessage(
  investorId: string
): Promise<FollowUpMessage | null> {
  const investor = await getInvestor(investorId);
  if (!investor) {
    return null;
  }

  const daysSinceContact = calculateDaysSinceContact(investor);
  const lastInteraction = investor.interactions.length > 0
    ? investor.interactions.sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
      )[0]
    : null;

  // Determine tone based on sentiment and days since contact
  let tone: 'warm' | 'professional' | 'urgent' = 'professional';
  if (daysSinceContact > STALE_CONTACT_DAYS) {
    tone = 'urgent';
  } else if (lastInteraction?.sentiment === 'positive') {
    tone = 'warm';
  }

  // Determine suggested channel
  let suggestedChannel: 'email' | 'call' | 'meeting' = 'email';
  if (investor.stage === 'dd' || investor.stage === 'term_sheet') {
    suggestedChannel = 'call';
  } else if (investor.heat_level >= 4) {
    suggestedChannel = 'meeting';
  }

  // Generate message based on context
  const subject = generateSubject(investor, lastInteraction?.sentiment);
  const body = generateBody(investor, lastInteraction, daysSinceContact, tone);

  return {
    subject,
    body,
    tone,
    suggested_channel: suggestedChannel,
  };
}

/**
 * Generate email subject line
 */
function generateSubject(investor: Investor, sentiment?: Sentiment): string {
  const stageSubjects: Record<string, string> = {
    lead: `Quick follow-up - ${investor.fund}`,
    intro: `Following up on our introduction`,
    meeting: `Great connecting - next steps`,
    dd: `${investor.fund} - Additional materials`,
    term_sheet: `Moving forward together`,
    close: `Excited to partner`,
    lost: `Staying in touch`,
  };

  return stageSubjects[investor.stage] || `Following up - ${investor.name}`;
}

/**
 * Generate email body
 */
function generateBody(
  investor: Investor,
  lastInteraction: { type: string; summary: string; next_steps: string } | null,
  daysSinceContact: number,
  tone: 'warm' | 'professional' | 'urgent'
): string {
  const greeting = `Hi ${investor.name.split(' ')[0]},\n\n`;
  
  let opening = '';
  if (tone === 'urgent' && daysSinceContact > STALE_CONTACT_DAYS) {
    opening = `I wanted to reach out as it's been a little while since we connected. `;
  } else if (tone === 'warm') {
    opening = `Hope you're doing well! `;
  } else {
    opening = `I hope this message finds you well. `;
  }

  let context = '';
  if (lastInteraction) {
    if (lastInteraction.type === 'meeting') {
      context = `I really enjoyed our recent meeting and wanted to follow up on our conversation. `;
    } else if (lastInteraction.type === 'call') {
      context = `Thanks again for taking the time to chat. `;
    } else if (lastInteraction.next_steps) {
      context = `Following up on our discussion about ${lastInteraction.next_steps.toLowerCase()}. `;
    }
  } else {
    context = `I'd love to find time to connect and share what we're building at [Company]. `;
  }

  // Use research hot buttons if available
  let personalization = '';
  if (investor.research.hot_buttons.length > 0) {
    personalization = `Given your interest in ${investor.research.hot_buttons[0]}, I think there's a strong fit here. `;
  }

  const closing = `\nWould love to find a time to connect. Let me know what works for you.\n\nBest,\n[Your name]`;

  return greeting + opening + context + personalization + closing;
}

/**
 * Mark a follow-up as completed
 * @param investorId - The investor's ID
 */
export async function completeFollowUp(investorId: string): Promise<Investor | null> {
  const investor = await getInvestor(investorId);
  if (!investor || !investor.follow_up) {
    return null;
  }

  investor.follow_up.completed = true;
  investor.updated_at = new Date().toISOString();
  await writeInvestor(investor);

  return investor;
}

/**
 * Clear/remove a scheduled follow-up
 * @param investorId - The investor's ID
 */
export async function clearFollowUp(investorId: string): Promise<Investor | null> {
  const investor = await getInvestor(investorId);
  if (!investor) {
    return null;
  }

  investor.follow_up = null;
  investor.updated_at = new Date().toISOString();
  await writeInvestor(investor);

  return investor;
}

/**
 * Get follow-up status summary
 */
export interface FollowUpSummary {
  total_scheduled: number;
  overdue: number;
  due_today: number;
  upcoming: number;
  stale_contacts: number;
}

/**
 * Get a summary of all follow-up statuses
 */
export async function getFollowUpSummary(): Promise<FollowUpSummary> {
  const investors = await listInvestors();
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);

  let totalScheduled = 0;
  let overdue = 0;
  let dueToday = 0;
  let upcoming = 0;
  let staleContacts = 0;

  for (const investor of investors) {
    // Skip closed/lost
    if (investor.stage === 'lost' || investor.stage === 'close') {
      continue;
    }

    const daysSinceContact = calculateDaysSinceContact(investor);
    if (daysSinceContact > STALE_CONTACT_DAYS) {
      staleContacts++;
    }

    if (investor.follow_up && !investor.follow_up.completed) {
      totalScheduled++;
      const followUpDate = new Date(investor.follow_up.date);

      if (followUpDate < todayStart) {
        overdue++;
      } else if (followUpDate >= todayStart && followUpDate < todayEnd) {
        dueToday++;
      } else {
        upcoming++;
      }
    }
  }

  return {
    total_scheduled: totalScheduled,
    overdue,
    due_today: dueToday,
    upcoming,
    stale_contacts: staleContacts,
  };
}
