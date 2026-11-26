import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Volume2, VolumeX, Heart } from 'lucide-react';
import type { MomentItem } from '../types';

interface GalleryCardProps {
  moment: MomentItem;
  onExpand: (moment: MomentItem) => void;
}

export const GalleryCard: React.FC<GalleryCardProps> = ({ moment, onExpand }) => {
  const [isRevealed, setIsRevealed] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [mediaError, setMediaError] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (moment.mediaType !== 'video' || !videoRef.current) return;
    const videoEl = videoRef.current;
    videoEl.muted = isMuted;
    const playPromise = videoEl.play();
    if (playPromise !== undefined) {
      playPromise.catch(() => {
        // Fallback: ensure muted autoplay succeeds if unmuted was blocked
        videoEl.muted = true;
        setIsMuted(true);
        videoEl.play().catch(() => {});
      });
    }
  }, [moment.mediaType, moment.mediaUrl, isMuted]);

  const aspectClass =
    moment.aspectRatio === 'portrait'
      ? 'aspect-[3/4]'
      : moment.aspectRatio === 'square'
        ? 'aspect-square'
        : 'aspect-[4/3]';

  const subtleWhisper =
    moment.hint?.trim() ||
    (moment.caption
      ? moment.caption.split(' ').slice(0, 4).join(' ') + '…'
      : '');

  const handleCardTap = () => {
    setIsRevealed((prev) => !prev);
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!videoRef.current) return;
    const nextMuted = !isMuted;
    videoRef.current.muted = nextMuted;
    setIsMuted(nextMuted);
    if (!nextMuted) {
      videoRef.current.play().catch(() => {});
    }
  };

  const handleExpandClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onExpand(moment);
  };

  return (
    <article
      className="group relative w-full overflow-hidden cursor-pointer select-none bg-[#EFECE6]"
      onMouseEnter={() => setIsRevealed(true)}
      onMouseLeave={() => setIsRevealed(false)}
      onClick={handleCardTap}
      role="button"
      tabIndex={0}
      aria-label={moment.caption || 'لحظة خاصة'}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleCardTap();
        }
      }}
    >
      <div className={`relative w-full ${aspectClass} overflow-hidden`}>
        {mediaError ? (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#F3EFEA] via-[#EAE3DA] to-[#DFD5C9] p-8 text-center">
            <Heart className="w-6 h-6 text-[#9D5C63]/60 mb-3" strokeWidth={1.25} />
            <p className="font-poetic text-lg text-[#544B45] leading-relaxed max-w-xs">
              {moment.caption || 'ذكرى محفوظة في القلب'}
            </p>
          </div>
        ) : moment.mediaType === 'video' ? (
          <video
            ref={videoRef}
            src={moment.mediaUrl}
            autoPlay
            loop
            muted={isMuted}
            playsInline
            preload="auto"
            onError={() => setMediaError(true)}
            className={`w-full h-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
              isRevealed ? 'scale-[1.035]' : 'scale-100 group-hover:scale-[1.035]'
            }`}
          />
        ) : (
          <img
            src={moment.mediaUrl}
            alt={moment.caption || 'صورة من ذكرياتنا'}
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => setMediaError(true)}
            className={`w-full h-full object-cover transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
              isRevealed ? 'scale-[1.035]' : 'scale-100 group-hover:scale-[1.035]'
            }`}
          />
        )}

        {/* Whisper-faint idle hint (barely noticeable until touched/hovered) */}
        {subtleWhisper && (
          <div
            className={`pointer-events-none absolute inset-x-0 bottom-0 p-5 md:p-7 bg-gradient-to-t from-[#16110E]/30 via-transparent to-transparent transition-opacity duration-500 ${
              isRevealed ? 'opacity-0' : 'opacity-100'
            }`}
          >
            <p className="font-poetic text-sm md:text-base text-[#FAF8F5]/40 tracking-wide truncate">
              {subtleWhisper}
            </p>
          </div>
        )}

        {/* Revealed poetic message scrim on touch or hover */}
        <div
          className={`pointer-events-none absolute inset-0 bg-gradient-to-t from-[#16110E]/85 via-[#16110E]/35 to-transparent transition-opacity duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            isRevealed ? 'opacity-100' : 'opacity-0'
          }`}
        />

        <div
          className={`pointer-events-none absolute inset-x-0 bottom-0 p-6 md:p-9 transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            isRevealed
              ? 'opacity-100 translate-y-0'
              : 'opacity-0 translate-y-3'
          }`}
        >
          {moment.caption && (
            <p className="font-poetic text-lg md:text-2xl text-[#FAF8F5] leading-[1.85] text-right">
              {moment.caption}
            </p>
          )}
        </div>

        {/* Subtle action icons on reveal (expand + video sound toggle) */}
        <div
          className={`absolute top-4 left-4 flex items-center gap-2 transition-opacity duration-300 ${
            isRevealed ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          {moment.mediaType === 'video' && (
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'تشغيل صوت الفيديو' : 'كتم صوت الفيديو'}
              className="w-10 h-10 flex items-center justify-center bg-[#16110E]/45 backdrop-blur-md text-[#FAF8F5] hover:bg-[#16110E]/70 transition-colors cursor-pointer"
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          )}
          <button
            type="button"
            onClick={handleExpandClick}
            aria-label="عرض بحجم كامل"
            className="w-10 h-10 flex items-center justify-center bg-[#16110E]/45 backdrop-blur-md text-[#FAF8F5] hover:bg-[#16110E]/70 transition-colors cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </article>
  );
};
