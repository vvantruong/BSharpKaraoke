import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import type { ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg font-semibold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-45',
  {
    variants: {
      variant: {
        default: 'bg-ball text-ball-deep enabled:hover:bg-[#ff7566]',
        outline: 'bg-raised text-text enabled:hover:bg-line',
        ghost: 'text-mute enabled:hover:bg-raised enabled:hover:text-text',
        danger: 'text-[#ff9d92] enabled:hover:bg-ball/15',
      },
      size: { default: 'h-10 px-4 text-sm', sm: 'h-8 px-3 text-[13px]', icon: 'size-9' },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
)

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants> & { asChild?: boolean }

export const Button = ({ className, variant, size, asChild, type, ...props }: ButtonProps) => {
  const Comp = asChild ? Slot : 'button'
  return <Comp type={asChild ? undefined : type || 'button'} className={cn(buttonVariants({ variant, size }), className)} {...props} />
}
