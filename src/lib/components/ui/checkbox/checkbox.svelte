<script lang="ts">
  // shadcn-svelte Checkbox look on a native <input type=checkbox> (tests click it and read .checked; forms and labels
  // work as before). The tick is drawn with a CSS mask so it needs no icon font or network file.
  import type { HTMLInputAttributes } from 'svelte/elements';
  import { cn, type WithElementRef } from '../../../utils';

  let { ref = $bindable(null), checked = $bindable(), class: className, ...restProps }: WithElementRef<Omit<HTMLInputAttributes, 'type'>> = $props();
</script>

<input
  bind:this={ref}
  bind:checked
  type="checkbox"
  data-slot="checkbox"
  class={cn(
    'peer border-input dark:bg-input/30 relative size-4 shrink-0 cursor-pointer appearance-none rounded-[4px] border shadow-xs transition-shadow outline-none disabled:cursor-not-allowed disabled:opacity-50',
    'focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]',
    'checked:bg-primary checked:border-primary',
    "checked:after:absolute checked:after:inset-0 checked:after:bg-white checked:after:content-[''] checked:after:[mask:var(--pt-check)_center/12px_no-repeat]",
    className,
  )}
  {...restProps}
/>
