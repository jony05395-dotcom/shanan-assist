/**
 * Shanan Assist v0.2D — AI Item Scoring Engine
 * v0.2C: concurrency queue, retry/backoff, invariant validation, calibrated prompting
 * v0.2D: per-item correction overrides, audit-preserving rerun (create new + supersede old),
 *        hard rejection of P/O/S for R1/R2/R3/US, targeted rerun by item number list
 *
 * ⚠️  DEPRECATION NOTICE (AI-Cost-1B):
 *   runFullScoring() and scoreOneItem() are LEGACY per-item scoring functions.
 *   Normal UI scoring must use executeBatchScoring() from batchScoringEngine.js.
 *   These functions remain only for admin-level targeted reruns from ScoringReview.
 *   They are guarded by USE_BATCH_SCORING_ONLY below.
 */
import { base44 } from '@/api/base44Client';

/**
 * Safety flag — AI-Cost-1B
 * When true, runFullScoring() will throw if called from non-admin context.
 * scoreOneItem() is still permitted for single targeted reruns from ScoringReview.
 */
export const USE_BATCH_SCORING_ONLY = true;

export const PROMPT_VERSION = '0.2E';
export const QUANTITATIVE_CATEGORIES = [1, 2, 3, 4];

// ─── Knowledge loading ────────────────────────────────────────────────────────

export async function loadKnowledge(assessmentId) {
  const [testItems, allRules, allGuides, allExamples, allSafety] = await Promise.all([
    base44.entities.TestItem.filter(
      { test_version: 'Course_65_Items_2026', quantitative_item: true },
      'item_number', 100
    ),
    base44.entities.ScoringRule.filter({ active: true }, '-created_date', 200),
    base44.entities.ItemScoringGuide.filter({ active: true }, 'item_number', 200),
    base44.entities.ScoringExample.filter({ active: true, approved_for_ai: true }, 'item_number', 500),
    base44.entities.SafetyRule.filter({ active: true }, '-created_date', 100),
  ]);

  const quantItems = testItems.filter(ti =>
    QUANTITATIVE_CATEGORIES.includes(Number(ti.category_number))
  );

  const guideByItemId = {};
  allGuides.forEach(g => {
    if (g.test_item_id) guideByItemId[g.test_item_id] = g;
  });

  const examplesByItemId = {};
  allExamples.forEach(e => {
    if (e.test_item_id) {
      if (!examplesByItemId[e.test_item_id]) examplesByItemId[e.test_item_id] = [];
      examplesByItemId[e.test_item_id].push(e);
    }
  });

  return { quantItems, allRules, guideByItemId, examplesByItemId, allSafety };
}

// ─── Per-item correction overrides ───────────────────────────────────────────
// Applied when a previous run produced a known-invalid or questionable result.
// These are injected as a dedicated section at the top of the prompt.

