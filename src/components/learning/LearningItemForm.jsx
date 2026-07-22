/**
 * Learning item scoring form
 * Allows user to score item and provide reasoning
 */
import { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { validateReasoning } from '@/lib/learningWorkflow';

const SCORE_OPTIONS = [
  { value: 'Plus', label: '+', tooltip: 'ציון חיובי' },
  { value: 'Minus', label: '−', tooltip: 'ציון שלילי' },
  { value: 'R1', label: 'R1', tooltip: 'דחייה סוג 1' },
  { value: 'R2', label: 'R2', tooltip: 'דחייה סוג 2' },
  { value: 'R3', label: 'R3', tooltip: 'דחייה סוג 3' },
  { value: 'US', label: 'US', tooltip: 'לא ניתן לציון' },
];

const FOCUS_CODE_OPTIONS = [
  { value: 'P', label: 'P', tooltip: 'מטרות' },
  { value: 'O', label: 'O', tooltip: 'עקביות' },
  { value: 'S', label: 'S', tooltip: 'דימוי עצמי' },
  { value: 'NotApplicable', label: 'לא רלוונטי' },
];

export default function LearningItemForm({
  item,
  categoryNumber,
  sentenceStem,
  subjectResponse,
  onSubmit,
  isSubmitting,
}) {
  const [score, setScore] = useState(null);
  const [focusCode, setFocusCode] = useState(null);
  const [pathologyFlag, setPathologyFlag] = useState(false);
  const [reasoning, setReasoning] = useState('');
  const [errors, setErrors] = useState({});

  const requiresFocusCode = categoryNumber <= 2;

  const handleSubmit = (e) => {
    e.preventDefault();
    const newErrors = {};

    // Validate score
    if (!score) {
      newErrors.score = 'בחר ציון';
    }

    // Validate focus code if required
    if (requiresFocusCode && !focusCode) {
      newErrors.focusCode = 'בחר קוד פוקוס';
    }

    // Validate reasoning
    const reasoningValidation = validateReasoning(reasoning);
    if (!reasoningValidation.valid) {
      newErrors.reasoning = reasoningValidation.message;
    }

    setErrors(newErrors);

    if (Object.keys(newErrors).length === 0) {
      onSubmit({
        score,
        focusCode: requiresFocusCode ? focusCode : 'NotApplicable',
        pathologyFlag,
        reasoning,
      });
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Item Context */}
      <div className="bg-muted/30 rounded-lg p-4 space-y-3 text-right">
        <div>
          <label className="text-xs font-semibold text-muted-foreground block mb-1">
            תחילת המשפט
          </label>
          <p className="text-sm leading-relaxed">{sentenceStem}</p>
        </div>
        <div>
          <label className="text-xs font-semibold text-muted-foreground block mb-1">
            תשובת הנבדק
          </label>
          <p className="text-sm leading-relaxed bg-white rounded p-3 border border-border">
            {subjectResponse}
          </p>
        </div>
      </div>

      {/* Score Selection */}
      <div>
        <label className="text-sm font-semibold text-foreground block mb-3">
          הציון שלך *
        </label>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          {SCORE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setScore(opt.value)}
              title={opt.tooltip}
              className={`p-3 rounded border-2 font-bold transition-all text-lg ${
                score === opt.value
                  ? 'border-primary bg-primary/10'
                  : 'border-border hover:border-primary/50'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {errors.score && (
          <p className="text-red-600 text-xs mt-2">{errors.score}</p>
        )}
      </div>

      {/* Focus Code (if required) */}
      {requiresFocusCode && (
        <div>
          <label className="text-sm font-semibold text-foreground block mb-3">
            מוקד ההתייחסות *
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {FOCUS_CODE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setFocusCode(opt.value)}
                title={opt.tooltip}
                className={`p-3 rounded border-2 font-semibold transition-all ${
                  focusCode === opt.value
                    ? 'border-primary bg-primary/10'
                    : 'border-border hover:border-primary/50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {errors.focusCode && (
            <p className="text-red-600 text-xs mt-2">{errors.focusCode}</p>
          )}
        </div>
      )}

      {/* Pathology Flag */}
      <div className="flex items-start gap-3">
        <Checkbox
          id="pathology"
          checked={pathologyFlag}
          onCheckedChange={setPathologyFlag}
          className="mt-1"
        />
        <label htmlFor="pathology" className="text-sm text-foreground cursor-pointer">
          זיהיתי תוכן המחייב בדיקה מקצועית מיוחדת
        </label>
      </div>

      {/* Reasoning */}
      <div>
        <label htmlFor="reasoning" className="text-sm font-semibold text-foreground block mb-2">
          הנימוק שלך *
        </label>
        <Textarea
          id="reasoning"
          placeholder="כתוב מה בתשובה הוביל אותך לציון שבחרת ואיזה כלל מקצועי הפעלת."
          value={reasoning}
          onChange={(e) => setReasoning(e.target.value)}
          className="min-h-[120px] text-right"
        />
        {errors.reasoning && (
          <p className="text-red-600 text-xs mt-2">{errors.reasoning}</p>
        )}
        <p className="text-xs text-muted-foreground mt-2">
          {reasoning.replace(/\s/g, '').length}/20 תווים (ללא רווחים)
        </p>
      </div>

      {/* Submit Button */}
      <Button
        type="submit"
        disabled={isSubmitting}
        className="w-full gap-2"
      >
        שליחת הציון וחשיפת ההסבר
      </Button>
    </form>
  );
}