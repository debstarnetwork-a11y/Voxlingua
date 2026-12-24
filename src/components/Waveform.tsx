import React from 'react';

interface WaveformProps {
  isPlaying: boolean;
  bars?: number;
  className?: string;
}

export const Waveform: React.FC<WaveformProps> = ({
  isPlaying,
  bars = 12,
  className = '',
}) => {
  const heights = [38, 65, 92, 54, 100, 74, 42, 88, 62, 95, 48, 70];

  return (
    <div
      className={`inline-flex items-center gap-1 h-7 ${className}`}
      aria-label={isPlaying ? 'Audio playing waveform' : 'Audio paused'}
      role="img"
    >
      {Array.from({ length: bars }).map((_, idx) => {
        const h = heights[idx % heights.length];
        const isOrange = idx % 4 === 1;
        return (
          <span
            key={idx}
            style={{
              height: `${h}%`,
              animationDelay: `${idx * 75}ms`,
            }}
            className={`w-1 rounded-full transition-transform duration-200 ${
              isOrange
                ? 'bg-orange-500'
                : idx % 2 === 0
                ? 'bg-blue-600'
                : 'bg-purple-600'
            } ${isPlaying ? 'animate-wave-bar' : 'scale-y-35 opacity-60'}`}
          />
        );
      })}
    </div>
  );
};
