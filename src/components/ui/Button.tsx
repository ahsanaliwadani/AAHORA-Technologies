import { Loader2 } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'ghost'
  | 'accent'
  | 'destructive'
  | 'icon'
  | 'toolbar';

export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'aa-btn-primary font-medium',
  secondary: 'aa-btn-secondary font-medium',
  ghost:
    'bg-transparent border border-transparent text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:bg-[var(--aa-hover)] font-medium',
  accent:
    'bg-gradient-to-r from-[#7654F6] to-[#9368F8] hover:from-[#8263F8] hover:to-[#A078FA] text-white border border-white/15 font-medium shadow-[0_8px_22px_-10px_rgba(118,84,246,0.75)]',
  destructive:
    'bg-rose-600/10 text-rose-600 dark:text-rose-300 border border-rose-500/25 hover:bg-rose-600/18 font-medium',
  icon:
    'bg-transparent border border-transparent text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:bg-[var(--aa-hover)]',
  toolbar:
    'bg-[var(--aa-surface)] border border-[var(--aa-border)] text-[var(--aa-muted)] hover:text-[var(--aa-text)] hover:border-[var(--aa-border-strong)] font-medium',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'h-7 px-2.5 text-xs rounded-md gap-1.5',
  sm: 'h-8.5 px-3 text-xs rounded-lg gap-1.5',
  md: 'h-10 px-4 text-sm rounded-lg gap-2',
  lg: 'h-11 px-5 text-sm rounded-lg gap-2',
};

const ICON_SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'w-7 h-7 rounded-md p-0',
  sm: 'w-8.5 h-8.5 rounded-lg p-0',
  md: 'w-9.5 h-9.5 rounded-lg p-0',
  lg: 'w-11 h-11 rounded-lg p-0',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size = 'md',
    loading = false,
    leftIcon,
    rightIcon,
    className = '',
    disabled,
    type = 'button',
    children,
    ...rest
  },
  ref,
) {
  const isIcon = variant === 'icon';
  const sizeClass = isIcon ? ICON_SIZE_CLASSES[size] : SIZE_CLASSES[size];

  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center whitespace-nowrap shrink-0 cursor-pointer transition-all duration-150 disabled:opacity-50 disabled:pointer-events-none active:scale-[0.985] ${VARIANT_CLASSES[variant]} ${sizeClass} ${className}`}
      {...rest}
    >
      {loading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
      ) : (
        leftIcon && <span className="shrink-0 flex items-center">{leftIcon}</span>
      )}
      {children}
      {!loading && rightIcon && <span className="shrink-0 flex items-center">{rightIcon}</span>}
    </button>
  );
});
