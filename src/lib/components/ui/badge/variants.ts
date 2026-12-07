// shadcn-svelte Badge, plus trading variants (up / down / warn) tinted from the app's theme colours.
import { tv, type VariantProps } from 'tailwind-variants';

export const badgeVariants = tv({
  base: 'focus-visible:border-ring focus-visible:ring-ring/50 inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border px-2 py-px text-2xs font-medium whitespace-nowrap transition-[color,box-shadow] focus-visible:ring-[3px] [&>svg]:pointer-events-none',
  variants: {
    variant: {
      default: 'bg-primary text-primary-foreground border-transparent',
      secondary: 'bg-secondary text-secondary-foreground border-transparent',
      destructive: 'bg-destructive text-white border-transparent',
      outline: 'text-muted-foreground border-border bg-muted-foreground/8',
      up: 'text-up border-up/50 bg-up/12',
      down: 'text-down border-down/50 bg-down/12',
      warn: 'text-warn border-warn/50 bg-warn/12',
    },
  },
  defaultVariants: { variant: 'default' },
});

export type BadgeVariant = VariantProps<typeof badgeVariants>['variant'];
