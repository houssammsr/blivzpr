'use client';

import Link from 'next/link';
import { Logo } from '@/components/landing/logo';
import Image from 'next/image';
import { ThemeSwitcher } from '@/components/landing/theme-switcher';

export default function Footer() {
  return (
    <footer className="bg-background relative overflow-hidden">
      <div className="relative z-10 mx-auto max-w-5xl px-6">
        {/* Social links */}
        <div className="border-border border-t py-6">
          <div className="flex items-center justify-center gap-6">
            <Link
              href="https://github.com/houssammsr/blivz"
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground flex items-center gap-2 text-sm transition-colors"
            >
              <svg className="size-4" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z" />
              </svg>
              <span>Github</span>
            </Link>
            <Link
              href="https://www.linkedin.com/in/houssam-mansour-a8085033a/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground flex items-center gap-2 text-sm transition-colors"
            >
              <svg className="size-4" viewBox="0 0 24 24" fill="currentColor">
                <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
              </svg>
              <span>LinkedIn</span>
            </Link>
            <Link
              href="https://x.com/Mhoussam9"
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted-foreground hover:text-foreground flex items-center gap-2 text-sm transition-colors"
            >
              <svg className="size-4" viewBox="0 0 24 24" fill="currentColor">
                <path d="M10.488 14.651L15.25 21h7l-7.858-10.478L20.93 3h-2.65l-5.117 5.886L8.75 3h-7l7.51 10.015L2.32 21h2.65zM16.25 19L5.75 5h2l10.5 14z" />
              </svg>
              <span>X</span>
            </Link>
          </div>
        </div>

        {/* Footer content */}
        <div className="border-border border-t py-8">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-start">
            <div className="max-w-sm">
              <Logo className="h-5 w-auto" />
              <p className="text-muted-foreground mt-3 text-sm">
                blivz is backed by great people and the world&apos;s best GTM engineers, RevOps teams, and builders.
                We&apos;re building the future of GTM.
              </p>
            </div>
            <div className="max-md:text-left md:text-right">
              <div className="flex max-md:justify-start md:justify-end">
                <ThemeSwitcher />
              </div>
              <p className="text-muted-foreground mt-3 text-sm">
                &copy; 2026 Blivz. All rights reserved.
              </p>
              <p className="text-muted-foreground mt-2 flex items-center gap-2 text-sm max-md:justify-start md:justify-end">
                <span className="size-2 rounded-full bg-green-500" />
                All systems operational
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Background image with top fade */}
      <div className="relative h-64 mask-t-from-30% sm:h-80 md:h-96">
        <Image
          src="/bg-image/bg-footer-light.png"
          alt=""
          width={1920}
          height={1080}
          className="size-full object-cover object-center dark:hidden"
        />
        <Image
          src="/bg-image/bg-footer-dark.png"
          alt=""
          width={1920}
          height={1080}
          className="hidden size-full object-cover object-center dark:block"
        />
      </div>
    </footer>
  );
}
