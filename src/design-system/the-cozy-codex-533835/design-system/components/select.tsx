import { forwardRef, type SelectHTMLAttributes } from 'react';
import { cn } from '../lib/utils';
export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {}
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select({ className, ...props }, ref) {
  return <select ref={ref} className={cn('ds-field', className)} {...props} />;
});