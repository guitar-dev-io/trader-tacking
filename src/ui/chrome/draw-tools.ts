// State + actions for the left drawing toolbar (DrawTools.svelte). draw.ts owns the logic and pushes its state here
// on every change (sync); the component only renders it and calls back.
import { writable } from 'svelte/store';
import { flushSync } from 'svelte';

export interface ToolInfo { icon: string; name: string; key?: string }
export interface DrawToolsState {
  groups: string[][]; sel: string[]; tool: string; magnet: boolean; locked: boolean; hidden: boolean;
  tools: Record<string, ToolInfo>;
}
export interface DrawToolsApi {
  pick(gi: number, t: string): void; setTool(t: string): void;
  magnet(): void; lock(): void; hide(): void; layers(): void; clear(): void;
}
export const drawTools = writable<DrawToolsState>({ groups: [], sel: [], tool: 'cursor', magnet: false, locked: false, hidden: false, tools: {} });
/** the open tool-group flyout (index into groups), or null */
export const drawFly = writable<number | null>(null);
/** close the tool-group flyout and the export / import menu (#t-io-g, built by drawings-transfer.ts) */
export function closeToolFly(): void { drawFly.set(null); document.querySelectorAll('#tools .io-menu').forEach((f) => f.remove()); flushSync(); }
/** is a toolbar flyout or menu open? */
export const toolFlyOpen = (): boolean => !!document.querySelector('#tools .fly');
/** shared look of the flyouts (group tools, export / import) */
export const FLY = 'fly absolute top-0 left-11 z-40 min-w-[200px] rounded-lg border bg-panel p-1 shadow-[0_8px_30px_rgba(0,0,0,.5)] mobile:fixed mobile:top-auto mobile:bottom-10 mobile:left-0';
export const FLY_ITEM = 'flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm text-foreground hover:bg-[var(--hover)] [&_small]:ml-auto [&_small]:text-muted-foreground';
