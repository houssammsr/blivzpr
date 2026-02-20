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
              <a
                href="https://www.producthunt.com/products/blivz?embed=true&utm_source=badge-featured&utm_medium=badge&utm_campaign=badge-open-blivz"
                target="_blank"
                rel="noopener noreferrer"
                className="mb-6"
              >
                <img
                  alt="Open blivz - Customizable Open-source alternative to Clay | Product Hunt"
                  width={250}
                  height={54}
                  src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1081286&theme=light&t=1771409047855"
                />
              </a>
              <h1 className="font-serif text-3xl font-medium text-balance text-center sm:text-4xl md:text-5xl">
                Every GTM data point imaginable,<br />in one place.
              </h1>
              <div className="mt-6 flex items-center gap-3">
                <Button asChild variant="outline" className="pr-1.5">
                  <Link href="/sign-in">
                    <span className="text-nowrap">Login</span>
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
