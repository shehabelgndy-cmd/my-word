import React, { useEffect, useRef, useState } from 'react';
import type { SongItem } from '../types';

interface AudioPlayerBarProps {
  songs: SongItem[];
  entranceTriggerCount: number;
  isPaused?: boolean;
}

export const AudioPlayerBar: React.FC<AudioPlayerBarProps> = ({
  songs,
  entranceTriggerCount,
  isPaused = false,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [needsGesture, setNeedsGesture] = useState(false);

  // Pick active song index whenever songs update
  useEffect(() => {
    if (songs.length === 0) return;
    const activeIdx = songs.findIndex((s) => s.isActive);
    setCurrentIndex(activeIdx >= 0 ? activeIdx : 0);
  }, [songs]);

  const currentSong = songs[currentIndex] || null;

  // Attempt playback on song load, entrance gesture, or when leaving admin
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentSong?.audioUrl) return;

    if (isPaused) {
      audio.pause();
      return;
    }

    audio.volume = 0.7;
    const playPromise = audio.play();
    if (playPromise !== undefined) {
      playPromise
        .then(() => {
          setNeedsGesture(false);
        })
        .catch(() => {
          setNeedsGesture(true);
        });
    }
  }, [currentSong?.audioUrl, entranceTriggerCount, isPaused]);

  // If browser blocked autoplay, start invisibly on first interaction anywhere
  useEffect(() => {
    if (!needsGesture || isPaused || !currentSong?.audioUrl) return;

    const resumeOnFirstTouch = () => {
      const audio = audioRef.current;
      if (!audio) return;
      audio
        .play()
        .then(() => {
          setNeedsGesture(false);
        })
        .catch(() => {});
    };

    window.addEventListener('pointerdown', resumeOnFirstTouch, { once: true });
    window.addEventListener('touchstart', resumeOnFirstTouch, { once: true });
    window.addEventListener('keydown', resumeOnFirstTouch, { once: true });

    return () => {
      window.removeEventListener('pointerdown', resumeOnFirstTouch);
      window.removeEventListener('touchstart', resumeOnFirstTouch);
      window.removeEventListener('keydown', resumeOnFirstTouch);
    };
  }, [needsGesture, isPaused, currentSong?.audioUrl]);

  if (!currentSong) return null;

  const nextSong = () => {
    if (songs.length <= 1) return;
    setCurrentIndex((prev) => (prev + 1) % songs.length);
  };

  return (
    <audio
      ref={audioRef}
      src={currentSong.audioUrl}
      loop={songs.length === 1}
      onEnded={() => {
        if (songs.length > 1) {
          nextSong();
        }
      }}
      preload="auto"
      className="hidden"
      aria-hidden="true"
    />
  );
};
