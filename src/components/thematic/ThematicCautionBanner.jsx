/**
 * Single professional caution banner — displayed ONCE at workspace level only.
 * Never repeated inside individual proposals or evidence cards.
 */
import { AlertTriangle } from 'lucide-react';

export default function ThematicCautionBanner() {
  return (
    <div className="flex gap-3 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 mb-5">
      <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
      <div>
        <p className="text-sm font-semibold text-amber-900 mb-0.5">הערה מקצועית</p>
        <p className="text-sm text-amber-800 leading-relaxed">
          הניתוח התמטי מציג השערות המבוססות על דפוסים בתשובות למבחן. אין לראות בתמה בודדת אבחנה או קביעה אישיותית עצמאית. האחריות לפרשנות, לאינטגרציה ולאישור המסקנות נשארת בידי המעריך.
        </p>
      </div>
    </div>
  );
}