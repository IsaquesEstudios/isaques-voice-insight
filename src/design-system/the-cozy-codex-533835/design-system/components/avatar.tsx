import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '../lib/utils';
export interface AvatarProps extends HTMLAttributes<HTMLSpanElement> { size?: 'sm' | 'md' | 'lg'; }
export const Avatar = forwardRef<HTMLSpanElement, AvatarProps>(function Avatar({ size = 'md', className, ...props }, ref) {
  return <span ref={ref} className={cn('ds-avatar', `ds-avatar--${size}`, className)} {...props} />;
});