# Hybrid Scoring Router v0.2F

## Overview

Hybrid router reduces AI usage by resolving clear cases without a model and sending only genuinely new or ambiguous responses to AI.

## Routing Pipeline (6 Steps)

1. **Blank Response** → R1/NotApplicable (Deterministic)
2. **Exact Approved Example** → Match from ScoringExample with approved_for_ai=true (High confidence)
3. **Validated Cache** → Match from ScoringCache with reuse_allowed=true (Source-dependent confidence)
4. **Deterministic Rule** → Narrow, unambiguous rule (High confidence)
5. **AI Required** → No deterministic/cache match found
6. **Human Review Required** → Conflicting examples, disabled provider, or manual override

## New Entities

### ScoringCache

Stores validated scoring results that can be reused for identical responses.

Fields:
- `test_version`: Test version ID
- `item_number`: Item 1-40
- `normalized_response_hash`: SHA256 hash (includes test_version + item_number + text)
- `normalized_response_text`: For reference
- `score`: Plus, Minus, R1, R2, R3, US
- `focus_code`: P, O, S, NotApplicable
- `pathology_flag`: Boolean
- `confidence`: High, Medium, Low
- `explanation`: Why this result applies
- `source_type`: LecturerExample, ApprovedExample, HumanApprovedAI, HumanOverride, DeterministicRule
- `source_record_id`: ID of source (ScoringExample, ScoringReview, etc)
- `source_authority`: e.g., "LecturerCorrected", "CourseManual"
- `reuse_allowed`: Boolean (default false)
- `times_reused`: Counter
- `last_reused_at`: Timestamp
- `active`: Boolean (default true)

**Uniqueness**: test_version + item_number + normalized_response_hash must be unique among active records.

### ScoringRouteLog

Audit log of every routing decision (preserved, never overwritten).

Fields:
- `assessment_id`
- `response_id`
- `item_number`
- `route_type`: BlankDeterministic, ExactApprovedExample, ValidatedCache, DeterministicRule, AIRequired, HumanReviewRequired
- `normalized_response_hash`
- `matched_example_id`: Optional
- `matched_cache_id`: Optional
- `deterministic_rule_code`: Optional
- `ai_call_required`: Boolean
- `ai_call_performed`: Boolean (default false)
- `result_score`: Plus, Minus, R1, R2, R3, US (optional)
- `result_focus_code`: P, O, S, NotApplicable (optional)
- `explanation`: String

## Response Normalization

Conservative approach:

