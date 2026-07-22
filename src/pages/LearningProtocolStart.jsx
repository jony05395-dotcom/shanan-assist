/**
 * Learning Protocol Simulation Start
 * Options: Upload anonymous protocol or use synthetic template
 */
import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Upload, Shield, AlertCircle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { createSyntheticResponses } from '@/lib/learningProtocolScoring';

// Deterministic privacy patterns
const PRIVACY_PATTERNS = {
  emailPattern: /[\w\.-]+@[\w\.-]+\.\w+/gi,
  phonePattern: /0\d{9,}|^\d{10}$/gm,
  idPattern: /^\d{9}$/gm,
};

const SUSPICIOUS_COLUMNS = [
  'שם', 'שם מלא', 'תעודת זהות', 'מספר זהות', 'טלפון', 'דוא"ל', 'email',
  'address', 'כתובת', 'employer', 'מעסיק', 'phone', 'id_number',
];

export default function LearningProtocolStart() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [selectedOption, setSelectedOption] = useState(null);
  const [showAnonDialog, setShowAnonDialog] = useState(false);
  const [anonConfirmed, setAnonConfirmed] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  const handleUploadClick = () => {
    setSelectedOption('upload');
    setShowAnonDialog(true);
  };

  const handleAnonConfirm = () => {
    if (!anonConfirmed) return;

    setIsProcessing(true);
    // Create a new Learning Assessment and navigate to file upload
    createLearningAssessment('UploadedAnonymized');
  };

  const handleSyntheticTemplate = () => {
    setIsProcessing(true);
    // For now, create placeholder - actual template selection can come later
    createLearningAssessment('SyntheticTemplate');
  };

  const createLearningAssessment = async (sourceType) => {
    try {
      const assessment = await base44.entities.Assessment.create({
        subject_code: `LEARN-${Date.now()}`,
        workspace_mode: 'Learning',
        learning_owner_user_id: user.id,
        learning_source_type: sourceType,
        learning_stage: 'Intake',
        status: 'Draft',
      });

      if (sourceType === 'UploadedAnonymized') {
        // Navigate to learning-specific upload page
        navigate(`/learning/protocol-upload/${assessment.id}`);
      } else {
        // Synthetic template — create 65 synthetic responses for scoring practice
        await createSyntheticResponses(assessment.id);
        // Update stage to HumanScoring
        await base44.entities.Assessment.update(assessment.id, { learning_stage: 'HumanScoring' });
        navigate(`/learning/protocol-scoring/${assessment.id}`);
      }
    } catch (err) {
      console.error('Error creating assessment:', err);
      setIsProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-background to-muted/10">
      <div className="max-w-3xl mx-auto px-4 py-12">
        {/* Header */}
        <div className="flex items-center gap-3 mb-8">
          <Link to="/learning/protocols">
            <Button variant="ghost" size="icon" className="rounded-full">
              <ArrowLeft className="w-5 h-5 rotate-180" />
            </Button>
          </Link>
          <div>
            <h1 className="text-3xl font-heading font-bold text-foreground">
              סימולציה על פרוטוקול מלא
            </h1>
          </div>
        </div>

        {/* Options */}
        <div className="grid md:grid-cols-2 gap-6">
          {/* Option A: Upload Protocol */}
          <button
            onClick={handleUploadClick}
            disabled={isProcessing}
            className="bg-card border-2 border-border rounded-lg p-8 hover:border-primary hover:shadow-lg transition-all text-right disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <div className="flex justify-end mb-4">
              <div className="p-3 bg-blue-100 rounded-lg">
                <Upload className="w-6 h-6 text-blue-600" />
              </div>
            </div>
            <h3 className="text-lg font-semibold text-foreground mb-3">
              העלאת פרוטוקול אנונימי
            </h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              העלאת קובץ XLSX, XLS או CSV הכולל את 65 תשובות המבחן.
            </p>
          </button>

          {/* Option B: Synthetic Template */}
          <button
            onClick={handleSyntheticTemplate}
            disabled={isProcessing}
            className="bg-card border-2 border-border rounded-lg p-8 hover:border-primary hover:shadow-lg transition-all text-right disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <div className="flex justify-end mb-4">
              <div className="p-3 bg-purple-100 rounded-lg">
                <Shield className="w-6 h-6 text-purple-600" />
              </div>
            </div>
            <h3 className="text-lg font-semibold text-foreground mb-3">
              תרגול עם פרוטוקול סינתטי
            </h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              שימוש בפרוטוקול מלא שנכתב במיוחד לצורכי תרגול ואינו מתאר אדם אמיתי.
            </p>
          </button>
        </div>

        {/* Back */}
        <div className="mt-8 text-center">
          <Link to="/learning">
            <Button variant="outline" className="gap-2">
              <ArrowLeft className="w-4 h-4 rotate-180" />
              חזרה
            </Button>
          </Link>
        </div>
      </div>

      {/* Anonymization Confirmation Dialog */}
      {showAnonDialog && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-card rounded-lg border border-border max-w-md w-full p-6 text-right">
            <div className="flex justify-end mb-4">
              <AlertCircle className="w-8 h-8 text-amber-600" />
            </div>

            <h2 className="text-lg font-bold text-foreground mb-4">
              אישור אנונימיות ושימוש לימודי
            </h2>

            <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-6">
              <p className="text-sm text-amber-900 leading-relaxed">
                יש להעלות תשובות אנונימיות בלבד. אין לכלול שם, מספר זהות, כתובת, מספר טלפון, כתובת דוא״ל, שם מעסיק, שם מוסד או פרט אחר שעשוי לזהות את הנבדק. האחריות להסרת הפרטים המזהים חלה על המשתמש.
              </p>
            </div>

            {/* Checkbox */}
            <div className="flex items-start gap-3 mb-6">
              <Checkbox
                id="anon-confirm"
                checked={anonConfirmed}
                onCheckedChange={setAnonConfirmed}
                className="mt-1"
              />
              <label htmlFor="anon-confirm" className="text-sm text-foreground cursor-pointer">
                אני מאשר/ת שהקובץ אינו כולל מידע מזהה ושהשימוש בו מותר לצורכי למידה.
              </label>
            </div>

            {/* Action Buttons */}
            <div className="flex gap-3">
              <Button
                variant="outline"
                onClick={() => {
                  setShowAnonDialog(false);
                  setAnonConfirmed(false);
                  setSelectedOption(null);
                }}
                className="flex-1"
                disabled={isProcessing}
              >
                ביטול
              </Button>
              <Button
                onClick={handleAnonConfirm}
                disabled={!anonConfirmed || isProcessing}
                className="flex-1 gap-2"
              >
                {isProcessing && <Loader2 className="w-4 h-4 animate-spin" />}
                המשך
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}