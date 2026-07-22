/**
 * AI Scoring Confirm Dialog — Phase 2 UX Cleanup
 *
 * A single concise confirmation before starting AI-assisted scoring.
 * Replaces the old multi-step preflight modal sequence.
 */
import { Bot } from 'lucide-react';

export default function AIScoringConfirmDialog({ open, onConfirm, onCancel }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
      <div className="bg-card border border-border rounded-xl shadow-2xl max-w-md w-full p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-full bg-primary/15 flex items-center justify-center">
            <Bot className="w-5 h-5 text-primary" />
          </div>
          <h2 className="text-lg font-heading font-bold text-foreground">
            התחלת ציינון בעזרת AI
          </h2>
        </div>

        <p className="text-sm text-muted-foreground leading-relaxed mb-6">
          המערכת תפעיל AI רק עבור הפריטים שלא ניתן לפתור ללא AI. הכרעות ידניות קיימות לא יידרסו.
        </p>

        <div className="flex gap-2 justify-end">
          <button
            onClick={onCancel}
            className="px-4 py-2 text-sm rounded-lg border border-border bg-transparent text-foreground hover:bg-accent transition-colors"
          >
            ביטול
          </button>
          <button
            onClick={onConfirm}
            className="btn-primary-glow px-5 py-2 text-sm"
          >
            המשך
          </button>
        </div>
      </div>
    </div>
  );
}