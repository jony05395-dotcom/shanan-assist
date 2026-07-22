/**
 * Protocol Scoring Row — single item scoring card for the full-protocol learning flow.
 * Maintains its own local form state; calls onSave when the save button is clicked.
 * No AI calls. No professional entities.
 */
import { memo, useState } from 'react';
import { Save, Check, Loader2, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { SCORE_OPTIONS, FOCUS_CODE_OPTIONS } from '@/lib/learningProtocolScoring';

function ProtocolScoringRow({ item, response, existingDecision, isLocked, onSave }) {
  const cat = Number(item.category_number);
  const showFocus = cat === 1 || cat === 2;

  const rawLearnerScore = existingDecision?.learner_score || '';
  const mappedLearnerScore = rawLearnerScore === 'Plus' ? '+' : rawLearnerScore === 'Minus' ? '-' : rawLearnerScore;
  const [score, setScore] = useState(mappedLearnerScore);
  const [focusCode, setFocusCode] = useState(
    existingDecision?.learner_focus_code || (showFocus ? '' : 'NotApplicable')
  );
  const [pathologyFlag, setPathologyFlag] = useState(
    existingDecision?.learner_special_review_flag || false
  );
  const [reasoning, setReasoning] = useState(existingDecision?.learner_reasoning || '');
  const [saveStatus, setSaveStatus] = useState('idle');

  const responseText = response?.response_text || '';
  const isBlank = !responseText.trim();
  const hasResponse = !!response;

  const handleSave = async () => {
    if (!score || !hasResponse || isLocked) return;
    setSaveStatus('saving');
    try {
      await onSave({
        item_number: item.item_number,
        category_number: cat,
        learner_score: score,
        learner_focus_code: showFocus ? (focusCode || 'NotApplicable') : 'NotApplicable',
        learner_special_review_flag: pathologyFlag,
        learner_reasoning: reasoning || '',
      });
      setSaveStatus('saved');
      setTimeout(() => setSaveStatus('idle'), 2000);
    } catch {
      setSaveStatus('error');
      setTimeout(() => setSaveStatus('idle'), 3000);
    }
  };

  const selectClass =
    'h-9 px-2.5 rounded-md border border-input bg-transparent text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50';

  return (
    <div className="bg-card border border-border rounded-lg p-3.5">
      {/* Header line */}
      <div className="flex items-center gap-2 mb-2 flex-wrap">
        <span className="font-mono text-sm font-bold text-primary">#{item.item_number}</span>
        <span className="text-[10px] px-1.5 py-0.5 rounded border border-border text-muted-foreground font-medium">
          קט׳ {cat}
        </span>
        {existingDecision?.status === 'Locked' && (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 border border-blue-300 font-medium">
            נעול
          </span>
        )}
        {existingDecision?.status === 'Draft' && (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 font-medium">
            טיוטה
          </span>
        )}
      </div>

      {/* Stem + response */}
      <p className="text-xs text-muted-foreground mb-1">{item.sentence_stem || '—'}</p>
      {hasResponse ? (
        isBlank ? (
          <p className="text-sm text-amber-600 italic mb-3">ריק</p>
        ) : (
          <p className="text-sm text-foreground leading-snug mb-3 bg-muted/30 rounded p-2 border border-border">
            {responseText}
          </p>
        )
      ) : (
        <p className="text-sm text-red-600 italic mb-3">אין תשובה עבור פריט זה</p>
      )}

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <select
          value={score}
          onChange={(e) => setScore(e.target.value)}
          disabled={isLocked || !hasResponse}
          className={selectClass}
        >
          <option value="">בחר ציון...</option>
          {SCORE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {showFocus && (
          <select
            value={focusCode}
            onChange={(e) => setFocusCode(e.target.value)}
            disabled={isLocked || !hasResponse}
            className={selectClass}
          >
            <option value="">פוקוס...</option>
            {FOCUS_CODE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        )}

        <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
          <Checkbox
            checked={pathologyFlag}
            onCheckedChange={(v) => setPathologyFlag(v === true)}
            disabled={isLocked || !hasResponse}
          />
          דגל פתולוגיה
        </label>
      </div>

      {/* Reasoning */}
      <Textarea
        value={reasoning}
        onChange={(e) => setReasoning(e.target.value)}
        placeholder="נימוק להכרעה (מומלץ)..."
        disabled={isLocked || !hasResponse}
        className="min-h-[60px] text-sm mb-2"
      />

      {/* Save button + status */}
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={handleSave}
          disabled={isLocked || !hasResponse || !score || saveStatus === 'saving'}
          className="gap-1.5"
        >
          {saveStatus === 'saving' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : saveStatus === 'saved' ? (
            <Check className="w-3.5 h-3.5 text-green-600" />
          ) : saveStatus === 'error' ? (
            <AlertCircle className="w-3.5 h-3.5 text-red-600" />
          ) : (
            <Save className="w-3.5 h-3.5" />
          )}
          {saveStatus === 'saving' ? 'שומר...' : saveStatus === 'saved' ? 'נשמר' : saveStatus === 'error' ? 'שגיאה' : 'שמור'}
        </Button>
      </div>
    </div>
  );
}

export default memo(ProtocolScoringRow);