/**
 * Learning pathway home page
 * Displays two active learning modes: synthetic examples and full protocol simulation
 */
import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, BookOpen, Zap, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';

export default function LearningHome() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [lastSession, setLastSession] = useState(null);
  const [isLoadingSession, setIsLoadingSession] = useState(true);

  useEffect(() => {
    loadLastSession();
  }, []);

  const loadLastSession = async () => {
    try {
      const sessions = await base44.entities.LearningSession.filter(
        {
          user_id: user?.id,
          status: 'in_progress',
        },
        '-created_date',
        1
      );
      setLastSession(sessions?.[0] || null);
    } catch (err) {
      console.error('Error loading last session:', err);
    } finally {
      setIsLoadingSession(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-background to-muted/10">
      <div className="max-w-4xl mx-auto px-4 py-12">
        {/* Header with Back Button */}
        <div className="flex items-center gap-3 mb-8">
          <Link to="/">
            <Button variant="ghost" size="icon" className="rounded-full">
              <ArrowLeft className="w-5 h-5 rotate-180" />
            </Button>
          </Link>
          <div>
            <h1 className="text-3xl font-heading font-bold text-foreground">
              סביבת למידה ואימון
            </h1>
          </div>
        </div>

        {/* Introduction */}
        <div className="bg-card border border-border rounded-lg p-6 mb-8">
          <div className="flex gap-3 mb-4">
            <BookOpen className="w-6 h-6 text-blue-600 flex-shrink-0" />
            <div className="flex-1">
              <h2 className="text-lg font-semibold text-foreground mb-2">ברוכים הבאים לסביבת הלמידה</h2>
              <p className="text-muted-foreground">
                במסלול זה המשתמש יתרגל ציינון של תשובות ממבחן שנן, ינמק את החלטותיו ורק לאחר מכן ייחשף לניתוח המערכת ולהסבר המקצועי.
              </p>
            </div>
          </div>
        </div>

        {/* Two Main Learning Cards */}
        <div className="grid md:grid-cols-2 gap-6 mb-12">
          {/* Card 1: Focused Learning & Practice */}
          <div className="bg-card border border-border rounded-lg p-6 hover:shadow-lg transition-shadow flex flex-col">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-3 bg-blue-100 rounded-lg">
                <Zap className="w-5 h-5 text-blue-600" />
              </div>
              <h3 className="font-semibold text-foreground">למידת כללים ותרגול ממוקד</h3>
            </div>
            <p className="text-sm text-muted-foreground mb-4 flex-1">
              למידה הדרגתית של ההיגיון התאורטי של שנ״ן, קטגוריות הציינון וכללי ההכרעה, לצד תרגול קצר וממוקד בדוגמאות סינתטיות.
            </p>
            {/* Sub-items */}
            <div className="space-y-2 mb-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-foreground">תרגול דוגמאות סינתטיות</span>
                <span className="text-xs font-medium text-green-700 bg-green-100 px-2 py-0.5 rounded">פעיל</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">כרטיסיות ידע תאורטי</span>
                <span className="text-xs font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded">בפיתוח עתידי</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">למידה תמטית</span>
                <span className="text-xs font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded">בפיתוח עתידי</span>
              </div>
            </div>
            <div className="space-y-2 mt-auto">
              <Link to="/learning/setup" className="block">
                <Button className="w-full bg-blue-600 hover:bg-blue-700">
                  התחל תרגול ממוקד
                </Button>
              </Link>
              {isLoadingSession ? (
                <div className="flex items-center justify-center py-2">
                  <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                </div>
              ) : lastSession ? (
                <Link
                  to={`/learning/practice/${lastSession.id}/${lastSession.current_index}`}
                  className="block"
                >
                  <Button variant="outline" className="w-full">
                    המשך תרגול אחרון
                  </Button>
                </Link>
              ) : null}
            </div>
          </div>

          {/* Card 2: Full Protocol Practice */}
          <div className="bg-card border border-border rounded-lg p-6 hover:shadow-lg transition-shadow flex flex-col">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-3 bg-purple-100 rounded-lg">
                <BookOpen className="w-5 h-5 text-purple-600" />
              </div>
              <h3 className="font-semibold text-foreground">תרגול פרוטוקול מלא</h3>
            </div>
            <p className="text-sm text-muted-foreground mb-4 flex-1">
              העלאה או הזנה של פרוטוקול שנ״ן מלא, ציינון 40 הפריטים הכמותיים, השוואה מול AI, ניתוח פערים והפקת דוח PDF לצורכי למידה.
            </p>
            <Button onClick={() => navigate('/learning/protocols')} className="w-full bg-purple-600 hover:bg-purple-700 mt-auto">
              התחל תרגול פרוטוקול מלא
            </Button>
          </div>
        </div>

        {/* Back Button */}
        <div className="text-center">
          <Link to="/">
            <Button variant="outline" className="gap-2">
              <ArrowLeft className="w-4 h-4 rotate-180" />
              חזרה לדף הבית
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}