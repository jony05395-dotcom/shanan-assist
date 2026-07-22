import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Mail, ArrowLeft, Loader2, CheckCircle2 } from 'lucide-react';
import AuthLayout from '@/components/AuthLayout';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await base44.auth.resetPasswordRequest(email);
    } catch {
      // Always show success regardless
    } finally {
      setLoading(false);
      setSent(true);
    }
  };

  return (
    <AuthLayout
      icon={Mail}
      title="שכחתי סיסמה"
      subtitle="הזינו את כתובת המייל שלכם ונשלח לכם קישור לאיפוס"
      footer={
        <Link to="/login" className="inline-flex items-center gap-1 text-primary font-semibold hover:underline">
          <ArrowLeft className="w-3.5 h-3.5 rotate-180" />
          חזרה לכניסה
        </Link>
      }
    >
      {sent ? (
        <div className="text-center py-4">
          <div
            className="w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-4"
            style={{ background: 'hsl(150 60% 42% / 0.15)', border: '1px solid hsl(150 60% 42% / 0.3)' }}
          >
            <CheckCircle2 className="w-7 h-7" style={{ color: 'hsl(150 60% 54%)' }} />
          </div>
          <p className="text-sm text-foreground font-medium mb-1">הבקשה נשלחה</p>
          <p className="text-sm text-muted-foreground">
            אם קיים חשבון עם כתובת זו, ישלח אליכם קישור לאיפוס הסיסמה בקרוב.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email" className="text-sm font-medium">דואר אלקטרוני</Label>
            <div className="relative">
              <Mail className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
              <Input
                id="email"
                type="email"
                autoComplete="email"
                autoFocus
                placeholder="your@email.com"
                value={email}
                onChange={e => setEmail(e.target.value)}
                dir="ltr"
                className="pr-10"
                required
              />
            </div>
          </div>
          <Button type="submit" className="w-full h-11 font-semibold gap-2" disabled={loading}>
            {loading
              ? <><Loader2 className="w-4 h-4 animate-spin" /> שולח...</>
              : 'שלח קישור לאיפוס'
            }
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}