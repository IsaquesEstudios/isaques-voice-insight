import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '../lib/utils';
export interface CardProps extends HTMLAttributes<HTMLDivElement> { variant?: 'default' | 'accent'; }
export const Card = forwardRef<HTMLDivElement, CardProps>(function Card({ variant = 'default', className, ...props }, ref) {
  return <div ref={ref} className={cn('ds-card', `ds-card--${variant}`, className)} {...props} />;
});