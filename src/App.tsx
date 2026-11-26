import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Heart, Music } from 'lucide-react';
import { DEFAULT_SITE_SETTINGS } from './data/defaultMoments';
import type { MomentItem, SiteSettings, SongItem } from './types';
import { GalleryCard } from './components/GalleryCard';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import { LightboxModal } from './components/LightboxModal';
import { AdminDrawer } from './components/AdminDrawer';

export default function App() {
  const [moments, setMoments] = useState<MomentItem[]>([]);
  const [songs, setSongs] = useState<SongItem[]>([]);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [loadingGallery, setLoadingGallery] = useState(true);

  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [lightboxMoment, setLightboxMoment] = useState<MomentItem | null>(null);
  const [adminOpen, setAdminOpen] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('admin') === '1' || window.location.hash === '#admin';
  });

  const [entered, setEntered] = useState(false);
  const [entranceTriggerCount, setEntranceTriggerCount] = useState(0);

  const tapCountRef = useRef(0);
  const tapTimerRef = useRef<number | null>(null);

  const fetchPublicGallery = useCallback(async () => {
    try {
      const res = await fetch('/api/gallery');
      if (!res.ok) return;
      const data = await res.json();
      setMoments(Array.isArray(data.moments) ? data.moments : []);
      setSongs(Array.isArray(data.songs) ? data.songs : []);
      if (data.settings) {
        setSiteSettings({
          fianceeName: data.settings.fianceeName || DEFAULT_SITE_SETTINGS.fianceeName,
          heroTitle: data.settings.heroTitle || DEFAULT_SITE_SETTINGS.heroTitle,
          heroSubtitle: data.settings.heroSubtitle ?? DEFAULT_SITE_SETTINGS.heroSubtitle,
          signature: data.settings.signature || DEFAULT_SITE_SETTINGS.signature,
        });
      }
    } catch {
      // Keep graceful empty state on transient fetch issue
    } finally {
      setLoadingGallery(false);
    }
  }, []);

  useEffect(() => {
    fetchPublicGallery();
  }, [fetchPublicGallery]);

  // Secret keyboard shortcut: Ctrl+Shift+A or Alt+Shift+A
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey || e.altKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setAdminOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Split into two staggered editorial columns:
  // Right column (first in RTL): index 0, 2, 4...
  // Left column (beside it on the left in RTL): index 1, 3, 5...
  const rightColumnMoments = useMemo(
    () => moments.filter((_, i) => i % 2 === 0),
    [moments]
  );
  const leftColumnMoments = useMemo(
    () => moments.filter((_, i) => i % 2 === 1),
    [moments]
  );

  const handleSecretSignatureTap = () => {
    tapCountRef.current += 1;
    if (tapTimerRef.current) {
      window.clearTimeout(tapTimerRef.current);
    }
    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      setAdminOpen(true);
      return;
    }
    tapTimerRef.current = window.setTimeout(() => {
      tapCountRef.current = 0;
    }, 2500);
  };

  const handleEnterExperience = () => {
    setEntered(true);
    setEntranceTriggerCount((c) => c + 1);
  };

  const showEntranceVeil = songs.length > 0 && !entered && !adminOpen;

  const currentLightboxIndex = lightboxMoment
    ? moments.findIndex((m) => m.id === lightboxMoment.id)
    : -1;

  const handlePrevLightbox = () => {
    if (currentLightboxIndex < 0 || moments.length <= 1) return;
    const prevIdx = (currentLightboxIndex - 1 + moments.length) % moments.length;
    setLightboxMoment(moments[prevIdx]);
  };

  const handleNextLightbox = () => {
    if (currentLightboxIndex < 0 || moments.length <= 1) return;
    const nextIdx = (currentLightboxIndex + 1) % moments.length;
    setLightboxMoment(moments[nextIdx]);
  };

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1F1A17] flex flex-col" dir="rtl">
      {/* Gentle Romantic Entrance Veil when a song is ready */}
      {showEntranceVeil && (
        <div
          onClick={handleEnterExperience}
          className="fixed inset-0 z-40 bg-[#FAF8F5]/95 backdrop-blur-md flex flex-col items-center justify-center px-6 text-center cursor-pointer transition-opacity duration-700"
        >
          <div className="max-w-md space-y-6">
            <Music className="w-5 h-5 text-[#9D5C63] mx-auto" strokeWidth={1.25} />
            <p className="text-sm text-[#9D5C63] tracking-wide">
              {siteSettings.fianceeName}
            </p>
            <h2 className="font-poetic text-3xl md:text-4xl text-[#1F1A17] leading-[1.45] text-balance">
              {siteSettings.heroTitle}
            </h2>
            <p className="text-sm text-[#6E655F] leading-relaxed">
              اضغطي هنا للدخول والاستماع إلى أغنيتنا
            </p>
            <button
              type="button"
              onClick={handleEnterExperience}
              className="mt-2 px-8 py-3 bg-[#1F1A17] text-[#FAF8F5] text-sm tracking-wide hover:bg-[#3A312B] transition-colors cursor-pointer"
            >
              افتحي رسالتنا
            </button>
          </div>
        </div>
      )}

      {/* Hero Dedication */}
      <header className="pt-16 pb-14 md:pt-24 md:pb-20 px-6 max-w-4xl mx-auto text-center">
        <Heart className="w-4 h-4 text-[#9D5C63] mx-auto mb-5" strokeWidth={1.3} />
        {siteSettings.fianceeName && (
          <p className="text-sm md:text-base text-[#9D5C63] mb-3 tracking-wide">
            {siteSettings.fianceeName}
          </p>
        )}
        <h1 className="font-poetic text-4xl md:text-5xl lg:text-6xl text-[#1F1A17] leading-[1.35] text-balance">
          {siteSettings.heroTitle}
        </h1>
        {siteSettings.heroSubtitle && (
          <p className="text-sm md:text-base text-[#6E655F] max-w-lg mx-auto mt-5 leading-[1.85]">
            {siteSettings.heroSubtitle}
          </p>
        )}
        <div className="w-14 h-px bg-[#1F1A17]/15 mx-auto mt-10" aria-hidden="true" />
      </header>

      {/* Frameless Asymmetric Staggered 2-Column Gallery */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-6 md:px-12 pb-28">
        {loadingGallery ? (
          <div className="py-24 text-center">
            <p className="font-poetic text-lg text-[#6E655F]">لحظاتنا تُجهَّز…</p>
          </div>
        ) : moments.length === 0 ? (
          <div className="py-24 text-center max-w-md mx-auto space-y-3">
            <p className="font-poetic text-2xl text-[#1F1A17]">
              مساحتنا هادئة الآن
            </p>
            <p className="text-sm text-[#6E655F] leading-relaxed">
              في انتظار أول صورة أو فيديو يُضاف إلى حكايتنا.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 lg:gap-x-20 gap-y-16 md:gap-y-0 items-start">
            {/* Right Column (First in RTL, starts at top) */}
            <div className="flex flex-col gap-16 md:gap-24">
              {rightColumnMoments.map((moment) => (
                <GalleryCard
                  key={moment.id}
                  moment={moment}
                  onExpand={setLightboxMoment}
                />
              ))}
            </div>

            {/* Left Column (Beside it on the left in RTL, gracefully staggered downward) */}
            <div className="flex flex-col gap-16 md:gap-24 md:mt-28 lg:mt-36">
              {leftColumnMoments.map((moment) => (
                <GalleryCard
                  key={moment.id}
                  moment={moment}
                  onExpand={setLightboxMoment}
                />
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Delicate Quiet Footer (5 rapid taps on the signature opens Hidden Admin) */}
      <footer className="py-14 px-6 text-center">
        <button
          type="button"
          onClick={handleSecretSignatureTap}
          className="font-poetic text-base text-[#6E655F]/80 hover:text-[#6E655F] transition-colors select-none cursor-default focus:outline-none"
        >
          {siteSettings.signature} ♥
        </button>
      </footer>

      {/* Hidden Background Song Player */}
      <AudioPlayerBar
        songs={songs}
        entranceTriggerCount={entranceTriggerCount}
        isPaused={adminOpen}
      />

      {/* Fullscreen Lightbox */}
      <LightboxModal
        moment={lightboxMoment}
        onClose={() => setLightboxMoment(null)}
        onPrev={handlePrevLightbox}
        onNext={handleNextLightbox}
        hasMultiple={moments.length > 1}
      />

      {/* Full-Screen Hidden Admin Panel */}
      <AdminDrawer
        isOpen={adminOpen}
        onClose={() => setAdminOpen(false)}
        adminToken={adminToken}
        onTokenChange={setAdminToken}
        onDataChanged={fetchPublicGallery}
        initialSettings={siteSettings}
      />
    </div>
  );
}
