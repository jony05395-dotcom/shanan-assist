/**
 * Learning practice setup page
 * User selects number of exercises and categories
 */
import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { selectApprovedExamples } from '@/lib/learningWorkflow';

const EXERCISE_OPTIONS = [
  { value: 5, label: '5 פריטים' },
  { value: 10, label: '10 פריטים' },
  { value: 20, label: '20 פריטים' },
];

const CATEGORY_OPTIONS = [
  { value: 'all', label: 'כל הקטגוריות' },
  { value: '1', label: 'קטגוריה 1 – מטרות, שאיפות והשקעת אנרגיה מחוץ לעצמי' },
  { value: '2', label: 'קטגוריה 2 – זיהוי מקורות קושי' },
  { value: '3', label: 'קטגוריה 3 – התמודדות פעילה מול לחץ' },
  { value: '4', label: 'קטגוריה 4 – ראייה עצמית' },
];

export default function LearningPracticeSetup() {
  const navigate = useNavigate();
  const { user } = useAuth();
  
  const [exerciseCount, setExerciseCount] = useState(10);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const handleStartPractice = async () => {
    setIsLoading(true);
    setError(null);

    try {
      // Select approved examples
      const { examples, actualCount, requestedCount, availableTotal } =
        await selectApprovedExamples(exerciseCount, categoryFilter);

      if (examples.length === 0) {
        setError('אין דוגמאות מאומתות זמינות לקטגוריה זו. נא לבחור קטגוריה אחרת או "כל הקטגוריות".');
        setIsLoading(false);
        return;
      }

      // Create learning session
      const session = await base44.entities.LearningSession.create({
        user_id: user.id,
        status: 'in_progress',
        started_at: new Date().toISOString(),
        exercise_count: actualCount,
        current_index: 0,
        score_match_count: 0,
        focus_code_match_count: 0,
        category_filter: categoryFilter,
        selected_examples: JSON.stringify(examples.map((ex) => ex.id)),
      });

      // Navigate to first exercise
      navigate(`/learning/practice/${session.id}/0`);
    } catch (err) {
      console.error('Error starting practice:', err);
      setError(err.message || 'שגיאה בהתחלת התרגול');
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-background to-muted/10">
      <div className="max-w-2xl mx-auto px-4 py-12">
        {/* Header */}
        <div className="flex items-center gap-3 mb-8">
          <Link to="/learning">
            <Button variant="ghost" size="icon" className="rounded-full">
              <ArrowLeft className="w-5 h-5 rotate-180" />
            </Button>
          </Link>
          <div>
            <h1 className="text-3xl font-heading font-bold text-foreground">
              הגדרת תרגול
            </h1>
          </div>
        </div>

        {/* Setup Form */}
        <div className="bg-card border border-border rounded-lg p-8 space-y-8">
          {/* Exercise Count */}
          <div>
            <h2 className="text-lg font-semibold text-foreground mb-4">
              מספר התרגולים
            </h2>
            <div className="grid grid-cols-3 gap-3">
              {EXERCISE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setExerciseCount(opt.value)}
                  className={`p-4 rounded border-2 font-semibold transition-all text-center ${
                    exerciseCount === opt.value
                      ? 'border-primary bg-primary/10'
                      : 'border-border hover:border-primary/50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Category Filter */}
          <div>
            <h2 className="text-lg font-semibold text-foreground mb-4">
              סנן לפי קטגוריה
            </h2>
            <div className="space-y-2">
              {CATEGORY_OPTIONS.map((opt) => (
                <label
                  key={opt.value}
                  className="flex items-center gap-3 p-3 rounded border border-border hover:bg-muted/30 cursor-pointer transition-colors"
                >
                  <input
                    type="radio"
                    name="category"
                    value={opt.value}
                    checked={categoryFilter === opt.value}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="cursor-pointer"
                  />
                  <span className="text-foreground">{opt.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Error Message */}
          {error && (
            <div className="bg-red-50 border border-red-200 rounded p-4 text-red-900 text-sm">
              {error}
            </div>
          )}

          {/* Start Button */}
          <Button
            onClick={handleStartPractice}
            disabled={isLoading}
            className="w-full gap-2 text-base"
            size="lg"
          >
            {isLoading && <Loader2 className="w-5 h-5 animate-spin" />}
            התחלת התרגול
          </Button>
        </div>
      </div>
    </div>
  );
}