/**
 * Fundraising Pipeline Tracker - Core Types
 * US-001: Data schemas for investor pipeline management
 */
/** Pipeline stages for investor tracking */
export type Stage = 'lead' | 'intro' | 'meeting' | 'dd' | 'term_sheet' | 'close' | 'lost';
/** Sentiment tracking for interactions */
export type Sentiment = 'positive' | 'neutral' | 'negative';
/** Heat level indicating investor interest/priority */
export type HeatLevel = 1 | 2 | 3 | 4 | 5;
/** Interaction types */
export type InteractionType = 'email' | 'call' | 'meeting' | 'intro' | 'follow_up' | 'due_diligence' | 'other';
/** Research notes on an investor */
export interface Research {
    thesis_notes: string;
    recent_investments: string[];
    podcasts: string[];
    hot_buttons: string[];
}
/** Single interaction with an investor */
export interface Interaction {
    date: string;
    type: InteractionType;
    summary: string;
    next_steps: string;
    sentiment: Sentiment;
}
/** Follow-up tracking */
export interface FollowUp {
    date: string;
    action: string;
    completed: boolean;
}
/** Core investor record */
export interface Investor {
    id: string;
    name: string;
    email: string;
    fund: string;
    stage: Stage;
    heat_level: HeatLevel;
    interactions: Interaction[];
    research: Research;
    follow_up: FollowUp | null;
    created_at: string;
    updated_at: string;
}
//# sourceMappingURL=types.d.ts.map