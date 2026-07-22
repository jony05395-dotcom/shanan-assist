/**
 * Learning Protocol Center — Hub for full-protocol learning simulations
 * Route: /learning/protocols
 *
 * Shows only Learning assessments (workspace_mode = 'Learning').
 * Entry point for new simulations and access to existing ones.
 */
import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Plus, Loader2, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';

const STAGE_LABELS = {
  Intake: 'קליטת קובץ',
  HumanScoring: 'ציינון אנושי',
  HumanScoringLocked: 'ציינון נעול',
  AIItemAnalysisAvailable: 'השוואה זמינה',
  Completed: 'הושלמה',
};

export default function LearningProtocolCenter() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [assessments, setAssessments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    loadAssessments();
  }, []);

  const loadAssessments = async () => {
    try {
      setLoading(true);
      const results = await base44.entities.Assessment.filter(
        { workspace_mode: 'Learning', learning_owner_user_id: user.id },
        '-created_date',
        50
      );
      setAssessments(results || []);
    } catch (err) {
      setError(err.message || 'שגיאה בטעינת נתונים');
    } finally {
      setLoading(false);
    }
  };

  const handleNavigateToScoringOrStart = async (assessment) => {
    // If scoring is locked, go to comparison; otherwise go to scoring
    if (assessment.learning_stage === 'HumanScoringLocked' || 
        assessment.learning_stage === 'AIItemAnalysisAvailable' ||
        assessment.learning_stage === 'Completed') {
      navigate(`/learning/protocol-comparison/${assessment.id}`);
    } else if (assessment.learning_stage === 'HumanScoring') {
      navigate(`/learning/protocol-scoring/${assessment.id}`);
    } else if (assessment.learning_stage === 'Intake') {
      // Check if it's an upload-pending or needs upload
      const responses = await base44.entities.Response.filter(
        { assessment_id: assessment.id },
        'item_number',
        10
      );
      if (responses.length === 0) {
        // Not uploaded yet
        navigate(`/learning/protocol-upload/${assessment.id}`);
      } else if (responses.length < 65) {
        // Partial upload
        navigate(`/learning/protocol-upload/${assessment.id}`);
      } else {
        // All responses loaded, go to scoring
        navigate(`/learning/protocol-scoring/${assessment.id}`);
      }
    }
  };

  const getScoringStatus = (assessment) => {
    if (assessment.learning_stage === 'HumanScoringLocked') return 'נעול';
    if (assessment.learning_stage === 'HumanScoring') return 'בתהליך';
    return 'טרם התחיל';
  };

  const getComparisonStatus = (assessment) => {
    if (assessment.learning_stage === 'AIItemAnalysisAvailable') return 'הושלמה';
    if (assessment.learning_stage === 'Completed') return 'הושלמה';
    return 'לא הופעלה';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <Link to="/learning">
            <Button variant="ghost" size="icon" className="rounded-full">
              <ArrowLeft className="w-4 h-4 rotate-180" />
            </Button>
          </Link>
          <h1 className="text-2xl font-heading font-bold text-foreground">מרכז סימולציות פרוטוקול מלא</h1>
        </div>
        <Button
          onClick={() => navigate('/learning/protocol-start')}
          className="gap-2"
        >
          <Plus className="w-4 h-4" />
          התחל סימולציה חדשה
        </Button>
      </div>

      {/* Privacy notice */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 mb-6 text-sm text-blue-900">
        <strong>הודעת פרטיות:</strong> זהו אזור למידה בלבד. אין להזין שמות, מספרי זהות, פרטי קשר או מידע מזהה אחר.
      </div>

      {/* Error */}
      {error && (
        <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg px-4 py-3 mb-6 text-sm text-red-800">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Empty state */}
      {assessments.length === 0 && (
        <div className="bg-card border border-border rounded-lg p-12 text-center">
          <h2 className="text-lg font-semibold text-foreground mb-2">אין סימולציות פרוטוקול עדיין</h2>
          <p className="text-sm text-muted-foreground mb-6 max-w-md mx-auto">
            התחל סימולציה חדשה כדי להעלות פרוטוקול אנונימי או להשתמש בתבנית סינתטית.
          </p>
          <Button
            onClick={() => navigate('/learning/protocol-start')}
            className="gap-2"
          >
            <Plus className="w-4 h-4" />
            התחל סימולציה
          </Button>
        </div>
      )}

      {/* Assessment list */}
      {assessments.length > 0 && (
        <div className="grid gap-3">
          {assessments.map((assessment) => (
            <div
              key={assessment.id}
              className="bg-card border border-border rounded-lg p-4 hover:border-primary/50 transition-colors"
            >
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="flex-1 min-w-[250px]">
                  <p className="text-sm font-mono font-bold text-primary mb-1">{assessment.subject_code}</p>
                  <p className="text-xs text-muted-foreground mb-2">
                    נוצרה: {new Date(assessment.created_date).toLocaleDateString('he-IL')}
                  </p>
                  <div className="flex gap-2 flex-wrap">
                    <StatusBadge
                      label="ציינון"
                      value={getScoringStatus(assessment)}
                      color={
                        assessment.learning_stage === 'HumanScoringLocked'
                          ? 'bg-green-100 text-green-800'
                          : assessment.learning_stage === 'HumanScoring'
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-muted text-muted-foreground'
                      }
                    />
                    <StatusBadge
                      label="השוואה"
                      value={getComparisonStatus(assessment)}
                      color={
                        assessment.learning_stage === 'AIItemAnalysisAvailable' ||
                        assessment.learning_stage === 'Completed'
                          ? 'bg-green-100 text-green-800'
                          : 'bg-muted text-muted-foreground'
                      }
                    />
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleNavigateToScoringOrStart(assessment)}
                  >
                    {assessment.learning_stage === 'HumanScoringLocked' ||
                    assessment.learning_stage === 'AIItemAnalysisAvailable' ||
                    assessment.learning_stage === 'Completed'
                      ? 'השוואה'
                      : 'המשך'}
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StatusBadge({ label, value, color }) {
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs px-2 py-1 rounded border ${color}`}>
      <span className="font-medium">{label}:</span>
      <span>{value}</span>
    </span>
  );
}