import HeroSection from '@/components/landing/landing-opensource/hero-section';
import { DemoShowcase } from '@/components/landing/landing-opensource/demo-showcase';
import Footer from '@/components/landing/footer';
import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'BlivzList - Clay, Free and Opensource',
  description:
    'Clay, Free and Opensource. Build AI-powered web apps with seamless integrations.',
};

export default function LandingPage() {
  return (
    <>
      <HeroSection />
      <DemoShowcase />
      <Footer />
    </>
  );
}
