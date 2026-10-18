import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '../lib/utils';
export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> { variant?: 'primary' | 'success' | 'warning' | 'destructive' | 'neutral'; }
export const Badge = forwardRef<HTMLSpanElement, BadgeProps>(function Badge({ variant = 'neutral', className, ...props }, ref) {
  return <span ref={ref} className={cn('ds-badge', `ds-tone--${variant}`, className)} {...props} />;
});