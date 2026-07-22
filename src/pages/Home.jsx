/**
 * Home page with dual pathways: Learning and Professional
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { canAccessProfessionalPathway } from '@/lib/roleUtils';
import { BookOpen, Briefcase, AlertTriangle, ArrowLeft, Shield, Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import AccessDenied from '@/components/AccessDenied';
import { isAdmin } from '@/lib/roleUtils';

export default function Home() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canAccessProfessional = canAccessProfessionalPathway(user);
  const [showAccessDenied, setShowAccessDenied] = useState(false);

  const handleLearningClick = () => navigate('/learning');
  const handleProfessionalClick = () => {
    if (!canAccessProfessional) setShowAccessDenied(true);
    else navigate('/assessments');
  };

  return (
    <div className="min-h-[calc(100vh-3.5rem)]" dir="rtl">
      {/* Hero section */}
      <div className="relative pt-16 pb-12 text-center overflow-hidden">
        {/* Background glow */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse 70% 50% at 50% 0%, hsl(232 80% 62% / 0.08) 0%, transparent 70%)',
          }}
        />

        {/* Logo mark */}
        <div className="flex justify-center mb-6">
          <div
            className="w-16 h-16 rounded-2xl flex items-center justify-center"
            style={{
              background: 'linear-gradient(135deg, hsl(232 80% 62%), hsl(262 60% 62%))',
              boxShadow: '0 0 40px hsl(232 80% 62% / 0.35), 0 8px 32px rgba(0,0,0,0.4)',
            }}
          >
            <Shield className="w-8 h-8 text-white" />
          </div>
        </div>

        <h1 className="text-4xl md:text-5xl font-heading font-bold text-foreground mb-3 tracking-tight">
          Shanan Assist
        </h1>
        <p className="text-base text-muted-foreground max-w-xl mx-auto leading-relaxed">
          פלטפורמה ללמידה ולעבודה מקצועית עם מבחן השלמת המשפטים של שנן
        </p>
      </div>

      {/* Pathway Cards */}
      <div className="grid md:grid-cols-2 gap-6 mb-10 max-w-3xl mx-auto px-2">
        {/* Learning Pathway */}
        <button
          onClick={handleLearningClick}
          className="group relative text-right rounded-2xl border border-border p-7 transition-all duration-200 overflow-hidden hover:border-primary/40 hover:-translate-y-0.5"
          style={{
            background: 'hsl(var(--card))',
            boxShadow: '0 4px 24px rgba(0,0,0,0.3)',
          }}
          onMouseEnter={e => {
            e.currentTarget.style.boxShadow = '0 8px 40px rgba(0,0,0,0.4), 0 0 0 1px hsl(232 80% 62% / 0.2)';
          }}
          onMouseLeave={e => {
            e.currentTarget.style.boxShadow = '0 4px 24px rgba(0,0,0,0.3)';
          }}
        >
          {/* Top accent */}
          <div
            className="absolute top-0 right-0 left-0 h-0.5 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
            style={{ background: 'linear-gradient(90deg, transparent, hsl(175 65% 48%), transparent)' }}
          />
          <div className="flex items-center gap-3 mb-4">
            <div
              className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0"
              style={{
                background: 'hsl(175 65% 48% / 0.15)',
                border: '1px solid hsl(175 65% 48% / 0.25)',
              }}
            >
              <BookOpen className="w-6 h-6" style={{ color: 'hsl(175 65% 55%)' }} />
            </div>
            <div>
              <h2 className="text-xl font-bold text-foreground">למידה ואימון</h2>
              <p className="text-xs text-muted-foreground mt-0.5">תרגול · השוואה · משוב</p>
            </div>
          </div>
          <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
            תרגול ציינון, ניסוח נימוקים, השוואה לניתוח המערכת ולמידה מתוך כללי הציינון.
          </p>
          <div
            className="inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded-lg transition-all"
            style={{
              color: 'hsl(175 65% 55%)',
              background: 'hsl(175 65% 48% / 0.12)',
              border: '1px solid hsl(175 65% 48% / 0.2)',
            }}
          >
            כניסה למסלול
            <ArrowLeft className="w-4 h-4 rotate-180" />
          </div>
        </button>

        {/* Professional Pathway */}
        <button
          onClick={handleProfessionalClick}
          disabled={!canAccessProfessional}
          className="group relative text-right rounded-2xl border border-border p-7 transition-all duration-200 overflow-hidden hover:border-primary/40 hover:-translate-y-0.5 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0"
          style={{
            background: 'hsl(var(--card))',
            boxShadow: '0 4px 24px rgba(0,0,0,0.3)',
          }}
          onMouseEnter={e => {
            if (!e.currentTarget.disabled) {
              e.currentTarget.style.boxShadow = '0 8px 40px rgba(0,0,0,0.4), 0 0 0 1px hsl(232 80% 62% / 0.2)';
            }
          }}
          onMouseLeave={e => {
            e.currentTarget.style.boxShadow = '0 4px 24px rgba(0,0,0,0.3)';
          }}
        >
          <div
            className="absolute top-0 right-0 left-0 h-0.5 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
            style={{ background: 'linear-gradient(90deg, transparent, hsl(232 80% 62%), transparent)' }}
          />
          <div className="flex items-center gap-3 mb-4">
            <div
              className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0"
              style={{
                background: 'hsl(232 80% 62% / 0.15)',
                border: '1px solid hsl(232 80% 62% / 0.25)',
              }}
            >
              <Briefcase className="w-6 h-6" style={{ color: 'hsl(232 80% 68%)' }} />
            </div>
            <div>
              <h2 className="text-xl font-bold text-foreground">עבודה מקצועית</h2>
              <p className="text-xs text-muted-foreground mt-0.5">קליטה · ציינון · דוח</p>
            </div>
          </div>
          <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
            קליטת פרוטוקולים, ציינון מסייע, בקרה אנושית, חישוב כמותי, ניתוח תמטי והפקת טיוטת דוח.
          </p>
          <div
            className="inline-flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded-lg transition-all"
            style={{
              color: 'hsl(232 80% 70%)',
              background: 'hsl(232 80% 62% / 0.12)',
              border: '1px solid hsl(232 80% 62% / 0.2)',
            }}
          >
            כניסה לסביבה
            <ArrowLeft className="w-4 h-4 rotate-180" />
          </div>
        </button>
      </div>

      {/* Safety Disclaimer */}
      <div
        className="max-w-2xl mx-auto mb-10 rounded-xl border px-5 py-4"
        style={{
          background: 'hsl(0 65% 55% / 0.06)',
          borderColor: 'hsl(0 65% 55% / 0.25)',
        }}
      >
        <div className="flex gap-3">
          <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" style={{ color: 'hsl(0 65% 62%)' }} />
          <div>
            <p className="font-semibold text-sm mb-1" style={{ color: 'hsl(0 65% 70%)' }}>
              הסתייגות מקצועית
            </p>
            <p className="text-sm text-muted-foreground leading-relaxed">
              המערכת היא כלי עזר ללמידה ולהערכה מקצועית. היא אינה מבצעת אבחון פסיכולוגי עצמאי, אינה מקבלת החלטות מיון ואינה מחליפה שיקול דעת של פסיכולוג או מעריך מוסמך.
            </p>
          </div>
        </div>
      </div>

      {/* Version */}
      <div className="text-center text-xs text-muted-foreground pb-8">
        גרסה 0.2 · Course_65_Items_2026
      </div>

      {/* Admin link — only visible to admins */}
      {isAdmin(user) && (
        <div className="text-center pb-8">
          <button
            onClick={() => navigate('/admin/ai-provider')}
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary transition-colors"
          >
            <Settings className="w-3.5 h-3.5" />
            הגדרות ספק AI
          </button>
        </div>
      )}

      {/* Access Denied Modal */}
      {showAccessDenied && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div
            className="rounded-2xl border border-border max-w-sm w-full p-7 text-right"
            style={{
              background: 'hsl(var(--card))',
              boxShadow: '0 24px 80px rgba(0,0,0,0.7)',
            }}
          >
            <div className="flex justify-center mb-5">
              <div
                className="w-14 h-14 rounded-full flex items-center justify-center"
                style={{ background: 'hsl(38 90% 54% / 0.15)', border: '1px solid hsl(38 90% 54% / 0.3)' }}
              >
                <AlertTriangle className="w-7 h-7" style={{ color: 'hsl(38 90% 58%)' }} />
              </div>
            </div>
            <h2 className="text-lg font-bold text-foreground mb-2 text-center">גישה מוגבלת</h2>
            <p className="text-sm text-muted-foreground mb-6 leading-relaxed text-center">
              הגישה לסביבת העבודה המקצועית מיועדת למשתמשים בעלי הרשאת Professional, Instructor או Admin.
            </p>
            <div className="flex gap-3">
              <Button onClick={() => setShowAccessDenied(false)} variant="outline" className="flex-1">
                סגור
              </Button>
              <Button
                onClick={() => { setShowAccessDenied(false); navigate('/learning'); }}
                className="flex-1"
              >
                למידה ואימון
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}