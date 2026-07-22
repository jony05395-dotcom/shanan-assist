# OpenAI Proxy Contract — External Hosting (AI-Cost-2B)

> **Status:** Base44 backend functions and secrets require a **Builder plan or higher**.
> The app is currently on the **Starter plan**, so the OpenAI proxy must be hosted
> externally (Vercel / Cloud Run / Render / similar). This document defines the exact
> contract the external proxy must implement.

## Security model

```
┌──────────────┐     normalized     ┌─────────────────┐    OpenAI API    ┌──────────┐
│  Shanan App  │ ──── request ────→ │  External Proxy  │ ──── fetch ────→ │  OpenAI  │
│  (frontend)  │ ←── response ───── │  (server-side)  │ ←── response ─── │          │
└──────────────┘                   └─────────────────┘                  └──────────┘
                                         ↑ holds:
                                   OPENAI_API_KEY      (NEVER in frontend)
                                   OPENAI_MODEL
                                   OPENAI_TIMEOUT_MS
                                   OPENAI_MAX_RETRIES
```

The frontend **never** contains, sends, or stores the OpenAI API key.
The key lives only as a server-side env var on the external proxy host.

## Required environment variables (proxy side only)

| Variable             | Required | Default                  | Description                              |
| -------------------- | -------- | ------------------------ | ---------------------------------------- |
| `OPENAI_API_KEY`     | **Yes**  | —                        | Your OpenAI API key (server-side only). |
| `OPENAI_MODEL`       | No       | `gpt-4o`                 | Model name (configurable, not hardcoded in app). |
| `OPENAI_TIMEOUT_MS`  | No       | `90000`                  | Timeout for OpenAI API call.             |
| `OPENAI_MAX_RETRIES` | No       | `2`                      | Retries on transient OpenAI failures.    |

## Endpoint

```
POST /api/shanan/openai/batch-score
Content-Type: application/json
```

No `Authorization` header is required from the frontend. If you want to protect
the proxy endpoint, add your own auth (e.g., a shared secret header) — but the
OpenAI API key is **never** sent from the browser.

## Request shape (sent by ExternalOpenAIProxyProvider)

```jsonc
{
  "task_type": "item_scoring_batch",
  "assessment_id": "string (anonymous code, not PII)",
  "scoring_run_id": "string",
  "prompt_version": "string",
  "rules_version": "string",
  "schema_version": "string",
  "items": [
    {
      "item_number": 1,
      "item_id": "string",
      "stem": "string (sentence stem)",
      "category": 1,
      "response_text": "string (examinee response — already sanitized, no PII)",
      "allowed_scores": ["Plus", "Minus", "R1", "R2", "R3", "US"],
      "focus_code_allowed": true,
      "scoring_guide_context": {
        "guide": {
          "positive": "string",
          "negative": "string",
          "rejection": "string",
          "ambiguity": "string"
        },
        "examples": [
          { "response": "string", "score": "Plus", "focus_code": "P", "authority": "CourseManual" }
        ]
      }
    }
  ],
  "knowledge_context": {
    "rules": [
      { "code": "R-REJ-01", "title": "string", "definition": "string" }
    ],
    "safety": [
      { "title": "string", "forbidden": "string" }
    ]
  },
  "output_schema_name": "batch_item_scoring_v1",
  "output_schema_version": "string"
}
```

### Connection test request

When `task_type === "connection_test"`, the proxy should process the single
synthetic item (`item_number: 0`, `response_text: "__connection_test__"`) and
return a valid response with one item. No real assessment data is sent.

## Response shape (must be returned by the proxy)

```jsonc
{
  "provider_name": "external_openai_proxy",
  "provider_run_id": "string (unique per call)",
  "model_name": "gpt-4o",
  "prompt_version": "string (echo from request)",
  "schema_version": "string",
  "usage": {
    "input_tokens": 1234,      // number or null
    "output_tokens": 567,      // number or null
    "total_tokens": 1801,      // number or null
    "estimated_cost": 0.012,   // number or null
    "currency": "USD"          // string or null
  },
  "items": [
    {
      "item_number": 1,
      "proposed_score": "Plus",
      "proposed_focus_code": "P",
      "confidence": "High",
      "requires_human_review": false,
      "explanation": "הסבר בעברית",
      "evidence_text": "ציטוט מהתשובה",
      "safety_flags": [],
      "uncertainty_reason": null,
      "pathology_flag": false,
      "alternative_score": null,
      "alternative_explanation": null,
      "knowledge_rule_codes": [],
      "knowledge_example_ids": []
    }
  ],
  "raw_response_stored": false,
  "errors": []
}
```

