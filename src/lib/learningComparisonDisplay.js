/**
 * Learning Comparison Display — shared utilities for score/focus normalization,
 * status configuration, and deterministic disagreement explanations.
 * Used by both the comparison engine (learningAiComparison.js) and UI components.
 */
import { CheckCircle2, XCircle, AlertCircle, AlertTriangle, MinusCircle } from 'lucide-react';

export const VALID_SCORES = ['Plus', 'Minus', 'R1', 'R2', 'R3', 'US'];

/**
 * Normalize a score value to canonical enum form.
 * Returns null for invalid/unrecognized scores.
 */
export function normalizeScore(score) {
  if (!score) return null;
  const s = String(score).trim();
  if (s === '') return null;
  const lower = s.toLowerCase();
  if (lower === 'plus' || s === '+' || lower === 'v') return 'Plus';
  if (lower === 'minus' || s === '-' || s === '−' || lower === 'x') return 'Minus';
  if (lower === 'us' || lower === 'us (-)' || lower === 'us(+)') return 'US';
  if (lower === 'r') return 'R1';
  if (lower === 'r1') return 'R1';
  if (lower === 'r2') return 'R2';
  if (lower === 'r3') return 'R3';
  if (VALID_SCORES.includes(s)) return s;
  return null;
}

/**
 * Normalize a focus code to canonical form (P/O/S/NotApplicable).
 * Returns null for missing, null for invalid.
 */
export function normalizeFocus(code) {
  if (!code) return null;
  const c = String(code).trim().toUpperCase();
  if (c === '') return null;
  if (c === 'P' || c === 'O' || c === 'S') return c;
  if (c === 'NOTAPPLICABLE' || c === 'NA' || c === 'N/A') return 'NotApplicable';
  return null;
}

/**
 * Display label for a score value.
 */
export function scoreLabel(score) {
  const n = normalizeScore(score);
  if (!n) return '—';
  if (n === 'Plus') return '+';
  if (n === 'Minus') return '−';
  return n;
}

/**
 * Display label for a focus code.
 */
export function focusLabel(code) {
  const n = normalizeFocus(code);
  if (!n || n === 'NotApplicable') return '—';
  return n;
}

/**
 * Compute the display status for a comparison item from normalized values.
 * Does NOT rely on saved item.status — recomputes from scratch.
 *
 * Cat 3-4: only score is compared (focus_code ignored completely).
 * Cat 1-2: score first, then focus_code.
 * not_comparable: missing/invalid score, cat 5-6, or out of quantitative range.
 */
export function computeDisplayStatus(item) {
  if (!item) return 'not_comparable';
  const cat = Number(item.category_number);
  if (cat < 1 || cat > 4) return 'not_comparable';

  const learnerScore = normalizeScore(item.learner_score);
  const aiScore = normalizeScore(item.ai_score);
  if (!learnerScore || !aiScore) return 'not_comparable';

  if (learnerScore !== aiScore) return 'score_disagreement';

  if (cat === 1 || cat === 2) {
    const learnerFocus = normalizeFocus(item.learner_focus_code);
    const aiFocus = normalizeFocus(item.ai_focus_code);
    if (learnerFocus && aiFocus && learnerFocus !== aiFocus) {
      return 'focus_disagreement';
    }
  }

  return 'full_agreement';
}

/**
 * Map backward-compatible field names from a raw comparison item loaded from file.
 * Returns a new object with canonical field names. Does NOT recompute status.
 */
export function mapComparisonItemFields(raw) {
  if (!raw) return raw;
  return {
    ...raw,
    learner_score: raw.learner_score || raw.human_score || raw.learner_decision || null,
    ai_score: raw.ai_score || raw.ai_decision || null,
    learner_focus_code: raw.learner_focus_code || raw.human_focus_code || raw.focus_code || null,
    ai_focus_code: raw.ai_focus_code || raw.ai_focus || null,
    learning_note: raw.learning_note || raw.notes || raw.learning_notes || '',
    ai_explanation: raw.ai_explanation || raw.ai_rationale || raw.rationale || '',
    response_text: raw.response_text || raw.response || raw.answer || '',
    needs_review: raw.needs_review ?? false,
    learner_pathology_flag: raw.learner_pathology_flag ?? raw.learner_special_review_flag ?? false,
    ai_pathology_flag: raw.ai_pathology_flag ?? false,
  };
}

