import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Plus, Trash2, Eye, ClipboardList, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusBadge, SourceBadge } from '@/components/StatusBadge';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger
} from '@/components/ui/alert-dialog';

export default function AssessmentsList() {
  const [assessments, setAssessments] = useState([]);
  const [responseCounts, setResponseCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState(null);
  const [user, setUser] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    base44.auth.me().then(u => {
      setUser(u);
      loadAssessments(u.id);
    });
  }, []);

  const loadAssessments = async (userId) => {
    setLoading(true);
    // Query-level filter: only Professional workspace_mode records.
    // Two queries cover both explicit Professional and legacy records (no workspace_mode).
    const [professional, legacy] = await Promise.all([
      base44.entities.Assessment.filter(
        { evaluator_id: userId, workspace_mode: 'Professional' },
        '-created_date', 100
      ),
      base44.entities.Assessment.filter(
        { evaluator_id: userId },
        '-created_date', 100
      ),
    ]);
    // Merge: legacy records = those without workspace_mode (never set Learning explicitly)
    const legacyOnly = legacy.filter(a => !a.workspace_mode);
    const seen = new Set(professional.map(a => a.id));
    const merged = [
      ...professional,
      ...legacyOnly.filter(a => !seen.has(a.id)),
    ].sort((a, b) => new Date(b.created_date) - new Date(a.created_date));

    setAssessments(merged);

    // Load response counts
    const counts = {};
    for (const a of merged) {
      const responses = await base44.entities.Response.filter({ assessment_id: a.id });
      counts[a.id] = responses.length;
    }
    setResponseCounts(counts);
    setLoading(false);
  };

  const handleDelete = async (assessmentId) => {
    setDeletingId(assessmentId);
    // Delete all responses first
    const responses = await base44.entities.Response.filter({ assessment_id: assessmentId });
    for (const r of responses) {
      await base44.entities.Response.delete(r.id);
    }
    await base44.entities.Assessment.delete(assessmentId);
    setAssessments(prev => prev.filter(a => a.id !== assessmentId));
    setDeletingId(null);
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '—';
    const d = new Date(dateStr);
    return d.toLocaleDateString('he-IL');
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-3">
        <Loader2 className="w-7 h-7 animate-spin text-primary" />
        <span className="text-sm text-muted-foreground">טוען הערכות...</span>
      </div>
    );
  }

  return (
    <div>
      {/* Page header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-heading font-bold text-foreground tracking-tight">הערכות</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {assessments.length > 0 ? `${assessments.length} הערכות` : 'אין הערכות עדיין'}
          </p>
        </div>
        <Link to="/assessments/new">
          <Button
            size="sm"
            className="gap-1.5 font-semibold"
            style={{ boxShadow: '0 0 12px hsl(var(--primary) / 0.25)' }}
          >
            <Plus className="w-4 h-4" />
            הערכה חדשה
          </Button>
        </Link>
      </div>

      {assessments.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center rounded-2xl border border-dashed border-border" style={{ background: 'hsl(var(--card))' }}>
          <div
            className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-5"
            style={{ background: 'hsl(var(--surface-2))', border: '1px solid hsl(var(--border))' }}
          >
            <ClipboardList className="w-8 h-8 text-muted-foreground" />
          </div>
          <p className="text-base font-semibold text-foreground mb-1.5">אין הערכות עדיין</p>
          <p className="text-sm text-muted-foreground mb-6">צור הערכה חדשה כדי להתחיל</p>
          <Link to="/assessments/new">
            <Button size="sm" className="gap-1.5">
              <Plus className="w-4 h-4" />
              הערכה חדשה
            </Button>
          </Link>
        </div>
      ) : (
        <div
          className="rounded-xl border border-border overflow-hidden"
          style={{
            background: 'hsl(var(--card))',
            boxShadow: '0 4px 24px rgba(0,0,0,0.25)',
          }}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-sm rtl-table">
              <thead>
                <tr
                  className="border-b border-border"
                  style={{ background: 'hsl(var(--surface-1))' }}
                >
                  <th className="px-4 py-3 text-right font-semibold text-muted-foreground text-xs tracking-wider">קוד נבדק</th>
                  <th className="px-4 py-3 text-right font-semibold text-muted-foreground text-xs tracking-wider">תאריך</th>
                  <th className="px-4 py-3 text-right font-semibold text-muted-foreground text-xs tracking-wider">סטטוס</th>
                  <th className="px-4 py-3 text-right font-semibold text-muted-foreground text-xs tracking-wider">מקור</th>
                  <th className="px-4 py-3 text-right font-semibold text-muted-foreground text-xs tracking-wider">תשובות</th>
                  <th className="px-4 py-3 text-right font-semibold text-muted-foreground text-xs tracking-wider">פעולות</th>
                </tr>
              </thead>
              <tbody>
                {assessments.map((a, idx) => (
                  <tr
                    key={a.id}
                    className="border-b border-border transition-colors cursor-pointer"
                    style={{ background: idx % 2 === 1 ? 'hsl(var(--surface-1) / 0.4)' : undefined }}
                    onClick={() => navigate(`/assessments/${a.id}`)}
                    onMouseEnter={e => { e.currentTarget.style.background = 'hsl(var(--surface-2))'; }}
                    onMouseLeave={e => { e.currentTarget.style.background = idx % 2 === 1 ? 'hsl(var(--surface-1) / 0.4)' : ''; }}
                  >
                    <td className="px-4 py-3.5 font-mono text-sm font-bold text-foreground">
                      {a.subject_code}
                    </td>
                    <td className="px-4 py-3.5 text-muted-foreground text-sm">
                      {formatDate(a.assessment_date)}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={a.status} />
                    </td>
                    <td className="px-4 py-3.5">
                      {a.source_type ? <SourceBadge source={a.source_type} /> : <span className="text-muted-foreground text-xs">—</span>}
                    </td>
                    <td className="px-4 py-3.5 text-sm">
                      <span
                        className="font-semibold"
                        style={{ color: responseCounts[a.id] === 65 ? 'hsl(150 60% 54%)' : 'hsl(var(--foreground))' }}
                      >
                        {responseCounts[a.id] ?? '—'}
                      </span>
                      <span className="text-muted-foreground"> / 65</span>
                    </td>
                    <td className="px-4 py-3.5" onClick={e => e.stopPropagation()}>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => navigate(`/assessments/${a.id}`)}
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-primary hover:bg-primary/10"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                              disabled={deletingId === a.id}
                            >
                              {deletingId === a.id
                                ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                : <Trash2 className="w-3.5 h-3.5" />
                              }
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>מחיקת הערכה</AlertDialogTitle>
                              <AlertDialogDescription>
                                האם למחוק את הערכת הנבדק <strong>{a.subject_code}</strong>? פעולה זו תמחק גם את כל התשובות הקשורות. לא ניתן לבטל.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter className="flex-row-reverse gap-2">
                              <AlertDialogAction
                                onClick={() => handleDelete(a.id)}
                                className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
                              >
                                מחק
                              </AlertDialogAction>
                              <AlertDialogCancel>ביטול</AlertDialogCancel>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}