import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

export const Card = ({ className, ...props }: HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('rounded-xl border border-[#3a2e22] bg-[#1a140e] p-5 shadow-sm', className)} {...props} />
)
