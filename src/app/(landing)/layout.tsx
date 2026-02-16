'use client';

export default function LandingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-theme="veil" className="bg-background text-foreground min-h-screen">
      {children}
    </div>
  );
}
