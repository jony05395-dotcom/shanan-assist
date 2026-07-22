/**
 * Learning attempt review page
 * View a specific attempt with approved answer
 */
import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, AlertCircle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import ApprovedAnswerPanel from '@/components/learning/ApprovedAnswerPanel';
import { CATEGORY_LABELS } from '@/lib/categoryLabels';

export default function LearningAttemptReview() {
  const { attemptId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [attempt, setAttempt] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    loadAttempt();
  }, [attemptId]);

  const loadAttempt = async () => {
    try {
      setIsLoading(true);

      const attempts = await base44.entities.LearningAttempt.filter({
        id: attemptId,
        user_id: user.id,
      });

      if (!attempts[0]) {
        setError('ניסיון לא נמצא');
        return;
      }

      setAttempt(attempts[0]);
    } catch (err) {
      console.error('Error loading attempt:', err);
      setError(err.message || 'שגיאה בטעינת הנתונים');
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error || !attempt) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="bg-red-50 border border-red-200 rounded-lg p-6 flex gap-3">
          <AlertCircle className="w-6 h-6 text-red-600 flex-shrink-0" />
          <div>
            <h3 className="font-bold text-red-900 mb-2">שגיאה</h3>
            <p className="text-red-800">{error}</p>
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => navigate(-1)}
            >
              חזרה
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-background to-muted/10">
      <div className="max-w-4xl mx-auto px-4 py-12">
        {/* Header */}
        <div className="flex items-center gap-3 mb-8">
          <button
            onClick={() => navigate(-1)}
            className="hover:bg-muted p-2 rounded-full transition-colors"
          >
            <ArrowLeft className="w-5 h-5 text-foreground rotate-180" />
          </button>
          <div>
            <h1 className="text-3xl font-heading font-bold text-foreground">
              סקירת ניסיון
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              פריט #{attempt.item_number} • {CATEGORY_LABELS[String(attempt.category_number)]}
            </p>
          </div>
        </div>

        {/* Item Context */}
        <div className="bg-muted/30 rounded-lg p-4 mb-6 space-y-3">
          <div>
            <label className="text-xs font-semibold text-muted-foreground block mb-1">
              תחילת המשפט
            </label>
            <p className="text-sm leading-relaxed">
              {attempt.sentence_stem_snapshot}
            </p>
          </div>
          <div>
            <label className="text-xs font-semibold text-muted-foreground block mb-1">
              תשובת הנבדק
            </label>
            <p className="text-sm leading-relaxed bg-white rounded p-3 border border-border">
              {attempt.subject_response_snapshot}
            </p>
          </div>
        </div>

        {/* Comparison Panel */}
        <div className="bg-card border border-border rounded-lg p-8 mb-8">
          <ApprovedAnswerPanel
            comparisonStatus={attempt.comparison_status}
            referenceResponse={attempt.subject_response_snapshot}
            userScore={attempt.user_score}
            userFocusCode={attempt.user_focus_code}
            userPathologyFlag={attempt.user_pathology_flag}
            userReasoning={attempt.user_reasoning}
            approvedScore={attempt.approved_score_snapshot}
            approvedFocusCode={attempt.approved_focus_code_snapshot}
            approvedPathologyFlag={attempt.approved_pathology_flag_snapshot}
            approvedExplanation={attempt.approved_explanation_snapshot}
            ruleText={attempt.rule_text_snapshot}
            evidenceText={attempt.evidence_text_snapshot}
            ambiguityNote={attempt.ambiguity_note_snapshot}
            categoryNumber={attempt.category_number}
          />
        </div>

        {/* Back Button */}
        <div className="flex gap-3">
          <Button
            variant="outline"
            onClick={() => navigate(-1)}
            className="flex-1"
          >
            חזרה
          </Button>
        </div>
      </div>
    </div>
  );
}