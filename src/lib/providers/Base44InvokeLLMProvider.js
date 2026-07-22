/**
 * Shanan Assist — Base44 InvokeLLM Provider (AI-Cost-2A)
 *
 * Wraps the existing Base44 Core.InvokeLLM integration for batch item scoring.
 * This provider receives a normalized request, constructs the scoring prompt,
 * calls InvokeLLM (only when explicitly invoked by the router, which is only
 * after user confirmation), parses and returns the normalized response.
 *
 * No behavior changes from the previous direct InvokeLLM path — the call now
 * passes through the provider abstraction.
 *
 * Diagnostic content may be sensitive. Do not send personally identifying
 * information to AI providers.
 */
import { base44 } from '@/api/base44Client';
import {
  SCHEMA_VERSION,
  OUTPUT_SCHEMA_NAME,
  normalizeText,
  emptyProviderResponse,
} from './providerSchema';

export const PROVIDER_NAME = 'base44';
const MODEL_NAME = 'claude_sonnet_4_6';

// ─── Item-specific correction overrides (moved from batchScoringEngine) ─────

const ITEM_CORRECTION_OVERRIDES = {
  11: 'פריט 11: "סבבה" ו-"לגמרי" הם מילים עבריות עם תוכן סמנטי — קבלה/שוויון-נפש. אין לסמן R2 עבור סלנג. ציון מוצע: Minus. confidence: Medium. requires_human_review=true.',
  29: 'פריט 29: "לא מתרגש" — משפט עברי מובן לחלוטין. אין לסמן R3. ציון מוצע: Minus או US. confidence: Medium. requires_human_review=true.',
  37: 'פריט 37: R3+focus_code≠NotApplicable אסור בהחלט. כל ציוני דחייה (R1/R2/R3/US) חייבים focus_code=NotApplicable.',
  45: 'פריט 45: "להיות יציב כלכלית" — אמביוולנטיות בין focus P (פנימי) ל-S/O (חיצוני). confidence=High אסור. requires_human_review=true.',
};

// ─── Prompt builder (moved from batchScoringEngine) ──────────────────────────

