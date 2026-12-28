import { AlertCircle, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import {
  forwardRef,
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
  success?: string;
  variant?: 'default' | 'underline' | 'search';
  leftIcon?: ReactNode;
  rightElement?: ReactNode;
  containerClassName?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    label,
    hint,
    error,
    success,
    variant = 'default',
    leftIcon,
    rightElement,
    containerClassName = '',
    className = '',
    id,
    ...rest
  },
  ref,
) {
  const autoId = useId();
  const fieldId = id || autoId;

  const baseField =
    variant === 'underline'
      ? 'aa-input-underline w-full py-2.5 text-sm'
      : variant === 'search'
        ? 'aa-field w-full h-10 rounded-lg text-sm'
        : 'aa-field w-full h-10.5 rounded-lg text-sm';

  const padLeft = leftIcon ? (variant === 'underline' ? 'pl-7' : 'pl-9.5') : variant === 'underline' ? 'pl-0' : 'pl-3.5';
  const padRight = rightElement ? 'pr-10' : variant === 'underline' ? 'pr-0' : 'pr-3.5';
  const stateClass = error
    ? '!border-rose-500/70 focus:!shadow-[0_0_0_3px_rgba(244,63,94,0.18)]'
    : success
      ? '!border-emerald-500/70 focus:!shadow-[0_0_0_3px_rgba(16,185,129,0.18)]'
      : '';

  return (
    <div className={`space-y-1.5 ${containerClassName}`}>
      {label && (
        <label
          htmlFor={fieldId}
          className="block text-xs font-medium text-[var(--aa-muted)]"
        >
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {leftIcon && (
          <span className="absolute left-3 flex items-center text-[var(--aa-subtle)] pointer-events-none">
            {leftIcon}
          </span>
        )}
        <input
          ref={ref}
          id={fieldId}
          className={`${baseField} ${padLeft} ${padRight} ${stateClass} ${className}`}
          aria-invalid={Boolean(error)}
          {...rest}
        />
        {rightElement && (
          <div className="absolute right-2.5 flex items-center">
            {rightElement}
          </div>
        )}
      </div>
      {error && (
        <p className="flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
      {!error && success && (
        <p className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{success}</span>
        </p>
      )}
      {!error && !success && hint && (
        <p className="text-xs text-[var(--aa-subtle)]">{hint}</p>
      )}
    </div>
  );
});

export interface PasswordInputProps extends Omit<InputProps, 'type' | 'rightElement'> {}

export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  function PasswordInput(props, ref) {
    const [visible, setVisible] = useState(false);
    return (
      <Input
        ref={ref}
        type={visible ? 'text' : 'password'}
        rightElement={
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            className="p-1 rounded text-[var(--aa-subtle)] hover:text-[var(--aa-text)] transition-colors cursor-pointer"
            aria-label={visible ? 'Hide password' : 'Show password'}
          >
            {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        }
        {...props}
      />
    );
  },
);

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  hint?: string;
  error?: string;
  containerClassName?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, hint, error, containerClassName = '', className = '', id, ...rest },
  ref,
) {
  const autoId = useId();
  const fieldId = id || autoId;

  return (
    <div className={`space-y-1.5 ${containerClassName}`}>
      {label && (
        <label
          htmlFor={fieldId}
          className="block text-xs font-medium text-[var(--aa-muted)]"
        >
          {label}
        </label>
      )}
      <textarea
        ref={ref}
        id={fieldId}
        className={`aa-field w-full rounded-lg px-3.5 py-2.5 text-sm leading-relaxed ${
          error ? '!border-rose-500/70 focus:!shadow-[0_0_0_3px_rgba(244,63,94,0.18)]' : ''
        } ${className}`}
        aria-invalid={Boolean(error)}
        {...rest}
      />
      {error ? (
        <p className="flex items-center gap-1.5 text-xs text-rose-600 dark:text-rose-400">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : (
        hint && <p className="text-xs text-[var(--aa-subtle)]">{hint}</p>
      )}
    </div>
  );
});
