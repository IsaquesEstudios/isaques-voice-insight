import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from '../lib/utils';
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive';
  size?: 'sm' | 'md' | 'lg' | 'icon';
}
/** A keyboard-accessible action with fixed visual variants. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ variant = 'primary', size = 'md', className, type = 'button', ...props }, ref) {
  return <button ref={ref} type={type} className={cn('ds-button', `ds-button--${variant}`, `ds-button--${size}`, className)} {...props} />;
});