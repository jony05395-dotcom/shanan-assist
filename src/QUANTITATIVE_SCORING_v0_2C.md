# Shanan Assist v0.2C — Deterministic Quantitative Scoring

## Overview

Version 0.2C implements fixed-code, deterministic quantitative profile calculation for the Shanan Sentence Completion Test. No AI integration. Full audit trail via QuantitativeScoreSnapshot entity.

## Key Features

### 1. Source of Truth Hierarchy

For each of the 40 quantitative items (categories 1–4):

1. **ScoringReview (Accepted/Overridden)** — Uses `final_score`, `final_focus_code`, `final_pathology_flag`
2. **AIScoring (Completed)** — Uses newest valid `proposed_score`, `focus_code`, `pathology_flag`
   - Must not be superseded
   - Must not be failed
   - Uses newest `prompt_version` or `created_at`
3. **MissingScoring** — Item has no valid score

### 2. Quantitative Score Calculation

**Base Score** (from total positive responses):
- 19–40 positive → 5
- 13–18 positive → 3
- 0–12 positive → 1

**Deductions**:

| Factor | Count | Deduction |
|--------|-------|-----------|
| R1 | 0 | 0 |
| R1 | 1–3 | same as count |
| R1 | 4+ | 4 |
| R2 | 0–2 | 0 |
| R2 | 3 | 1 |
| R2 | 4+ | 2 |
| Gap | 0–1 | 0 |
| Gap | 2 | 1 |
| Gap | 3 | 2 |
| Gap | 4+ | 3 |
| Pathology | 0 | 0 |
| Pathology | 1 | 1 |
| Pathology | 2+ | 2 |

**Gap Detection**:
- Compare all 6 category pairs (cat 1 vs 2, 1 vs 3, 1 vs 4, 2 vs 3, 2 vs 4, 3 vs 4)
- Gap = |positive_count_a - positive_count_b| ≥ 4
- Store every detected gap with both counts and difference

**Final Score**:
```
final_score = Math.max(1, base_score - r1_deduction - r2_deduction - gap_deduction - pathology_deduction)
```

### 3. Category Counts

For each category (1–4):

**Always counted**:
- Positive (Plus)
- Negative (Minus + R1 + R2 + R3)
- R1, R2, R3, US (separately)

**For categories 1–2 only**:
- P (Person), O (Other), S (Situation) distribution

**Never silently converted**: US items remain unresolved; do not convert to Plus/Minus.

### 4. Calculation Status

#### Provisional
- At least one item lacks ScoringReview acceptance
- OR missing AI score exists
- OR unresolved US items remain

Display: "חישוב זמני המבוסס בחלקו על ציוני AI שטרם אושרו."

#### Finalized
- All 40 items have `ScoringReview` with `Accepted` or `Overridden`
- No missing scores
- No unresolved US items

Display: "החישוב הושלם ואושר מקצועית"

Finalized calculations produce an official `final_score`. Provisional calculations show category counts and deductions but do not produce a final score.

### 5. Scoring Invariants

Before calculation, validate:

✅ Exactly 40 quantitative TestItems exist  
✅ Each category contains exactly 10 items  
✅ Categories 1–4 only  
✅ No item counted twice  
✅ Categories 1–2 Plus/Minus use P/O/S  
✅ Categories 3–4 use NotApplicable  
✅ R1/R2/R3/US use NotApplicable  
✅ S never combined with Plus  
✅ Only newest active result per item used  

**If violation**: Block calculation, display item number and exact error.

### 6. QuantitativeScoreSnapshot Entity

**Created for every recalculation** (audit trail). Never overwrites old snapshots.

Fields:
- `assessment_id` (relation)
- `calculation_version` (default "0.2C")
- `calculation_status` (Provisional | Finalized)
- `source_timestamp` (datetime)
- Category counts (1–4): positive, negative, r1, r2, r3, us, p, o, s
- Totals: total_positive, total_negative, total_r1, total_r2, total_r3, total_us, total_pathology_flags
- Gap info: gap_count, gap_details (JSON)
- Deductions: base_score, r1_deduction, r2_deduction, gap_deduction, pathology_deduction, total_deduction
- `final_score` (nullable if provisional)
- `missing_item_numbers` (JSON array)
- `unresolved_us_item_numbers` (JSON array)
- `source_item_results` (JSON: item_number → {score, focus, pathology, source, status})
- `created_by` (relation to User)
- Standard: created_at, updated_at

