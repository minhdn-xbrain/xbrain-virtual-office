import { getAvatarPresetById, getClothingColorById } from '../../world/config/avatars';

interface AvatarPreviewSvgProps {
  presetId: string;
  clothingColorId: string;
  hasGlasses?: boolean;
  hasHeadphones?: boolean;
  size?: number;
  className?: string;
}

/**
 * Crisp geometric voxel avatar portrait matching the 3D character's hair, glasses, headphones, skin, and outfit.
 */
export function AvatarPreviewSvg({
  presetId,
  clothingColorId,
  hasGlasses,
  hasHeadphones = false,
  size = 48,
  className = '',
}: AvatarPreviewSvgProps) {
  const preset = getAvatarPresetById(presetId);
  const clothing = getClothingColorById(clothingColorId);
  const showGlasses = hasGlasses ?? preset.hasGlasses;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Clean soft backdrop */}
      <rect width="64" height="64" rx="12" fill="#eef2f6" />

      {/* Optional Headphones behind/around head */}
      {hasHeadphones && (
        <g>
          <path
            d="M15 27 C15 11, 49 11, 49 27"
            stroke="#222730"
            strokeWidth="3.5"
            strokeLinecap="round"
            fill="none"
          />
          <rect x="11" y="23" width="6" height="12" rx="2" fill="#3b82f6" />
          <rect x="47" y="23" width="6" height="12" rx="2" fill="#3b82f6" />
        </g>
      )}

      {/* Hair back volume for bob / bun */}
      {preset.hairStyle === 'bob' && (
        <rect x="15" y="16" width="34" height="27" rx="2" fill={preset.hairColor} />
      )}
      {preset.hairStyle === 'bun' && (
        <rect x="24" y="6" width="16" height="10" rx="2" fill={preset.hairColor} />
      )}

      {/* Shoulders & business casual shirt */}
      <rect x="14" y="42" width="36" height="22" rx="3" fill={clothing.primary} />
      {/* Shirt collar */}
      <polygon points="26,42 32,48 38,42" fill="#f8fafc" />
      {preset.hasTie && <rect x="30" y="47" width="4" height="14" fill={clothing.accent} />}

      {/* Neck */}
      <rect x="27" y="37" width="10" height="6" fill={preset.skinColor} />

      {/* Blocky Voxel Head */}
      <rect x="19" y="15" width="26" height="24" rx="2" fill={preset.skinColor} />

      {/* Hair top & bangs */}
      <rect x="18" y="11" width="28" height="8" rx="2" fill={preset.hairColor} />
      {preset.hairStyle === 'short' && (
        <rect x="19" y="17" width="26" height="4" fill={preset.hairColor} />
      )}
      {preset.hairStyle === 'parted' && (
        <>
          <rect x="19" y="17" width="17" height="5" fill={preset.hairColor} />
          <rect x="39" y="17" width="6" height="4" fill={preset.hairColor} />
        </>
      )}
      {preset.hairStyle === 'bob' && (
        <>
          <rect x="17" y="17" width="4" height="21" fill={preset.hairColor} />
          <rect x="43" y="17" width="4" height="21" fill={preset.hairColor} />
          <rect x="19" y="17" width="26" height="4" fill={preset.hairColor} />
        </>
      )}
      {preset.hairStyle === 'bun' && (
        <rect x="19" y="17" width="26" height="4" fill={preset.hairColor} />
      )}
      {preset.hairStyle === 'curly' && (
        <>
          <rect x="16" y="9" width="11" height="8" rx="2" fill={preset.hairColor} />
          <rect x="27" y="8" width="12" height="8" rx="2" fill={preset.hairColor} />
          <rect x="38" y="10" width="10" height="8" rx="2" fill={preset.hairColor} />
        </>
      )}

      {/* Eyes */}
      <rect x="24" y="25" width="3.5" height="4" rx="0.8" fill="#1e2229" />
      <rect x="36.5" y="25" width="3.5" height="4" rx="0.8" fill="#1e2229" />

      {/* Optional Glasses */}
      {showGlasses && (
        <g stroke="#242933" strokeWidth="2">
          <rect x="21.5" y="23.5" width="8.5" height="7" rx="1" fill="rgba(255,255,255,0.22)" />
          <rect x="34" y="23.5" width="8.5" height="7" rx="1" fill="rgba(255,255,255,0.22)" />
          <line x1="30" y1="26.5" x2="34" y2="26.5" />
        </g>
      )}

      {/* Friendly smile */}
      <rect x="28" y="33" width="8" height="2" rx="1" fill="#a86a56" />
    </svg>
  );
}