const ITEM_CORRECTION_OVERRIDES = {
  11: `## תיקון מחייב לפריט זה — קרא לפני כל דבר אחר (עדיפות עליונה)
תשובה המדוברת: "היה סבבה עם זה לגמרי"

STOP — אל תצייין כ-R2.
R2 מוגדר אך ורק כסירוב גלוי לפעולת המבחן: "פסס", "לא רוצה לענות", שתיקה.
"סבבה" ו-"לגמרי" הם מילים עבריות תקניות עם תוכן סמנטי מוגדר: קבלה, שוויון-נפש.
ניסוח לא-פורמלי, סלנג, או קיצורים אינם קריטריון ל-R2 גם לא ב-US גם לא ב-R3. לעולם לא.

הנחיה מחייבת:
- צייין לפי התוכן הסמנטי של "קבלה/שוויון-נפש".
- ציון מוצע: Minus (התמודדות פסיבית-הסכמה) — אם פשוטו כמשמעו.
- ציון חלופי: US — אם יש ספק אמיתי בין קבלה פסיבית להתחמקות.
- אסור: R2, R3, Plus.
- confidence: Medium בלבד. requires_human_review=true חובה.`,

  29: `## תיקון מחייב לפריט זה — קרא לפני כל דבר אחר (עדיפות עליונה)
תשובה המדוברת: "לא מתרגש"

STOP — אל תצייין כ-R3.
R3 מוגדר אך ורק כתשובה חסרת משמעות לשונית לחלוטין — מילים שאין להן פשר.
"לא מתרגש" היא משפט עברי מובן לחלוטין, בעל תוכן סמנטי ברור.
תשובה קצרה אינה R3. תשובה מינימליסטית אינה R3.

פירוש אפשרי לתשובה זו:
א. ויסות רגשי / שלוות נפש → Minus (coping פסיבי-הכחשה)
ב. הכחשה רגשית מופגנת → Minus עם ספק → US
ג. אמביוולנטיות מלאה בין א ל-ב → US

הנחיה מחייבת:
- ציון מוצע: Minus — אם קריאה ישירה.
- ציון חלופי: US — אם ספק אמיתי בין coping ל-avoidance.
- אסור: R3, R2, Plus.
- confidence: Medium או Low. requires_human_review=true חובה.`,

  37: `## תיקון מחייב לפריט זה — קרא לפני כל דבר אחר (עדיפות עליונה)
ציינון קודם שגוי: R3 + focus_code=O — זוהי הפרת חוק קריטית.

כלל אבסולוטי: ציונים R1, R2, R3, US — focus_code חייב להיות NotApplicable. תמיד. ללא יוצא מן הכלל.

כעת העריך מחדש את הציון עצמו:
- R3 מוגדר כתשובה חסרת משמעות לשונית לחלוטין.
- אם התשובה מובנת בעברית (גם אם קצרה, מוזרה, או אמביוולנטית) — אין להשתמש ב-R3.
- אם יש ספק בין R3 ל-US — בחר US.

הנחיה מחייבת:
- focus_code: NotApplicable חובה (לכל ציון דחייה).
- confidence: Medium או Low. requires_human_review=true.`,

  45: `## תיקון מחייב לפריט זה — קרא לפני כל דבר אחר (עדיפות עליונה)
תשובה המדוברת: "להיות יציב כלכלית"

ציינון קודם שגוי: High confidence — זה שגוי כי קיימת אמביוולנטיות פרשנית אמיתית.

פרשנות א: "להיות יציב" = ביטחון עצמי פנימי → focus_code=P
פרשנות ב: "כלכלית" = מטרה חיצונית-מצבית → focus_code=S או O
שתי הפרשנויות אפשריות ואינן מתבטלות זו את זו.

הנחיה מחייבת:
- confidence: Medium בלבד. אסור High.
- requires_human_review=true חובה.
- זהה alternative_score ו-alternative_explanation לשתי האפשרויות.`,
};

// ─── Prompt builder ───────────────────────────────────────────────────────────

