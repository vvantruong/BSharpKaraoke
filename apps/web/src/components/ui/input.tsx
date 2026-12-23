import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

const field = 'block w-full rounded-lg border border-line bg-ink px-3 text-sm text-text placeholder:text-mute/70 focus:border-lyric focus:outline-none'

export const Input = ({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) => <input className={cn(field, 'h-10', className)} {...props} />
export const Textarea = ({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea className={cn(field, 'py-2.5 leading-relaxed', className)} {...props} />
export const Select = ({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) => <select className={cn(field, 'h-9 px-2', className)} {...props} />