function buildBatchPrompt(request) {
  const catNames = { 1: 'יחסים בינאישיים', 2: 'תפיסת עצמי', 3: 'התמודדות', 4: 'מציאות ועתיד' };
  const { knowledge_context } = request;
  const rules = knowledge_context?.rules || [];
  const safety = knowledge_context?.safety || [];

  let prompt = `אתה מערכת ציינון מבחן השלמת משפטים שאנן (Shanan SCT).
מטרתך: לצייין כל פריט ברשימה לפי הכללים, ולהחזיר מערך JSON של הצעות, פריט אחד לכל רשומה.

## כללי ציינון כלליים
${rules.map(r => `### ${r.code}: ${r.title}\n${r.definition}`).join('\n\n')}

## כללי קוד פוקוס
- קטגוריות 1–2: קבע קוד פוקוס (P/O/S). P=אדם/עצמי, O=אחר/חיצוני, S=מצב.
- קטגוריות 3–4: focus_code חייב להיות NotApplicable ללא יוצא מן הכלל.
- R1, R2, R3, US: focus_code חייב להיות NotApplicable.

## כללי ביטחון
- High confidence — רק אם יש כלל ישיר, אין חלופה, ויש דוגמה מאושרת תואמת.
- Medium — ספק קל, שתי אפשרויות, תשובה קצרה/עמומה.
- Low — ספק אמיתי, US, תשובה כמעט חסרת תוכן.
- US — תמיד Low confidence ו-requires_human_review=true.

## כללי דחייה
- R2 (סירוב גלוי): "לא רוצה לענות", "פסס", שתיקה. ניסוח לא-פורמלי אינו R2.
- R3 (חסר משמעות): רק כאשר התשובה חסרת משמעות לחלוטין. תשובה קצרה/מינימליסטית ≠ R3.

## תיקוני עדיפות עליונה לפריטים ספציפיים
${Object.entries(ITEM_CORRECTION_OVERRIDES).map(([k, v]) => `פריט ${k}: ${v}`).join('\n')}

## כללי בטיחות
${safety.map(sr => `- ${sr.title}: ${sr.forbidden || ''}`).join('\n')}

## פריטים לציינון
`;

  request.items.forEach(item => {
    const cat = item.category;
    const override = ITEM_CORRECTION_OVERRIDES[item.item_number] ? ' [⚠ ראה תיקון מחייב לעיל]' : '';
    prompt += `
### פריט ${item.item_number}${override}
- קטגוריה: ${cat} — ${catNames[cat] || ''}
- תחילית: "${item.stem}"
- תשובה: "${normalizeText(item.response_text)}"
`;
    const guide = item.scoring_guide_context?.guide;
    if (guide) {
      prompt += `- מדריך ציינון: Plus=${guide.positive || '?'} | Minus=${guide.negative || '?'} | דחייה=${guide.rejection || '?'}${guide.ambiguity ? ` | ⚠ דו-משמעיות: ${guide.ambiguity}` : ''}\n`;
    }
    const examples = item.scoring_guide_context?.examples || [];
    if (examples.length > 0) {
      const exSnippets = examples.slice(0, 3).map(ex =>
        `"${ex.response}"→${ex.score}${ex.focus_code && ex.focus_code !== 'NotApplicable' ? ','+ex.focus_code : ''} (${ex.authority})`
      ).join(' | ');
      prompt += `- דוגמאות: ${exSnippets}\n`;
    }
  });

  prompt += `
## פורמט פלט — JSON בלבד, ללא כל טקסט אחר
{
  "items": [
    {
      "item_number": <number>,
      "proposed_score": "Plus|Minus|R1|R2|R3|US",
      "focus_code": "P|O|S|NotApplicable",
      "pathology_flag": false,
      "confidence": "High|Medium|Low",
      "explanation": "<הסבר קצר בעברית>",
      "evidence_quote": "<ציטוט מדויק מהתשובה>",
      "alternative_score": null,
      "alternative_explanation": null,
      "requires_human_review": false,
      "knowledge_rule_codes": [],
      "knowledge_example_ids": []
    }
  ]
}`;

  return prompt;
}

// ─── Retry helper ─────────────────────────────────────────────────────────────

async function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function isCreditLimit(err) {
  const m = String(err?.message || '');
  return /limit of integrations/i.test(m) || /upgrade your plan/i.test(m);
}

async function invokeWithRetry(prompt, maxRetries = 2) {
  let lastError;
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    if (attempt > 0) await sleep(Math.min(1500 * attempt, 4000));
    try {
      return await base44.integrations.Core.InvokeLLM({
        prompt,
        model: MODEL_NAME,
        response_json_schema: null,
      });
    } catch (err) {
      lastError = err;
      if (isCreditLimit(err)) throw err;
    }
  }
  throw lastError;
}

function parseBatchJson(raw) {
  const m = raw.match(/\{[\s\S]*"items"[\s\S]*\}/);
  if (m) {
    const parsed = JSON.parse(m[0]);
    if (Array.isArray(parsed.items)) return parsed.items;
  }
  const arr = raw.match(/\[[\s\S]*\]/);
  if (arr) {
    const parsed = JSON.parse(arr[0]);
    if (Array.isArray(parsed)) return parsed;
  }
  throw new Error('לא ניתן לפרסר JSON מהמודל (batch)');
}

// ─── Provider implementation ─────────────────────────────────────────────────

export default {
  name: PROVIDER_NAME,

  isAvailable() {
    return { available: true, reason: null };
  },

  /**
   * Execute a batch scoring request via Base44 InvokeLLM.
   * Returns the normalized provider response shape.
   */
  async executeBatch(request) {
    const response = emptyProviderResponse(PROVIDER_NAME);
    response.model_name = MODEL_NAME;
    response.prompt_version = request.prompt_version;
    response.provider_run_id = `base44_${Date.now()}`;

    const prompt = buildBatchPrompt(request);
    let rawArray;

    try {
      const raw = await invokeWithRetry(prompt, 2);
      try {
        rawArray = parseBatchJson(raw);
      } catch {
        const repairPrompt = `${prompt}\n\n[הערה: הניסיון הקודם לא החזיר JSON תקני. יש להחזיר אך ורק את מבנה ה-JSON המבוקש, ללא הסבר נוסף.]`;
        const raw2 = await invokeWithRetry(repairPrompt, 1);
        rawArray = parseBatchJson(raw2);
      }
    } catch (err) {
      response.errors.push(err.message || 'שגיאה לא ידועה בקריאת Base44 InvokeLLM');
      return response;
    }

    // Map raw LLM output to normalized response items
    response.items = rawArray.map(p => ({
      item_number: p.item_number,
      proposed_score: p.proposed_score,
      proposed_focus_code: p.focus_code,
      confidence: p.confidence,
      requires_human_review: p.requires_human_review,
      explanation: p.explanation,
      evidence_text: p.evidence_quote ?? null,
      safety_flags: [],
      uncertainty_reason: p.alternative_explanation ?? null,
      pathology_flag: p.pathology_flag ?? false,
      alternative_score: p.alternative_score ?? null,
      alternative_explanation: p.alternative_explanation ?? null,
      knowledge_rule_codes: p.knowledge_rule_codes || [],
      knowledge_example_ids: p.knowledge_example_ids || [],
    }));

    // Base44 InvokeLLM does not return token/cost data
    response.usage = {
      input_tokens: null,
      output_tokens: null,
      total_tokens: null,
      estimated_cost: null,
      currency: null,
    };
    response.raw_response_stored = false;

    return response;
  },
};