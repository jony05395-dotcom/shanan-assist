const AUTHORITY_CONFIG = {
  LecturerCorrection:         { label: 'תיקון מרצה',       cls: 'bg-purple-100 text-purple-800 border-purple-200' },
  LecturerCorrected:          { label: 'תיקון מרצה',       cls: 'bg-purple-100 text-purple-800 border-purple-200' },
  CourseSlides:               { label: 'שקפי הקורס',       cls: 'bg-blue-100 text-blue-800 border-blue-200' },
  CourseManual:               { label: 'מדריך הקורס',      cls: 'bg-blue-100 text-blue-800 border-blue-200' },
  ValidationGuide:            { label: 'מדריך ולידציה',    cls: 'bg-green-100 text-green-800 border-green-200' },
  VerifiedProfessionalSource: { label: 'מקור מוסמך',       cls: 'bg-teal-100 text-teal-800 border-teal-200' },
  VerifiedExample:            { label: 'דוגמה מאומתת',     cls: 'bg-teal-100 text-teal-800 border-teal-200' },
  AmbiguousExample:           { label: 'דוגמה דו-משמעית',  cls: 'bg-amber-100 text-amber-800 border-amber-200' },
  ExcludedExample:            { label: 'דוגמה מוחרגת',     cls: 'bg-red-100 text-red-800 border-red-200' },
};

export default function AuthorityBadge({ authority }) {
  const cfg = AUTHORITY_CONFIG[authority] || { label: authority || '—', cls: 'bg-muted text-muted-foreground border-border' };
  return (
    <span className={`inline-flex items-center text-xs px-2 py-0.5 rounded border font-medium ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}