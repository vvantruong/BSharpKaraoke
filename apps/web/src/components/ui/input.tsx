import type { InputHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

export const Input = ({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) => (
  <input
    className={cn('h-10 w-full rounded-md border border-[#3a2e22] bg-[#16120d] px-3 text-sm text-[#f3ead8] outline-none focus:ring-2 focus:ring-[#e8c484]', className)}
    {...props}
  />
)