**Allowed transformations:**
- Trim leading/trailing whitespace
- Normalize repeated spaces to single space
- Normalize Hebrew quotation marks (" and " → ")
- Remove trailing punctuation (. ! ? — , ; :)
- Normalize Unicode representations

**Never:**
- Remove meaningful words
- Change word order
- Remove negation
- Stem words
- Treat semantically different responses as identical

**Examples:**
- "  זכיתי בתחרויות. " → "זכיתי בתחרויות"
- "לא הצלחתי" remains DIFFERENT from "הצלחתי"
- "זכיתי   בתחרויות" → "זכיתי בתחרויות"

**Hash Generation:**
```javascript
const hash = crypto
  .createHash('sha256')
  .update(`${testVersion}:${itemNumber}:${normalizedText}`)
  .digest('hex')
  .slice(0, 16);
```

Item number must be part of the key — same text may score differently on different items.

## Cache Approval Workflow

### When Evaluator Accepts AI Result

Offer (admin-only):
```
"לאשר לשימוש חוזר בתשובות זהות"
```

If approved:
1. Create/update ScoringCache record
2. `source_type = HumanApprovedAI`
3. `reuse_allowed = true`
4. Increment `times_reused` on next match

### When Evaluator Overrides AI Result

Same approval option (admin-only).

If approved:
1. Create ScoringCache record
2. `source_type = HumanOverride`
3. `reuse_allowed = true`
4. Store final human score and explanation

**Never** add unreviewed AI output to reusable cache automatically.

**Only** administrators can approve reusable cache entries.

## AI Provider Abstraction

### Supported Providers

- **Base44Integration**: Current (Base44 InvokeLLM)
- **OpenAIAPI**: Future (server-side config only, no client keys)
- **Disabled**: Deterministic/cache only, no AI calls

### When Provider = Disabled

- Resolve all deterministic and cached items
- Mark remaining items as AIRequired/HumanReviewRequired
- Do not fail the assessment
- Allow manual scoring later

### Configuration

```javascript
// lib/aiProviderAbstraction.js
export async function scoreItemWithProvider(input) {
  const { provider, ... } = input;
  
  if (provider === 'Disabled') {
    return { provider_used: 'Disabled', error_message: '...' };
  }
  
  if (provider === 'Base44Integration') {
    return scoreItemBase44(...);
  }
  
  // Add OpenAI support in future
}
```

**No API keys in client code or DB records.**
Server-side secrets only.

## Pre-Flight Modal

Before analysis, show:

```
40 פריטים כמותיים
12 תשובות ריקות — ללא AI
4 התאמות לדוגמאות מאושרות — ללא AI
3 התאמות למטמון — ללא AI
21 פריטים דורשים AI

יעילות: 48% — 19 קריאות ל-AI לא נדרשות
```

### Low-Confidence Mode Selection

**Option 1: "המערכת תציע ציון"** (AISuggestion)
- System may return Plus/Minus/R1/R2/R3/US
- Low-confidence results marked `requires_human_review = true`
- Displayed as AI suggestion only
- Evaluator may accept/override later

**Option 2: "המעריך יכריע"** (HumanDecision)
- When confidence = Low, no final score assigned
- Item becomes HumanReviewRequired
- Display alternatives and reason for uncertainty
- Evaluator must manually choose

Store preference on assessment:
- `low_confidence_mode`: AISuggestion | HumanDecision

## Admin Cost Summary Panel

Shows per assessment:

- Total quantitative items
- Deterministic results (count)
- Approved example matches (count)
- Cache hits (count)
- AI calls required (count)
- AI calls performed (count)
- Failed calls (count)
- Percentage of AI calls avoided (%)

Example:
```
סך הכל פריטים: 40
יעילות: 52%
דטרמיניסטי: 12
מטמון: 3
דוגמאות: 4
AI בוצע: 21
נכשל: 2
```

## Integration Points

### 1. ScoringReview Page

When evaluator accepts/overrides:
```javascript
// Show admin-only checkbox:
// "לאשר לשימוש חוזר בתשובות זהות"

if (userRole === 'admin' && checkbox_approved) {
  const cache = await base44.entities.ScoringCache.create({
    test_version: assessment.test_version,
    item_number: scoring.item_number,
    normalized_response_hash: hash,
    normalized_response_text: normalized,
    score: final_score,
    focus_code: final_focus,
    confidence: 'High',
    source_type: 'HumanApprovedAI' or 'HumanOverride',
    source_record_id: review.id,
    reuse_allowed: true,
  });
}
```

### 2. New Analysis Run

Pre-flight modal:
```javascript
const summary = await generateRoutingSummary(assessmentId, testVersion);
// Show HybridAnalysisPreFlight modal
// Evaluator selects low_confidence_mode
// Store on Assessment record
```

### 3. Item Scoring

When calling scorer:
```javascript
const route = await routeItemScoring({
  assessment_id,
  response_id,
  test_version,
  item_number,
  response_text,
  category_number,
  sentence_stem,
  provider: assessment.ai_provider || 'Base44Integration',
  promptVersion: 'v1',
  lowConfidenceMode: assessment.low_confidence_mode,
});

// Log the routing decision
await base44.entities.ScoringRouteLog.create({
  assessment_id,
  response_id,
  item_number,
  route_type: route.route_type,
  normalized_response_hash: route.normalized_response_hash,
  matched_cache_id: route.source_record_id,
  ai_call_required: route.ai_call_required,
  result_score: route.score,
  result_focus_code: route.focus_code,
  explanation: route.explanation,
});

if (route.score) {
  // Use resolved result
  await saveScore(route.score, route.focus_code);
} else if (route.ai_call_required) {
  // Call AI
  const aiResult = await scoreItemWithProvider({...route});
  await saveScore(aiResult.proposed_score, aiResult.focus_code);
} else {
  // Human review required
  markForManualReview(item);
}
```

## Backward Compatibility

All existing entities preserved:
- Assessment
- Response
- TestItem
- AIScoring
- ScoringExample
- ScoringReview
- ScoringRule
- QuantitativeScoreSnapshot
- ... all others

New entities:
- ScoringCache
- ScoringRouteLog

Existing workflows unchanged unless explicitly using the router.

## Testing

See `lib/__tests__/hybridScoringRouter.test.js`.

Acceptance test protocol included (tests 1-12).

All tests deterministic, no AI calls.