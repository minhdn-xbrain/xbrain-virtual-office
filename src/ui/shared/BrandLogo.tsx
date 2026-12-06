import { BRAND } from '../../kernel/config/brand';

export const GAME_LOGO_URL = '/src/assets/images/xbrain_office_logo_1796519295063.jpg';

export type BrandLogoSize = 'sm' | 'md' | 'lg';

const SIZE_CLASSES: Record<BrandLogoSize, string> = {
  sm: 'h-7 w-7 rounded-lg',
  md: 'h-9 w-9 rounded-xl',
  lg: 'h-12 w-12 rounded-xl',
};

export interface BrandLogoProps {
  size?: BrandLogoSize;
  isDark?: boolean;
  /** When true, marks the image decorative (use when brand name text is rendered immediately beside it). */
  decorative?: boolean;
  className?: string;
}

/**
 * Official XBrain Office 3D isometric voxel game logo icon.
 */
export function BrandLogo({
  size = 'md',
  isDark = false,
  decorative = false,
  className = '',
}: BrandLogoProps) {
  return (
    <img
      src={GAME_LOGO_URL}
      alt={decorative ? '' : `Logo ${BRAND.name}`}
      aria-hidden={decorative ? true : undefined}
      referrerPolicy="no-referrer"
      draggable={false}
      data-testid="brand-logo-icon"
      className={`shrink-0 object-cover shadow-sm ring-1 ${
        isDark ? 'ring-slate-500/50' : 'ring-[#D8BB8E]/70'
      } ${SIZE_CLASSES[size]} ${className}`}
    />
  );
}
