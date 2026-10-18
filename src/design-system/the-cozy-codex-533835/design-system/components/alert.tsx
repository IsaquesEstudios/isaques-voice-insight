import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '../lib/utils';
export interface AlertProps extends HTMLAttributes<HTMLDivElement> { variant?: 'primary' | 'success' | 'warning' | 'destructive'; }
export const Alert = forwardRef<HTMLDivElement, AlertProps>(function Alert({ variant = 'primary', className, ...props }, ref) {
  return <div ref={ref} role="status" className={cn('ds-alert', `ds-tone--${variant}`, className)} {...props} />;
});