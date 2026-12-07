<script lang="ts">
  // shadcn-svelte NativeSelect: a styled native <select> (keeps the phone's own picker, keyboard use, .value in tests)
  // with a chevron from the app's icon set.
  import type { HTMLSelectAttributes } from 'svelte/elements';
  import { cn, type WithElementRef } from '../../../utils';
  import Icon from '../../../../ui/Icon.svelte';

  let { ref = $bindable(null), value = $bindable(), class: className, wrapClass, children, ...restProps }: WithElementRef<HTMLSelectAttributes> & { wrapClass?: string } = $props();
</script>

<span data-slot="native-select-wrapper" class={cn('relative inline-flex min-w-0 items-center', wrapClass)}>
  <select
    bind:this={ref}
    bind:value
    data-slot="native-select"
    class={cn(
      'border-input bg-background dark:bg-input/30 h-8 w-full min-w-0 cursor-pointer appearance-none rounded-md border py-1 pr-7 pl-2.5 text-sm shadow-xs transition-[color,box-shadow] outline-none disabled:cursor-not-allowed disabled:opacity-50',
      'focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]',
      '[&>option]:bg-popover [&>option]:text-popover-foreground',
      className,
    )}
    {...restProps}
  >
    {@render children?.()}
  </select>
  <span class="text-muted-foreground pointer-events-none absolute right-2 flex" aria-hidden="true"><Icon name="chevron-down" size={12} bare /></span>
</span>