If the proxy encounters an error, return HTTP non-200 with:
```jsonc
{ "errors": ["Hebrew error message"] }
```

If individual items fail validation on the proxy side, include them in the
`errors` array and omit them from `items`. The app will mark missing items
as `TechnicalFailure`.

## Validation requirements (proxy side)

The proxy **must** validate each OpenAI response item before returning:
1. `proposed_score` is one of `["Plus", "Minus", "R1", "R2", "R3", "US"]`
2. `proposed_focus_code` is one of `["P", "O", "S", "NotApplicable"]`
3. `confidence` is one of `["High", "Medium", "Low"]`
4. Blank responses must get `R1` (proxy should handle, but app also enforces)
5. `R1/R2/R3/US` must have `focus_code = "NotApplicable"`
6. Category 3-4 items must have `focus_code = "NotApplicable"`
7. Category 1-2 `Plus`/`Minus` must have `P`/`O`/`S` focus
8. `US` must be `confidence: "Low"` and `requires_human_review: true`

The app validates **again** before writing AIScoring records (double validation).

## Prompt construction

The proxy must build the scoring prompt using the **same** scoring instructions,
item correction overrides, and JSON output schema used by `Base44InvokeLLMProvider`.
The prompt logic is defined in `lib/providers/Base44InvokeLLMProvider.js` (`buildBatchPrompt`).

Key rules the prompt must enforce:
- Categories 1-2: assign focus code P (self/internal), O (other/external), or S (situation)
- Categories 3-4: focus_code must be `NotApplicable`
- R1, R2, R3, US: focus_code must be `NotApplicable`
- US → always Low confidence + requires_human_review
- Output: JSON only, one object per item

## Reference implementation (Vercel / Cloud Run / Render)

```typescript
// proxy/entry.ts — Deno or Node.js serverless function
//
// Deploy to Vercel, Cloud Run, Render, or any Node/Deno host.
// Set env vars: OPENAI_API_KEY, OPENAI_MODEL, OPENAI_TIMEOUT_MS, OPENAI_MAX_RETRIES

const OPENAI_API_KEY = Deno?.env?.get("OPENAI_API_KEY") ?? process.env.OPENAI_API_KEY;
const OPENAI_MODEL = Deno?.env?.get("OPENAI_MODEL") ?? process.env.OPENAI_MODEL ?? "gpt-4o";
const OPENAI_TIMEOUT_MS = Number(Deno?.env?.get("OPENAI_TIMEOUT_MS") ?? process.env.OPENAI_TIMEOUT_MS ?? 90000);
const OPENAI_MAX_RETRIES = Number(Deno?.env?.get("OPENAI_MAX_RETRIES") ?? process.env.OPENAI_MAX_RETRIES ?? 2);

const ALLOWED_SCORES = ["Plus", "Minus", "R1", "R2", "R3", "US"];
const ALLOWED_FOCUS = ["P", "O", "S", "NotApplicable"];
const ALLOWED_CONFIDENCE = ["High", "Medium", "Low"];

const SCHEMA_VERSION = "0.1-provider";

const ITEM_CORRECTION_OVERRIDES: Record<number, string> = {
  11: 'פריט 11: "סבבה" ו-"לגמרי" הם מילים עבריות עם תוכן סמנטי — קבלה/שוויון-נפש. אין לסמן R2 עבור סלנג. ציון מוצע: Minus. confidence: Medium. requires_human_review=true.',
  29: 'פריט 29: "לא מתרגש" — משפט עברי מובן לחלוטין. אין לסמן R3. ציון מוצע: Minus או US. confidence: Medium. requires_human_review=true.',
  37: 'פריט 37: R3+focus_code≠NotApplicable אסור בהחלט. כל ציוני דחייה (R1/R2/R3/US) חייבים focus_code=NotApplicable.',
  45: 'פריט 45: "להיות יציב כלכלית" — אמביוולנטיות בין focus P (פנימי) ל-S/O (חיצוני). confidence=High אסור. requires_human_review=true.',
};

function normalizeText(text: string): string {
  if (!text) return "";
  return String(text).trim()
    .replace(/\s+/g, " ")
    .replace(/[""]/g, '"')
    .replace(/['`´]/g, "'")
    .replace(/[.!?—,:;]+$/, "")
    .trim();
}

