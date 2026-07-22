# v0.2F Integration Checklist

## Phase 1: Entity Setup ✅ DONE

- [x] ScoringCache entity created
- [x] ScoringRouteLog entity created
- [x] DB migrations run (or manual DB setup)

## Phase 2: Core Library Integration

### Step 1: Update ScoringReview Page
**File**: `pages/ScoringReview.jsx`

Add admin-only cache approval option when evaluator accepts/overrides:

```javascript
import { normalizeResponse, generateResponseHash } from '@/lib/responseNormalization';

// In handleAccept and handleOverride:
if (review?.review_status === 'Accepted' && user?.role === 'admin') {
  // Show checkbox: "לאשר לשימוש חוזר בתשובות זהות"
  if (approveCacheCheckbox) {
    const normalized = normalizeResponse(response.response_text);
    const hash = generateResponseHash(assessment.test_version, scoring.item_number, normalized);
    await base44.entities.ScoringCache.create({
      test_version: assessment.test_version,
      item_number: scoring.item_number,
      normalized_response_hash: hash,
      normalized_response_text: normalized,
      score: scoring.proposed_score,
      focus_code: scoring.focus_code,
      confidence: 'High',
      source_type: 'HumanApprovedAI',
      source_record_id: review.id,
      reuse_allowed: true,
    });
  }
}
```

### Step 2: Add Pre-Flight Modal to Analysis Start
**File**: `pages/ScoringReview.jsx` or new analysis trigger

```javascript
import HybridAnalysisPreFlight from '@/components/scoring/HybridAnalysisPreFlight';
import { generateRoutingSummary } from '@/lib/hybridScoringRouter';

// Before starting analysis:
const summary = await generateRoutingSummary(assessmentId, testVersion);
const lowConfidenceMode = await showPreFlightModal(summary); // Modal returns choice
await base44.entities.Assessment.update(assessmentId, {
  low_confidence_mode: lowConfidenceMode, // 'AISuggestion' or 'HumanDecision'
});
```

### Step 3: Integrate Router into Scoring Flow
**File**: `lib/aiScoringEngine.js` or new scoring orchestrator

```javascript
import { routeItemScoring, ROUTE_TYPES } from '@/lib/hybridScoringRouter';

// For each response:
const route = await routeItemScoring({
  assessment_id: assessment.id,
  response_id: response.id,
  test_version: assessment.test_version,
  item_number: response.item_number,
  response_text: response.response_text,
  category_number: testItem.category_number,
  sentence_stem: testItem.sentence_stem,
  provider: assessment.ai_provider || 'Base44Integration', // New field
  promptVersion: 'v1',
  lowConfidenceMode: assessment.low_confidence_mode,
});

// Log the routing decision
await base44.entities.ScoringRouteLog.create({
  assessment_id: assessment.id,
  response_id: response.id,
  item_number: response.item_number,
  route_type: route.route_type,
  normalized_response_hash: route.normalized_response_hash,
  matched_cache_id: route.source_record_id, // If cache match
  ai_call_required: route.ai_call_required,
  result_score: route.score,
  result_focus_code: route.focus_code,
  explanation: route.explanation,
});

// Handle result
if (route.score) {
  // Resolved via cache/example/deterministic
  return route; // Use as AIScoring result
} else if (route.ai_call_required && assessment.ai_provider !== 'Disabled') {
  // Call AI (existing flow)
  const aiResult = await invokeAI(...);
  return aiResult;
} else {
  // Human review required
  return {
    status: 'Pending',
    requires_human_review: true,
    explanation: route.explanation,
  };
}
```

### Step 4: Add Assessment Fields
**File**: `entities/Assessment.json` (update)

Add fields:
```json
{
  "ai_provider": {
    "type": "string",
    "enum": ["Base44Integration", "OpenAIAPI", "Disabled"],
    "default": "Base44Integration"
  },
  "low_confidence_mode": {
    "type": "string",
    "enum": ["AISuggestion", "HumanDecision"],
    "default": "AISuggestion"
  }
}
```

## Phase 3: Admin Dashboard

### Step 1: Add Cost Summary Tab
**File**: `pages/AssessmentView.jsx` or dashboard

```javascript
import ScoringCostSummary from '@/components/admin/ScoringCostSummary';

// In admin view:
<tab title="עלויות ושימוש">
  <ScoringCostSummary assessmentId={assessment.id} />
</tab>
```

## Phase 4: Testing

### Unit Tests ✅ DONE
Run existing test suite:
```bash
npm test -- lib/__tests__/hybridScoringRouter.test.js
```

