/**
 * Learning item practice page
 * User scores an item and views approved answer
 */
import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, AlertCircle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import LearningItemForm from '@/components/learning/LearningItemForm';
import ApprovedAnswerPanel from '@/components/learning/ApprovedAnswerPanel';
import {
  getComparisonStatus,
  calculateMatches,
  isExampleAmbiguous,
} from '@/lib/learningComparisonLogic';
import { getItemInfo } from '@/lib/learningWorkflow';
import { CATEGORY_LABELS } from '@/lib/categoryLabels';

export default function LearningItemPractice() {
  const { sessionId, index } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const currentIndex = parseInt(index);

  const [session, setSession] = useState(null);
  const [examples, setExamples] = useState([]);
  const [currentExample, setCurrentExample] = useState(null);
  const [itemInfo, setItemInfo] = useState(null);
  const [attempt, setAttempt] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  // Load session and examples
  useEffect(() => {
    loadSessionData();
  }, [sessionId]);

  // Load current example and item info
  useEffect(() => {
    if (examples.length > currentIndex) {
      const example = examples[currentIndex];
      setCurrentExample(example);
      loadItemInfo(example.item_number);
    }
  }, [examples, currentIndex]);

  const loadSessionData = async () => {
    try {
      setIsLoading(true);

      // Fetch session
      const sessions = await base44.entities.LearningSession.filter({
        id: sessionId,
        user_id: user.id,
      });

      if (!sessions[0]) {
        setError('סשן לא נמצא');
        setIsLoading(false);
        return;
      }

      const sess = sessions[0];
      setSession(sess);

      // Parse selected examples
      const exampleIds = JSON.parse(sess.selected_examples || '[]');
      const exs = await Promise.all(
        exampleIds.map((id) =>
          base44.entities.ScoringExample.filter({ id }).then((res) => res?.[0])
        )
      );

      setExamples(exs.filter(Boolean));
    } catch (err) {
      console.error('Error loading session:', err);
      setError(err.message || 'שגיאה בטעינת הנתונים');
    } finally {
      setIsLoading(false);
    }
  };

  const loadItemInfo = async (itemNumber) => {
    try {
      const info = await getItemInfo(itemNumber);
      setItemInfo(info);
    } catch (err) {
      console.error('Error loading item info:', err);
    }
  };

  const handleSubmitScore = async (formData) => {
    if (!currentExample) return;

    setIsSubmitting(true);

    try {
      // Calculate comparison
      const comparisonStatus = getComparisonStatus(
        formData.score,
        currentExample.proposed_score,
        formData.focusCode,
        currentExample.focus_code,
        formData.pathologyFlag,
        false, // approved pathology flag not in example
        isExampleAmbiguous(currentExample)
      );

      const matches = calculateMatches(
        formData.score,
        currentExample.proposed_score,
        formData.focusCode,
        currentExample.focus_code,
        formData.pathologyFlag,
        false,
        currentExample.item_number
      );

      // Create attempt
      const newAttempt = await base44.entities.LearningAttempt.create({
        session_id: sessionId,
        user_id: user.id,
        source_example_id: currentExample.id,
        item_number: currentExample.item_number,
        category_number: itemInfo?.category_number || 0,
        sentence_stem_snapshot: itemInfo?.sentence_stem || '',
        subject_response_snapshot: currentExample.example_response,
        user_score: formData.score,
        user_focus_code: formData.focusCode,
        user_pathology_flag: formData.pathologyFlag,
        user_reasoning: formData.reasoning,
        submitted_at: new Date().toISOString(),
        approved_score_snapshot: currentExample.proposed_score,
        approved_focus_code_snapshot: currentExample.focus_code,
        approved_pathology_flag_snapshot: false,
        approved_explanation_snapshot: currentExample.explanation || '',
        rule_text_snapshot: currentExample.teaching_point || '',
        evidence_text_snapshot: currentExample.evidence_text || '',
        ambiguity_note_snapshot: currentExample.ambiguity_note || '',
        score_match: matches.scoreMatch,
        focus_code_match: matches.focusCodeMatch,
        pathology_flag_match: matches.pathologyFlagMatch,
        comparison_status: comparisonStatus,
      });

      // Update session
      const updates = {
        current_index: currentIndex + 1,
      };

      if (matches.scoreMatch) {
        updates.score_match_count = (session?.score_match_count || 0) + 1;
      }

      if (matches.focusCodeMatch && itemInfo?.category_number <= 2) {
        updates.focus_code_match_count =
          (session?.focus_code_match_count || 0) + 1;
      }

      await base44.entities.LearningSession.update(sessionId, updates);

      setAttempt(newAttempt);
    } catch (err) {
      console.error('Error submitting score:', err);
      setError(err.message || 'שגיאה בשליחת הציון');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNextExercise = () => {
    if (currentIndex + 1 >= examples.length) {
      navigate(`/learning/summary/${sessionId}`);
    } else {
      navigate(`/learning/practice/${sessionId}/${currentIndex + 1}`);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="bg-red-50 border border-red-200 rounded-lg p-6 flex gap-3">
          <AlertCircle className="w-6 h-6 text-red-600 flex-shrink-0" />
          <div>
            <h3 className="font-bold text-red-900 mb-2">שגיאה</h3>
            <p className="text-red-800">{error}</p>
            <Link to="/learning">
              <Button variant="outline" className="mt-4">
                חזרה לסביבת הלמידה
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!currentExample || !itemInfo) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <AlertCircle className="w-8 h-8 text-amber-600" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-background to-muted/10">
      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-3">
            <Link to="/learning">
              <Button variant="ghost" size="icon" className="rounded-full">
                <ArrowLeft className="w-5 h-5 rotate-180" />
              </Button>
            </Link>
            <div>
              <h1 className="text-2xl font-bold text-foreground">
                תרגול ציינון פריטים
              </h1>
              <p className="text-sm text-muted-foreground">
                פריט {currentIndex + 1} מתוך {examples.length}
              </p>
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="bg-muted rounded-full h-2 mb-8 overflow-hidden">
          <div
            className="h-full bg-primary transition-all"
            style={{
              width: `${((currentIndex + 1) / examples.length) * 100}%`,
            }}
          />
        </div>

        {/* Item Info */}
        <div className="mb-4 text-sm text-muted-foreground">
          <p>
            פריט #{currentExample.item_number} •{' '}
            {CATEGORY_LABELS[String(itemInfo.category_number)]}
          </p>
        </div>

        {/* Main Content */}
        <div className="bg-card border border-border rounded-lg p-8">
          {!attempt ? (
            // Scoring Form
            <LearningItemForm
              item={currentExample}
              categoryNumber={itemInfo.category_number}
              sentenceStem={itemInfo.sentence_stem}
              subjectResponse={currentExample.example_response}
              onSubmit={handleSubmitScore}
              isSubmitting={isSubmitting}
            />
          ) : (
            // Approved Answer Reveal
            <div className="space-y-8">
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
                categoryNumber={itemInfo.category_number}
              />

              {/* Next Exercise Button */}
              <Button
                onClick={handleNextExercise}
                className="w-full gap-2 text-base"
                size="lg"
              >
                {currentIndex + 1 === examples.length
                  ? 'סיום התרגול'
                  : 'מעבר לפריט הבא'}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}