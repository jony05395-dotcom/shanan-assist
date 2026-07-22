import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { UserPlus, Mail, Lock, Loader2, Eye, EyeOff, CheckCircle2 } from 'lucide-react';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import AuthLayout from '@/components/AuthLayout';
import GoogleIcon from '@/components/GoogleIcon';

export default function Register() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showOtp, setShowOtp] = useState(false);
  const [otpCode, setOtpCode] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('הסיסמאות אינן תואמות.');
      return;
    }
    if (password.length < 6) {
      setError('הסיסמה חייבת להכיל לפחות 6 תווים.');
      return;
    }
    setLoading(true);
    try {
      await base44.auth.register({ email, password });
      setShowOtp(true);
    } catch (err) {
      setError(err.message || 'ההרשמה נכשלה. ייתכן שכתובת המייל כבר רשומה.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async () => {
    setError('');
    setLoading(true);
    try {
      const result = await base44.auth.verifyOtp({ email, otpCode });
      if (result?.access_token) {
        base44.auth.setToken(result.access_token);
      }
      window.location.href = '/';
    } catch (err) {
      setError(err.message || 'קוד האימות שגוי. נסו שוב.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setError('');
    try {
      await base44.auth.resendOtp(email);
    } catch (err) {
      setError(err.message || 'שליחת הקוד נכשלה.');
    }
  };

  const handleGoogle = () => {
    base44.auth.loginWithProvider('google', '/');
  };

  // OTP verification step
  if (showOtp) {
    return (
      <AuthLayout
        icon={Mail}
        title="אימות כתובת המייל"
        subtitle={`שלחנו קוד אימות לכתובת ${email}. הזינו אותו כאן.`}
        footer={
          <span>
            חזרה להתחברות?{' '}
            <Link to="/login" className="text-primary font-semibold hover:underline">
              כניסה
            </Link>
          </span>
        }
      >
        {error && (
          <div className="mb-4 rounded-lg px-3 py-2 text-sm text-center" style={{ color: 'hsl(0 65% 62%)', background: 'hsl(0 65% 55% / 0.1)', border: '1px solid hsl(0 65% 55% / 0.25)' }}>
            {error}
          </div>
        )}

        <p className="text-sm text-muted-foreground text-center mb-5">
          בדקו את תיבת הדואר הנכנס (וגם תיקיית ה-spam).
        </p>

        <div className="flex justify-center mb-6" dir="ltr">
          <InputOTP
            maxLength={6}
            value={otpCode}
            onChange={setOtpCode}
            autoFocus
            autoComplete="one-time-code"
          >
            <InputOTPGroup>
              <InputOTPSlot index={0} />
              <InputOTPSlot index={1} />
              <InputOTPSlot index={2} />
              <InputOTPSlot index={3} />
              <InputOTPSlot index={4} />
              <InputOTPSlot index={5} />
            </InputOTPGroup>
          </InputOTP>
        </div>

        <Button
          className="w-full h-11 font-semibold gap-2"
          onClick={handleVerify}
          disabled={loading || otpCode.length < 6}
        >
          {loading
            ? <><Loader2 className="w-4 h-4 animate-spin" /> מאמת...</>
            : <><CheckCircle2 className="w-4 h-4" /> אימות וכניסה</>
          }
        </Button>

        <p className="text-center text-sm text-muted-foreground mt-4">
          לא קיבלתם קוד?{' '}
          <button onClick={handleResend} className="text-primary font-semibold hover:underline">
            שלח שוב
          </button>
        </p>
      </AuthLayout>
    );
  }

  // Registration form
  return (
    <AuthLayout
      icon={UserPlus}
      title="הרשמה לבדיקה"
      subtitle="כדי לבדוק את האפליקציה, הזינו כתובת מייל ובחרו סיסמה אישית. אין צורך לקבל סיסמה ממנהל האפליקציה."
      footer={
        <span>
          יש לכם כבר חשבון?{' '}
          <Link to="/login" className="text-primary font-semibold hover:underline">
            כניסה למשתמש קיים
          </Link>
        </span>
      }
    >
      {/* Google option */}
      <Button
        type="button"
        variant="outline"
        className="w-full h-11 text-sm font-medium mb-4 gap-2"
        onClick={handleGoogle}
      >
        <GoogleIcon className="w-4 h-4" />
        הרשמה עם Google
      </Button>

      <div className="relative mb-4">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-border" />
        </div>
        <div className="relative flex justify-center text-xs">
          <span className="px-3 text-muted-foreground" style={{ background: 'hsl(var(--card))' }}>
            או עם דואר אלקטרוני וסיסמה
          </span>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-lg px-3 py-2 text-sm text-center" style={{ color: 'hsl(0 65% 62%)', background: 'hsl(0 65% 55% / 0.1)', border: '1px solid hsl(0 65% 55% / 0.25)' }}>
          {error}
        </div>
      )}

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

        <div className="space-y-1.5">
          <Label htmlFor="password" className="text-sm font-medium">
            סיסמה אישית{' '}
            <span className="text-muted-foreground font-normal text-xs">(לפחות 6 תווים)</span>
          </Label>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="••••••••"
              value={password}
              onChange={e => setPassword(e.target.value)}
              dir="ltr"
              className="pl-10"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
              aria-label={showPassword ? 'הסתר סיסמה' : 'הצג סיסמה'}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="confirm" className="text-sm font-medium">אימות סיסמה</Label>
          <div className="relative">
            <Lock className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            <Input
              id="confirm"
              type="password"
              autoComplete="new-password"
              placeholder="••••••••"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              dir="ltr"
              className="pr-10"
              required
            />
          </div>
        </div>

        <Button type="submit" className="w-full h-11 font-semibold gap-2" disabled={loading}>
          {loading
            ? <><Loader2 className="w-4 h-4 animate-spin" /> יוצר חשבון...</>
            : <><UserPlus className="w-4 h-4" /> הרשמה</>
          }
        </Button>
      </form>
    </AuthLayout>
  );
}