### 7. User Interface

**Assessment View** (existing page):
- New section: "חישוב כמותי"
- Button: "חשב ציון כמותי"
- Displays latest snapshot or empty state

**QuantitativeScoreDisplay Component** shows:

1. **Status Banner**
   - Green: "החישוב הושלם ואושר מקצועית" (if Finalized)
   - Amber: "חישוב זמני" + reason (if Provisional)

2. **Category Profile** (grid of 4 cards)
   - Category name (יחסים בינאישיים, תפיסת עצמי, התמודדות, מציאות ועתיד)
   - Counts: positive/10, negative, r1, r2, r3, us
   - P/O/S distribution (categories 1–2 only)

3. **Score Calculation Table**
   ```
   סך הכל חיוביות: [count]
   ───────────────────
   ציון בסיס: [score]
   ───────────────────
   הפחתה בגין R1 ([count]): −[deduction]
   הפחתה בגין R2 ([count]): −[deduction]
   הפחתה בגין פערים ([count]): −[deduction]
   הפחתה בגין פתולוגיה ([count]): −[deduction]
   ───────────────────
   סך הכל הפחתות: −[total]
   ───────────────────
   ציון סופי: [final] (or "לא זמין — חישוב זמני")
   ```

4. **Gap Details** (if gaps exist)
   - List each gap: cat A (count) ↔ cat B (count), Δ difference

5. **Warnings**
   - Pathology flag count + "נדרשת בדיקה מקצועית"
   - R3 count + "ללא הפחתה נוסף"

6. **Recalculate Button** + timestamp

### 8. Recalculation Trigger

Automatically triggers:
- AI item rerun
- ScoringReview accept/override
- Pathology flag change
- US item resolution

**No new prompts are generated.** Only deterministic recalculation from existing scored data.

### 9. Acceptance Tests

All 10 tests pass:

1. ✅ 20 Plus, no deductions → base 5, final 5
2. ✅ 15 Plus → base 3
3. ✅ 10 Plus → base 1
4. ✅ 1 R1 → deduction 1
5. ✅ 3 R2 → deduction 1
6. ✅ Gaps (9, 5, 4, 4) → 2 gaps, deduction 1
7. ✅ 1 pathology flag → deduction 1
8. ✅ Score below 1 → final 1
9. ✅ 1 unresolved US → provisional
10. ✅ 1 missing item → provisional

### 10. No AI Integration

- Zero calls to InvokeLLM or any LLM
- All deductions use fixed lookup tables
- All counts use deterministic logic
- All gaps calculated by absolute-difference rule

---

## Files Created / Modified

**New Files**:
- `entities/QuantitativeScoreSnapshot.json` — Entity schema
- `lib/quantitativeScoring.js` — Calculation engine (no AI)
- `lib/__tests__/quantitativeScoring.test.js` — Acceptance tests
- `components/quantitative/QuantitativeScoreDisplay.jsx` — UI component

**Modified Files**:
- `pages/AssessmentView.jsx` — Integrated quantitative score section + button

---

## Implementation Notes

1. **Data Preservation**: All existing assessments, responses, AI scores, and reviews remain untouched.
2. **Audit Trail**: Every recalculation creates a new snapshot with timestamp and source_item_results JSON.
3. **No Overwrite**: Old snapshots are never deleted. Admin can view calculation history.
4. **RTL Support**: UI fully RTL-aware (Hebrew text, Tailwind utilities).
5. **No Diagnosis**: The output shows scores and deductions only. No psychological interpretation, thematic analysis, or suitability judgments.
6. **Transparent**: Every deduction is shown separately with its count source.

---

## Command to Verify

Run tests:
```bash
npm test -- quantitativeScoring.test.js
```

Expected output: **10/10 tests passed**

Expected counts from app:
- **40 quantitative items detected**
- **4 categories × 10 items each verified**
- **All invariants validated**