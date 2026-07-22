/**
 * Learning Protocol Scoring — utilities
 * No AI calls. No professional pipeline interaction.
 */
import { base44 } from '@/api/base44Client';

export const SCORE_OPTIONS = [
  { value: '+', label: 'חיובי (+)' },
  { value: '-', label: 'שלילי (−)' },
  { value: 'R', label: 'R' },
  { value: 'R1', label: 'R1' },
  { value: 'R2', label: 'R2' },
  { value: 'R3', label: 'R3' },
  { value: 'US', label: 'US' },
];

export const FOCUS_CODE_OPTIONS = [
  { value: 'P', label: 'P' },
  { value: 'O', label: 'O' },
  { value: 'S', label: 'S' },
  { value: 'NotApplicable', label: 'NotApplicable' },
];

/**
 * Load all data needed for the protocol scoring workspace.
 * Ensures all 65 items are displayed even if responses are empty.
 */
export async function loadProtocolScoringContext(assessmentId) {
  const [assessments, responses, testItems, decisions] = await Promise.all([
    base44.entities.Assessment.filter({ id: assessmentId }),
    base44.entities.Response.filter({ assessment_id: assessmentId }, 'item_number', 65),
    base44.entities.TestItem.filter({ test_version: 'Course_65_Items_2026' }, 'item_number', 65),
    base44.entities.LearningItemDecision.filter({ assessment_id: assessmentId }, 'item_number', 65),
  ]);

  const assessment = assessments[0] || null;
  
  // Validate learning assessment
  if (assessment && assessment.workspace_mode !== 'Learning') {
    throw new Error('ערכה זו אינה שייכת לסביבת הלמידה');
  }

  // If no responses exist, return with empty responses but still load testItems for display
  // This allows the scoring page to show all 65 items with "no response" placeholders

  // Sort test items by item_number to ensure consistent order (1-65)
  const sortedTestItems = testItems.sort((a, b) => 
    Number(a.item_number) - Number(b.item_number)
  );

  // Pre-fill decisions with category numbers from TestItems if not present
  const decisionsWithCategories = decisions.map((d) => {
    if (d.category_number) return d;
    const testItem = sortedTestItems.find((ti) => ti.item_number === d.item_number);
    return {
      ...d,
      category_number: testItem?.category_number || 1,
    };
  });

  return {
    assessment,
    responses,
    testItems: sortedTestItems,
    decisions: decisionsWithCategories,
  };
}

/**
 * Save (create or update) a single Draft decision.
 */
export async function saveItemDecision(decisionId, payload) {
  if (decisionId) {
    return await base44.entities.LearningItemDecision.update(decisionId, {
      ...payload,
      status: 'Draft',
    });
  }
  return await base44.entities.LearningItemDecision.create({
    ...payload,
    status: 'Draft',
  });
}

/**
 * Lock all decisions for an assessment and update the assessment learning stage.
 */
export async function lockAllDecisions(assessmentId, decisionIds) {
  const now = new Date().toISOString();
  const updates = decisionIds.map((id) => ({
    id,
    status: 'Locked',
    locked_at: now,
  }));
  await base44.entities.LearningItemDecision.bulkUpdate(updates);

  await base44.entities.Assessment.update(assessmentId, {
    learning_stage: 'HumanScoringLocked',
    learner_scoring_locked_at: now,
  });
}

/**
 * Validate Learning protocol scoring for lock.
 *
 * Rules:
 * - Categories 1–4 (quantitative): learner_score required.
 * - Categories 5–6 (thematic/clinical): learner_score NOT required, never block lock.
 * - focus_code required only for categories 1–2 when learner_score is "+" or "-".
 * - focus_code NOT required for US, R1, R2, R3, or categories 3–6.
 *
 * Returns { valid, missingScores, missingFocusCodes, summary }.
 */