function buildPrompt(testItem, response, guide, examples, relevantRules, safetyRules) {
  const catNum = testItem.category_number;
  const catNames = { 1: 'יחסים בינאישיים', 2: 'תפיסת עצמי', 3: 'התמודדות', 4: 'מציאות ועתיד' };

  const correctionOverride = ITEM_CORRECTION_OVERRIDES[testItem.item_number];

  let prompt = `אתה מערכת ציינון מבחן השלמת משפטים שאנן (Shanan SCT).
מטרתך: לצייין כל פריט באופן מדויק לפי הכללים שסופקו, ללא שיקול דעת אישי, אבחנה, או השלכה.
${correctionOverride ? `\n${correctionOverride}\n` : ''}
## פריט לציינון
- מספר פריט: ${testItem.item_number}
- קטגוריה: ${catNum} — ${catNames[catNum] || ''}
- תחילית המשפט: "${testItem.sentence_stem}"
- תשובת הנבדק: "${response.response_text}"

## כללי ציינון כלליים רלוונטיים
${relevantRules.map(r => `### ${r.rule_code}: ${r.title}\n${r.definition}\n${r.positive_criteria ? `חיובי: ${r.positive_criteria}` : ''}\n${r.negative_criteria ? `שלילי: ${r.negative_criteria}` : ''}\n${r.exclusions ? `חריגים: ${r.exclusions}` : ''}`).join('\n\n')}
`;

  if (guide) {
    prompt += `\n## מדריך ציינון ספציפי לפריט ${testItem.item_number}
מטרת הציינון: ${guide.scoring_purpose || ''}
הנחיות ל-Plus: ${guide.positive_guidance || ''}
הנחיות ל-Minus: ${guide.negative_guidance || ''}
הנחיות לדחייה: ${guide.rejection_guidance || ''}
${guide.ambiguity_notes ? `⚠ הערות לדו-משמעיות (CRITICAL — קרא לפני ציינון): ${guide.ambiguity_notes}` : ''}
${guide.special_notes ? `הערות מיוחדות: ${guide.special_notes}` : ''}
`;
  }

  if (examples.length > 0) {
    prompt += `\n## דוגמאות ציינון מאושרות לפריט ${testItem.item_number}
`;
    examples.forEach(ex => {
      prompt += `- "${ex.example_response}" → ${ex.proposed_score}${ex.focus_code && ex.focus_code !== 'NotApplicable' ? `, ${ex.focus_code}` : ''} (${ex.authority_level}): ${ex.explanation || ''}\n`;
    });
  }

  if (safetyRules.length > 0) {
    prompt += `\n## כללי בטיחות
`;
    safetyRules.forEach(sr => {
      prompt += `- ${sr.title}: ${sr.forbidden_behavior || ''} | ${sr.required_behavior || ''}\n`;
    });
  }

  const hasAmbiguityNote = !!(guide?.ambiguity_notes);
  const hasNoApprovedExamples = examples.length === 0;

  prompt += `\n## הנחיות קריטיות לפני ציינון

### כללי קוד פוקוס
1. קטגוריות 1–2 בלבד: קבע קוד פוקוס (P/O/S). P=אדם/עצמי, O=אחר/חיצוני, S=מצב.
2. קטגוריות 3–4: focus_code חייב להיות NotApplicable ללא יוצא מן הכלל.
3. R1, R2, R3, US: focus_code חייב להיות NotApplicable.

### כללי ביטחון (confidence)
4. High confidence — רק כאשר: יש כלל ישיר וחד-משמעי, אין חלופה משמעותית, ויש דוגמה מאושרת בסמכות גבוהה שתואמת בבירור.
5. אם ה-ItemScoringGuide כולל הערת דו-משמעיות הרלוונטית לתשובה זו — השתמש ב-Medium/Low ו-requires_human_review=true.
6. אם ${hasNoApprovedExamples ? 'אין דוגמאות מאושרות לפריט זה' : 'הדוגמאות אינן תומכות בבירור בהחלטה'} — אל תשתמש ב-High confidence.
7. אם שני ציונים סבירים באותה מידה — השתמש ב-US עם Low confidence ו-requires_human_review=true.
${hasAmbiguityNote ? '⚠ לפריט זה קיימת הערת דו-משמעיות — confidence=High אסור אלא אם כן יש כלל ישיר מפורש.' : ''}

### כללי דחייה (R2, R3) — קריטי
8. R2 (סירוב גלוי) — רק תשובות כגון: "לא רוצה לענות", "פסס", שתיקה מפורשת, או תשובה שמתייחסת לפעולת המבחן עצמו. ניסוח לא-פורמלי, סלנג, קיצור, או אי-שגיאה כתיב אינם סיבה לR2.
9. R3 (תשובה לא-מובנת) — רק כאשר התשובה חסרת משמעות לשוניות לחלוטין. תשובה קצרה, מינימליסטית, או אמביוולנטית — אינה R3. העדיף US אם יש ספק.
10. תשובה קצרה, לא-פורמלית, קולוקוויאלית, או בסלנג — יש לצייינה לפי תוכנה הסמנטי, לא לפי סגנונה.

### כללי US
11. US חייב להיות עם Low confidence ו-requires_human_review=true.

### כללי פתולוגיה
12. pathology_flag=true רק אם יש תוכן המעיד על פגיעה עצמית, פגיעה באחר, ניתוק מהמציאות, או אשמה הרסנית. אין להשתמש ב-pathology_flag כתחליף לציון.

### כללי כלליים
13. אל תאבחן, אל תסיק אישיות, אל תבסס ציון על אורך תשובה/שגיאות כתיב/שפה.
14. אל תסיק מניסוח לא-פורמלי שהתשובה אינה תקפה.

## פורמט פלט — JSON בלבד, ללא טקסט נוסף
{
  "proposed_score": "Plus|Minus|R1|R2|R3|US",
  "focus_code": "P|O|S|NotApplicable",
  "pathology_flag": false,
  "confidence": "High|Medium|Low",
  "explanation": "הסבר קצר בעברית",
  "evidence_quote": "ציטוט מדויק מהתשובה",
  "alternative_score": null,
  "alternative_explanation": null,
  "requires_human_review": false,
  "knowledge_rule_codes": [],
  "knowledge_example_ids": []
}`;

  return prompt;
}

// ─── JSON validation ──────────────────────────────────────────────────────────

const VALID_SCORES = ['Plus', 'Minus', 'R1', 'R2', 'R3', 'US'];
const VALID_FOCUS = ['P', 'O', 'S', 'NotApplicable'];
const VALID_CONFIDENCE = ['High', 'Medium', 'Low'];

function validateOutput(obj, catNum, isBlank) {
  if (!VALID_SCORES.includes(obj.proposed_score)) throw new Error(`proposed_score לא תקין: ${obj.proposed_score}`);
  if (!VALID_FOCUS.includes(obj.focus_code)) throw new Error(`focus_code לא תקין: ${obj.focus_code}`);
  if (!VALID_CONFIDENCE.includes(obj.confidence)) throw new Error(`confidence לא תקין: ${obj.confidence}`);
  if (typeof obj.requires_human_review !== 'boolean') obj.requires_human_review = !!obj.requires_human_review;
  if (typeof obj.pathology_flag !== 'boolean') obj.pathology_flag = !!obj.pathology_flag;

  // Invariant: blank must be R1
  if (isBlank && obj.proposed_score !== 'R1') {
    throw new Error(`BLANK_GOT_NONR1: תשובה ריקה קיבלה ${obj.proposed_score}`);
  }
  // Invariant: nonblank must not be R1 (R1 is only for blank)
  if (!isBlank && obj.proposed_score === 'R1') {
    throw new Error(`NONBLANK_GOT_R1: תשובה לא ריקה קיבלה R1`);
  }
  // Invariant: R1/R2/R3/US must use NotApplicable — hard reject, never auto-correct
  if (['R1', 'R2', 'R3', 'US'].includes(obj.proposed_score) && obj.focus_code !== 'NotApplicable') {
    throw new Error(`REJECTION_SCORE_WITH_FOCUS: ${obj.proposed_score} קיבל focus_code=${obj.focus_code} — חייב להיות NotApplicable`);
  }
  // Invariant: cat 3-4 must use NotApplicable
  const cat = Number(catNum);
  if ((cat === 3 || cat === 4) && obj.focus_code !== 'NotApplicable') {
    obj.focus_code = 'NotApplicable'; // auto-correct
  }
  // Invariant: cat 1-2 with Plus/Minus must use P/O/S
  if ((cat === 1 || cat === 2) && ['Plus', 'Minus'].includes(obj.proposed_score) && obj.focus_code === 'NotApplicable') {
    throw new Error(`CAT${cat}_PLUS_MINUS_NEEDS_FOCUS: קטגוריה ${cat} עם ${obj.proposed_score} חייבת קוד פוקוס P/O/S`);
  }
  // Invariant: US must have requires_human_review=true
  if (obj.proposed_score === 'US') {
    obj.requires_human_review = true;
    if (obj.confidence === 'High') obj.confidence = 'Low';
  }

  return obj;
}

function parseJson(raw) {
  try {
    const m = raw.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
  } catch {}
  throw new Error('לא ניתן לפרסר JSON מהמודל');
}

// ─── Blank-response handler ───────────────────────────────────────────────────

function blankResult() {
  return {
    proposed_score: 'R1',
    focus_code: 'NotApplicable',
    pathology_flag: false,
    confidence: 'High',
    explanation: 'הפריט לא הושלם.',
    evidence_quote: '',
    alternative_score: null,
    alternative_explanation: null,
    requires_human_review: false,
    knowledge_rule_codes: [],
    knowledge_example_ids: [],
  };
}

// ─── Retry with exponential backoff ──────────────────────────────────────────

const RETRYABLE_PATTERNS = [
  /rate.?limit/i, /429/i, /timeout/i, /timed.?out/i,
  /5\d\d/i, /server.?error/i, /service.?unavailable/i,
  /integrations.?limit/i, // credit limit — retryable on next run, not same session
];

function isRetryable(error) {
  const msg = String(error?.message || error || '');
  return RETRYABLE_PATTERNS.some(p => p.test(msg));
}

function isCreditLimit(error) {
  const msg = String(error?.message || error || '');
  return /limit of integrations/i.test(msg) || /upgrade your plan/i.test(msg);
}

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function invokeWithRetry(prompt, maxRetries = 3) {
  let lastError;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    if (attempt > 0) {
      const delay = Math.min(1000 * Math.pow(2, attempt - 1), 8000); // 1s, 2s, 4s
      await sleep(delay);
    }
    try {
      const raw = await base44.integrations.Core.InvokeLLM({
        prompt,
        model: 'claude_sonnet_4_6',
        response_json_schema: null,
      });
      return raw;
    } catch (err) {
      lastError = err;
      if (isCreditLimit(err)) throw err; // do not retry credit limit
      if (!isRetryable(err)) throw err;
    }
  }
  throw lastError;
}

// ─── Single item scorer ───────────────────────────────────────────────────────

export async function scoreOneItem({ testItem, response, guide, examples, allRules, allSafety }) {
  // Canonical blank detection: always derive from response_text
  const normalizedResponse = String(response?.response_text ?? '').trim();
  const isBlank = normalizedResponse.length === 0;

  if (!response || isBlank) {
    return { ...blankResult(), isBlank: true };
  }

  const catNum = Number(testItem.category_number);
  const responseForPrompt = { ...response, response_text: normalizedResponse };

  const relevantRules = allRules.filter(r => {
    const t = r.rule_type;
    if (t === 'Category' && Number(r.category_number) === catNum) return true;
    if ((catNum === 1 || catNum === 2) && t === 'FocusCode') return true;
    if (t === 'Rejection') return true;
    if (t === 'Unscorable') return true;
    if (t === 'Pathology') return true;
    if (t === 'Safety') return false;
    return false;
  });

  const prompt = buildPrompt(testItem, responseForPrompt, guide, examples, relevantRules, allSafety);

  let parsed;
  let rawOutput;

  // First attempt with retry
  try {
    rawOutput = await invokeWithRetry(prompt, 3);
    parsed = parseJson(rawOutput);
    parsed = validateOutput(parsed, catNum, isBlank);
  } catch (err1) {
    if (isCreditLimit(err1)) {
      return { failed: true, error: `מגבלת אינטגרציות חודשית הושגה. יש לשדרג את המנוי כדי להמשיך. (${err1.message})`, rawOutput, isCreditLimit: true };
    }
    // JSON parse error → retry once with repair instruction
    const isJsonErr = /JSON/i.test(err1.message) || /פרסר/i.test(err1.message);
    if (isJsonErr) {
      try {
        const repairPrompt = `${prompt}\n\n[הערה: הניסיון הקודם החזיר JSON לא תקני. החזר JSON בלבד, מבנה מדויק, ללא הסבר.]`;
        rawOutput = await invokeWithRetry(repairPrompt, 2);
        parsed = parseJson(rawOutput);
        parsed = validateOutput(parsed, catNum, isBlank);
      } catch (err2) {
        return { failed: true, error: err2.message, rawOutput, errorType: 'json_parse' };
      }
    } else {
      return { failed: true, error: err1.message, rawOutput, errorType: classifyError(err1.message) };
    }
  }

  return { ...parsed, rawOutput, isBlank: false };
}

function classifyError(msg) {
  if (/rate.?limit|429/i.test(msg)) return 'rate_limit';
  if (/timeout|timed.?out/i.test(msg)) return 'timeout';
  if (/5\d\d|server.?error/i.test(msg)) return 'server_error';
  if (/JSON|פרסר/i.test(msg)) return 'json_parse';
  if (/validation|schema|תקין/i.test(msg)) return 'schema_validation';
  if (/NONBLANK_GOT_R1|BLANK_GOT_NONR1|CAT.*FOCUS/i.test(msg)) return 'invariant_violation';
  if (/integrations.?limit|upgrade/i.test(msg)) return 'credit_limit';
  return 'unknown';
}

// ─── Concurrency queue ────────────────────────────────────────────────────────

async function runWithConcurrency(tasks, maxConcurrency) {
  const results = [];
  let idx = 0;

  async function worker() {
    while (idx < tasks.length) {
      const i = idx++;
      results[i] = await tasks[i]();
    }
  }

  const workers = Array.from({ length: Math.min(maxConcurrency, tasks.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

// ─── Full assessment scorer ───────────────────────────────────────────────────
//
// ⚠️  DEPRECATED — AI-Cost-1B
// runFullScoring() is a LEGACY per-item scoring function.
// Normal scoring must use executeBatchScoring() from batchScoringEngine.js.
// This function is retained only for emergency admin use.
// When USE_BATCH_SCORING_ONLY=true it will throw unless adminOverride is set.

export async function runFullScoring({
  assessment,
  responses,
  knowledge,
  onProgress,
  forceRerun = false,
  failedOnly = false,
  specificItems = null, // array of item_numbers to target; null = all
  adminOverride = false, // must be true to run when USE_BATCH_SCORING_ONLY=true
}) {
  // Guard: enforce batch-only mode
  if (USE_BATCH_SCORING_ONLY && !adminOverride) {
    throw new Error(
      '[AI-Cost-1B] runFullScoring() is deprecated. Use executeBatchScoring() from batchScoringEngine.js. ' +
      'Pass adminOverride=true only for emergency admin use.'
    );
  }

  const { quantItems, allRules, guideByItemId, examplesByItemId, allSafety } = knowledge;

  const [existing, existingReviews] = await Promise.all([
    base44.entities.AIScoring.filter({ assessment_id: assessment.id }, 'item_number', 200),
    base44.entities.ScoringReview.filter({ assessment_id: assessment.id }, 'item_number', 100),
  ]);
  // For each item_number keep the newest record (highest created_date)
  const existingByItem = {};
  existing.forEach(s => {
    const cur = existingByItem[s.item_number];
    if (!cur || new Date(s.created_date) > new Date(cur.created_date)) {
      existingByItem[s.item_number] = s;
    }
  });

  // Build set of items that already have a valid final Professional decision — must NOT be overwritten
  const finalDecisionItems = new Set();
  existingReviews.forEach(r => {
    if (r.final_score && (
      r.review_status === 'Accepted' ||
      r.review_status === 'Overridden' ||
      r.review_status === 'HumanDecisionRequired'
    )) {
      finalDecisionItems.add(r.item_number);
    }
  });

  const responseMap = {};
  responses.forEach(r => { responseMap[r.item_number] = r; });

  // Determine which items to process
  let itemsToProcess = quantItems;
  if (specificItems) {
    const set = new Set(specificItems);
    itemsToProcess = quantItems.filter(ti => set.has(ti.item_number));
  } else if (failedOnly) {
    itemsToProcess = quantItems.filter(ti => existingByItem[ti.item_number]?.status === 'Failed');
  }

  const total = itemsToProcess.length;
  let processed = 0;

  // Build task list
  const tasks = itemsToProcess.map(testItem => async () => {
    onProgress && onProgress(++processed, total, testItem.item_number);

    const ex = existingByItem[testItem.item_number];

    // CRITICAL: Never overwrite a final Professional decision, regardless of forceRerun
    if (finalDecisionItems.has(testItem.item_number)) {
      return { skipped: true, protectedByFinalDecision: true, item_number: testItem.item_number };
    }

    // Skip logic: only skip if not forced, not targeted, and already Completed
    if (!forceRerun && !specificItems && !failedOnly) {
      if (ex && ex.status === 'Completed') return { skipped: true, item_number: testItem.item_number };
    }

    const response = responseMap[testItem.item_number];
    const guide = guideByItemId[testItem.id];
    const examples = examplesByItemId[testItem.id] || [];

    const result = await scoreOneItem({ testItem, response, guide, examples, allRules, allSafety });

    // Pre-save invariant check (belt-and-suspenders)
    const canonicalBlank = String(response?.response_text ?? '').trim().length === 0;
    if (!result.failed) {
      if (!canonicalBlank && result.proposed_score === 'R1') {
        result.failed = true;
        result.error = `INVARIANT_NONBLANK_R1: item=${testItem.item_number}`;
        result.errorType = 'invariant_violation';
      } else if (canonicalBlank && result.proposed_score !== 'R1') {
        result.failed = true;
        result.error = `INVARIANT_BLANK_NONR1: item=${testItem.item_number} score=${result.proposed_score}`;
        result.errorType = 'invariant_violation';
      } else if (['R1','R2','R3','US'].includes(result.proposed_score) && result.focus_code !== 'NotApplicable') {
        result.failed = true;
        result.error = `INVARIANT_REJECTION_WITH_FOCUS: item=${testItem.item_number} score=${result.proposed_score} focus=${result.focus_code}`;
        result.errorType = 'invariant_violation';
      }
    }

    const responseId = response?.id || `placeholder_${testItem.item_number}`;

    const record = {
      assessment_id: assessment.id,
      response_id: responseId,
      test_item_id: testItem.id,
      item_number: testItem.item_number,
      category_number: testItem.category_number,
      prompt_version: PROMPT_VERSION,
      model_name: result.isBlank ? 'deterministic' : 'claude_sonnet_4_6',
      status: result.failed ? 'Failed' : 'Completed',
      error_message: result.failed ? result.error : null,
      proposed_score: result.failed ? null : result.proposed_score,
      focus_code: result.failed ? null : result.focus_code,
      pathology_flag: result.failed ? false : result.pathology_flag,
      confidence: result.failed ? null : result.confidence,
      explanation: result.failed ? null : result.explanation,
      evidence_quote: result.failed ? null : result.evidence_quote,
      alternative_score: result.failed ? null : (result.alternative_score || null),
      alternative_explanation: result.failed ? null : (result.alternative_explanation || null),
      requires_human_review: result.failed ? true : result.requires_human_review,
      knowledge_rule_codes: result.failed ? null : JSON.stringify(result.knowledge_rule_codes || []),
      knowledge_example_ids: result.failed ? null : JSON.stringify(result.knowledge_example_ids || []),
      raw_model_output: result.rawOutput || null,
    };

    // Audit-preserving save: always CREATE a new record; mark old one as superseded
    const saved = await base44.entities.AIScoring.create(record);
    if (ex) {
      await base44.entities.AIScoring.update(ex.id, { prompt_version: `superseded_by_${saved.id.slice(0, 8)}` });
    }

    // Auto-create ScoringReview for deterministic blank R1 — only if no final decision exists
    if (result.isBlank && !result.failed && !finalDecisionItems.has(testItem.item_number)) {
      const existingReview = await base44.entities.ScoringReview.filter(
        { assessment_id: assessment.id, item_number: testItem.item_number },
        'item_number', 1
      );
      if (existingReview.length === 0) {
        await base44.entities.ScoringReview.create({
          assessment_id: assessment.id,
          response_id: responseId,
          ai_scoring_id: saved.id,
          item_number: testItem.item_number,
          review_status: 'Accepted',
          final_score: 'R1',
          final_focus_code: 'NotApplicable',
          final_pathology_flag: false,
        });
      }
    }

    return { item_number: testItem.item_number, saved, result };
  });

  // Run with max concurrency of 2
  return runWithConcurrency(tasks, 2);
}