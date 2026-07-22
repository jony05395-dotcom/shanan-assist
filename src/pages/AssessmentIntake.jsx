import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Upload, Edit3, Loader2, ArrowLeft, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import PrivacyBanner from '@/components/PrivacyBanner';
import WorkflowStepper from '@/components/WorkflowStepper';

export default function AssessmentIntake() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [assessment, setAssessment] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const list = await base44.entities.Assessment.filter({ id });
      if (list.length > 0) setAssessment(list[0]);
      setLoading(false);
    };
    load();
  }, [id]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!assessment) {
    return (
      <div className="text-center py-20 text-muted-foreground">
        הערכה לא נמצאה
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto">
      <div className="flex items-center gap-2 mb-6">
        <button
          onClick={() => navigate('/assessments')}
          className="text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4 rotate-180" />
        </button>
        <div>
          <h1 className="text-2xl font-heading font-bold text-foreground">קליטת תשובות</h1>
          <p className="text-sm text-muted-foreground font-mono mt-0.5">קוד נבדק: {assessment.subject_code}</p>
        </div>
      </div>

      <WorkflowStepper assessmentId={id} currentStep={1} completedSteps={[]} />

      <PrivacyBanner />

      {/* Info */}
      <div className="flex items-start gap-3 bg-blue-50 border border-blue-200 rounded-lg px-4 py-3 mb-6">
        <Info className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5" />
        <div className="text-sm text-blue-700">
          <p className="font-medium mb-1">גרסת מבחן: {assessment.test_version}</p>
          <p>בחר כיצד ברצונך להזין את תשובות הנבדק.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* File Upload */}
        <button
          onClick={() => navigate(`/assessments/${id}/upload`)}
          className="group flex flex-col items-center gap-4 bg-card border-2 border-border hover:border-primary hover:bg-primary/5 rounded-xl p-8 text-center transition-all duration-200"
        >
          <div className="w-14 h-14 bg-primary/10 group-hover:bg-primary/15 rounded-xl flex items-center justify-center transition-colors">
            <Upload className="w-7 h-7 text-primary" />
          </div>
          <div>
            <p className="font-semibold text-foreground mb-1">העלאת קובץ</p>
            <p className="text-sm text-muted-foreground">XLSX, XLS, CSV</p>
          </div>
        </button>

        {/* Manual Entry */}
        <button
          onClick={() => navigate(`/assessments/${id}/manual`)}
          className="group flex flex-col items-center gap-4 bg-card border-2 border-border hover:border-primary hover:bg-primary/5 rounded-xl p-8 text-center transition-all duration-200"
        >
          <div className="w-14 h-14 bg-primary/10 group-hover:bg-primary/15 rounded-xl flex items-center justify-center transition-colors">
            <Edit3 className="w-7 h-7 text-primary" />
          </div>
          <div>
            <p className="font-semibold text-foreground mb-1">הזנה ידנית</p>
            <p className="text-sm text-muted-foreground">הזן תשובות ישירות למערכת</p>
          </div>
        </button>
      </div>
    </div>
  );
}