import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from '../lib/utils';
export interface SwitchProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> { size?: 'sm' | 'md'; }
export const Switch = forwardRef<HTMLInputElement, SwitchProps>(function Switch({ size = 'md', className, ...props }, ref) {
  return <input ref={ref} type="checkbox" role="switch" className={cn('ds-switch', `ds-switch--${size}`, className)} {...props} />;
});