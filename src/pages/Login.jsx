import { useState } from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Eye, EyeOff, Shield, Loader2, Mail, Lock, UserPlus, KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import AuthLayout from '@/components/AuthLayout';
import GoogleIcon from '@/components/GoogleIcon';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await base44.auth.loginViaEmailPassword(email, password);
      window.location.href = '/';
    } catch (err) {
      setError(err.message || 'פרטי הכניסה שגויים. נסו שוב.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = () => {
    base44.auth.loginWithProvider('google', '/');
  };

  return (
    <AuthLayout
      icon={Shield}
      title="Shanan Assist"
      subtitle="כניסה לחשבון קיים"
      footer={
        <span>
          אין לכם חשבון?{' '}
          <Link to="/register" className="text-primary font-semibold hover:underline">
            הרשמה לבדיקה
          </Link>
        </span>
      }
    >
      {/* Tester notice */}
      <div
        className="rounded-xl px-4 py-3 mb-5 text-sm text-center"
        style={{
          color: 'hsl(200 70% 62%)',
          background: 'hsl(200 70% 52% / 0.1)',
          border: '1px solid hsl(200 70% 52% / 0.2)',
        }}
      >
        קיבלתם קישור לבדיקה?{' '}
        <Link to="/register" className="font-semibold underline" style={{ color: 'hsl(200 70% 68%)' }}>
          הירשמו כאן
        </Link>{' '}
        — אין צורך בסיסמה ממנהל המערכת
      </div>

      {/* Google login — shown, graceful failure if unavailable */}
      <Button
        type="button"
        variant="outline"
        className="w-full h-11 text-sm font-medium mb-4 gap-2"
        onClick={handleGoogle}
      >
        <GoogleIcon className="w-4 h-4" />
        כניסה עם Google
      </Button>

      <div className="relative mb-4">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-border" />
        </div>
        <div className="relative flex justify-center text-xs">
          <span className="px-3 text-muted-foreground" style={{ background: 'hsl(var(--card))' }}>
            או עם דואר אלקטרוני
          </span>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="email" className="text-sm font-medium">דואר אלקטרוני</Label>
          <div className="relative">
            <Mail className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            <Input
              id="email"
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="your@email.com"
              dir="ltr"
              required
              autoComplete="email"
              className="pr-10"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password" className="text-sm font-medium">סיסמה</Label>
            <Link to="/forgot-password" className="text-xs text-muted-foreground hover:text-primary transition-colors">
              שכחתי סיסמה
            </Link>
          </div>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              dir="ltr"
              required
              autoComplete="current-password"
              className="pl-10"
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

        {error && (
          <div className="rounded-lg px-3 py-2 text-sm text-center" style={{ color: 'hsl(0 65% 62%)', background: 'hsl(0 65% 55% / 0.1)', border: '1px solid hsl(0 65% 55% / 0.25)' }}>
            {error}
          </div>
        )}

        <Button type="submit" disabled={loading} className="w-full gap-2 h-11 font-semibold">
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
          {loading ? 'מתחבר...' : 'כניסה'}
        </Button>
      </form>
    </AuthLayout>
  );
}