export function validateProtocol(decisionsByItem, testItems) {
  const missingScores = [];      // cat 1–4 items missing learner_score
  const missingFocusCodes = [];  // cat 1–2 items with +/- score missing focus_code
  const thematicOnlyItems = [];  // cat 5–6 items (informational, never block)
  let quantitativeTotal = 0;
  let quantitativeCompleted = 0;

  for (const ti of testItems) {
    const itemNum = ti.item_number;
    const cat = Number(ti.category_number);
    const decision = decisionsByItem[itemNum];

    // Categories 5–6 are thematic/clinical only — never required for lock
    if (cat === 5 || cat === 6) {
      thematicOnlyItems.push(itemNum);
      continue;
    }

    quantitativeTotal++;

    // Categories 1–4 require a quantitative learner_score
    if (!decision || !decision.learner_score) {
      missingScores.push(itemNum);
      continue;
    }

    quantitativeCompleted++;

    // Focus code required only for categories 1–2 with a regular score (+/-)
    if (cat === 1 || cat === 2) {
      const score = decision.learner_score;
      const isRegularScore = score === 'Plus' || score === 'Minus';
      if (isRegularScore && !decision.learner_focus_code) {
        missingFocusCodes.push({ item: itemNum, reason: 'חסר קוד פוקוס P/O/S' });
      } else if (isRegularScore && decision.learner_focus_code === 'NotApplicable') {
        missingFocusCodes.push({ item: itemNum, reason: 'קוד פוקוס NotApplicable אינו תקין לציון חיובי/שלילי' });
      }
    }
  }

  const valid = missingScores.length === 0 && missingFocusCodes.length === 0;

  return {
    valid,
    missingScores,
    missingFocusCodes,
    summary: {
      quantitativeTotal,
      quantitativeCompleted,
      missingQuantitative: missingScores,
      missingFocus: missingFocusCodes,
      thematicOnlyCount: thematicOnlyItems.length,
      thematicOnlyItems,
    },
  };
}

/**
 * Create 65 synthetic Response records for a learning assessment.
 * Used when the learner chooses the synthetic template option.
 */
const SYNTHETIC_RESPONSE_POOL = [
  'אני רוצה להצליח ולממש את הפוטנציאל שלי בתחום שאני אוהב',
  'חשוב לי להיות אדם טוב ולתרום לסביבה שלי',
  'אני מקווה למצוא יציבות ושקט נפשי בחיים',
  'לפעמים אני חושש שלא אצליח לעמוד בציפיות של עצמי',
  'קשה לי להתמודד עם כישלון ואני לוקח אותו קשה',
  'אני משתדל לראות את הצד החיובי של דברים גם כשקשה',
  'אני אדם רגיש שאכפת לו מאחרים ומרגיש אותם',
  'לפעמים אני מרגיש שאני לא מספיק טוב כמו שאני רוצה להיות',
  'אני מדבר עם חברים קרובים כשאני צריך עזרה ותמיכה',
  'אני אדם עובד ומחויב למשימות שלי',
  'כילד הייתי סקרן ואהבתי ללמוד דברים חדשים',
  'ההורים שלי תמכו בי ועודדו אותי להצליח',
  'אני מתכנן מראש כדי להיות מוכן למצבים קשים',
  'קשה לי לסמוך על אנשים שאני לא מכיר היטב',
  'אני משתדל לשמור על איזון בין עבודה לחיים האישיים',
  'אני לוקח אחריות על המעשים שלי ועל ההשלכות שלהם',
  'כילד הייתי רגיש ולקחתי דברים ללב',
  'אבא שלי עבד קשה כדי לפרנס אותנו ולא היה הרבה בבית',
  'אני מבקש עזרה כשאני מרגיש שאני לא מצליח לבד',
  'לפעמים אני נמנע מהתמודדות ודוחה דברים קשים',
];

export async function createSyntheticResponses(assessmentId) {
  const testItems = await base44.entities.TestItem.filter(
    { test_version: 'Course_65_Items_2026' },
    'item_number',
    65
  );

  const responses = testItems.map((ti, idx) => {
    // Make a few items blank to practice US scoring
    const isBlank = idx === 14 || idx === 29 || idx === 49;
    return {
      assessment_id: assessmentId,
      item_id: ti.id,
      item_number: ti.item_number,
      response_text: isBlank
        ? ''
        : SYNTHETIC_RESPONSE_POOL[idx % SYNTHETIC_RESPONSE_POOL.length],
      is_blank: isBlank,
    };
  });

  await base44.entities.Response.bulkCreate(responses);
}

/**
 * Check if human scoring fields are available in LearningItemDecision records.
 * Returns true if there are Draft decisions with human scores that can be reviewed.
 */
export function checkHumanScoringAvailable(decisions) {
  if (!decisions || decisions.length === 0) return false;
  // Check if any decision has a learner_score
  return decisions.some(d => d.learner_score);
}