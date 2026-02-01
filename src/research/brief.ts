/**
 * Pre-Call Research Brief Generator
 * US-004: Generate investor research briefs before calls
 */

import { promises as fs } from 'fs';
import path from 'path';
import { Investor } from '../core/types.js';
import { getInvestor } from '../core/investors.js';

const RESEARCH_DIR = path.join(__dirname, '../../data/research');

/** Search result from web research */
export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

/** Aggregated research data from web searches */
export interface WebResearchData {
  recentInvestments: SearchResult[];
  podcasts: SearchResult[];
  twitterActivity: SearchResult[];
  newsArticles: SearchResult[];
}

/** Generated research brief structure */
export interface ResearchBrief {
  investorId: string;
  investorName: string;
  fund: string;
  generatedAt: string;
  quickFacts: string[];
  hotButtons: string[];
  predictedQuestions: string[];
  talkingPoints: string[];
  recentInvestments: SearchResult[];
  podcasts: SearchResult[];
  twitterHighlights: SearchResult[];
  currentStage: string;
  heatLevel: number;
}

/**
 * Search query builder for different research categories
 */
export function buildSearchQueries(investor: Investor): {
  investments: string;
  podcasts: string;
  twitter: string;
  news: string;
} {
  const { name, fund } = investor;
  return {
    investments: `"${name}" OR "${fund}" recent investments portfolio companies 2024 2025`,
    podcasts: `"${name}" OR "${fund}" podcast interview venture capital`,
    twitter: `"${name}" "${fund}" site:twitter.com OR site:x.com`,
    news: `"${name}" "${fund}" venture capital news funding`,
  };
}

/**
 * Generate hot buttons based on investor thesis and research
 */
function generateHotButtons(investor: Investor, research: WebResearchData): string[] {
  const hotButtons: string[] = [];

  // From existing research notes
  if (investor.research.hot_buttons.length > 0) {
    hotButtons.push(...investor.research.hot_buttons);
  }

  // Infer from thesis notes
  const thesisNotes = investor.research.thesis_notes.toLowerCase();
  
  if (thesisNotes.includes('ai') || thesisNotes.includes('machine learning')) {
    hotButtons.push('AI/ML differentiation and moat');
  }
  if (thesisNotes.includes('saas') || thesisNotes.includes('enterprise')) {
    hotButtons.push('Enterprise sales motion and GTM');
  }
  if (thesisNotes.includes('consumer')) {
    hotButtons.push('User acquisition and retention metrics');
  }
  if (thesisNotes.includes('fintech')) {
    hotButtons.push('Regulatory compliance and risk management');
  }
  if (thesisNotes.includes('marketplace')) {
    hotButtons.push('Supply/demand dynamics and unit economics');
  }
  if (thesisNotes.includes('deep tech') || thesisNotes.includes('hardware')) {
    hotButtons.push('Technical moat and IP protection');
  }

  // Default hot buttons for any investor
  if (hotButtons.length === 0) {
    hotButtons.push(
      'Market size and TAM analysis',
      'Team background and domain expertise',
      'Competitive differentiation'
    );
  }

  return [...new Set(hotButtons)]; // Dedupe
}

/**
 * Generate predicted questions based on stage and investor profile
 */
function generatePredictedQuestions(investor: Investor): string[] {
  const questions: string[] = [];
  const { stage } = investor;

  // Universal questions
  questions.push(
    'What makes your team uniquely positioned to win?',
    'How do you think about competition?',
    'What are your key metrics right now?'
  );

  // Stage-specific questions
  switch (stage) {
    case 'lead':
    case 'intro':
      questions.push(
        'Why now? What changed in the market?',
        'What\'s your current traction?',
        'How did you come to this idea?'
      );
      break;
    case 'meeting':
      questions.push(
        'Walk me through your unit economics',
        'What does success look like in 12 months?',
        'Who are your best customers and why?'
      );
      break;
    case 'dd':
      questions.push(
        'Can we speak with some of your customers?',
        'What are your biggest risks and how are you mitigating them?',
        'Walk me through your financial model assumptions'
      );
      break;
    case 'term_sheet':
      questions.push(
        'What other terms are you considering?',
        'How are you thinking about board composition?',
        'What\'s your ideal partner profile?'
      );
      break;
    default:
      break;
  }

  return questions;
}

