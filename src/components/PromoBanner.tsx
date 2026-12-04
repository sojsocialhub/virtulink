'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';

const slides = [
  { image: '/promo-1.jpg', href: '/purchase/verified-logs', alt: 'Verified Logs Promo' },
  { image: '/promo-2.jpg', href: '/purchase/verified-logs', alt: 'Marketplace for Secure Logs Promo' },
];

export default function PromoBanner() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => {
      setIndex((i) => (i + 1) % slides.length);
    }, 6000);
    return () => clearInterval(id);
  }, [paused]);

  const next = () => setIndex((i) => (i + 1) % slides.length);
  const prev = () => setIndex((i) => (i - 1 + slides.length) % slides.length);
  const slide = slides[index];

  return (
    <div
      className="relative overflow-hidden rounded-2xl bg-slate-950 shadow-xl"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
    >
      <Link href={slide.href} className="block aspect-[3/2] w-full sm:aspect-auto sm:h-[450px]">
        <img
          src={slide.image}
          alt={slide.alt}
          className="h-full w-full object-cover"
        />
      </Link>

      <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full bg-black/40 px-3 py-1.5 backdrop-blur-sm">
        <button
          type="button"
          onClick={prev}
          aria-label="Previous slide"
          className="text-white/80 transition hover:text-white"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-label={paused ? 'Play' : 'Pause'}
          className="text-white/80 transition hover:text-white"
        >
          {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={next}
          aria-label="Next slide"
          className="text-white/80 transition hover:text-white"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      <div className="absolute bottom-1.5 left-1/2 flex -translate-x-1/2 gap-2">
        {slides.map((s, i) => (
          <button
            key={s.image}
            type="button"
            onClick={() => setIndex(i)}
            aria-label={`Go to slide ${i + 1}`}
            className={
              i === index
                ? 'h-1.5 w-5 rounded-full bg-white transition-all'
                : 'h-1.5 w-1.5 rounded-full bg-white/50 transition-all'
            }
          />
        ))}
      </div>
    </div>
  );
}