/**
 * Status configuration for comparison items.
 * Maps status keys to { label, icon, color, bg } for UI rendering.
 */
export const STATUS_CONFIG = {
  full_agreement: {
    label: 'הסכמה מלאה',
    icon: CheckCircle2,
    color: 'text-green-600',
    bg: 'bg-green-100 border-green-300',
  },
  score_disagreement: {
    label: 'אי-הסכמה בציון',
    icon: XCircle,
    color: 'text-red-600',
    bg: 'bg-red-100 border-red-300',
  },
  focus_disagreement: {
    label: 'אי-הסכמה בפוקוס',
    icon: AlertTriangle,
    color: 'text-orange-600',
    bg: 'bg-orange-100 border-orange-300',
  },
  partial_agreement: {
    label: 'התאמה חלקית',
    icon: AlertCircle,
    color: 'text-amber-600',
    bg: 'bg-amber-100 border-amber-300',
  },
  not_comparable: {
    label: 'לא ניתן להשוות',
    icon: MinusCircle,
    color: 'text-muted-foreground',
    bg: 'bg-muted border-border',
  },
};

/**
 * Get status config, falling back to not_comparable for unknown statuses.
 */
export function getStatusConfig(status) {
  return STATUS_CONFIG[status] || STATUS_CONFIG.not_comparable;
}

/**
 * Category-specific disagreement explanations for score disagreements.
 */
const CATEGORY_SCORE_EXPLANATIONS = {
  1: 'הפער בקטגוריית מטרות ושאיפות עשוי לנבוע מפרשנות שונה לשאלה האם התשובה מבטאת השקעה חיצונית או מיקוד עצמי.',
  2: 'הפער בקטגוריית מקורות קושי עשוי לנבוע מפרשנות שונה לשאלה האם מקור הקושי מזוהה כגורם חיצוני/בין-אישי או כמוקד פנימי.',
  3: 'הפער בקטגוריית סגנון התמודדות עשוי לנבוע מפרשנות שונה לשאלה האם התגובה מבטאת התמודדות פעילה, נסיגה, כניעה או תגובה בלתי מותאמת.',
  4: 'הפער בקטגוריית דימוי עצמי עשוי לנבוע מפרשנות שונה לאיכות הדימוי העצמי: חיובי, שלילי, מוגזם, מקוטב או מציאותי.',
};

/**
 * Generate a deterministic disagreement explanation for a comparison item.
 * No AI calls — purely based on comparison fields.
 */
export function generateDisagreementExplanation(item) {
  if (!item) return '';
  const status = item.status || item.agreement_status;
  const cat = Number(item.category_number);

  if (status === 'not_comparable') {
    return 'לא ניתן להשוות פריט זה משום שחסר ציון תקף באחד הצדדים או שהפריט אינו נכלל בהשוואה הכמותית.';
  }

  if (status === 'full_agreement') {
    return 'הציינון תואם בין הלומד ל-AI.';
  }

  if (status === 'score_disagreement') {
    const learnerScore = scoreLabel(item.learner_score);
    const aiScore = scoreLabel(item.ai_score);
    const base = `הפער נובע מהכרעת ציון שונה: הלומד סימן ${learnerScore}, בעוד שה-AI סימן ${aiScore}.`;
    const catExp = CATEGORY_SCORE_EXPLANATIONS[cat];
    return catExp ? `${base} ${catExp}` : base;
  }

  if (status === 'focus_disagreement') {
    const learnerFocus = focusLabel(item.learner_focus_code);
    const aiFocus = focusLabel(item.ai_focus_code);
    return `הציון זהה, אך קוד המוקד שונה: הלומד סימן ${learnerFocus}, בעוד שה-AI סימן ${aiFocus}.`;
  }

  if (status === 'partial_agreement') {
    return 'הציון תואם, אך יש פער בדגל הפתולוגיה בין הלומד ל-AI.';
  }

  return '';
}

