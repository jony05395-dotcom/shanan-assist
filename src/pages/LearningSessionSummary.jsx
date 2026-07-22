/**
 * Learning session summary page
 * Displays results and review of completed exercises
 */
import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, AlertCircle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { getComparisonStatusLabel } from '@/lib/learningComparisonLogic';

export default function LearningSessionSummary() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [session, setSession] = useState(null);
  const [attempts, setAttempts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    loadSessionData();
  }, [sessionId]);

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
        return;
      }

      const sess = sessions[0];
      setSession(sess);

      // Mark as completed
      await base44.entities.LearningSession.update(sessionId, {
        status: 'completed',
        completed_at: new Date().toISOString(),
      });

      // Fetch attempts
      const atts = await base44.entities.LearningAttempt.filter(
        {
          session_id: sessionId,
          user_id: user.id,
        },
        'submitted_at'
      );

      setAttempts(atts);
    } catch (err) {
      console.error('Error loading session data:', err);
      setError(err.message || 'שגיאה בטעינת הנתונים');
    } finally {
      setIsLoading(false);
    }
  };

  const calculateStats = () => {
    const stats = {
      totalExercises: attempts.length,
      fullMatches: attempts.filter((a) => a.comparison_status === 'full_match')
        .length,
      partialMatches: attempts.filter(
        (a) => a.comparison_status === 'partial_match'
      ).length,
      differences: attempts.filter((a) => a.comparison_status === 'different')
        .length,
      ambiguousExamples: attempts.filter(
        (a) => a.comparison_status === 'professionally_ambiguous'
      ).length,
      focusCodeMatches: attempts.filter((a) => a.focus_code_match).length,
    };

    return stats;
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

  const stats = calculateStats();

  return (
    <div className="min-h-screen bg-gradient-to-b from-background to-muted/10">
      <div className="max-w-4xl mx-auto px-4 py-12">
        {/* Header */}
        <div className="flex items-center gap-3 mb-8">
          <Link to="/learning">
            <Button variant="ghost" size="icon" className="rounded-full">
              <ArrowLeft className="w-5 h-5 rotate-180" />
            </Button>
          </Link>
          <div>
            <h1 className="text-3xl font-heading font-bold text-foreground">
              סיכום התרגול
            </h1>
          </div>
        </div>

        {/* Statistics Cards */}
        <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4 mb-8">
          <div className="bg-card border border-border rounded-lg p-4">
            <p className="text-xs font-semibold text-muted-foreground mb-2">
              מספר פריטים
            </p>
            <p className="text-3xl font-bold text-foreground">
              {stats.totalExercises}
            </p>
          </div>

          <div className="bg-green-50 border border-green-200 rounded-lg p-4">
            <p className="text-xs font-semibold text-green-900 mb-2">
              התאמה מלאה
            </p>
            <p className="text-3xl font-bold text-green-700">
              {stats.fullMatches}
            </p>
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <p className="text-xs font-semibold text-blue-900 mb-2">
              התאמה חלקית
            </p>
            <p className="text-3xl font-bold text-blue-700">
              {stats.partialMatches}
            </p>
          </div>

          <div className="bg-orange-50 border border-orange-200 rounded-lg p-4">
            <p className="text-xs font-semibold text-orange-900 mb-2">
              אי־התאמה
            </p>
            <p className="text-3xl font-bold text-orange-700">
              {stats.differences}
            </p>
          </div>

          <div className="bg-purple-50 border border-purple-200 rounded-lg p-4">
            <p className="text-xs font-semibold text-purple-900 mb-2">
              מקרים עמומים
            </p>
            <p className="text-3xl font-bold text-purple-700">
              {stats.ambiguousExamples}
            </p>
          </div>

          <div className="bg-card border border-border rounded-lg p-4">
            <p className="text-xs font-semibold text-muted-foreground mb-2">
              התאמה במוקד P/O/S
            </p>
            <p className="text-3xl font-bold text-foreground">
              {stats.focusCodeMatches}
            </p>
          </div>
        </div>

        {/* Explanatory Text */}
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-6 mb-8">
          <p className="text-sm text-blue-900">
            הסיכום נועד לזהות דפוסי למידה ומוקדים לתרגול נוסף. הוא אינו מהווה
            הסמכה מקצועית או הערכה של כשירות המשתמש.
          </p>
        </div>

        {/* Attempts List */}
        {attempts.length > 0 && (
          <div className="space-y-4 mb-8">
            <h2 className="text-lg font-semibold text-foreground">
              סקירת הפריטים
            </h2>

            <div className="space-y-2">
              {attempts.map((attempt, idx) => (
                <div
                  key={attempt.id}
                  className="bg-card border border-border rounded-lg p-4 hover:shadow-md transition-shadow"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1">
                      <p className="font-semibold text-foreground">
                        פריט #{attempt.item_number}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        שלך: <span className="font-mono font-bold">{attempt.user_score}</span> •
                        מקצוע: <span className="font-mono font-bold">{attempt.approved_score_snapshot}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-semibold px-2 py-1 rounded ${
                          attempt.comparison_status === 'full_match'
                            ? 'bg-green-100 text-green-700'
                            : attempt.comparison_status === 'partial_match'
                            ? 'bg-blue-100 text-blue-700'
                            : attempt.comparison_status === 'different'
                            ? 'bg-orange-100 text-orange-700'
                            : 'bg-purple-100 text-purple-700'
                        }`}
                      >
                        {getComparisonStatusLabel(
                          attempt.comparison_status
                        )}
                      </span>

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          navigate(
                            `/learning/attempt/${attempt.id}`
                          )
                        }
                      >
                        פתיחת ההסבר
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex gap-3">
          <Link to="/learning" className="flex-1">
            <Button variant="outline" className="w-full">
              חזרה לסביבת הלמידה
            </Button>
          </Link>
          <Link to="/learning/setup" className="flex-1">
            <Button className="w-full">תרגול נוסף</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}