// shadcn-svelte Button, sized for this dense trading UI (default h-8 instead of h-9; xs for table rows / panel bars).
import { tv, type VariantProps } from 'tailwind-variants';
import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';
import type { WithElementRef } from '../../../utils';

export const buttonVariants = tv({
  base: "focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:ring-[3px] disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  variants: {
    variant: {
      default: 'bg-primary text-primary-foreground hover:bg-primary/90 shadow-xs',
      destructive: 'bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 shadow-xs',
      outline: 'bg-background hover:bg-accent hover:text-accent-foreground dark:bg-input/30 dark:hover:bg-input/50 border border-input shadow-xs',
      secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80 border border-border/60 shadow-xs',
      ghost: 'hover:bg-accent hover:text-accent-foreground',
      link: 'text-primary underline-offset-4 hover:underline',
      up: 'bg-up text-white hover:bg-up/90 shadow-xs',
      down: 'bg-down text-white hover:bg-down/90 shadow-xs',
    },
    size: {
      default: 'h-8 px-3 has-[>svg]:px-2.5',
      sm: 'h-7 gap-1 rounded-md px-2.5 text-xs has-[>svg]:px-2',
      xs: 'h-6 gap-1 rounded-sm px-2 text-xs has-[>svg]:px-1.5',
      lg: 'h-9 rounded-md px-5 text-base has-[>svg]:px-4',
      icon: 'size-8',
      'icon-sm': 'size-7',
      'icon-xs': 'size-6 rounded-sm',
    },
  },
  defaultVariants: { variant: 'default', size: 'default' },
});

export type ButtonVariant = VariantProps<typeof buttonVariants>['variant'];
export type ButtonSize = VariantProps<typeof buttonVariants>['size'];

export type ButtonProps = WithElementRef<HTMLButtonAttributes> &
  WithElementRef<HTMLAnchorAttributes> & {
    variant?: ButtonVariant;
    size?: ButtonSize;
  };