Expected: All tests pass (deterministic, no AI calls)

### Integration Tests (To Add)

1. **Test with real ScoringExample records**
   ```javascript
   // Create test examples for item 16, 2, 21, 58
   await base44.entities.ScoringExample.create({
     item_number: 16,
     example_response: 'מאוד מהטבע',
     proposed_score: 'Plus',
     focus_code: 'O',
     authority_level: 'LecturerCorrected',
     approved_for_ai: true,
   });
   ```

2. **Test cache reuse**
   ```javascript
   // Create cache entry, then test matching response
   const cache = await base44.entities.ScoringCache.create({...});
   const route = await routeItemScoring({...});
   expect(route.route_type).toBe('ValidatedCache');
   ```

3. **Test disabled provider**
   ```javascript
   const route = await routeItemScoring({
     ...,
     provider: 'Disabled',
   });
   expect(route.route_type).toBe('HumanReviewRequired');
   ```

4. **Test low-confidence modes**
   - Set assessment.low_confidence_mode = 'AISuggestion'
   - Verify low-conf results marked requires_human_review=true
   - Set assessment.low_confidence_mode = 'HumanDecision'
   - Verify low-conf items routed to HumanReviewRequired

## Phase 5: Deployment

### Pre-deployment Checklist
- [ ] All unit tests passing
- [ ] Integration tests passing
- [ ] ScoringCache entity accessible
- [ ] ScoringRouteLog entity accessible
- [ ] Assessment fields (ai_provider, low_confidence_mode) added
- [ ] No AI calls made during tests
- [ ] Existing assessment data untouched
- [ ] Backward compatibility verified

### Rollout Strategy
1. **Deploy entities** (ScoringCache, ScoringRouteLog)
2. **Deploy libraries** (responseNormalization, hybridScoringRouter, aiProviderAbstraction)
3. **Deploy components** (HybridAnalysisPreFlight, ScoringCostSummary)
4. **Update ScoringReview page** (with feature flag to disable if needed)
5. **Integrate into scoring flow**
6. **Add admin dashboard tab**
7. **Monitor** for errors or unexpected routing

### Monitoring
- Log all ScoringRouteLog entries for audit
- Monitor cache hit rates
- Verify AI call reduction
- Alert on high human-review rates
- Track performance metrics

## Quick Reference

### Import the Router
```javascript
import { routeItemScoring, ROUTE_TYPES } from '@/lib/hybridScoringRouter';
import { normalizeResponse, generateResponseHash } from '@/lib/responseNormalization';
import { scoreItemWithProvider, PROVIDER_TYPES } from '@/lib/aiProviderAbstraction';
```

### Route an Item
```javascript
const route = await routeItemScoring({
  assessment_id, response_id, test_version, item_number,
  response_text, category_number, sentence_stem,
  provider, promptVersion, lowConfidenceMode,
});
```

### Create Cache Entry (Admin Only)
```javascript
const hash = generateResponseHash(testVersion, itemNumber, normalizedText);
await base44.entities.ScoringCache.create({
  test_version, item_number, normalized_response_hash: hash,
  normalized_response_text: normalizedText,
  score, focus_code, confidence, explanation,
  source_type: 'HumanApprovedAI',
  source_record_id: reviewId,
  reuse_allowed: true,
});
```

### Get Pre-Flight Summary
```javascript
import { generateRoutingSummary } from '@/lib/hybridScoringRouter';
const summary = await generateRoutingSummary(assessmentId, testVersion);
// Returns: { total_items, blank_items, approved_example_matches, cache_hits, ... }
```

## FAQ

**Q: Will this break existing assessments?**
A: No. All existing data is preserved. The router is optional and opt-in.

**Q: What if a response matches multiple approved examples with different scores?**
A: The router returns HumanReviewRequired and logs the conflict.

**Q: Can a user revert the low-confidence mode?**
A: Yes, but it only applies to new analysis runs. Existing results are not retroactively changed.

**Q: What happens if provider is set to Disabled?**
A: Deterministic and cached items are resolved. Everything else becomes HumanReviewRequired.

**Q: Can non-admins enable cache reuse?**
A: No. Only users with role=admin can create reusable cache entries.

**Q: Is there any performance overhead?**
A: Minimal. The router makes 2-3 quick DB queries per item. Cache hits are faster than AI calls.

---

**Status**: Ready for integration
**Target**: Reduce AI calls by 50%+ (depends on content)
**Rollback**: Remove router calls, keep entities for audit trail