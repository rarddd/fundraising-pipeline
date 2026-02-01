/**
 * Investor CRUD Operations
 * US-002: Manage investor pipeline data
 */

import { promises as fs } from 'fs';
import path from 'path';
import { Investor, Stage, HeatLevel, Research } from './types.js';

const DATA_DIR = path.join(__dirname, '../../data/investors');

/**
 * Generate a unique investor ID
 */
function generateId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 8);
  return `inv_${timestamp}_${random}`;
}

/**
 * Get the file path for an investor
 */
function getInvestorPath(id: string): string {
  return path.join(DATA_DIR, `${id}.json`);
}

/**
 * Read JSON from file
 */
async function readJSON<T>(filePath: string): Promise<T | null> {
  try {
    const content = await fs.readFile(filePath, 'utf-8');
    return JSON.parse(content) as T;
  } catch {
    return null;
  }
}

/**
 * Write JSON to file
 */
async function writeJSON<T>(filePath: string, data: T): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(data, null, 2));
}

/**
 * Input data for creating a new investor
 */
export interface AddInvestorInput {
  name: string;
  email: string;
  fund: string;
  stage?: Stage;
  heat_level?: HeatLevel;
  research?: Partial<Research>;
}

/**
 * Add a new investor to the pipeline
 */
export async function addInvestor(data: AddInvestorInput): Promise<Investor> {
  const id = generateId();
  const now = new Date().toISOString();

  const investor: Investor = {
    id,
    name: data.name,
    email: data.email,
    fund: data.fund,
    stage: data.stage ?? 'lead',
    heat_level: data.heat_level ?? 3,
    interactions: [],
    research: {
      thesis_notes: data.research?.thesis_notes ?? '',
      recent_investments: data.research?.recent_investments ?? [],
      podcasts: data.research?.podcasts ?? [],
      hot_buttons: data.research?.hot_buttons ?? [],
    },
    follow_up: null,
    created_at: now,
    updated_at: now,
  };

  await writeJSON(getInvestorPath(id), investor);
  return investor;
}

/**
 * Get an investor by ID
 */
export async function getInvestor(id: string): Promise<Investor | null> {
  return readJSON<Investor>(getInvestorPath(id));
}

/**
 * Input data for updating an investor
 */
export interface UpdateInvestorInput {
  name?: string;
  email?: string;
  fund?: string;
  stage?: Stage;
  heat_level?: HeatLevel;
  research?: Partial<Research>;
}

/**
 * Update an existing investor (partial update)
 */
export async function updateInvestor(
  id: string,
  data: UpdateInvestorInput
): Promise<Investor | null> {
  const existing = await getInvestor(id);
  if (!existing) {
    return null;
  }

  const updated: Investor = {
    ...existing,
    name: data.name ?? existing.name,
    email: data.email ?? existing.email,
    fund: data.fund ?? existing.fund,
    stage: data.stage ?? existing.stage,
    heat_level: data.heat_level ?? existing.heat_level,
    research: data.research
      ? {
          thesis_notes: data.research.thesis_notes ?? existing.research.thesis_notes,
          recent_investments: data.research.recent_investments ?? existing.research.recent_investments,
          podcasts: data.research.podcasts ?? existing.research.podcasts,
          hot_buttons: data.research.hot_buttons ?? existing.research.hot_buttons,
        }
      : existing.research,
    updated_at: new Date().toISOString(),
  };

  await writeJSON(getInvestorPath(id), updated);
  return updated;
}

/**
 * Filter options for listing investors
 */
export interface ListInvestorsFilter {
  stage?: Stage;
  heat_level?: HeatLevel;
}

/**
 * List all investors, optionally filtered by stage and/or heat_level
 */
export async function listInvestors(filter?: ListInvestorsFilter): Promise<Investor[]> {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const files = await fs.readdir(DATA_DIR);
    const jsonFiles = files.filter(f => f.endsWith('.json'));

    const investors: Investor[] = [];

    for (const file of jsonFiles) {
      const investor = await readJSON<Investor>(path.join(DATA_DIR, file));
      if (investor) {
        // Apply filters if provided
        if (filter?.stage && investor.stage !== filter.stage) {
          continue;
        }
        if (filter?.heat_level && investor.heat_level !== filter.heat_level) {
          continue;
        }
        investors.push(investor);
      }
    }

    // Sort by updated_at descending (most recent first)
    return investors.sort((a, b) => 
      new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
    );
  } catch {
    return [];
  }
}
