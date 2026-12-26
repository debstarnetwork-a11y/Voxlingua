import { useEffect, useRef, useState } from 'react';

interface PlaybackLifecycleOptions {
  isPlaying: boolean;
  isPaused: boolean;
  keepScreenAwake: boolean;
  title: string;
  artist: string;
  album: string;
  artworkUrl?: string;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onPrevious?: () => void;
  onNext?: () => void;
  onPersistPosition?: () => void;
}

export interface PlaybackLifecycleState {
  wakeLockSupported: boolean;
  wakeLockActive: boolean;
  wakeLockNotice: string | null;
  mediaSessionSupported: boolean;
  backgroundPauseNote: string | null;
  clearBackgroundPauseNote: () => void;
}

/**
 * Shared playback lifecycle manager for Screen Wake Lock (keeping the display
 * awake while reading aloud), Media Session lock-screen metadata/controls, and
 * exact-spot resume recovery if the browser suspends Web Speech on screen lock.
 */
export function usePlaybackLifecycle(
  options: PlaybackLifecycleOptions
): PlaybackLifecycleState {
  const {
    isPlaying,
    isPaused,
    keepScreenAwake,
    title,
    artist,
    album,
    artworkUrl,
  } = options;

  const wakeLockSupported =
    typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  const mediaSessionSupported =
    typeof navigator !== 'undefined' && 'mediaSession' in navigator;

  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [wakeLockNotice, setWakeLockNotice] = useState<string | null>(null);
  const [backgroundPauseNote, setBackgroundPauseNote] = useState<string | null>(null);

  const wakeSentinelRef = useRef<WakeLockSentinel | null>(null);
  const hiddenWhilePlayingRef = useRef(false);
  const handlersRef = useRef(options);
  handlersRef.current = options;

  const releaseWakeLock = async () => {
    const sentinel = wakeSentinelRef.current;
    wakeSentinelRef.current = null;
    if (sentinel) {
      try {
        await sentinel.release();
      } catch {
        // Ignore already-released sentinel
      }
    }
    setWakeLockActive(false);
  };

  const acquireWakeLock = async () => {
    if (!wakeLockSupported || !keepScreenAwake || !isPlaying || isPaused) {
      return;
    }
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
      return;
    }
    try {
      if (wakeSentinelRef.current && !wakeSentinelRef.current.released) {
        setWakeLockActive(true);
        return;
      }
      const sentinel = await navigator.wakeLock.request('screen');
      wakeSentinelRef.current = sentinel;
      setWakeLockActive(true);
      setWakeLockNotice(null);
      sentinel.addEventListener('release', () => {
        if (wakeSentinelRef.current === sentinel) {
          wakeSentinelRef.current = null;
        }
        setWakeLockActive(false);
      });
    } catch (err) {
      setWakeLockActive(false);
      const msg = err instanceof Error ? err.message : 'Screen wake lock unavailable';
      setWakeLockNotice(
        `Wake lock could not engage (${msg}); browser power rules may dim or lock the screen.`
      );
    }
  };

  // Manage Screen Wake Lock around playback state
  useEffect(() => {
    if (isPlaying && !isPaused && keepScreenAwake) {
      setBackgroundPauseNote(null);
      void acquireWakeLock();
    } else {
      void releaseWakeLock();
    }
    return () => {
      void releaseWakeLock();
    };
  }, [isPlaying, isPaused, keepScreenAwake]);

  // Re-acquire Wake Lock and preserve exact position across visibility/screen lock
  useEffect(() => {
    const handleVisibilityChange = () => {
      const h = handlersRef.current;
      if (document.visibilityState === 'hidden') {
        if (h.isPlaying && !h.isPaused) {
          hiddenWhilePlayingRef.current = true;
          h.onPersistPosition?.();
        }
        return;
      }

      // Returned to visible
      if (h.isPlaying && !h.isPaused) {
        if (h.keepScreenAwake) {
          void acquireWakeLock();
        }
        if (hiddenWhilePlayingRef.current) {
          hiddenWhilePlayingRef.current = false;
          window.setTimeout(() => {
            const latest = handlersRef.current;
            if (
              latest.isPlaying &&
              !latest.isPaused &&
              typeof window !== 'undefined' &&
              'speechSynthesis' in window &&
              !window.speechSynthesis.speaking &&
              !window.speechSynthesis.pending
            ) {
              latest.onPause();
              setBackgroundPauseNote(
                'Device screen lock paused Web Speech synthesis — position saved. Tap Resume (or lock-screen Play) to continue from this exact spot.'
              );
            }
          }, 300);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () =>
      document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  // Sync Media Session metadata & action handlers
  useEffect(() => {
    if (!mediaSessionSupported) return;

    try {
      const resolvedArtwork = artworkUrl
        ? [
            {
              src: artworkUrl,
              sizes: '512x512',
              type: artworkUrl.endsWith('.png') ? 'image/png' : 'image/jpeg',
            },
          ]
        : [
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
            },
          ];

      navigator.mediaSession.metadata = new MediaMetadata({
        title,
        artist,
        album,
        artwork: resolvedArtwork,
      });

      navigator.mediaSession.playbackState =
        isPlaying && !isPaused ? 'playing' : isPaused ? 'paused' : 'none';
    } catch {
      // Some desktop webviews throw on MediaMetadata construction
    }
  }, [mediaSessionSupported, title, artist, album, artworkUrl, isPlaying, isPaused]);

  useEffect(() => {
    if (!mediaSessionSupported) return;

    const actions: Array<[MediaSessionAction, MediaSessionActionHandler | null]> = [
      ['play', () => handlersRef.current.onPlay()],
      ['pause', () => handlersRef.current.onPause()],
      ['stop', () => handlersRef.current.onStop()],
      [
        'previoustrack',
        handlersRef.current.onPrevious ? () => handlersRef.current.onPrevious?.() : null,
      ],
      [
        'nexttrack',
        handlersRef.current.onNext ? () => handlersRef.current.onNext?.() : null,
      ],
    ];

    for (const [action, handler] of actions) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported MediaSessionAction in specific browsers
      }
    }

    return () => {
      for (const [action] of actions) {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch {
          // Ignore
        }
      }
    };
  }, [mediaSessionSupported]);

  return {
    wakeLockSupported,
    wakeLockActive,
    wakeLockNotice,
    mediaSessionSupported,
    backgroundPauseNote,
    clearBackgroundPauseNote: () => setBackgroundPauseNote(null),
  };
}
