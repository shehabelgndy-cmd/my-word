import React, { useEffect } from 'react';
import { X, ChevronRight, ChevronLeft } from 'lucide-react';
import type { MomentItem } from '../types';

interface LightboxModalProps {
  moment: MomentItem | null;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  hasMultiple: boolean;
}

export const LightboxModal: React.FC<LightboxModalProps> = ({
  moment,
  onClose,
  onPrev,
  onNext,
  hasMultiple,
}) => {
  useEffect(() => {
    if (!moment) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') onPrev();
      if (e.key === 'ArrowLeft') onNext();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [moment, onClose, onPrev, onNext]);

  if (!moment) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#120E0C]/95 backdrop-blur-sm flex flex-col items-center justify-center p-6 md:p-12"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="عرض الذكرى"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="إغلاق"
        className="absolute top-6 left-6 w-11 h-11 flex items-center justify-center text-[#FAF8F5]/80 hover:text-[#FAF8F5] transition-colors cursor-pointer"
      >
        <X className="w-6 h-6" strokeWidth={1.5} />
      </button>

      {hasMultiple && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPrev();
            }}
            aria-label="السابق"
            className="absolute right-4 md:right-8 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center text-[#FAF8F5]/70 hover:text-[#FAF8F5] transition-colors cursor-pointer"
          >
            <ChevronRight className="w-7 h-7" strokeWidth={1.25} />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onNext();
            }}
            aria-label="التالي"
            className="absolute left-4 md:left-8 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center text-[#FAF8F5]/70 hover:text-[#FAF8F5] transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-7 h-7" strokeWidth={1.25} />
          </button>
        </>
      )}

      <div
        className="max-w-4xl w-full flex flex-col items-center gap-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="max-h-[72vh] w-full flex items-center justify-center overflow-hidden">
          {moment.mediaType === 'video' ? (
            <video
              src={moment.mediaUrl}
              autoPlay
              loop
              controls
              playsInline
              className="max-h-[72vh] w-auto max-w-full object-contain"
            />
          ) : (
            <img
              src={moment.mediaUrl}
              alt={moment.caption || 'ذكرى'}
              referrerPolicy="no-referrer"
              className="max-h-[72vh] w-auto max-w-full object-contain"
            />
          )}
        </div>

        {moment.caption && (
          <p className="font-poetic text-xl md:text-2xl text-[#FAF8F5]/95 text-center leading-[1.9] max-w-2xl">
            {moment.caption}
          </p>
        )}
      </div>
    </div>
  );
};