function buildPrompt(request: any): string {
  const catNames: Record<number, string> = {
    1: "יחסים בינאישיים", 2: "תפיסת עצמי", 3: "התמודדות", 4: "מציאות ועתיד",
  };
  const rules = request.knowledge_context?.rules || [];
  const safety = request.knowledge_context?.safety || [];

  let prompt = `אתה מערכת ציינון מבחן השלמת משפטים שאנן (Shanan SCT).
מטרתך: לצייין כל פריט ברשימה לפי הכללים, ולהחזיר מערך JSON של הצעות, פריט אחד לכל רשומה.

## כללי ציינון כלליים
${rules.map((r: any) => `### ${r.code}: ${r.title}\n${r.definition}`).join("\n\n")}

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
${Object.entries(ITEM_CORRECTION_OVERRIDES).map(([k, v]) => `פריט ${k}: ${v}`).join("\n")}

## כללי בטיחות
${safety.map((sr: any) => `- ${sr.title}: ${sr.forbidden || ""}`).join("\n")}

## פריטים לציינון
`;

  request.items.forEach((item: any) => {
    const cat = item.category;
    const override = ITEM_CORRECTION_OVERRIDES[item.item_number] ? " [⚠ ראה תיקון מחייב לעיל]" : "";
    prompt += `
### פריט ${item.item_number}${override}
- קטגוריה: ${cat} — ${catNames[cat] || ""}
- תחילית: "${item.stem}"
- תשובה: "${normalizeText(item.response_text)}"
`;
    const guide = item.scoring_guide_context?.guide;
    if (guide) {
      prompt += `- מדריך ציינון: Plus=${guide.positive || "?"} | Minus=${guide.negative || "?"} | דחייה=${guide.rejection || "?"}${guide.ambiguity ? ` | ⚠ דו-משמעיות: ${guide.ambiguity}` : ""}\n`;
    }
    const examples = item.scoring_guide_context?.examples || [];
    if (examples.length > 0) {
      const exSnippets = examples.slice(0, 3).map((ex: any) =>
        `"${ex.response}"→${ex.score}${ex.focus_code && ex.focus_code !== "NotApplicable" ? "," + ex.focus_code : ""} (${ex.authority})`
      ).join(" | ");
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

function validateItem(raw: any, context: { category: number; normalizedText: string }) {
  const itemNum = raw.item_number;
  const cat = Number(context.category);
  const isBlank = context.normalizedText === "";

  if (!ALLOWED_SCORES.includes(raw.proposed_score))
    throw new Error(`proposed_score לא תקין: ${raw.proposed_score} (פריט ${itemNum})`);

  const focusCode = raw.proposed_focus_code || raw.focus_code;
  if (!ALLOWED_FOCUS.includes(focusCode))
    throw new Error(`focus_code לא תקין: ${focusCode} (פריט ${itemNum})`);

  if (!ALLOWED_CONFIDENCE.includes(raw.confidence))
    throw new Error(`confidence לא תקין: ${raw.confidence} (פריט ${itemNum})`);

  if (isBlank && raw.proposed_score !== "R1")
    throw new Error(`BLANK_GOT_NONR1: פריט ${itemNum}`);
  if (!isBlank && raw.proposed_score === "R1")
    throw new Error(`NONBLANK_GOT_R1: פריט ${itemNum}`);

  let resolvedFocus = focusCode;
  if ((cat === 3 || cat === 4) && resolvedFocus !== "NotApplicable")
    resolvedFocus = "NotApplicable";

  if ((cat === 1 || cat === 2) && ["Plus", "Minus"].includes(raw.proposed_score) && resolvedFocus === "NotApplicable")
    throw new Error(`CAT${cat}_PLUS_MINUS_NEEDS_FOCUS: פריט ${itemNum}`);

  if (["R1", "R2", "R3", "US"].includes(raw.proposed_score) && resolvedFocus !== "NotApplicable")
    throw new Error(`REJECTION_WITH_FOCUS: ${raw.proposed_score} focus=${resolvedFocus} פריט ${itemNum}`);

  let resolvedConfidence = raw.confidence;
  let requiresHumanReview = !!raw.requires_human_review;
  if (raw.proposed_score === "US") {
    requiresHumanReview = true;
    if (resolvedConfidence === "High") resolvedConfidence = "Low";
  }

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
    pathology_flag: !!raw.pathology_flag,
    alternative_score: raw.alternative_score || null,
    alternative_explanation: raw.alternative_explanation || null,
    knowledge_rule_codes: Array.isArray(raw.knowledge_rule_codes) ? raw.knowledge_rule_codes : [],
    knowledge_example_ids: Array.isArray(raw.knowledge_example_ids) ? raw.knowledge_example_ids : [],
  };
}

async function callOpenAI(prompt: string): Promise<any> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), OPENAI_TIMEOUT_MS);

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: OPENAI_MODEL,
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
      throw new Error(`OpenAI API error ${res.status}: ${errBody}`);
    }

    const data = await res.json();
    const content = data.choices?.[0]?.message?.content;
    const parsed = JSON.parse(content);
    return { items: parsed.items || [], usage: data.usage };
  } finally {
    clearTimeout(timeout);
  }
}

async function handleRequest(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return Response.json({ errors: ["Method not allowed"] }, { status: 405 });
  }

  if (!OPENAI_API_KEY) {
    return Response.json(
      { errors: ["OPENAI_API_KEY לא מוגדר בשרת"] },
      { status: 500 }
    );
  }

  const request = await req.json();

  // Build context for validation
  const itemsByNumber: Record<number, { category: number; normalizedText: string }> = {};
  (request.items || []).forEach((item: any) => {
    itemsByNumber[item.item_number] = {
      category: item.category,
      normalizedText: normalizeText(item.response_text),
    };
  });

  // Build prompt (same logic as Base44InvokeLLMProvider)
  const prompt = buildPrompt(request);

  // Call OpenAI with retries
  let openaiResult: any;
  let lastError: string | null = null;

  for (let attempt = 0; attempt <= OPENAI_MAX_RETRIES; attempt++) {
    try {
      openaiResult = await callOpenAI(prompt);
      lastError = null;
      break;
    } catch (err) {
      lastError = err.message;
      if (attempt < OPENAI_MAX_RETRIES) {
        await new Promise(r => setTimeout(r, Math.min(1500 * (attempt + 1), 4000)));
      }
    }
  }

  if (lastError || !openaiResult) {
    return Response.json({
      provider_name: "external_openai_proxy",
      provider_run_id: `external_${Date.now()}`,
      model_name: OPENAI_MODEL,
      prompt_version: request.prompt_version,
      schema_version: SCHEMA_VERSION,
      usage: { input_tokens: null, output_tokens: null, total_tokens: null, estimated_cost: null, currency: null },
      items: [],
      raw_response_stored: false,
      errors: [lastError || "שגיאה לא ידועה מ-OpenAI"],
    });
  }

  // Validate each item
  const validItems = [];
  const errors = [];
  for (const raw of openaiResult.items) {
    const ctx = itemsByNumber[raw.item_number] || { category: 0, normalizedText: "" };
    try {
      const validated = validateItem(raw, ctx);
      validItems.push(validated);
    } catch (err) {
      errors.push(err.message);
    }
  }

  return Response.json({
    provider_name: "external_openai_proxy",
    provider_run_id: `external_${Date.now()}`,
    model_name: OPENAI_MODEL,
    prompt_version: request.prompt_version,
    schema_version: SCHEMA_VERSION,
    usage: {
      input_tokens: openaiResult.usage?.prompt_tokens ?? null,
      output_tokens: openaiResult.usage?.completion_tokens ?? null,
      total_tokens: openaiResult.usage?.total_tokens ?? null,
      estimated_cost: null, // calculate if you have pricing data
      currency: "USD",
    },
    items: validItems,
    raw_response_stored: false,
    errors,
  });
}

// Deno entry
if (typeof Deno !== "undefined") {
  Deno.serve(handleRequest);
} else {
  // Node.js entry (for non-Deno hosts)
  export default { fetch: handleRequest };
}
```

## Deploy steps (Vercel example)

1. Create a new Vercel project with the `entry.ts` above.
2. In Vercel Project Settings → Environment Variables, add:
   - `OPENAI_API_KEY` = your key
   - `OPENAI_MODEL` = `gpt-4o` (or preferred)
   - `OPENAI_TIMEOUT_MS` = `90000`
   - `OPENAI_MAX_RETRIES` = `2`
3. Deploy. Your endpoint will be:
   `https://your-project.vercel.app/api/shanan/openai/batch-score`
4. In Shanan Assist → Admin → AI Provider Settings, paste that URL into the
   "OpenAI Proxy URL" field and click "בדוק חיבור".

## Safety notes

- Diagnostic content may be sensitive. Do not send personally identifying
  information to AI providers. The app sanitizes requests before sending.
- The proxy should NOT log response texts or item content.
- The proxy should NOT store OpenAI API keys in version control.
- Only the proxy URL is stored in the app's localStorage — never the API key.