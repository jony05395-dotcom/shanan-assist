/**
 * Persistent workflow stepper for the Professional pathway.
 * Shows 5 steps: קליטת פרוטוקול → ציינון פריטים → חישוב כמותי → ניתוח תמטי → דוח
 *
 * - Current step is highlighted.
 * - Completed steps are clickable (navigate to that step's page).
 * - Future steps are clickable only if all previous steps are completed.
 * - Blocked clicks show a short Hebrew explanation instead of a technical error.
 */
import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check } from 'lucide-react';
import { WORKFLOW_STEPS } from '@/lib/workflowSteps';

export default function WorkflowStepper({ assessmentId, currentStep, completedSteps = [] }) {
  const navigate = useNavigate();
  const [blockedMsg, setBlockedMsg] = useState(null);
  const blockedTimerRef = useRef(null);

  if (!assessmentId) return null;

  const completedSet = new Set(completedSteps);

  const isStepAccessible = (stepNum) => {
    // A step is accessible if it is completed, or all previous steps are completed
    if (completedSet.has(stepNum)) return true;
    return WORKFLOW_STEPS
      .filter(s => s.num < stepNum)
      .every(s => completedSet.has(s.num));
  };

  const handleClick = (step) => {
    if (step.num === currentStep) return; // already on this step

    if (isStepAccessible(step.num)) {
      navigate(`/assessments/${assessmentId}/${step.route}`);
      return;
    }

    // Blocked — show Hebrew explanation
    setBlockedMsg('לא ניתן לעבור לשלב זה לפני השלמת השלב הקודם.');
    if (blockedTimerRef.current) clearTimeout(blockedTimerRef.current);
    blockedTimerRef.current = setTimeout(() => setBlockedMsg(null), 3500);
  };

  return (
    <div className="mb-6">
      <div className="flex items-center gap-1 bg-card border border-border rounded-lg p-2 sm:p-3 overflow-x-auto">
        {WORKFLOW_STEPS.map((step, i) => {
          const isCurrent = step.num === currentStep;
          const isCompleted = completedSet.has(step.num);
          const isAccessible = isStepAccessible(step.num);

          return (
            <div key={step.num} className="flex items-center flex-1 min-w-0">
              <button
                onClick={() => handleClick(step)}
                disabled={isCurrent}
                className={`flex items-center gap-2 px-2 sm:px-3 py-1.5 rounded-lg text-sm transition-all whitespace-nowrap ${
                  isCurrent
                    ? 'bg-primary text-primary-foreground font-semibold cursor-default'
                    : isAccessible
                    ? 'text-foreground hover:bg-muted cursor-pointer'
                    : 'text-muted-foreground/50 cursor-pointer hover:text-muted-foreground'
                }`}
                title={step.label}
              >
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center text-xs flex-shrink-0 ${
                    isCurrent
                      ? 'bg-primary-foreground text-primary'
                      : isCompleted
                      ? 'bg-green-600 text-white'
                      : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {isCompleted ? <Check className="w-3 h-3" /> : step.num}
                </span>
                <span className="hidden sm:inline">{step.label}</span>
              </button>
              {i < WORKFLOW_STEPS.length - 1 && (
                <div
                  className={`flex-1 h-px mx-1 min-w-2 ${
                    isCompleted ? 'bg-green-600' : 'bg-border'
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>
      {blockedMsg && (
        <div className="mt-2 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
          {blockedMsg}
        </div>
      )}
    </div>
  );
}