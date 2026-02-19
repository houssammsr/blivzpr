import HeroSection from '@/components/landing/landing-opensource/hero-section';
import { DemoShowcase } from '@/components/landing/landing-opensource/demo-showcase';
import Footer from '@/components/landing/footer';
import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'blivz - Data Enrichment & Prospecting Platform',
  description:
    'blivz is a data enrichment and prospecting platform for Go-To-Market teams. Upload your data, enrich it with AI-powered agents and 75+ data providers, and act on it.',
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
