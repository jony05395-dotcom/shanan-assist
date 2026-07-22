/**
 * Learning Protocol Scoring — Full learner scoring workspace
 * Route: /learning/protocol-scoring/:id
 *
 * A learner scores all 65 Shanan responses independently.
 * No AI calls. No professional pipeline interaction.
 */
import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Shield, Lock, Loader2, AlertCircle, Upload, CheckCircle2, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { base44 } from '@/api/base44Client';
import { CATEGORY_LABELS } from '@/lib/categoryLabels';
import {
  loadProtocolScoringContext,
  saveItemDecision,
  lockAllDecisions,
  validateProtocol,
  checkHumanScoringAvailable,
} from '@/lib/learningProtocolScoring';
import ProtocolScoringRow from '@/components/learning/ProtocolScoringRow';
import QuickCompleteModal from '@/components/learning/QuickCompleteModal';

const CATEGORY_ORDER = [1, 2, 3, 4, 5, 6];

export default function LearningProtocolScoring() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [assessment, setAssessment] = useState(null);
  const [responses, setResponses] = useState([]);
  const [testItems, setTestItems] = useState([]);
  const [decisionsByItem, setDecisionsByItem] = useState({});
  const [userId, setUserId] = useState(null);
  const [activeCategory, setActiveCategory] = useState('all');
  const [locking, setLocking] = useState(false);
  const [lockError, setLockError] = useState(null);
  const [importMsg, setImportMsg] = useState(null);
  const [quickCompleteOpen, setQuickCompleteOpen] = useState(false);
  const [validationSummary, setValidationSummary] = useState(null);

  // Ref to avoid stale closure in save callback
  const decisionsRef = useRef({});
  decisionsRef.current = decisionsByItem;

  useEffect(() => {
    (async () => {
      try {
        const user = await base44.auth.me();
        setUserId(user.id);
        const ctx = await loadProtocolScoringContext(id);
        setAssessment(ctx.assessment);
        setResponses(ctx.responses);
        setTestItems(ctx.testItems);

        const map = {};
        ctx.decisions.forEach((d) => {
          map[d.item_number] = d;
        });
        setDecisionsByItem(map);
      } catch (err) {
        setError(err.message || 'שגיאה בטעינת נתונים');
      } finally {
        setLoading(false);
      }
    })();
  }, [id]);

  // Build response map: item_number → response
  const responseMap = useMemo(() => {
    const map = {};
    responses.forEach((r) => {
      map[r.item_number] = r;
    });
    return map;
  }, [responses]);

  // Save handler — stable via useCallback + ref
  const handleSave = useCallback(
    async (itemNumber, decisionData) => {
      const response = responseMap[itemNumber];
      if (!response || !userId) return;

      const existing = decisionsRef.current[itemNumber];
      const payload = {
        assessment_id: id,
        response_id: response.id,
        user_id: userId,
        item_number: decisionData.item_number,
        category_number: decisionData.category_number,
        learner_score: decisionData.learner_score,
        learner_focus_code: decisionData.learner_focus_code,
        learner_special_review_flag: decisionData.learner_special_review_flag,
        learner_reasoning: decisionData.learner_reasoning,
      };

      const saved = await saveItemDecision(existing?.id, payload);

      // Update only this item in state — no page refresh, no scroll jump
      setDecisionsByItem((prev) => ({
        ...prev,
        [itemNumber]: { ...payload, id: saved?.id || existing?.id, status: 'Draft' },
      }));
    },
    [id, userId, responseMap]
  );

  // Progress counts — quantitative only (cat 1–4)
  const quantitativeItems = useMemo(
    () => testItems.filter((ti) => {
      const cat = Number(ti.category_number);
      return cat >= 1 && cat <= 4;
    }),
    [testItems]
  );
  const quantitativeTotal = quantitativeItems.length;
  const quantitativeCompleted = quantitativeItems.filter((ti) => {
    const d = decisionsByItem[ti.item_number];
    return d && d.learner_score;
  }).length;
  const thematicOnlyCount = testItems.length - quantitativeTotal;
  const lockedCount = Object.values(decisionsByItem).filter(
    (d) => d.status === 'Locked'
  ).length;
  const totalCount = testItems.length;

  // Items grouped by category
  const itemsByCategory = useMemo(() => {
    const map = {};
    CATEGORY_ORDER.forEach((c) => (map[c] = []));
    testItems.forEach((ti) => {
      const cat = Number(ti.category_number);
      if (cat >= 1 && cat <= 6) map[cat].push(ti);
    });
    return map;
  }, [testItems]);

  // Filtered items for display
  const displayItems = useMemo(() => {
    if (activeCategory === 'all') return testItems;
    return testItems.filter((ti) => Number(ti.category_number) === Number(activeCategory));
  }, [testItems, activeCategory]);

  // Lock handler — uses enhanced validation with quantitative-only requirements
  const handleLock = async () => {
    const validation = validateProtocol(decisionsByItem, testItems);
    setValidationSummary(validation.summary);

    if (!validation.valid) {
      const parts = [];
      if (validation.missingScores.length > 0) {
        parts.push(`חסרים ציונים בפריטים כמותיים: ${validation.missingScores.join(', ')}. ניתן להשלים ציינון חסר או להמשיך להשוואה חלקית.`);
      }
      if (validation.missingFocusCodes.length > 0) {
        const focusStr = validation.missingFocusCodes
          .map((i) => `פריט ${i.item}`)
          .join(', ');
        parts.push(`חסר קוד מוקד P/O/S בפריטים: ${focusStr}. קוד מוקד נדרש רק בקטגוריות 1–2 כאשר הציון הוא + או -.`);
      }
      setLockError(parts.join(' '));
      return;
    }

    const confirmed = window.confirm(
      'הציינון הכמותי הושלם: ' + validation.summary.quantitativeCompleted + '/' + validation.summary.quantitativeTotal + ' פריטים. ניתן לנעול ולהמשיך להשוואה. מומלץ לנעול רק לאחר שסיימת לציינן בעצמך.'
    );
    if (!confirmed) return;

    setLocking(true);
    setLockError(null);
    try {
      const decisionIds = Object.values(decisionsByItem)
        .filter((d) => d.id)
        .map((d) => d.id);
      await lockAllDecisions(id, decisionIds);
      navigate(`/learning/protocol-comparison/${id}`);
    } catch (err) {
      setLockError(err.message || 'שגיאה בנעילת הציינון');
    } finally {
      setLocking(false);
    }
  };

  // Quick complete handler — save missing scores then re-validate
  const handleQuickComplete = async (results) => {
    for (const r of results) {
      const response = responseMap[r.item_number];
      if (!response || !userId) continue;
      const existing = decisionsRef.current[r.item_number];
      const payload = {
        assessment_id: id,
        response_id: response.id,
        user_id: userId,
        item_number: r.item_number,
        category_number: r.category_number,
        learner_score: r.learner_score,
        learner_focus_code: r.learner_focus_code,
        learner_special_review_flag: r.learner_special_review_flag,
        learner_reasoning: r.learner_reasoning,
      };
      const saved = await saveItemDecision(existing?.id, payload);
      setDecisionsByItem((prev) => ({
        ...prev,
        [r.item_number]: { ...payload, id: saved?.id || existing?.id, status: 'Draft' },
      }));
    }
    setLockError(null);
    setValidationSummary(null);
  };

  // Import existing human scoring from Draft decisions
  const handleImportHuman = () => {
    const available = checkHumanScoringAvailable(Object.values(decisionsByItem));
    if (!available) {
      setImportMsg({
        type: 'warning',
        text: 'לא נמצא ציינון אדם בקובץ שהועלה. ניתן לציינן ידנית במסך זה.',
      });
      return;
    }
    // Count imported decisions
    const importedCount = Object.values(decisionsByItem).filter(d => d.learner_score).length;
    setImportMsg({
      type: 'success',
      text: `זוהה ציינון אדם: ${importedCount} פריטים עם ציון. הערכים נטענו ממחזור הקובץ הקודם. תוכל לעדכן או להתאים לפי הצורך.`,
    });
  };

  // ── Loading ──
  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-7 h-7 animate-spin text-primary" />
      </div>
    );
  }

  // ── Error ──
  if (error) {
    return (
      <div className="max-w-xl mx-auto py-20 text-center">
        <AlertCircle className="w-10 h-10 text-red-600 mx-auto mb-4" />
        <p className="text-foreground font-medium mb-2">שגיאה בטעינת נתונים</p>
        <p className="text-muted-foreground text-sm mb-4">{error}</p>
        <div className="flex gap-2 justify-center flex-wrap">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate(`/learning/protocol-upload/${id}`)}
          >
            חזרה להעלאה
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate('/learning')}>
            חזרה לסביבת הלמידה
          </Button>
        </div>
      </div>
    );
  }

  // Check if responses are missing
  if (responses.length === 0) {
    return (
      <div className="max-w-xl mx-auto py-20 text-center">
        <AlertCircle className="w-10 h-10 text-amber-600 mx-auto mb-4" />
        <p className="text-foreground font-medium mb-2">לא נמצאו תשובות</p>
        <p className="text-muted-foreground text-sm mb-4">
          לא נמצאו תשובות שמורות עבור פרוטוקול זה. חזור למסך ההעלאה וודא שהקובץ עלה בהצלחה עם עמודת תשובה.
        </p>
        <Button onClick={() => navigate(`/learning/protocol-upload/${id}`)}>
          חזרה להעלאה
        </Button>
      </div>
    );
  }

  // ── Not a learning assessment ──
  if (!assessment) {
    return (
      <div className="max-w-xl mx-auto py-20 text-center">
        <p className="text-muted-foreground text-sm mb-4">הערכה לא נמצאה.</p>
        <Button variant="outline" size="sm" onClick={() => navigate('/learning')}>
          חזרה לסביבת הלמידה
        </Button>
      </div>
    );
  }

  if (assessment.workspace_mode !== 'Learning') {
    return (
      <div className="max-w-xl mx-auto py-20 text-center">
        <AlertCircle className="w-10 h-10 text-amber-600 mx-auto mb-4" />
        <p className="text-foreground font-medium mb-2">ערכה זו אינה שייכת לסביבת הלמידה</p>
        <p className="text-muted-foreground text-sm mb-4">
          ניתן לציינן פרוטוקולים מלאים רק בסביבת הלמידה.
        </p>
        <Button variant="outline" size="sm" onClick={() => navigate('/learning')}>
          חזרה לסביבת הלמידה
        </Button>
      </div>
    );
  }

  const isAlreadyLocked = assessment.learning_stage === 'HumanScoringLocked';

  return (
    <div className="max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <Link to="/learning/protocols">
            <Button variant="ghost" size="icon" className="rounded-full">
              <ArrowLeft className="w-4 h-4 rotate-180" />
            </Button>
          </Link>
          <div>
            <h1 className="text-xl font-heading font-bold text-foreground">
              ציינון פרוטוקול מלא — למידה
            </h1>
            <p className="text-sm text-muted-foreground font-mono">{assessment.subject_code}</p>
          </div>
        </div>
        <Button
          size="sm"
          className="gap-1.5"
          onClick={handleLock}
          disabled={locking || isAlreadyLocked}
        >
          {locking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
          נעל ציינון והמשך להשוואה
        </Button>
      </div>

      {/* Privacy note */}
      <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 text-sm text-amber-900 mb-4">
        <Shield className="w-4 h-4 mt-0.5 flex-shrink-0 text-amber-600" />
        <span>זהו אזור למידה בלבד. אין להזין או לשמור מידע מזהה.</span>
      </div>

      {/* Already locked notice */}
      {isAlreadyLocked && (
        <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-lg px-4 py-2.5 text-sm text-blue-900 mb-4">
          <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0 text-blue-600" />
          <span>הציינון ננעל. ניתן לעבור להשוואה.</span>
          <Button
            size="sm"
            variant="outline"
            className="h-7 mr-auto text-xs"
            onClick={() => navigate(`/learning/protocol-comparison/${id}`)}
          >
            מעבר להשוואה
          </Button>
        </div>
      )}

      {/* Progress summary — quantitative focus */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-4">
        <ProgressCard label="פריטים כמותיים (1–4)" value={`${quantitativeCompleted}/${quantitativeTotal}`} color={quantitativeCompleted === quantitativeTotal ? 'green' : 'amber'} />
        <ProgressCard label="פריטים תמטיים (5–6)" value={String(thematicOnlyCount)} color="blue" />
        <ProgressCard label="פריטים נעולים" value={String(lockedCount)} color="blue" />
        <ProgressCard label="סך תשובות" value={String(totalCount)} />
      </div>

      {/* Quantitative completion status */}
      {quantitativeCompleted === quantitativeTotal && quantitativeTotal > 0 && !isAlreadyLocked && (
        <div className="flex items-start gap-2 bg-green-50 border border-green-200 rounded-lg px-4 py-2.5 text-sm text-green-800 mb-4">
          <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0 text-green-600" />
          <span>הציינון הכמותי הושלם: {quantitativeCompleted}/{quantitativeTotal} פריטים. ניתן לנעול ולהמשיך להשוואה.</span>
        </div>
      )}

      {/* Thematic-only informational note */}
      {thematicOnlyCount > 0 && !isAlreadyLocked && (
        <div className="flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-lg px-4 py-2.5 text-xs text-blue-800 mb-4">
          <Shield className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-blue-600" />
          <span>{thematicOnlyCount} פריטי קטגוריות 5–6 הם פריטים תמטיים בלבד ואינם נדרשים לנעילת הציינון הכמותי.</span>
        </div>
      )}

      {/* Lock error with quick-complete option */}
      {lockError && !isAlreadyLocked && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-800 mb-4">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-red-600" />
            <div className="flex-1">
              <p>{lockError}</p>
              {validationSummary && validationSummary.missingQuantitative.length > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-2 gap-1.5 bg-white"
                  onClick={() => setQuickCompleteOpen(true)}
                >
                  <Zap className="w-3.5 h-3.5" />
                  השלם ציינון חסר ({validationSummary.missingQuantitative.length} פריטים)
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Import human scoring button */}
      <div className="mb-4">
        {responses.length === 0 ? (
          <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-sm text-red-800">
            <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0 text-red-600" />
            <div>
              <p className="font-medium">לא נמצאו תשובות למסמך זה</p>
              <p className="text-xs mt-1 mb-2">עבור חזרה למסך ההעלאה ודא שהקובץ עלה בהצלחה עם עמודת תשובה.</p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate(`/learning/protocol-upload/${id}`)}
                className="h-7 text-xs"
              >
                חזרה להעלאה
              </Button>
            </div>
          </div>
        ) : (
          <>
            <Button size="sm" variant="outline" className="gap-1.5" onClick={handleImportHuman}>
              <Upload className="w-3.5 h-3.5" />
              בדוק ציינון אדם מיובא
            </Button>
            {importMsg && (
              <div className={`mt-2 flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${
                importMsg.type === 'success'
                  ? 'bg-green-50 border border-green-200 text-green-800'
                  : importMsg.type === 'warning'
                  ? 'bg-amber-50 border border-amber-200 text-amber-800'
                  : 'bg-blue-50 border border-blue-200 text-blue-800'
              }`}>
                <AlertCircle className={`w-4 h-4 mt-0.5 flex-shrink-0 ${
                  importMsg.type === 'success'
                    ? 'text-green-600'
                    : importMsg.type === 'warning'
                    ? 'text-amber-600'
                    : 'text-blue-600'
                }`} />
                <span>{importMsg.text}</span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Category filter */}
      <div className="flex gap-1 mb-4 border-b border-border pb-1 overflow-x-auto">
        <FilterButton
          active={activeCategory === 'all'}
          onClick={() => setActiveCategory('all')}
          label="הכל"
        />
        {CATEGORY_ORDER.map((c) => (
          <FilterButton
            key={c}
            active={activeCategory === String(c)}
            onClick={() => setActiveCategory(String(c))}
            label={`קט׳ ${c}`}
          />
        ))}
      </div>

      {/* Scoring items */}
      {activeCategory === 'all' ? (
        <div className="space-y-6">
          {CATEGORY_ORDER.map((cat) => (
            <div key={cat}>
              <h3 className="text-sm font-semibold text-foreground mb-2 border-b border-border pb-1">
                {CATEGORY_LABELS[String(cat)]}
              </h3>
              <div className="space-y-2">
                {itemsByCategory[cat].map((ti) => (
                  <ProtocolScoringRow
                    key={ti.id}
                    item={ti}
                    response={responseMap[ti.item_number]}
                    existingDecision={decisionsByItem[ti.item_number]}
                    isLocked={isAlreadyLocked}
                    onSave={handleSave}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-foreground mb-2 border-b border-border pb-1">
            {CATEGORY_LABELS[activeCategory]}
          </h3>
          {displayItems.map((ti) => (
            <ProtocolScoringRow
              key={ti.id}
              item={ti}
              response={responseMap[ti.item_number]}
              existingDecision={decisionsByItem[ti.item_number]}
              isLocked={isAlreadyLocked}
              onSave={handleSave}
            />
          ))}
        </div>
      )}

      {/* Quick complete modal */}
      <QuickCompleteModal
        open={quickCompleteOpen}
        onClose={() => setQuickCompleteOpen(false)}
        missingItems={validationSummary?.missingQuantitative || []}
        testItems={testItems}
        decisionsByItem={decisionsByItem}
        onComplete={handleQuickComplete}
      />
    </div>
  );
}

function ProgressCard({ label, value, color }) {
  const colorClass =
    color === 'green'
      ? 'text-green-600'
      : color === 'blue'
      ? 'text-blue-600'
      : color === 'red'
      ? 'text-red-600'
      : 'text-foreground';
  return (
    <div className="bg-card border border-border rounded-lg px-3 py-2">
      <p className="text-[10px] text-muted-foreground mb-0.5">{label}</p>
      <p className={`text-sm font-bold ${colorClass}`}>{value}</p>
    </div>
  );
}

function FilterButton({ active, onClick, label }) {
  return (
    <button
      onClick={onClick}
      className={`px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors rounded-t ${
        active
          ? 'text-primary border-b-2 border-primary'
          : 'text-muted-foreground hover:text-foreground'
      }`}
    >
      {label}
    </button>
  );
}