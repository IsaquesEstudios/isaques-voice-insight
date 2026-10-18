import { forwardRef, type TextareaHTMLAttributes } from 'react';
import { cn } from '../lib/utils';
export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {}
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea({ className, ...props }, ref) {
  return <textarea ref={ref} className={cn('ds-field', 'ds-textarea', className)} {...props} />;
});