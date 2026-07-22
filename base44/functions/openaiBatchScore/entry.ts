/**
 * Shanan Assist — OpenAI Batch Score Backend Function (AI-Cost-2B-Builder)
 *
 * Server-side function that calls OpenAI for item-level batch scoring.
 *
 * SECURITY:
 *   Never expose OPENAI_API_KEY to frontend code. It must remain in Base44
 *   Secrets and be read only by this backend function via Deno.env.get().
 *
 * Diagnostic content may be sensitive. Send only the minimum necessary scoring
 * context. The request is sanitized by the router before reaching this function.
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const PROVIDER_NAME = 'base44_openai_backend';
const SCHEMA_VERSION = '0.1-provider';

const ALLOWED_SCORES = ['Plus', 'Minus', 'R1', 'R2', 'R3', 'US'];
const ALLOWED_FOCUS_CODES = ['P', 'O', 'S', 'NotApplicable'];
const ALLOWED_CONFIDENCE = ['High', 'Medium', 'Low'];

// ─── Item-specific correction overrides (must match Base44InvokeLLMProvider) ──

const ITEM_CORRECTION_OVERRIDES = {
  11: 'פריט 11: "סבבה" ו-"לגמרי" הם מילים עבריות עם תוכן סמנטי — קבלה/שוויון-נפש. אין לסמן R2 עבור סלנג. ציון מוצע: Minus. confidence: Medium. requires_human_review=true.',
  29: 'פריט 29: "לא מתרגש" — משפט עברי מובן לחלוטין. אין לסמן R3. ציון מוצע: Minus או US. confidence: Medium. requires_human_review=true.',
  37: 'פריט 37: R3+focus_code≠NotApplicable אסור בהחלט. כל ציוני דחייה (R1/R2/R3/US) חייבים focus_code=NotApplicable.',
  45: 'פריט 45: "להיות יציב כלכלית" — אמביוולנטיות בין focus P (פנימי) ל-S/O (חיצוני). confidence=High אסור. requires_human_review=true.',
};

// ─── Text normalization (must match providerSchema.js) ────────────────────────

function normalizeText(text) {
  if (!text) return '';
  return String(text)
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2018\u2019`´]/g, "'")
    .replace(/[.!?\u2014,:;]+$/, '')
    .trim();
}

// ─── Prompt builder (must match Base44InvokeLLMProvider.buildBatchPrompt) ─────

function buildBatchPrompt(request) {
  const catNames = { 1: 'יחסים בינאישיים', 2: 'תפיסת עצמי', 3: 'התמודדות', 4: 'מציאות ועתיד' };
  const rules = request.knowledge_context?.rules || [];
  const safety = request.knowledge_context?.safety || [];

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

// ─── Item validation (must match providerSchema.validateResponseItem) ──────────

function validateItem(raw, context) {
  const itemNum = raw.item_number;
  const cat = Number(context?.category);
  const normalizedText = context?.normalizedText ?? '';
  const isBlank = normalizedText === '';

  if (itemNum === undefined || itemNum === null) throw new Error('חסר item_number');
  if (!ALLOWED_SCORES.includes(raw.proposed_score))
    throw new Error(`proposed_score לא תקין: ${raw.proposed_score} (פריט ${itemNum})`);

  const focusCode = raw.proposed_focus_code || raw.focus_code;
  if (!ALLOWED_FOCUS_CODES.includes(focusCode))
    throw new Error(`focus_code לא תקין: ${focusCode} (פריט ${itemNum})`);
  if (!ALLOWED_CONFIDENCE.includes(raw.confidence))
    throw new Error(`confidence לא תקין: ${raw.confidence} (פריט ${itemNum})`);

  let requiresHumanReview = raw.requires_human_review;
  if (typeof requiresHumanReview !== 'boolean') requiresHumanReview = !!requiresHumanReview;

  if (typeof raw.explanation !== 'string')
    throw new Error(`explanation חסר או לא מחרוזת (פריט ${itemNum})`);

  if (isBlank && raw.proposed_score !== 'R1') throw new Error(`BLANK_GOT_NONR1: פריט ${itemNum}`);
  if (!isBlank && raw.proposed_score === 'R1') throw new Error(`NONBLANK_GOT_R1: פריט ${itemNum}`);

  if (['R1', 'R2', 'R3', 'US'].includes(raw.proposed_score) && focusCode !== 'NotApplicable')
    throw new Error(`REJECTION_WITH_FOCUS: ${raw.proposed_score} focus=${focusCode} פריט ${itemNum}`);

  let resolvedFocus = focusCode;
  if ((cat === 3 || cat === 4) && resolvedFocus !== 'NotApplicable') resolvedFocus = 'NotApplicable';

  if ((cat === 1 || cat === 2) && ['Plus', 'Minus'].includes(raw.proposed_score) && resolvedFocus === 'NotApplicable')
    throw new Error(`CAT${cat}_PLUS_MINUS_NEEDS_FOCUS: פריט ${itemNum}`);

  let resolvedConfidence = raw.confidence;
  if (raw.proposed_score === 'US') {
    requiresHumanReview = true;
    if (resolvedConfidence === 'High') resolvedConfidence = 'Low';
  }

  let pathologyFlag = raw.pathology_flag;
  if (typeof pathologyFlag !== 'boolean') pathologyFlag = !!pathologyFlag;

  return {
    item_number: itemNum,
    proposed_score: raw.proposed_score,
    proposed_focus_code: resolvedFocus,
    confidence: resolvedConfidence,
    requires_human_review: requiresHumanReview,
    explanation: raw.explanation,
    evidence_text: raw.evidence_text ?? raw.evidence_quote ?? null,
    safety_flags: Array.isArray(raw.safety_flags) ? raw.safety_flags : [],
    uncertainty_reason: raw.uncertainty_reason ?? raw.alternative_explanation ?? null,
    pathology_flag: pathologyFlag,
    alternative_score: raw.alternative_score || null,
    alternative_explanation: raw.alternative_explanation || null,
    knowledge_rule_codes: Array.isArray(raw.knowledge_rule_codes) ? raw.knowledge_rule_codes : [],
    knowledge_example_ids: Array.isArray(raw.knowledge_example_ids) ? raw.knowledge_example_ids : [],
  };
}

// ─── Main handler ─────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    // Never expose OPENAI_API_KEY to frontend code. It must remain in Base44
    // Secrets and be read only by this backend function.
    const apiKey = Deno.env.get("OPENAI_API_KEY");
    const model = Deno.env.get("OPENAI_MODEL") || "gpt-4o-mini";
    const timeoutMs = Number(Deno.env.get("OPENAI_TIMEOUT_MS") || 90000);
    const maxRetries = Number(Deno.env.get("OPENAI_MAX_RETRIES") || 2);

    const request = await req.json();

    if (!apiKey) {
      return Response.json({
        provider_name: PROVIDER_NAME,
        provider_run_id: `backend_${Date.now()}`,
        model_name: model,
        prompt_version: request.prompt_version || null,
        schema_version: SCHEMA_VERSION,
        usage: { input_tokens: null, output_tokens: null, total_tokens: null, estimated_cost: null, currency: null },
        items: [],
        raw_response_stored: false,
        errors: ['OPENAI_API_KEY לא מוגדר ב-Base44 Secrets. יש להגדיר את הסוד בלוח הבקרה של Base44.'],
      });
    }

    // Build validation context
    const itemsByNumber = {};
    (request.items || []).forEach(item => {
      itemsByNumber[item.item_number] = {
        category: item.category,
        normalizedText: normalizeText(item.response_text),
      };
    });

    const prompt = buildBatchPrompt(request);

    // Call OpenAI with retries
    let openaiData = null;
    let lastError = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), timeoutMs);
        const res = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: "system", content: "אתה מערכת ציינון מקצועית. החזר JSON בלבד." },
              { role: "user", content: prompt },
            ],
            temperature: 0.2,
            response_format: { type: "json_object" },
          }),
          signal: controller.signal,
        });
        clearTimeout(timeout);

        if (!res.ok) {
          const errBody = await res.text();
          throw new Error(`OpenAI API error ${res.status}: ${errBody.slice(0, 500)}`);
        }

        openaiData = await res.json();
        lastError = null;
        break;
      } catch (err) {
        lastError = err.message || 'שגיאה לא ידועה';
        if (attempt < maxRetries) {
          await new Promise(r => setTimeout(r, Math.min(1500 * (attempt + 1), 4000)));
        }
      }
    }

    if (lastError || !openaiData) {
      return Response.json({
        provider_name: PROVIDER_NAME,
        provider_run_id: `backend_${Date.now()}`,
        model_name: model,
        prompt_version: request.prompt_version || null,
        schema_version: SCHEMA_VERSION,
        usage: { input_tokens: null, output_tokens: null, total_tokens: null, estimated_cost: null, currency: null },
        items: [],
        raw_response_stored: false,
        errors: [lastError || 'שגיאה לא ידועה מ-OpenAI'],
      });
    }

    // Parse content
    const content = openaiData.choices?.[0]?.message?.content;
    let rawItems = [];
    try {
      const parsed = JSON.parse(content);
      rawItems = Array.isArray(parsed.items) ? parsed.items : [];
    } catch {
      return Response.json({
        provider_name: PROVIDER_NAME,
        provider_run_id: `backend_${Date.now()}`,
        model_name: model,
        prompt_version: request.prompt_version || null,
        schema_version: SCHEMA_VERSION,
        usage: { input_tokens: null, output_tokens: null, total_tokens: null, estimated_cost: null, currency: null },
        items: [],
        raw_response_stored: false,
        errors: ['לא ניתן לפרסר JSON מתגובת OpenAI'],
      });
    }

    // Validate each item
    const validItems = [];
    const errors = [];
    for (const raw of rawItems) {
      const ctx = itemsByNumber[raw.item_number] || {};
      try {
        const validated = validateItem(raw, ctx);
        validItems.push(validated);
      } catch (err) {
        errors.push(err.message);
      }
    }

    const usage = openaiData.usage || {};

    return Response.json({
      provider_name: PROVIDER_NAME,
      provider_run_id: `backend_${Date.now()}`,
      model_name: model,
      prompt_version: request.prompt_version || null,
      schema_version: SCHEMA_VERSION,
      usage: {
        input_tokens: usage.prompt_tokens ?? null,
        output_tokens: usage.completion_tokens ?? null,
        total_tokens: usage.total_tokens ?? null,
        estimated_cost: null,
        currency: 'USD',
      },
      items: validItems,
      raw_response_stored: false,
      errors,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});