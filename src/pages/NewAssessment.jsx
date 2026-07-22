import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { AlertTriangle, Shield, Loader2, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from '@/components/ui/select';
import PrivacyBanner from '@/components/PrivacyBanner';

export default function NewAssessment() {
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [user, setUser] = useState(null);
  const [errors, setErrors] = useState({});

  const [form, setForm] = useState({
    subject_code: '',
    assessment_date: new Date().toISOString().split('T')[0],
    assessment_purpose: '',
    duration_minutes: '',
    reminder_given: 'unknown',
    observation_notes: '',
    test_version: 'Course_65_Items_2026',
  });

  useEffect(() => {
    base44.auth.me().then(setUser).catch(() => {});
  }, []);

  const set = (field, value) => {
    setForm(prev => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors(prev => ({ ...prev, [field]: null }));
  };

  const validate = () => {
    const errs = {};
    if (!form.subject_code.trim()) errs.subject_code = 'קוד נבדק הוא שדה חובה';
    if (form.duration_minutes && isNaN(Number(form.duration_minutes))) {
      errs.duration_minutes = 'יש להזין מספר בלבד';
    }
    return errs;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }

    setSaving(true);
    const assessment = await base44.entities.Assessment.create({
      subject_code: form.subject_code.trim(),
      evaluator_id: user?.id,
      test_version: form.test_version,
      assessment_date: form.assessment_date || null,
      assessment_purpose: form.assessment_purpose || null,
      duration_minutes: form.duration_minutes ? Number(form.duration_minutes) : null,
      reminder_given: form.reminder_given,
      observation_notes: form.observation_notes || null,
      status: 'Draft',
      source_type: null,
    });
    setSaving(false);
    navigate(`/assessments/${assessment.id}/intake`);
  };

  return (
    <div className="max-w-2xl mx-auto">
      <div className="flex items-center gap-2 mb-6">
        <button
          onClick={() => navigate('/assessments')}
          className="text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4 rotate-180" />
        </button>
        <h1 className="text-2xl font-heading font-bold text-foreground">הערכה חדשה</h1>
      </div>

      <PrivacyBanner />

      {/* Warning */}
      <div className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-lg px-4 py-3 mb-6 text-right">
        <AlertTriangle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
        <p className="text-sm text-red-700 font-medium">
          אין להזין שם, מספר זהות, כתובת או מידע מזהה אחר. קוד הנבדק חייב להיות אנונימי.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="bg-card border border-border rounded-lg p-6 space-y-5">
        {/* Subject Code */}
        <div className="space-y-1.5">
          <Label htmlFor="subject_code" className="text-sm font-medium">
            קוד נבדק אנונימי <span className="text-destructive">*</span>
          </Label>
          <Input
            id="subject_code"
            value={form.subject_code}
            onChange={e => set('subject_code', e.target.value)}
            placeholder="לדוגמה: A2024-07 או P-042"
            className={`font-mono ${errors.subject_code ? 'border-destructive' : ''}`}
            dir="ltr"
          />
          {errors.subject_code && (
            <p className="text-xs text-destructive">{errors.subject_code}</p>
          )}
          <p className="text-xs text-muted-foreground">
            השתמש בקוד שלא חושף את זהות הנבדק (ללא שם, ת.ז. או כינוי מזהה)
          </p>
        </div>

        {/* Date */}
        <div className="space-y-1.5">
          <Label htmlFor="assessment_date" className="text-sm font-medium">תאריך העברת המבחן</Label>
          <Input
            id="assessment_date"
            type="date"
            value={form.assessment_date}
            onChange={e => set('assessment_date', e.target.value)}
            dir="ltr"
          />
        </div>

        {/* Purpose */}
        <div className="space-y-1.5">
          <Label htmlFor="assessment_purpose" className="text-sm font-medium">מטרת ההערכה</Label>
          <Input
            id="assessment_purpose"
            value={form.assessment_purpose}
            onChange={e => set('assessment_purpose', e.target.value)}
            placeholder="לדוגמה: הערכה קלינית, מחקר, הדרכה..."
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Duration */}
          <div className="space-y-1.5">
            <Label htmlFor="duration_minutes" className="text-sm font-medium">
              זמן ביצוע (דקות)
              <span className="text-muted-foreground font-normal"> – אופציונלי</span>
            </Label>
            <Input
              id="duration_minutes"
              type="number"
              min="0"
              value={form.duration_minutes}
              onChange={e => set('duration_minutes', e.target.value)}
              placeholder="לדוגמה: 45"
              className={errors.duration_minutes ? 'border-destructive' : ''}
              dir="ltr"
            />
            {errors.duration_minutes && (
              <p className="text-xs text-destructive">{errors.duration_minutes}</p>
            )}
          </div>

          {/* Reminder */}
          <div className="space-y-1.5">
            <Label className="text-sm font-medium">ניתנה תזכורת לגבי דילוגים?</Label>
            <Select value={form.reminder_given} onValueChange={v => set('reminder_given', v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="yes">כן</SelectItem>
                <SelectItem value="no">לא</SelectItem>
                <SelectItem value="unknown">לא ידוע</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Observation Notes */}
        <div className="space-y-1.5">
          <Label htmlFor="observation_notes" className="text-sm font-medium">
            הערות תצפיתיות
            <span className="text-muted-foreground font-normal"> – אופציונלי</span>
          </Label>
          <Textarea
            id="observation_notes"
            value={form.observation_notes}
            onChange={e => set('observation_notes', e.target.value)}
            placeholder="התנהגות בזמן המבחן, התנגדויות, הפסקות..."
            rows={3}
          />
        </div>

        {/* Test Version */}
        <div className="space-y-1.5">
          <Label className="text-sm font-medium">גרסת המבחן</Label>
          <Input value={form.test_version} readOnly className="bg-muted text-muted-foreground" dir="ltr" />
        </div>

        <div className="flex justify-end pt-2">
          <Button type="submit" disabled={saving} className="gap-2 min-w-32">
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            {saving ? 'שומר...' : 'המשך לקליטת תשובות'}
          </Button>
        </div>
      </form>
    </div>
  );
}