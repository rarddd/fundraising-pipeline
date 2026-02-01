# Investor Data Schema

## Investor Record

```json
{
  "id": "uuid",
  "name": "Jane Doe",
  "email": "jane@cryptofund.xyz",
  "fund": {
    "name": "Crypto Fund",
    "website": "https://cryptofund.xyz",
    "aum": "$100M",
    "stage_focus": ["seed", "series-a"],
    "sector_focus": ["defi", "infrastructure"]
  },
  "contact": {
    "twitter": "@janedoe",
    "linkedin": "linkedin.com/in/janedoe",
    "telegram": "@janedoe"
  },
  "stage": "meeting",  // lead | intro | meeting | dd | term_sheet | close | lost
  "heat_level": "hot",  // cold | warm | hot | on_fire
  "intro_source": {
    "type": "warm",  // warm | cold | inbound
    "connector": "John Smith",
    "date": "2026-01-15"
  },
  "check_size": {
    "min": 50000,
    "max": 250000,
    "expected": 100000
  },
  "interactions": [
    {
      "date": "2026-01-20",
      "type": "meeting",  // email | meeting | message | call
      "summary": "First call - discussed thesis",
      "next_steps": "Send deck + demo video",
      "sentiment": "positive"  // positive | neutral | negative
    }
  ],
  "research": {
    "thesis_notes": "Focus on agentic infrastructure...",
    "recent_investments": ["Company A", "Company B"],
    "podcasts_watched": ["Link 1", "Link 2"],
    "red_flags": "None identified",
    "hot_buttons": ["AI agents", "institutional adoption"]
  },
  "documents_sent": [
    { "name": "Pitch Deck v2", "date": "2026-01-20" }
  ],
  "follow_up": {
    "due_date": "2026-01-27",
    "suggested_message": "Following up on our call...",
    "status": "pending"  // pending | sent | overdue
  },
  "created_at": "2026-01-15T10:00:00Z",
  "updated_at": "2026-01-20T14:30:00Z",
  "lost_reason": null  // Only if stage = lost
}
```

## Pipeline Metrics

Track for dashboard:
- Count by stage
- Average time in each stage
- Conversion rate between stages
- Response time distribution
- Follow-up compliance rate

## Category Tags

Allow tagging investors for filtering:
- `tier-1` / `tier-2` / `tier-3`
- `crypto-native` / `tradfi`
- `lead` / `follow`
- `fast-mover` / `slow-mover`
- `partner-required` / `can-move-solo`
