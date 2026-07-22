/**
 * Pilot evaluation admin dashboard
 * Shows all pilot evaluations with aggregate metrics
 */
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Loader2, Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export default function PilotDashboard() {
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [pilots, setPilots] = useState([]);
  const [assessments, setAssessments] = useState({});
  const [selectedPilots, setSelectedPilots] = useState(new Set());

  useEffect(() => {
    loadPilots();
  }, []);

  const loadPilots = async () => {
    setLoading(true);
    try {
      const allPilots = await base44.entities.PilotEvaluation.list('-created_date', 100);
      setPilots(allPilots);

      // Load corresponding assessments
      const assessmentIds = [...new Set(allPilots.map(p => p.assessment_id))];
      const assessMap = {};
      for (const id of assessmentIds) {
        const aList = await base44.entities.Assessment.filter({ id });
        if (aList.length > 0) {
          assessMap[id] = aList[0];
        }
      }
      setAssessments(assessMap);
    } catch (err) {
      console.error('Error loading pilots:', err);
    }
    setLoading(false);
  };

  const togglePilot = (pilotId) => {
    const newSet = new Set(selectedPilots);
    if (newSet.has(pilotId)) {
      newSet.delete(pilotId);
    } else {
      newSet.add(pilotId);
    }
    setSelectedPilots(newSet);
  };

  const calculateAggregate = () => {
    const selected = pilots.filter(p => selectedPilots.has(p.id));
    if (selected.length === 0) return null;

    const totalComparable = selected.reduce((sum, p) => sum + p.comparable_items, 0);
    const totalAgreements = selected.reduce((sum, p) => sum + p.exact_score_agreements, 0);
    const totalFocusComparable = selected.reduce((sum, p) => sum + p.focus_code_comparable_items, 0);
    const totalFocusAgreements = selected.reduce((sum, p) => sum + p.focus_code_agreements, 0);
    const totalOverridden = selected.reduce((sum, p) => sum + p.overridden_items, 0);
    const totalUnresolved = selected.reduce((sum, p) => sum + p.unresolved_items, 0);

    const agreementPct = totalComparable > 0 ? Math.round((totalAgreements / totalComparable) * 100) : 0;
    const focusPct = totalFocusComparable > 0 ? Math.round((totalFocusAgreements / totalFocusComparable) * 100) : 0;

    return {
      count: selected.length,
      totalComparable,
      totalAgreements,
      agreementPct,
      totalFocusComparable,
      totalFocusAgreements,
      focusPct,
      totalOverridden,
      totalUnresolved,
    };
  };

  const aggregate = calculateAggregate();

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-heading font-bold text-foreground">לוח בקרה פיילוט</h1>
        <p className="text-sm text-muted-foreground mt-1">השוואות AI–אדם בעברת הערכות</p>
      </div>

      {/* Aggregate metrics */}
      {aggregate && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6 p-4 bg-card border border-border rounded-lg">
          <div>
            <p className="text-xs text-muted-foreground mb-1">הערכות שנבחרו</p>
            <p className="text-2xl font-bold text-foreground">{aggregate.count}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-1">הסכמה כוללת</p>
            <p className="text-2xl font-bold text-green-600">{aggregate.agreementPct}%</p>
            <p className="text-xs text-muted-foreground">{aggregate.totalAgreements}/{aggregate.totalComparable}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-1">הסכמה בקוד פוקוס</p>
            <p className="text-2xl font-bold text-blue-600">{aggregate.focusPct}%</p>
            <p className="text-xs text-muted-foreground">{aggregate.totalFocusAgreements}/{aggregate.totalFocusComparable}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground mb-1">שונו</p>
            <p className="text-2xl font-bold text-orange-600">{aggregate.totalOverridden}</p>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-card border border-border rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm rtl-table">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="px-4 py-3 text-right font-semibold text-muted-foreground text-xs w-8">
                  <input
                    type="checkbox"
                    checked={selectedPilots.size === pilots.length && pilots.length > 0}
                    onChange={e => {
                      if (e.target.checked) {
                        setSelectedPilots(new Set(pilots.map(p => p.id)));
                      } else {
                        setSelectedPilots(new Set());
                      }
                    }}
                    className="w-4 h-4"
                  />
                </th>
                <th className="px-4 py-3 text-right font-semibold text-muted-foreground text-xs">קוד נושא</th>
                <th className="px-4 py-3 text-right font-semibold text-muted-foreground text-xs">פריטים בהשוואה</th>
                <th className="px-4 py-3 text-right font-semibold text-muted-foreground text-xs">הסכמת ציון</th>
                <th className="px-4 py-3 text-right font-semibold text-muted-foreground text-xs">הסכמת פוקוס</th>
                <th className="px-4 py-3 text-right font-semibold text-muted-foreground text-xs">שונו</th>
                <th className="px-4 py-3 text-right font-semibold text-muted-foreground text-xs">כשלים</th>
                <th className="px-4 py-3 w-12"></th>
              </tr>
            </thead>
            <tbody>
              {pilots.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-sm text-muted-foreground">
                    אין הערכות פיילוט עדיין
                  </td>
                </tr>
              ) : (
                pilots.map(pilot => {
                  const assessment = assessments[pilot.assessment_id];
                  return (
                    <tr key={pilot.id} className="border-b border-border hover:bg-muted/10 transition-colors">
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={selectedPilots.has(pilot.id)}
                          onChange={() => togglePilot(pilot.id)}
                          className="w-4 h-4"
                        />
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">{assessment?.subject_code || '—'}</td>
                      <td className="px-4 py-3 font-mono text-xs text-center">{pilot.comparable_items}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`inline-block px-2 py-1 rounded text-xs font-semibold ${
                          pilot.score_agreement_percentage >= 80 ? 'bg-green-100 text-green-700' :
                          pilot.score_agreement_percentage >= 60 ? 'bg-yellow-100 text-yellow-700' :
                          'bg-red-100 text-red-700'
                        }`}>
                          {pilot.score_agreement_percentage}%
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="text-xs text-muted-foreground">
                          {pilot.focus_code_agreement_percentage}%
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center font-mono text-xs">{pilot.overridden_items}</td>
                      <td className="px-4 py-3 text-center font-mono text-xs text-destructive">{pilot.unresolved_items}</td>
                      <td className="px-4 py-3 text-center">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => navigate(`/assessments/${pilot.assessment_id}/pilot`)}
                          className="h-8 w-8 p-0"
                        >
                          <Eye className="w-4 h-4" />
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}