/**
 * Generate talking points tailored to investor thesis
 */
function generateTalkingPoints(investor: Investor, research: WebResearchData): string[] {
  const talkingPoints: string[] = [];
  const thesisNotes = investor.research.thesis_notes.toLowerCase();

  // Reference their portfolio if we have recent investment data
  if (research.recentInvestments.length > 0) {
    const recentCompany = research.recentInvestments[0].title;
    talkingPoints.push(
      `Reference their recent investment patterns and portfolio synergies`
    );
  }

  // Reference their content if we found podcasts
  if (research.podcasts.length > 0) {
    talkingPoints.push(
      `Mention insights from their recent podcast/interview appearances`
    );
  }

  // Thesis-aligned talking points
  if (thesisNotes.includes('ai')) {
    talkingPoints.push(
      'Emphasize AI-native architecture and data moats',
      'Highlight LLM/ML expertise on the team'
    );
  }
  if (thesisNotes.includes('enterprise') || thesisNotes.includes('b2b')) {
    talkingPoints.push(
      'Lead with enterprise customer logos and case studies',
      'Discuss sales cycle and expansion revenue'
    );
  }
  if (thesisNotes.includes('growth')) {
    talkingPoints.push(
      'Focus on growth metrics and trajectory',
      'Highlight capital efficiency and path to profitability'
    );
  }

  // Default talking points
  if (talkingPoints.length < 3) {
    talkingPoints.push(
      'Connect your vision to macro market trends',
      'Show clear path to 10x from current stage',
      'Demonstrate deep customer understanding with specific insights'
    );
  }

  return talkingPoints;
}

/**
 * Generate quick facts summary
 */
function generateQuickFacts(investor: Investor, research: WebResearchData): string[] {
  const facts: string[] = [
    `**Name:** ${investor.name}`,
    `**Fund:** ${investor.fund}`,
    `**Current Stage:** ${investor.stage.toUpperCase()}`,
    `**Heat Level:** ${'🔥'.repeat(investor.heat_level)} (${investor.heat_level}/5)`,
  ];

  if (investor.research.thesis_notes) {
    facts.push(`**Thesis:** ${investor.research.thesis_notes}`);
  }

  if (investor.research.recent_investments.length > 0) {
    facts.push(`**Known Portfolio:** ${investor.research.recent_investments.slice(0, 5).join(', ')}`);
  }

  if (investor.interactions.length > 0) {
    const lastInteraction = investor.interactions[investor.interactions.length - 1];
    facts.push(`**Last Interaction:** ${lastInteraction.date} - ${lastInteraction.type}`);
    facts.push(`**Last Sentiment:** ${lastInteraction.sentiment}`);
  }

  return facts;
}

/**
 * Format research brief as markdown
 */
