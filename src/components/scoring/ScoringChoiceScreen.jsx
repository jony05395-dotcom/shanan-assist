/**
 * Scoring Choice Screen — Phase 2 UX Cleanup
 *
 * Replaces the old small top-left AI/manual buttons with two large
 * centered action cards. Shown when no scorings exist yet.
 */
import { Bot, Edit3, ArrowRight, Loader2 } from 'lucide-react';

export default function ScoringChoiceScreen({
  assessment,
  onChooseAI,
  onChooseManual,
  onBack,
  manualLoading,
}) {
  return (
    <div className="max-w-4xl mx-auto">
      {/* Back */}
      <button
        onClick={onBack}
        className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-6"
      >
        <ArrowRight className="w-4 h-4" />
        חזרה לסקירת התשובות
      </button>

      {/* Title + subtitle */}
      <div className="text-center mb-8">
        <h1 className="text-2xl font-heading font-bold text-foreground mb-2">
          איך תרצה לציין את הפרוטוקול?
        </h1>
        <p className="text-sm text-muted-foreground max-w-xl mx-auto leading-relaxed">
          ניתן להתחיל בציינון ידני או להיעזר ב-AI. בכל שלב ניתן להשלים ידנית פריטים שלא הוכרעו.
        </p>
      </div>

      {/* Two large cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Card 1 — AI-assisted */}
        <div className="card-glass p-6 flex flex-col items-center text-center transition-all hover:border-primary/50 hover:shadow-primary/10">
          <div className="w-14 h-14 rounded-full bg-primary/15 flex items-center justify-center mb-4">
            <Bot className="w-7 h-7 text-primary" />
          </div>
          <h2 className="text-lg font-heading font-bold text-foreground mb-2">
            ציינון בעזרת AI
          </h2>
          <p className="text-sm text-muted-foreground leading-relaxed mb-6 flex-1">
            המערכת תזהה תחילה פריטים שניתן לפתור ללא AI, ותפעיל AI רק עבור הפריטים שנותרו. לאחר מכן תוכל לאשר, לערוך או להשלים ידנית את ההצעות.
          </p>
          <button
            onClick={onChooseAI}
            className="btn-primary-glow w-full py-2.5 text-sm"
          >
            התחל ציינון בעזרת AI
          </button>
        </div>

        {/* Card 2 — Manual */}
        <div className="card-glass p-6 flex flex-col items-center text-center transition-all hover:border-primary/50 hover:shadow-primary/10">
          <div className="w-14 h-14 rounded-full bg-accent flex items-center justify-center mb-4">
            <Edit3 className="w-7 h-7 text-accent-foreground" />
          </div>
          <h2 className="text-lg font-heading font-bold text-foreground mb-2">
            ציינון ידני
          </h2>
          <p className="text-sm text-muted-foreground leading-relaxed mb-6 flex-1">
            המעריך מזין את ההחלטות בעצמו. ניתן להפעיל בהמשך AI רק עבור פריטים שלא הושלמו, בלי לדרוס הכרעות ידניות קיימות.
          </p>
          <button
            onClick={onChooseManual}
            disabled={manualLoading}
            className="w-full py-2.5 text-sm rounded-lg font-semibold border border-border bg-secondary text-secondary-foreground hover:bg-secondary/80 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
          >
            {manualLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            התחל ציינון ידני
          </button>
        </div>
      </div>

      {/* Subject code context */}
      {assessment?.subject_code && (
        <p className="text-center text-xs text-muted-foreground mt-6 font-mono">
          נבדק: {assessment.subject_code}
        </p>
      )}
    </div>
  );
}