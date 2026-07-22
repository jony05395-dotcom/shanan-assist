/**
 * Pilot evaluation page — single assessment comparison
 * Versioned, non-destructive snapshots. No AI calls.
 */
import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import {
  ArrowLeft, Loader2, Download, AlertTriangle, RefreshCw,
  Snowflake, Archive, Wrench, Plus
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import PilotComparisonTable from '@/components/pilot/PilotComparisonTable';
import PilotSummaryMetrics from '@/components/pilot/PilotSummaryMetrics';
import PilotVersionSelector from '@/components/pilot/PilotVersionSelector';
import {
  rebuildPilotEvaluation,
  createInitialBaseline,
  repairLegacyPilotVersions,
  exportPilotToCSV,
} from '@/lib/pilotComparisonEngine';

export default function PilotEvaluation() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [creatingBaseline, setCreatingBaseline] = useState(false);
  const [creatingComparison, setCreatingComparison] = useState(false);
  const [repairing, setRepairing] = useState(false);
  const [error, setError] = useState(null);
  const [pilotEval, setPilotEval] = useState(null);
  const [allVersions, setAllVersions] = useState([]);
  const [selectedVersionId, setSelectedVersionId] = useState(null);
  const [assessment, setAssessment] = useState(null);
  const [itemComps, setItemComps] = useState([]);
  const [state, setState] = useState(null);
  const [user, setUser] = useState(null);
  const [repairResult, setRepairResult] = useState(null);

  useEffect(() => {
    base44.auth.me().then(u => setUser(u));
    loadPilot();
  }, [id]);

  const loadVersionList = async () => {
    const versions = await base44.entities.PilotEvaluation.filter({ assessment_id: id }, '-created_date', 50);
    setAllVersions(versions);
    return versions;
  };

  const loadPilot = async () => {
    setLoading(true);
    setError(null);
    try {
      const assessmentData = await base44.entities.Assessment.filter({ id });
      if (!assessmentData[0]) {
        setError('הערכה לא נמצאה');
        setState('error');
        setLoading(false);
        return;
      }
      setAssessment(assessmentData[0]);

      const versions = await loadVersionList();

      // Default: show the Active version; fall back to newest
      const active = versions.find(v => v.status === 'Active') || versions[0];
      let pilot = active;
      let items = pilot
        ? await base44.entities.PilotItemComparison.filter({ pilot_evaluation_id: pilot.id }, 'item_number', 100)
        : [];

      // Auto-bootstrap if no records yet
      if (!pilot || items.length === 0) {
        pilot = await rebuildPilotEvaluation(id);
        items = await base44.entities.PilotItemComparison.filter({ pilot_evaluation_id: pilot.id }, 'item_number', 100);
        const updated = await loadVersionList();
        pilot = updated.find(v => v.id === pilot.id) || pilot;
      }

      setSelectedVersionId(pilot?.id || null);
      applyPilotData(pilot, items);
    } catch (err) {
      console.error('Error loading pilot:', err);
      setError(err.message || 'שגיאה בטעינת נתוני הפיילוט');
      setState('error');
    }
    setLoading(false);
  };

  const applyPilotData = (pilot, items) => {
    setPilotEval(pilot);
    items.sort((a, b) => a.item_number - b.item_number);
    setItemComps(items);

    const aiCount = items.filter(ic => ic.ai_score).length;
    const failedCount = items.filter(ic => ic.agreement_status === 'TechnicalFailure').length;
    if (aiCount === 0 && failedCount === 0) {
      setState('no_ai_results');
    } else {
      setState('success');
    }
  };

  // Reload items for a specific version
  const handleSelectVersion = async (versionId) => {
    if (versionId === selectedVersionId) return;
    setSelectedVersionId(versionId);
    const items = await base44.entities.PilotItemComparison.filter({ pilot_evaluation_id: versionId }, 'item_number', 100);
    const pilot = allVersions.find(v => v.id === versionId);
    applyPilotData(pilot, items);
  };

  // Create a new refreshed comparison snapshot (non-destructive)
  const handleCreateComparison = async () => {
    setCreatingComparison(true);
    setError(null);
    try {
      const pilot = await rebuildPilotEvaluation(id);
      const items = await base44.entities.PilotItemComparison.filter({ pilot_evaluation_id: pilot.id }, 'item_number', 100);
      const updated = await loadVersionList();
      const fresh = updated.find(v => v.id === pilot.id) || pilot;
      setSelectedVersionId(fresh.id);
      applyPilotData(fresh, items);
    } catch (err) {
      setError(err.message || 'שגיאה ביצירת גרסת השוואה');
    }
    setCreatingComparison(false);
  };

  // Freeze a baseline snapshot BEFORE professional edits
  const handleCreateBaseline = async () => {
    setCreatingBaseline(true);
    setError(null);
    try {
      const pilot = await createInitialBaseline(id, user?.id);
      const items = await base44.entities.PilotItemComparison.filter({ pilot_evaluation_id: pilot.id }, 'item_number', 100);
      const updated = await loadVersionList();
      const fresh = updated.find(v => v.id === pilot.id) || pilot;
      setSelectedVersionId(fresh.id);
      applyPilotData(fresh, items);
    } catch (err) {
      setError(err.message || 'שגיאה ביצירת תמונת הבסיס');
    }
    setCreatingBaseline(false);
  };

  // Repair legacy pilot records missing pilot_version / snapshot_type / status
  const handleRepair = async () => {
    setRepairing(true);
    setRepairResult(null);
    setError(null);
    try {
      const result = await repairLegacyPilotVersions(id);
      setRepairResult(result);
      await loadPilot();
    } catch (err) {
      setError(err.message || 'שגיאה בתיקון גרסאות');
    }
    setRepairing(false);
  };

  const handleExport = async () => {
    if (!pilotEval) return;
    const csv = await exportPilotToCSV(pilotEval);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pilot_${assessment?.subject_code || id.slice(0, 8)}_v${pilotEval.pilot_version || 1}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <button onClick={() => navigate(`/assessments/${id}`)} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-4 h-4 rotate-180" />
          </button>
          <span className="text-sm text-muted-foreground">טוען נתוני פיילוט...</span>
        </div>
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  if (error && state === 'error') {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2 mb-6">
          <button onClick={() => navigate(`/assessments/${id}`)} className="text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-4 h-4 rotate-180" />
          </button>
          <h1 className="text-lg font-bold text-foreground">שגיאה</h1>
        </div>
        <div className="bg-destructive/10 border border-destructive/30 rounded-lg p-4">
          <div className="flex gap-3">
            <AlertTriangle className="w-5 h-5 text-destructive flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm text-destructive font-medium">{error}</p>
              <Button size="sm" onClick={loadPilot} className="mt-3 gap-1.5">
                <Loader2 className="w-3.5 h-3.5" />
                ניסיון חוזר
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isFrozenVersion = pilotEval?.status === 'Frozen';
  const hasBaseline = allVersions.some(v => v.snapshot_type === 'InitialBaseline');

  return (
    <div className="max-w-7xl mx-auto">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm text-muted-foreground mb-4">
        <Link to="/assessments" className="hover:text-foreground">הערכות</Link>
        <span>›</span>
        <Link to={`/assessments/${id}`} className="hover:text-foreground">{assessment?.subject_code || id.slice(0, 8)}</Link>
        <span>›</span>
        <span className="text-foreground font-medium">פיילוט והשוואת אדם–AI</span>
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl font-heading font-bold text-foreground">פיילוט והשוואת אדם–AI</h1>
          <p className="text-sm text-muted-foreground font-mono mt-0.5">
            {assessment?.subject_code || id.slice(0, 8)}
            {pilotEval && (
              <span className="mr-2">
                — גרסה {pilotEval.pilot_version || 1}
                {isFrozenVersion && <span className="mr-1 text-blue-600">🔒 קפוא</span>}
              </span>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {state === 'success' && (
            <Button onClick={handleExport} variant="outline" size="sm" className="gap-1.5">
              <Download className="w-4 h-4" />
              ייצוא CSV
            </Button>
          )}
        </div>
      </div>

      {/* Back navigation */}
      <div className="flex gap-2 mb-6">
        <Button variant="outline" size="sm" onClick={() => navigate(`/assessments/${id}/scoring`)} className="gap-1.5">
          <ArrowLeft className="w-3.5 h-3.5" />
          חזרה לציינון פריטים
        </Button>
        <Button variant="outline" size="sm" onClick={() => navigate(`/assessments/${id}`)} className="gap-1.5">
          <ArrowLeft className="w-3.5 h-3.5" />
          חזרה להערכה
        </Button>
      </div>

      {/* Inline error banner */}
      {error && state !== 'error' && (
        <div className="bg-destructive/10 border border-destructive/30 rounded-lg px-4 py-3 mb-4 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-destructive mt-0.5 flex-shrink-0" />
          <p className="text-sm text-destructive">{error}</p>
        </div>
      )}

      {/* Repair result */}
      {repairResult && (
        <div className="bg-green-50 border border-green-200 rounded-lg px-4 py-3 mb-4 text-sm text-green-800">
          תיקון הושלם: {repairResult.repaired} רשומות עודכנו.
        </div>
      )}

      {/* Action bar */}
      <div className="bg-card border border-border rounded-lg p-4 mb-6">
        <h2 className="text-sm font-semibold text-foreground mb-3">פעולות פיילוט</h2>
        <div className="flex flex-wrap gap-2">
          {/* Freeze baseline — only if no baseline exists yet */}
          {!hasBaseline && (
            <Button
              onClick={handleCreateBaseline}
              disabled={creatingBaseline}
              size="sm"
              variant="outline"
              className="gap-1.5 border-blue-300 text-blue-700 hover:bg-blue-50"
            >
              {creatingBaseline
                ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
                : <Snowflake className="w-3.5 h-3.5" />}
              יצירת תמונת בסיס לפיילוט
            </Button>
          )}

          {/* New refreshed comparison */}
          <Button
            onClick={handleCreateComparison}
            disabled={creatingComparison}
            size="sm"
            variant="outline"
            className="gap-1.5"
          >
            {creatingComparison
              ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
              : <Plus className="w-3.5 h-3.5" />}
            יצירת גרסת השוואה חדשה
          </Button>

          {/* Reload current active */}
          <Button
            onClick={loadPilot}
            disabled={loading || refreshing}
            size="sm"
            variant="outline"
            className="gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading || refreshing ? 'animate-spin' : ''}`} />
            רענן
          </Button>

          {/* Repair legacy records */}
          <Button
            onClick={handleRepair}
            disabled={repairing}
            size="sm"
            variant="ghost"
            className="gap-1.5 text-muted-foreground"
          >
            {repairing
              ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
              : <Wrench className="w-3.5 h-3.5" />}
            תיקון גרסאות פיילוט קיימות
          </Button>
        </div>

        {/* Baseline notice */}
        {hasBaseline && (
          <p className="text-xs text-muted-foreground mt-2 flex items-center gap-1">
            <Snowflake className="w-3 h-3 text-blue-500" />
            תמונת בסיס קפואה קיימת — לא ניתן ליצור חדשה.
          </p>
        )}

        {/* Frozen version guard */}
        {isFrozenVersion && (
          <div className="mt-3 bg-blue-50 border border-blue-200 rounded px-3 py-2 text-xs text-blue-800 flex items-center gap-1.5">
            <Snowflake className="w-3.5 h-3.5 text-blue-600 flex-shrink-0" />
            הגרסה הנצפית כרגע היא בסיס קפוא ובלתי-ניתן לשינוי. עבור להשוואה פעילה להמשיך.
          </div>
        )}
      </div>

      {/* Version selector */}
      {allVersions.length > 1 && (
        <div className="mb-6">
          <PilotVersionSelector
            versions={allVersions}
            selectedVersionId={selectedVersionId}
            onSelect={handleSelectVersion}
          />
        </div>
      )}

      {/* No AI results */}
      {state === 'no_ai_results' && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-6 text-center">
          <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto mb-2" />
          <p className="text-amber-900 font-medium">אין תוצאות AI זמינות להשוואה עבור הערכה זו.</p>
          <p className="text-sm text-amber-800 mt-1">בצע ניתוח AI מלא תחילה בעמוד ציינון הפריטים.</p>
        </div>
      )}

      {/* Main content */}
      {state === 'success' && pilotEval && (
        <>
          {/* Full metrics breakdown */}
          <PilotSummaryMetrics pilotEval={pilotEval} />

          {/* Item comparison table */}
          {itemComps.length > 0 && (
            <div className="mt-8">
              <h2 className="text-lg font-semibold text-foreground mb-4">
                השוואת פריטים ({itemComps.length})
                {isFrozenVersion && (
                  <span className="text-sm font-normal text-muted-foreground mr-2">
                    — גרסה קפואה (לקריאה בלבד)
                  </span>
                )}
              </h2>
              <PilotComparisonTable
                items={itemComps}
                onRefresh={loadPilot}
                readOnly={isFrozenVersion}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}