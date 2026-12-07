// Class names of the Card parts, shared by the small part components.
export const CARD = {
  header: '@container/card-header grid auto-rows-min grid-rows-[auto_auto] items-start gap-1 px-3 has-data-[slot=card-action]:grid-cols-[1fr_auto] [.border-b]:pb-3',
  title: 'leading-none font-semibold text-base',
  description: 'text-muted-foreground text-xs',
  action: 'col-start-2 row-span-2 row-start-1 self-start justify-self-end',
  content: 'px-3',
  footer: 'flex items-center px-3 [.border-t]:pt-3',
} as const;
