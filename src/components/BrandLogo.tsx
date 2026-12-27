export const BRAND_LOGO_SRC = '/assets/aahora-logo.png';

interface BrandEmblemProps {
  className?: string;
  alt?: string;
}

/**
 * Circular AAHORA emblem rendered at full fit with no outer CSS border or ring.
 */
export function BrandEmblem({
  className = 'w-12 h-12',
  alt = 'AAHORA Technologies logo',
}: BrandEmblemProps) {
  return (
    <span
      className={`inline-block rounded-full overflow-hidden shrink-0 select-none ${className}`}
    >
      <img
        src={BRAND_LOGO_SRC}
        alt={alt}
        className="w-full h-full object-contain rounded-full block"
      />
    </span>
  );
}

interface BrandLogoProps {
  sub?: 'Tools' | 'PDF' | 'Dev';
  dark?: boolean;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
}

export function BrandLogo({
  sub,
  className = '',
  size = 'md',
  showText = true,
}: BrandLogoProps) {
  const iconSize =
    size === 'sm'
      ? 'w-9 h-9'
      : size === 'lg'
        ? 'w-14 h-14'
        : 'w-11 h-11';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-xl' : 'text-lg';

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <BrandEmblem className={iconSize} alt="AAHORA Technologies logo" />
      {showText && (
        <span className="inline-flex items-baseline gap-1.5 leading-none">
          <span className={`font-display ${textSize} font-extrabold tracking-tight text-[#F8FAFC]`}>
            AAHORA
          </span>
          {sub && (
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#A78BFA]">
              {sub}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
