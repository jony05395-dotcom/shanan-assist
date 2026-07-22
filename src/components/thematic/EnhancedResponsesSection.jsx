/**
 * Area A: All 65 responses with full filter set and evidence-link indicators.
 * Used in the Professional thematic workspace.
 */
import { useState, useMemo } from 'react';
import { AlertTriangle, Search, Link2 } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { CATEGORY_LABELS } from '@/lib/categoryLabels';

const CATEGORIES = Object.entries(CATEGORY_LABELS).map(([num, name]) => ({ num, name }));

const QUANTITATIVE_CATEGORIES = [1, 2, 3, 4];

// Deterministic detection helpers (no AI)
function detectPerson(text) {
  if (!text) return null;
  const firstPerson = /\bאני\b|\bשלי\b|\bאותי\b|\bלי\b|\bאנחנו\b/;
  const thirdPerson = /\bהוא\b|\bהיא\b|\bהם\b|\bהן\b|\bאותו\b|\bאותה\b/;
  if (firstPerson.test(text)) return 'first';
  if (thirdPerson.test(text)) return 'third';
  return null;
}

function detectTense(text) {
  if (!text) return null;
  const past = /\bהיה\b|\bהייתי\b|\bעשיתי\b|\bדאגתי\b|\bניסיתי\b/;
  const future = /\bאצ?ל\b|\bנצ?ל\b|\bיהיה\b|\bארצה\b|\bארצ\b|\bינ?\b|\bישתד\b/;
  if (past.test(text)) return 'past';
  if (future.test(text)) return 'future';
  return 'present';
}

