import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from '../lib/utils';
export interface InputProps extends InputHTMLAttributes<HTMLInputElement> { variant?: 'default' | 'error'; }
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ variant = 'default', className, ...props }, ref) {
  return <input ref={ref} className={cn('ds-field', `ds-field--${variant}`, className)} aria-invalid={variant === 'error' || undefined} {...props} />;
});