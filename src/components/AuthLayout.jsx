import React from "react";
import { Shield } from "lucide-react";

export default function AuthLayout({ icon: Icon, title, subtitle, footer, children }) {
  return (
    <div
      className="min-h-screen flex items-center justify-center px-4"
      dir="rtl"
      style={{
        background: 'hsl(222 22% 6%)',
        backgroundImage: 'radial-gradient(ellipse 60% 40% at 50% 0%, hsl(232 80% 62% / 0.08) 0%, transparent 70%)',
      }}
    >
      <div className="w-full max-w-md">
        {/* Brand header */}
        <div className="text-center mb-8">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4"
            style={{
              background: 'linear-gradient(135deg, hsl(232 80% 62%), hsl(262 60% 62%))',
              boxShadow: '0 0 28px hsl(232 80% 62% / 0.35), 0 8px 24px rgba(0,0,0,0.4)',
            }}
          >
            <Icon className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
          {subtitle && <p className="text-sm text-muted-foreground mt-2 leading-relaxed">{subtitle}</p>}
        </div>

        {/* Card */}
        <div
          className="rounded-2xl border border-border p-7"
          style={{
            background: 'hsl(var(--card))',
            boxShadow: '0 8px 48px rgba(0,0,0,0.5)',
          }}
        >
          {children}
        </div>

        {footer && (
          <p className="text-center text-sm text-muted-foreground mt-5">{footer}</p>
        )}
      </div>
    </div>
  );
}