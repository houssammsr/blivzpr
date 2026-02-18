import React from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/landing/ui/button';
import { HeroHeader } from '../header';

export default function HeroSection() {
  return (
    <>
      <HeroHeader />
      <main>
        <section className="bg-background">
          <div className="flex min-h-[60vh] items-center justify-center pt-40 pb-16">
            <div className="flex flex-col items-center">
              <h1 className="font-serif text-3xl font-medium text-balance text-center sm:text-4xl md:text-5xl">
                Customizable Open-source<br />alternative to Clay
              </h1>
              <p className="mt-4 max-w-2xl text-center text-base text-muted-foreground">
                blivz is an open-source, customizable tool for data enrichment, lead generation, and GTM workflows. Designed for modern GTM engineers, RevOps teams, and builders already using AI tools like Claude Code for workflow automation. Run locally and fully customize your stack and GTM motion.
              </p>
              <div className="mt-6 flex items-center gap-3">
                <Button asChild variant="outline" className="pr-1.5">
                  <Link href="https://github.com/houssammsr/blivz" target="_blank" rel="noopener noreferrer">
                    <svg className="size-4" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z" />
                    </svg>
                    <span className="text-nowrap">GitHub</span>
                    <ChevronRight className="opacity-50" />
                  </Link>
                </Button>
                <Button asChild className="pr-1.5">
                  <Link href="/sign-up">
                    <span className="text-nowrap">Get Started</span>
                    <ChevronRight className="opacity-50" />
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
