/**
 * Staged progress panel for AI thematic analysis.
 * Shows a visual, reassuring indicator while the AI run is in progress.
 * Does NOT claim exact progress percentage — stages advance visually over time.
 */
import { useEffect, useState } from 'react';
import { Loader2, Bot } from 'lucide-react';

const STAGES = [
  'מכין את נתוני הפרוטוקול...',
  'שולח לניתוח תמטי...',
  'ממתין להצעות AI...',
  'בודק ושומר הצעות תקינות...',
];

export default function ThematicProgressPanel({ running, currentMessage }) {
  const [stageIndex, setStageIndex] = useState(0);

  useEffect(() => {
    if (!running) {
      setStageIndex(0);
      return;
    }
    setStageIndex(0);
    const interval = setInterval(() => {
      setStageIndex(prev => (prev < STAGES.length - 1 ? prev + 1 : prev));
    }, 4000);
    return () => clearInterval(interval);
  }, [running]);

  if (!running) return null;

  return (
    <div className="bg-card border border-primary/30 rounded-lg p-4 mb-4">
      <div className="flex items-center gap-3 mb-3">
        <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
          <Bot className="w-5 h-5 text-primary" />
        </div>
        <div className="flex-1">
          <p className="text-sm font-semibold text-foreground">מפיק הצעות תמטיות באמצעות AI</p>
          <p className="text-xs text-muted-foreground">{currentMessage || STAGES[stageIndex]}</p>
        </div>
        <Loader2 className="w-4 h-4 animate-spin text-primary flex-shrink-0" />
      </div>
      {/* Stage indicators */}
      <div className="flex gap-1.5">
        {STAGES.map((stage, i) => (
          <div
            key={i}
            className={`flex-1 h-1.5 rounded-full transition-colors duration-500 ${
              i <= stageIndex ? 'bg-primary' : 'bg-muted'
            }`}
          />
        ))}
      </div>
      <p className="text-[11px] text-muted-foreground mt-2 text-center">
        התהליך עשוי לארוך מספר שניות. התמות הקיימות נשארות גלויות בזמן ההמתנה.
      </p>
    </div>
  );
}