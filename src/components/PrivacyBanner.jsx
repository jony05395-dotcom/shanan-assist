import { Shield } from 'lucide-react';

export default function PrivacyBanner() {
  return (
    <div className="flex items-start gap-2.5 bg-blue-50 border border-blue-200 rounded-md px-4 py-2.5 text-sm text-blue-800 mb-4">
      <Shield className="w-4 h-4 mt-0.5 flex-shrink-0 text-blue-600" />
      <span>
        <strong>פרטיות:</strong> אין להזין שם, מספר זהות, כתובת או כל מידע מזהה אחר. זהות הנבדק תיוצג באמצעות קוד אנונימי בלבד.
      </span>
    </div>
  );
}