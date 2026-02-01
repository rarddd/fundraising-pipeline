# Calendar Integration Spec

## Integration Target

**Email:** ali@omoprotocol.ai
**Calendar:** Google Calendar (via API)

## Features

### 1. Meeting Detection
- Detect investor meetings from calendar events
- Parse: event title, attendees, video link
- Match to pipeline record by investor name/email
- Trigger pre-call prep 24h before

### 2. Follow-Up Scheduling
- After each meeting, schedule follow-up reminder
- Default: 3 days (adjust based on investor heat level)
- Reminder → ping Ali with context + suggested message

### 3. Cadence Enforcement
- Max 1 week between interactions during active process
- Alert if investor going stale (no contact >5 days)
- Suggest reactivation message

### 4. Calendar Blocking
- Block prep time before meetings (30 min)
- Block review time after meetings (15 min)
- Suggest optimal meeting slots based on Ali's calendar

## Notification Schedule

| Trigger | Timing | Message |
|---------|--------|---------|
| Meeting detected | Immediately | "[Investor] meeting added for [date]" |
| Pre-call prep | 24h before | "Prep for [Investor] call tomorrow. Brief: [link]" |
| 1h before | 60 min | "Call with [Investor] in 1 hour. Key points: [bullets]" |
| Post-call | After event ends | "How did the [Investor] call go? Quick review:" |
| Follow-up due | Day of | "[Investor] follow-up due today. Suggested: [message]" |
| Stale alert | 5+ days silence | "⚠️ [Investor] going cold - last contact [X] days ago" |

## Follow-Up Message Generation

Based on call notes + investor profile:
- Thank you note (same day)
- Materials they requested
- Answers to their questions
- Next steps confirmation
- Gentle nudge if no response in 48h

## Technical Implementation

### Google Calendar API
- OAuth2 with refresh token
- Watch for changes (webhook)
- Read/write events
- Parse attendees

### Matching Logic
```
1. Extract attendee emails from event
2. Match email to investor record OR
3. Match event title keywords to investor name
4. If match → link event to pipeline record
5. If no match → ask Ali to confirm/create record
```

### Rate Limits
- Max 1 reminder per investor per day
- Max 3 follow-up suggestions per week per investor
- Batch non-urgent notifications