function formatBriefAsMarkdown(brief: ResearchBrief): string {
  const lines: string[] = [];

  lines.push(`# Pre-Call Research Brief: ${brief.investorName}`);
  lines.push(`**Fund:** ${brief.fund}`);
  lines.push(`**Generated:** ${brief.generatedAt}`);
  lines.push('');

  // Quick Facts
  lines.push('## 📊 Quick Facts');
  brief.quickFacts.forEach(fact => lines.push(`- ${fact}`));
  lines.push('');

  // Hot Buttons
  lines.push('## 🔥 Hot Buttons');
  lines.push('*Topics this investor cares most about:*');
  brief.hotButtons.forEach(button => lines.push(`- ${button}`));
  lines.push('');

  // Predicted Questions
  lines.push('## ❓ Predicted Questions');
  lines.push('*Be prepared to answer:*');
  brief.predictedQuestions.forEach((q, i) => lines.push(`${i + 1}. ${q}`));
  lines.push('');

  // Talking Points
  lines.push('## 💬 Talking Points');
  lines.push('*Tailored to their investment thesis:*');
  brief.talkingPoints.forEach(point => lines.push(`- ${point}`));
  lines.push('');

  // Recent Investments
  if (brief.recentInvestments.length > 0) {
    lines.push('## 💰 Recent Investments');
    brief.recentInvestments.forEach(inv => {
      lines.push(`- [${inv.title}](${inv.url})`);
      if (inv.snippet) lines.push(`  > ${inv.snippet}`);
    });
    lines.push('');
  }

  // Podcasts & Interviews
  if (brief.podcasts.length > 0) {
    lines.push('## 🎙️ Podcasts & Interviews');
    brief.podcasts.forEach(pod => {
      lines.push(`- [${pod.title}](${pod.url})`);
      if (pod.snippet) lines.push(`  > ${pod.snippet}`);
    });
    lines.push('');
  }

  // Twitter/Social Highlights
  if (brief.twitterHighlights.length > 0) {
    lines.push('## 🐦 Recent Social Activity');
    brief.twitterHighlights.forEach(tweet => {
      lines.push(`- [${tweet.title}](${tweet.url})`);
      if (tweet.snippet) lines.push(`  > ${tweet.snippet}`);
    });
    lines.push('');
  }

  // Footer
  lines.push('---');
  lines.push('*Brief generated by Fundraising Pipeline Research Module*');

  return lines.join('\n');
}

/**
 * Save brief to file
 */
async function saveBrief(investorId: string, content: string): Promise<string> {
  await fs.mkdir(RESEARCH_DIR, { recursive: true });
  const filePath = path.join(RESEARCH_DIR, `${investorId}_brief.md`);
  await fs.writeFile(filePath, content, 'utf-8');
  return filePath;
}

/**
 * Main function: Generate a pre-call research brief for an investor
 * 
 * @param investorId - The investor ID to generate brief for
 * @param webResearch - Web research data (from external search calls)
 * @returns The generated research brief and file path
 */
export async function generateBrief(
  investorId: string,
  webResearch?: Partial<WebResearchData>
): Promise<{ brief: ResearchBrief; filePath: string; markdown: string }> {
  // Fetch investor data
  const investor = await getInvestor(investorId);
  if (!investor) {
    throw new Error(`Investor not found: ${investorId}`);
  }

  // Default empty research if not provided
  const research: WebResearchData = {
    recentInvestments: webResearch?.recentInvestments ?? [],
    podcasts: webResearch?.podcasts ?? [],
    twitterActivity: webResearch?.twitterActivity ?? [],
    newsArticles: webResearch?.newsArticles ?? [],
  };

  // Generate brief components
  const brief: ResearchBrief = {
    investorId: investor.id,
    investorName: investor.name,
    fund: investor.fund,
    generatedAt: new Date().toISOString(),
    quickFacts: generateQuickFacts(investor, research),
    hotButtons: generateHotButtons(investor, research),
    predictedQuestions: generatePredictedQuestions(investor),
    talkingPoints: generateTalkingPoints(investor, research),
    recentInvestments: research.recentInvestments,
    podcasts: research.podcasts,
    twitterHighlights: research.twitterActivity,
    currentStage: investor.stage,
    heatLevel: investor.heat_level,
  };

  // Format and save
  const markdown = formatBriefAsMarkdown(brief);
  const filePath = await saveBrief(investorId, markdown);

  return { brief, filePath, markdown };
}

/**
 * Get existing brief for an investor if it exists
 */
export async function getBrief(investorId: string): Promise<string | null> {
  const filePath = path.join(RESEARCH_DIR, `${investorId}_brief.md`);
  try {
    return await fs.readFile(filePath, 'utf-8');
  } catch {
    return null;
  }
}

/**
 * Check if a brief needs regeneration (older than specified hours)
 */
export async function briefNeedsRefresh(
  investorId: string,
  maxAgeHours: number = 24
): Promise<boolean> {
  const filePath = path.join(RESEARCH_DIR, `${investorId}_brief.md`);
  try {
    const stats = await fs.stat(filePath);
    const ageMs = Date.now() - stats.mtime.getTime();
    const ageHours = ageMs / (1000 * 60 * 60);
    return ageHours > maxAgeHours;
  } catch {
    return true; // File doesn't exist, needs generation
  }
}