export default function EnhancedResponsesSection({
  allItems,
  responses,
  reviews,
  scorings,
  evidenceByItemNumber = {},
  linkedItemNumbers = new Set(),
  onSelectItem,
  selectedItemNumber,
}) {
  const [filterCat, setFilterCat] = useState('all');
  const [filterType, setFilterType] = useState('all'); // all | quantitative | clinical
  const [filterScore, setFilterScore] = useState('all');
  const [filterFocus, setFilterFocus] = useState('all');
  const [filterLinked, setFilterLinked] = useState('all'); // all | linked | unlinked
  const [filterFlag, setFilterFlag] = useState(false);
  const [filterPerson, setFilterPerson] = useState('all'); // all | first | third
  const [filterTense, setFilterTense] = useState('all'); // all | past | present | future
  const [search, setSearch] = useState('');

  const responseMap = useMemo(() => {
    const m = {};
    responses.forEach(r => { m[r.item_number] = r; });
    return m;
  }, [responses]);

  const reviewMap = useMemo(() => {
    const m = {};
    reviews.forEach(r => { m[r.item_number] = r; });
    return m;
  }, [reviews]);

  const scoringMap = useMemo(() => {
    const m = {};
    scorings.forEach(s => { m[s.item_number] = s; });
    return m;
  }, [scorings]);

  const filtered = useMemo(() => {
    return allItems.filter(ti => {
      const resp = responseMap[ti.item_number];
      const review = reviewMap[ti.item_number];
      const scoring = scoringMap[ti.item_number];
      const isQuantitative = QUANTITATIVE_CATEGORIES.includes(Number(ti.category_number));
      const responseText = resp?.response_text || '';
      const isLinked = linkedItemNumbers.has(ti.item_number);

      if (filterCat !== 'all' && String(ti.category_number) !== filterCat) return false;
      if (filterType === 'quantitative' && !isQuantitative) return false;
      if (filterType === 'clinical' && isQuantitative) return false;
      if (filterScore !== 'all' && review?.final_score !== filterScore) return false;
      if (filterFocus !== 'all' && review?.final_focus_code !== filterFocus) return false;
      if (filterLinked === 'linked' && !isLinked) return false;
      if (filterLinked === 'unlinked' && isLinked) return false;
      if (filterFlag && !scoring?.pathology_flag && !review?.final_pathology_flag) return false;

      // Person detection
      if (filterPerson !== 'all') {
        const person = detectPerson(responseText);
        if (filterPerson !== person) return false;
      }

      // Tense detection
      if (filterTense !== 'all') {
        const tense = detectTense(responseText);
        if (filterTense !== tense) return false;
      }

      if (search.trim()) {
        const q = search.toLowerCase();
        if (
          !String(ti.item_number).includes(q) &&
          !ti.sentence_stem?.toLowerCase().includes(q) &&
          !responseText.toLowerCase().includes(q)
        ) return false;
      }

      return true;
    });
  }, [allItems, responseMap, reviewMap, scoringMap, filterCat, filterType, filterScore, filterFocus, filterLinked, filterFlag, filterPerson, filterTense, search, linkedItemNumbers]);

  return (
    <div className="bg-card border border-border rounded-lg overflow-hidden">
      {/* Filter bar */}
      <div className="bg-muted/30 px-4 py-3 border-b border-border space-y-2">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative flex-1 min-w-32">
            <Search className="w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="חיפוש חופשי..."
              className="h-8 text-xs pr-8"
            />
          </div>
          <Select value={filterCat} onValueChange={setFilterCat}>
            <SelectTrigger className="h-8 text-xs w-44">
              <SelectValue placeholder="כל הקטגוריות" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">כל הקטגוריות</SelectItem>
              {CATEGORIES.map(c => <SelectItem key={c.num} value={c.num}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger className="h-8 text-xs w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">כל הפריטים</SelectItem>
              <SelectItem value="quantitative">כמותיים</SelectItem>
              <SelectItem value="clinical">קליניים בלבד</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterScore} onValueChange={setFilterScore}>
            <SelectTrigger className="h-8 text-xs w-24">
              <SelectValue placeholder="ציון" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">כל הציונים</SelectItem>
              {['Plus','Minus','R1','R2','R3','US'].map(s => (
                <SelectItem key={s} value={s}>{s === 'Plus' ? '+' : s === 'Minus' ? '−' : s}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={filterFocus} onValueChange={setFilterFocus}>
            <SelectTrigger className="h-8 text-xs w-24">
              <SelectValue placeholder="P/O/S" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">כל הפוקוסים</SelectItem>
              <SelectItem value="P">P</SelectItem>
              <SelectItem value="O">O</SelectItem>
              <SelectItem value="S">S</SelectItem>
              <SelectItem value="NotApplicable">—</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Select value={filterLinked} onValueChange={setFilterLinked}>
            <SelectTrigger className="h-8 text-xs w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">מקושר ולא מקושר</SelectItem>
              <SelectItem value="linked">מקושר לתמה</SelectItem>
              <SelectItem value="unlinked">לא מקושר</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterPerson} onValueChange={setFilterPerson}>
            <SelectTrigger className="h-8 text-xs w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">כל הגופים</SelectItem>
              <SelectItem value="first">גוף ראשון</SelectItem>
              <SelectItem value="third">גוף שלישי</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterTense} onValueChange={setFilterTense}>
            <SelectTrigger className="h-8 text-xs w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">כל הזמנים</SelectItem>
              <SelectItem value="past">עבר</SelectItem>
              <SelectItem value="present">הווה</SelectItem>
              <SelectItem value="future">עתיד</SelectItem>
            </SelectContent>
          </Select>
          <button
            onClick={() => setFilterFlag(f => !f)}
            className={`h-8 px-3 rounded border text-xs transition-colors ${filterFlag ? 'bg-destructive/10 text-destructive border-destructive/30' : 'bg-card text-muted-foreground border-border'}`}
          >
            דגלים בלבד
          </button>
          <span className="text-xs text-muted-foreground mr-auto">{filtered.length} פריטים</span>
        </div>
      </div>

      {/* Response list */}
      {filtered.length === 0 ? (
        <div className="px-4 py-8 text-center text-xs text-muted-foreground">אין פריטים לפי הסינון</div>
      ) : (
        <div className="divide-y divide-border max-h-[calc(100vh-280px)] overflow-y-auto">
          {filtered.map(ti => {
            const resp = responseMap[ti.item_number];
            const review = reviewMap[ti.item_number];
            const scoring = scoringMap[ti.item_number];
            const isLinked = linkedItemNumbers.has(ti.item_number);
            const isSelected = selectedItemNumber === ti.item_number;
            const isQuantitative = QUANTITATIVE_CATEGORIES.includes(Number(ti.category_number));

            return (
              <div
                key={ti.id}
                className={`px-4 py-3 hover:bg-muted/10 transition-colors cursor-pointer ${isSelected ? 'bg-primary/5 border-r-2 border-primary' : ''}`}
                onClick={() => onSelectItem?.(ti.item_number)}
              >
                <div className="flex items-start gap-3 text-xs">
                  <div className="flex-shrink-0 flex flex-col items-center gap-1 w-10">
                    <span className="font-mono font-bold text-primary">#{ti.item_number}</span>
                    <span className="text-[10px] text-muted-foreground">ק׳{ti.category_number}</span>
                    {!isQuantitative && (
                      <span className="text-[9px] bg-purple-100 text-purple-700 px-1 rounded">קל</span>
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    <p className="text-muted-foreground leading-snug text-[11px]">{ti.sentence_stem}</p>
                    <p className="text-foreground leading-snug">{resp?.response_text || '(ריק)'}</p>
                  </div>

                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    {review?.final_score && (
                      <span className="font-mono font-semibold text-primary text-xs">
                        {review.final_score === 'Plus' ? '+' : review.final_score === 'Minus' ? '−' : review.final_score}
                      </span>
                    )}
                    {review?.final_focus_code && review.final_focus_code !== 'NotApplicable' && (
                      <span className="text-muted-foreground font-mono">{review.final_focus_code}</span>
                    )}
                    {(scoring?.pathology_flag || review?.final_pathology_flag) && (
                      <AlertTriangle className="w-3.5 h-3.5 text-destructive" title="דגל פתולוגיה" />
                    )}
                    {isLinked && (
                      <Link2 className="w-3.5 h-3.5 text-blue-500" title="מקושר לתמה" />
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}