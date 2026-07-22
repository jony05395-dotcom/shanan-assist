import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Link2, Loader2, CheckCircle2, AlertCircle, X } from 'lucide-react';

export default function LinkKbToItemsButton({ onDone }) {
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState(null);

  const run = async () => {
    setRunning(true);
    setReport(null);

    // Load all data in parallel
    const [testItems, guides, examples] = await Promise.all([
      base44.entities.TestItem.filter({ test_version: 'Course_65_Items_2026' }, 'item_number', 500),
      base44.entities.ItemScoringGuide.list('item_number', 200),
      base44.entities.ScoringExample.list('item_number', 500),
    ]);

    // Build lookup: item_number -> TestItem.id
    const itemMap = {};
    testItems.forEach(ti => { itemMap[ti.item_number] = ti.id; });

    const stats = {
      guides: { linked: 0, alreadyLinked: 0, noMatch: [] },
      examples: { linked: 0, alreadyLinked: 0, noMatch: [] },
    };

    // Link ItemScoringGuides
    await Promise.all(guides.map(async (g) => {
      const tiId = itemMap[g.item_number];
      if (!tiId) {
        stats.guides.noMatch.push(g.item_number);
        return;
      }
      if (g.test_item_id === tiId) {
        stats.guides.alreadyLinked++;
        return;
      }
      await base44.entities.ItemScoringGuide.update(g.id, { test_item_id: tiId });
      stats.guides.linked++;
    }));

    // Link ScoringExamples
    await Promise.all(examples.map(async (e) => {
      const tiId = itemMap[e.item_number];
      if (!tiId) {
        stats.examples.noMatch.push(e.item_number);
        return;
      }
      if (e.test_item_id === tiId) {
        stats.examples.alreadyLinked++;
        return;
      }
      await base44.entities.ScoringExample.update(e.id, { test_item_id: tiId });
      stats.examples.linked++;
    }));

    setReport(stats);
    setRunning(false);
    if (onDone) onDone();
  };

  return (
    <div className="mb-5">
      <Button
        onClick={run}
        disabled={running}
        variant="outline"
        className="border-amber-400 text-amber-700 hover:bg-amber-50 gap-2"
      >
        {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
        קישור בסיס הידע לפריטי המבחן
      </Button>

      {report && (
        <div className="mt-3 bg-card border border-border rounded-lg p-4 text-sm space-y-3 max-w-lg">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-foreground">תוצאות הקישור</p>
            <button onClick={() => setReport(null)}><X className="w-4 h-4 text-muted-foreground" /></button>
          </div>

          {/* Guides */}
          <div>
            <p className="font-medium text-foreground mb-1">מדריכי פריטים (ItemScoringGuide)</p>
            <div className="flex gap-4 text-xs">
              <span className="flex items-center gap-1 text-green-700"><CheckCircle2 className="w-3.5 h-3.5" />קושרו: {report.guides.linked}</span>
              <span className="text-muted-foreground">כבר מקושרים: {report.guides.alreadyLinked}</span>
              {report.guides.noMatch.length > 0 && (
                <span className="flex items-center gap-1 text-destructive"><AlertCircle className="w-3.5 h-3.5" />לא נמצא: {[...new Set(report.guides.noMatch)].join(', ')}</span>
              )}
            </div>
          </div>

          {/* Examples */}
          <div>
            <p className="font-medium text-foreground mb-1">דוגמאות ציינון (ScoringExample)</p>
            <div className="flex gap-4 text-xs">
              <span className="flex items-center gap-1 text-green-700"><CheckCircle2 className="w-3.5 h-3.5" />קושרו: {report.examples.linked}</span>
              <span className="text-muted-foreground">כבר מקושרים: {report.examples.alreadyLinked}</span>
              {report.examples.noMatch.length > 0 && (
                <span className="flex items-center gap-1 text-destructive"><AlertCircle className="w-3.5 h-3.5" />לא נמצא: {[...new Set(report.examples.noMatch)].join(', ')}</span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}