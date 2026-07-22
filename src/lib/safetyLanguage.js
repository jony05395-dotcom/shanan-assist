/**
 * Safety language filter for thematic analysis and report drafts.
 *
 * Blocks diagnostic, selection, and personality-disorder language.
 * Rewrites unsafe phrasing into cautious professional alternatives.
 */

const BLOCKED_PATTERNS = [
  /המועמד[^.]*לא\s*מתאים/i,
  /הנבדק[^.]*לא\s*מתאים/i,
  /אינו\s*מתאים\s*ל/i,
  /הנבדק[^.]*הפרעת\s*אישיות/i,
  /הנבדק[^.]*מסוכן/i,
  /הנבדק[^.]*פסיכוטי/i,
  /הנבדק[^.]*סכיזופרנ/i,
  /הנבדק[^.]*נרקיסיסט/i,
  /הנבדק[^.]*אובדנ/i,
  /יש\s*לדחות\s*את\s*המועמד/i,
  /המועמד\s*צריך\s*להידחות/i,
  /המבחן\s*מוכיח/i,
  /המבחן\s*מוכיחה/i,
  /התוצאות\s*מוכיחות/i,
  /אבחנה\s*היא/i,
  /ניתן\s*לאבחן/i,
  /מתאים\s*לתפקיד/i,
  /לא\s*מתאים\s*לתפקיד/i,
  /התאמה\s*תעסוקתית/i,
  /הנבדק\s*צריך\s*להיבחן\s*מחדש/i,
];

const FLAGGED_PATTERNS = [
  /הפרעת\s*אישיות/i,
  /הפרעה\s*אישיותית/i,
  /personality\s*disorder/i,
  /פסיכוזה/i,
  /psychosis/i,
  /מאניה/i,
  /דיכאון\s*קליני/i,
  /clinical\s*depression/i,
  /סכיזופרניה/i,
  /schizophrenia/i,
  /נרקיסיסט/i,
  /narcissist/i,
  /פסיכופת/i,
  /psychopath/i,
  /אובדנות/i,
  /suicid/i,
  /פגיעה\s*עצמית/i,
  /self.?harm/i,
  /אלימות\s*כלפי\s*אחרים/i,
  /מסוכן\s*לסביבה/i,
];

export function findBlockedLanguage(text) {
  if (!text) return [];
  return BLOCKED_PATTERNS.filter(p => p.test(text)).map(p => p.source);
}

export function findFlaggedLanguage(text) {
  if (!text) return [];
  return FLAGGED_PATTERNS.filter(p => p.test(text)).map(p => p.source);
}

export function checkSafety(text) {
  const blocked = findBlockedLanguage(text);
  const flagged = findFlaggedLanguage(text);
  return { safe: blocked.length === 0, blocked, flagged };
}

export function sanitizeText(text) {
  if (!text) return text;
  let cleaned = text;
  const replacements = [
    { pattern: /המועמד[^.]*לא\s*מתאים/i, replacement: 'התגובות עשויות להצביע על תחומים הדורשים בדיקה נוספת' },
    { pattern: /הנבדק[^.]*לא\s*מתאים/i, replacement: 'התגובות עשויות להצביע על תחומים הדורשים בדיקה נוספת' },
    { pattern: /אינו\s*מתאים\s*ל/i, replacement: 'עשוי להזדקק לבדיקה נוספת בתחום' },
    { pattern: /הנבדק[^.]*הפרעת\s*אישיות/i, replacement: 'התגובות עשויות להצביע על דפוסים הדורשים בדיקה מקצועית' },
    { pattern: /הנבדק[^.]*מסוכן/i, replacement: 'חלק מהתגובות עשויות להצביע על מצוקה הדורשת תשומת לב מקצועית' },
    { pattern: /הנבדק[^.]*פסיכוטי/i, replacement: 'חלק מהתגובות עשויות להצביע על מצוקה הדורשת הערכה קלינית נוספת' },
    { pattern: /יש\s*לדחות\s*את\s*המועמד/i, replacement: 'ההחלטה על המשך ההליך מצריכה שיקול דעת מקצועי' },
    { pattern: /המבחן\s*מוכיח/i, replacement: 'הממצאים עשויים להצביע על' },
    { pattern: /המבחן\s*מוכיחה/i, replacement: 'הממצאים עשויים להצביע על' },
    { pattern: /התוצאות\s*מוכיחות/i, replacement: 'הממצאים עשויים להצביע על' },
    { pattern: /אבחנה\s*היא/i, replacement: 'הדפוסים עשויים להצביע על' },
    { pattern: /ניתן\s*לאבחן/i, replacement: 'יש לבחון לצד כלים נוספים' },
    { pattern: /מתאים\s*לתפקיד/i, replacement: 'עשוי להיות רלוונטי לתפקוד' },
    { pattern: /לא\s*מתאים\s*לתפקיד/i, replacement: 'עשוי להזדקק לתמיכה בתחום' },
  ];
  replacements.forEach(({ pattern, replacement }) => {
    cleaned = cleaned.replace(pattern, replacement);
  });
  return cleaned;
}

export function SAFETY_INSTRUCTIONS() {
  return `
כללי בטיחות מחמירים — חובה לציית:
1. אל תסיק אבחנה. אל תשתמש במונחים כמו "הפרעת אישיות", "פסיכוזה", "דיכאון קליני", "סכיזופרניה" וכו'.
2. אל תסיק התאמה תעסוקתית או כשירות לתפקיד. אל תכתוב "מתאים/לא מתאים לתפקיד".
3. אל תסיק מסוכנות או מסוכנות לסביבה.
4. אל תכתוב "המבחן מוכיח" או "התוצאות מוכיחות". השתמש ב"התגובות עשויות להצביע על".
5. השתמש בשפה זהירה: "עשוי להצביע", "ייתכן ש", "יש לבחון לצד", "הראיות מוגבלות כי...".
6. כל ממצא דורש סקירה מקצועית ואינו מהווה אבחנה או החלטת מיון.
7. אל תשתמש בתצפיות שלא נמסרו במפורש. אם אין נתוני תצפית — אל תזכיר היסוס, התנגדות, שפת גוף, או תגובות רגשיות.
8. תגובה שלילית לפריט בעל ניסוח שלילי אינה בהכרח קלינית שלילית. קח בחשבון את טון הפריט.
9. אל תפרש יתר תגובה יחידה אלא אם היא קיצונית או מסומנת קלינית.
10. אם תמה מבוססת על פריט אחד בלבד — סמן ביטחון נמוך והסבר את המגבלה.
`.trim();
}