/**
 * Generate a deterministic "disagreement pattern summary" section.
 * No AI calls — based on existing comparison results.
 */
export function generateDisagreementPatternSummary(comparisons, categoryBreakdown) {
  if (!comparisons || comparisons.length === 0) return '';
  const lines = [];

  // Category with most score disagreements
  const catScoreDisagreements = Object.entries(categoryBreakdown || {})
    .map(([cat, data]) => ({
      cat: Number(cat),
      disagreements: data.score_mismatches || 0,
      total: data.item_count || 0,
    }))
    .filter((d) => d.total > 0 && d.disagreements > 0)
    .sort((a, b) => b.disagreements - a.disagreements);

  if (catScoreDisagreements.length > 0) {
    const top = catScoreDisagreements[0];
    lines.push(
      `עיקר הפערים הופיעו בקטגוריה ${top.cat} (${top.disagreements} אי-התאמות מתוך ${top.total} פריטים).`
    );
  }

  // Focus disagreements in cat 1–2
  const focusDisagreements = comparisons.filter(
    (c) => c.status === 'focus_disagreement'
  ).length;
  if (focusDisagreements > 0) {
    lines.push(
      `בנוסף נמצאו ${focusDisagreements} פערים בקוד הפוקוס בקטגוריות 1–2, ולכן מומלץ לחזור על ההבחנה בין P, O ו-S.`
    );
  }

  // Plus vs Minus disagreements
  const plusMinus = comparisons.filter(
    (c) =>
      c.status === 'score_disagreement' &&
      ((c.learner_score === 'Plus' && c.ai_score === 'Minus') ||
        (c.learner_score === 'Minus' && c.ai_score === 'Plus'))
  ).length;
  if (plusMinus > 0) {
    lines.push(
      `${plusMinus} מהפערים הם בין ציון חיובי (+) לשלילי (−), מה שמצביע על הבדלים בפרשנות המשמעות המרכזית של התשובה.`
    );
  }

  // Needs review
  const needsReview = comparisons.filter((c) => c.needs_review).length;
  if (needsReview > 0) {
    lines.push(
      `${needsReview} פריטים דורשים עיון נוסף עקב דגל פתולוגיה או ביטחון נמוך של ה-AI.`
    );
  }

  return lines.join(' ');
}

/**
 * Filter definitions for the comparison item table.
 */
export const FILTER_OPTIONS = [
  { key: 'all', label: 'הכל' },
  { key: 'full_agreement', label: 'הסכמה מלאה' },
  { key: 'score_disagreement', label: 'אי-הסכמה בציון' },
  { key: 'focus_disagreement', label: 'אי-הסכמה בפוקוס' },
  { key: 'partial_agreement', label: 'התאמה חלקית' },
  { key: 'not_comparable', label: 'לא ניתן להשוות' },
  { key: 'needs_review', label: 'דורש עיון' },
  { key: 'cat1', label: 'קט׳ 1' },
  { key: 'cat2', label: 'קט׳ 2' },
  { key: 'cat3', label: 'קט׳ 3' },
  { key: 'cat4', label: 'קט׳ 4' },
];

/**
 * Apply a filter to a list of comparison items.
 */
export function filterComparisons(comparisons, filter) {
  if (!filter || filter === 'all') return comparisons;
  if (filter.startsWith('cat')) {
    const cat = Number(filter.replace('cat', ''));
    return comparisons.filter((c) => Number(c.category_number) === cat);
  }
  if (filter === 'needs_review') {
    return comparisons.filter((c) => c.needs_review);
  }
  return comparisons.filter((c) => computeDisplayStatus(c) === filter);
}