'use client';

import { useState, useRef, useEffect } from 'react';
import Image from 'next/image';
import MuxPlayer from '@mux/mux-player-react';

const PLAYBACK_ID = '59afcsGtWAHqbKPXlpbKTyJKH6K00HfOOnyE1hk1L00Qs';

export function DemoShowcase() {
  const [videoOpen, setVideoOpen] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);
  const thumbnailRef = useRef<HTMLDivElement>(null);
  const [animRect, setAnimRect] = useState<DOMRect | null>(null);

  const handlePlay = () => {
    if (thumbnailRef.current) {
      setAnimRect(thumbnailRef.current.getBoundingClientRect());
    }
    setVideoOpen(true);
  };

  const handleClose = () => {
    setVideoOpen(false);
  };

  // Close on escape
  useEffect(() => {
    if (!videoOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [videoOpen]);

  return (
    <>
      <section className="w-full py-8 md:py-16">
        <div className="mx-auto max-w-7xl px-4">
          <div className="relative overflow-hidden rounded-lg bg-[#f5f3ef] dark:bg-[#1e1c18]">
            {/* Background images */}
            <Image
              src="/bg-image/bg-demo-light.png"
              alt=""
              fill
              className="object-cover object-center dark:hidden"
            />
            <Image
              src="/bg-image/bg-demo-dark.png"
              alt=""
              fill
              className="hidden object-cover object-center dark:block"
            />

            {/* Content */}
            <div className="relative z-10 p-4 md:p-8 lg:p-10">
              {/* macOS Window */}
              <div
                ref={thumbnailRef}
                className="relative mx-auto max-w-5xl overflow-hidden rounded-xl border border-[#d8d6d0]/50 bg-[#faf8f4]/80 shadow-2xl backdrop-blur-md dark:border-[#3a3632]/50 dark:bg-[#1a1816]/80"
              >
                {/* Title bar */}
                <div className="flex h-8 items-center justify-between border-b border-[#d8d6d0]/60 bg-[#e5e3df]/90 px-3 dark:border-[#3a3632]/60 dark:bg-[#1c1a16]/90">
                  <div className="flex items-center gap-1.5">
                    <div className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
                    <div className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
                    <div className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
                  </div>
                  <span className="text-xs text-[#6a6860] dark:text-[#9a9890]">Blivz</span>
                  <div className="w-[44px]" />
                </div>

                {/* Screenshot */}
                <div className="relative">
                  <Image
                    src="/opensource-landing/demo-landing-light.png"
                    alt="Blivz demo"
                    width={1920}
                    height={1080}
                    className="w-full dark:hidden"
                    priority
                  />
                  <Image
                    src="/opensource-landing/demo-landing-dark.png"
                    alt="Blivz demo"
                    width={1920}
                    height={1080}
                    className="hidden w-full dark:block"
                    priority
                  />

                  {/* Play button overlay */}
                  <button
                    onClick={handlePlay}
                    className="absolute inset-0 flex cursor-pointer items-center justify-center bg-black/0 transition-colors duration-300 hover:bg-black/10"
                  >
                    <div className="flex h-16 w-16 items-center justify-center rounded-full border border-white/20 bg-black/50 shadow-2xl backdrop-blur-sm transition-transform duration-300 hover:scale-110 sm:h-20 sm:w-20">
                      <svg
                        className="ml-1 h-7 w-7 text-white sm:h-8 sm:w-8"
                        viewBox="0 0 24 24"
                        fill="currentColor"
                      >
                        <path d="M8 5v14l11-7z" />
                      </svg>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Video overlay */}
      {videoOpen && (
        <div
          ref={overlayRef}
          onClick={e => {
            if (e.target === overlayRef.current) handleClose();
          }}
          className="animate-in fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm duration-200 md:p-8"
        >
          {/* Close button */}
          <button
            onClick={handleClose}
            className="absolute top-4 right-4 z-10 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
          >
            <svg
              className="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>

          {/* Video container */}
          <div className="animate-in zoom-in-95 w-full max-w-5xl overflow-hidden rounded-xl shadow-2xl duration-300">
            <MuxPlayer
              playbackId={PLAYBACK_ID}
              autoPlay
              metadata={{
                video_title: 'Blivz Demo',
                viewer_user_id: 'landing-page',
              }}
              style={{ width: '100%', aspectRatio: '16/9' }}
              accentColor="#579259"
            />
          </div>
        </div>
      )}
    </>
  );
}
