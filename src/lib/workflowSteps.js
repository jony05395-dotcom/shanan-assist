/**
 * Professional workflow step definitions and completion logic.
 * Used by the WorkflowStepper component across all Professional pages.
 */

export const WORKFLOW_STEPS = [
  { num: 1, label: 'קליטת פרוטוקול', route: 'intake' },
  { num: 2, label: 'ציינון פריטים', route: 'scoring' },
  { num: 3, label: 'חישוב כמותי', route: 'scoring' },
  { num: 4, label: 'ניתוח תמטי', route: 'thematic-analysis' },
  { num: 5, label: 'דוח', route: 'report-draft' },
];

/**
 * Compute which workflow steps are completed based on assessment data.
 * @param {object} opts
 * @param {object} opts.assessment - The Assessment record
 * @param {number} opts.responseCount - Number of saved Response records
 * @param {number} opts.finalizedReviewCount - Count of finalized ScoringReview records
 * @returns {number[]} Array of completed step numbers
 */
export function computeCompletedSteps({ assessment, responseCount = 0, finalizedReviewCount = 0 }) {
  const completed = [];

  // Step 1: Intake — completed when all 65 responses exist or status indicates completion
  if (
    responseCount === 65 ||
    ['ResponsesComplete', 'ReadyForAnalysis'].includes(assessment?.status)
  ) {
    completed.push(1);
  }

  // Step 2: Scoring — completed when all 40 quantitative items have final scores
  if (finalizedReviewCount >= 40) {
    completed.push(2);
    completed.push(3); // quantitative profile is derived from finalized scoring
  }

  // Step 4: Thematic analysis
  if (assessment?.professional_thematic_status === 'Completed') {
    completed.push(4);
  }

  // Step 5: Report
  if (assessment?.professional_report_status === 'Approved') {
    completed.push(5);
  }

  return completed;
}

/**
 * Determine the current step for the AssessmentView hub page.
 * Returns the first step that is not yet completed, or 5 if all are done.
 */
export function computeCurrentStep(completedSteps) {
  for (const step of WORKFLOW_STEPS) {
    if (!completedSteps.includes(step.num)) return step.num;
  }
  return 5;
}