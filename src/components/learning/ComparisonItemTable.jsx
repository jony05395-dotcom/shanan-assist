/**
 * Comparison Item Table — per-item learner vs AI comparison.
 * Includes filters, expandable detail rows, and deterministic explanations.
 */
import { useState, Fragment } from 'react';
import { ChevronDown, ChevronLeft, Flag, BookOpen } from 'lucide-react';
import {
  STATUS_CONFIG,
  getStatusConfig,
  computeDisplayStatus,
  scoreLabel,
  focusLabel,
  FILTER_OPTIONS,
  filterComparisons,
} from '@/lib/learningComparisonDisplay';

export default function ComparisonItemTable({ comparisons, onOpenItem, externalFilter, onFilterChange }) {
  const [internalFilter, setInternalFilter] = useState('all');
  const [expandedItems, setExpandedItems] = useState({});

  if (!comparisons || comparisons.length === 0) return null;

  const filter = externalFilter || internalFilter;
  const setFilter = onFilterChange || setInternalFilter;
  const filtered = filterComparisons(comparisons, filter);

  const toggleExpand = (itemNumber) => {
    setExpandedItems((prev) => ({ ...prev, [itemNumber]: !prev[itemNumber] }));
  };

  return (
    <div className="bg-card border border-border rounded-lg overflow-hidden">
      <div className="px-4 py-2.5 border-b border-border bg-muted/50 flex items-center justify-between flex-wrap gap-2">
        <h3 className="text-sm font-semibold text-foreground">השוואה לפי פריט</h3>
        <span className="text-xs text-muted-foreground">
          {filtered.length} / {comparisons.length} פריטים
        </span>
      </div>

      {/* Filter bar */}
      <div className="px-3 py-2 border-b border-border bg-muted/20 flex gap-1 flex-wrap">
        {FILTER_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            onClick={() => setFilter(opt.key)}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
              filter === opt.key
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:bg-muted/80'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto max-h-[600px]">
        <table className="w-full text-sm rtl-table">
          <thead className="sticky top-0 z-10">
            <tr className="border-b border-border bg-muted/80 backdrop-blur">
              <th className="px-2 py-2 text-right text-xs font-semibold text-muted-foreground w-8"></th>
              <th className="px-2 py-2 text-right text-xs font-semibold text-muted-foreground w-10">פריט</th>
              <th className="px-2 py-2 text-right text-xs font-semibold text-muted-foreground w-10">קט׳</th>
              <th className="px-2 py-2 text-right text-xs font-semibold text-muted-foreground">תשובה</th>
              <th className="px-2 py-2 text-right text-xs font-semibold text-muted-foreground w-12">לומד</th>
              <th className="px-2 py-2 text-right text-xs font-semibold text-muted-foreground w-12">AI</th>
              <th className="px-2 py-2 text-right text-xs font-semibold text-muted-foreground w-12">פוקוס לומד</th>
              <th className="px-2 py-2 text-right text-xs font-semibold text-muted-foreground w-12">פוקוס AI</th>
              <th className="px-2 py-2 text-right text-xs font-semibold text-muted-foreground w-24">סטטוס</th>
              <th className="px-2 py-2 text-right text-xs font-semibold text-muted-foreground w-10"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((c) => {
              const config = getStatusConfig(computeDisplayStatus(c));
              const StatusIcon = config.icon;
              const isExpanded = expandedItems[c.item_number];
              return (
                <Fragment key={c.item_number}>
                  <tr
                    className="border-b border-border hover:bg-muted/20 cursor-pointer"
                    onClick={() => toggleExpand(c.item_number)}
                  >
                    <td className="px-2 py-2 text-center">
                      <ChevronDown
                        className={`w-4 h-4 text-muted-foreground transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                      />
                    </td>
                    <td className="px-2 py-2 font-mono text-sm font-bold text-primary">#{c.item_number}</td>
                    <td className="px-2 py-2 text-xs text-muted-foreground">{c.category_number}</td>
                    <td className="px-2 py-2 text-xs text-foreground max-w-[200px] truncate">
                      {c.response_text || c.ai_evidence || c.learner_reasoning || '—'}
                    </td>
                    <td className="px-2 py-2 text-sm font-bold">{scoreLabel(c.learner_score)}</td>
                    <td className="px-2 py-2 text-sm font-bold">{scoreLabel(c.ai_score)}</td>
                    <td className="px-2 py-2 text-xs text-center">{focusLabel(c.learner_focus_code)}</td>
                    <td className="px-2 py-2 text-xs text-center">{focusLabel(c.ai_focus_code)}</td>
                    <td className="px-2 py-2">
                      <div className="flex items-center gap-1">
                        <span className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded border ${config.bg} ${config.color}`}>
                          <StatusIcon className="w-3 h-3" />
                          {config.label}
                        </span>
                        {c.needs_review && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] px-1 py-0.5 rounded bg-purple-100 border border-purple-300 text-purple-700" title="דורש עיון">
                            <Flag className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-2" onClick={(e) => { e.stopPropagation(); onOpenItem(c); }}>
                      <ChevronLeft className="w-4 h-4 text-muted-foreground hover:text-primary" />
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr className="bg-muted/10">
                      <td colSpan={10} className="px-4 py-3">
                        <ExpandedItemDetail item={c} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ExpandedItemDetail({ item }) {
  const explanation = item.disagreement_explanation || item.learning_note || '';
  return (
    <div className="space-y-2">
      {/* Disagreement explanation */}
      {explanation && (
        <div className="flex items-start gap-2">
          <BookOpen className="w-3.5 h-3.5 mt-0.5 text-primary flex-shrink-0" />
          <p className="text-xs text-foreground leading-relaxed">{explanation}</p>
        </div>
      )}

      {/* Response text */}
      {item.response_text && (
        <div>
          <p className="text-[10px] font-semibold text-muted-foreground mb-0.5">תשובת הנבדק</p>
          <p className="text-xs text-foreground bg-muted/30 rounded p-2 border border-border max-h-24 overflow-y-auto">
            {item.response_text}
          </p>
        </div>
      )}

      {/* AI explanation */}
      {item.ai_explanation && (
        <div>
          <p className="text-[10px] font-semibold text-muted-foreground mb-0.5">הסבר ה-AI</p>
          <p className="text-xs text-foreground leading-relaxed">{item.ai_explanation}</p>
        </div>
      )}

      {/* Learner reasoning */}
      {item.learner_reasoning && (
        <div>
          <p className="text-[10px] font-semibold text-muted-foreground mb-0.5">נימוק הלומד</p>
          <p className="text-xs text-foreground leading-relaxed">{item.learner_reasoning}</p>
        </div>
      )}

      {/* Needs review note */}
      {item.needs_review && (
        <div className="flex items-start gap-1.5 text-xs text-purple-700">
          <Flag className="w-3 h-3 mt-0.5 flex-shrink-0" />
          <span>פריט זה מסומן כדורש עיון נוסף (דגל פתולוגיה או ביטחון נמוך של ה-AI).</span>
        </div>
      )}
    </div>
  );
}