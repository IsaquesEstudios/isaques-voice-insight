import { forwardRef, type ProgressHTMLAttributes } from 'react';
import { cn } from '../lib/utils';
export interface ProgressProps extends ProgressHTMLAttributes<HTMLProgressElement> {}
export const Progress = forwardRef<HTMLProgressElement, ProgressProps>(function Progress({ className, max = 100, ...props }, ref) {
  return <progress ref={ref} max={max} className={cn('ds-progress', className)} {...props} />;
});