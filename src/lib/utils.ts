// shadcn-svelte helpers: `cn` merges class lists and resolves Tailwind conflicts (later classes win).
import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// the app's extra font size (src/styles/app.css) — without this, `text-2xs` would be read as a colour and dropped
// next to `text-up` / `text-muted-foreground`
const twMerge = extendTailwindMerge({ extend: { theme: { text: ['2xs'] } } });

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

// Prop helpers used by the shadcn-svelte components (same names as the upstream `$lib/utils`).
export type WithoutChild<T> = T extends { child?: unknown } ? Omit<T, 'child'> : T;
export type WithoutChildren<T> = T extends { children?: unknown } ? Omit<T, 'children'> : T;
export type WithoutChildrenOrChild<T> = WithoutChildren<WithoutChild<T>>;
export type WithElementRef<T, U extends HTMLElement = HTMLElement> = T & { ref?: U | null };
