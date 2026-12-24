import React from 'react';

export type BrandMarkVariant = 'header' | 'footer-dark' | 'admin-light' | 'icon';

interface BrandMarkProps {
  variant?: BrandMarkVariant;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const ASSET_MAP: Record<BrandMarkVariant, { src: string; alt: string }> = {
  header: {
    src: '/brand/VoxLingua_Horizontal_Lockup.png',
    alt: 'VoxLingua',
  },
  'footer-dark': {
    src: '/brand/VoxLingua_White_Monochrome.png',
    alt: 'VoxLingua',
  },
  'admin-light': {
    src: '/brand/VoxLingua_Dark_Monochrome.png',
    alt: 'VoxLingua',
  },
  icon: {
    src: '/brand/VoxLingua_App_Icon.png',
    alt: 'VoxLingua icon',
  },
};

export const BrandMark: React.FC<BrandMarkProps> = ({
  variant = 'header',
  size = 'md',
  className = '',
}) => {
  const asset = ASSET_MAP[variant];

  if (variant === 'icon') {
    const iconDims =
      size === 'sm' ? 'h-8 w-8' : size === 'lg' ? 'h-14 w-14' : 'h-10 w-10';
    return (
      <img
        src={asset.src}
        alt={asset.alt}
        className={`${iconDims} shrink-0 object-contain select-none ${className}`}
      />
    );
  }

  const lockupHeight =
    size === 'sm' ? 'h-7 w-auto' : size === 'lg' ? 'h-11 w-auto' : 'h-9 w-auto';

  return (
    <img
      src={asset.src}
      alt={asset.alt}
      className={`${lockupHeight} shrink-0 object-contain select-none ${className}`}
    />
  );
};
