import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Lock, Loader2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import AuthLayout from '@/components/AuthLayout';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const resetToken = searchParams.get('token');

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('הסיסמאות אינן תואמות.');
      return;
    }
    if (newPassword.length < 6) {
      setError('הסיסמה חייבת להכיל לפחות 6 תווים.');
      return;
    }
    setLoading(true);
    try {
      await base44.auth.resetPassword({ resetToken, newPassword });
      window.location.href = '/login';
    } catch (err) {
      setError(err.message || 'איפוס הסיסמה נכשל. ייתכן שהקישור פג תוקף.');
    } finally {
      setLoading(false);
    }
  };

  if (!resetToken) {
    return (
      <AuthLayout
        icon={AlertTriangle}
        title="קישור לא תקין"
        subtitle="קישור האיפוס חסר או אינו תקין"
        footer={
          <Link to="/forgot-password" className="text-primary font-semibold hover:underline">
            בקשת קישור חדש
          </Link>
        }
      >
        <p className="text-sm text-muted-foreground text-center">
          הקישור שבו השתמשתם אינו שלם. בקשו קישור חדש לאיפוס סיסמה.
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      icon={Lock}
      title="איפוס סיסמה"
      subtitle="הזינו סיסמה חדשה לחשבונכם"
      footer={
        <Link to="/login" className="text-primary font-semibold hover:underline">
          חזרה לכניסה
        </Link>
      }
    >
      {error && (
        <div className="mb-4 rounded-lg px-3 py-2 text-sm text-center" style={{ color: 'hsl(0 65% 62%)', background: 'hsl(0 65% 55% / 0.1)', border: '1px solid hsl(0 65% 55% / 0.25)' }}>
          {error}
        </div>
      )}
      <form onSubmit={handleSubmit} className="space-y-4" dir="rtl">
        <div className="space-y-1.5">
          <Label htmlFor="password" className="text-sm font-medium">סיסמה חדשה</Label>
          <div className="relative">
            <Input
              id="password"
              type="password"
              autoComplete="new-password"
              autoFocus
              placeholder="••••••••"
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              dir="ltr"
              className="pl-10"
              required
            />
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="confirm" className="text-sm font-medium">אימות סיסמה חדשה</Label>
          <div className="relative">
            <Input
              id="confirm"
              type="password"
              autoComplete="new-password"
              placeholder="••••••••"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              dir="ltr"
              className="pl-10"
              required
            />
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          </div>
        </div>
        <Button type="submit" className="w-full h-11 font-semibold gap-2" disabled={loading}>
          {loading
            ? <><Loader2 className="w-4 h-4 animate-spin" /> מאפס...</>
            : <><CheckCircle2 className="w-4 h-4" /> שמירת סיסמה חדשה</>
          }
        </Button>
      </form>
    </AuthLayout>
  );
}