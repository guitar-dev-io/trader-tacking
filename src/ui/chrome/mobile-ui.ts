// Tailwind classes for the phone shell that src/app/mobile.ts builds (body.m2 only: these elements do not exist on
// the desktop, so no m2: variant is needed). The class names the code and tests look up (ms-title, m-tools, mph-back…)
// stay first in each string. Layout-mode rules for the desktop elements on phones (#side, #app, .panel …) stay in
// mobile.css.

// ---- bottom sheet (#msheet): backdrop, panel with grab bar, title + ✕, scrolling body
export const SHEET = 'fixed inset-0 z-70';
export const SHEET_BACK = 'ms-back absolute inset-0 bg-[#0009] animate-in fade-in-0 duration-150';
export const SHEET_PANEL = 'ms-panel absolute right-0 bottom-0 left-0 flex max-h-[82vh] flex-col rounded-t-2xl border-t border-t-hover bg-surface-2 pb-2 shadow-[0_-8px_30px_var(--shadow)] animate-in fade-in-60 slide-in-from-bottom-10 duration-200';
export const SHEET_GRAB = 'ms-grab mx-auto mt-2 h-1 w-10 rounded-[2px] bg-border';
export const SHEET_HEAD = 'ms-head flex items-center justify-between px-4 pt-2 pb-2.5';
export const SHEET_TITLE = 'ms-title text-[17px]';
export const SHEET_X = 'ms-x inline-flex size-[34px] items-center justify-center rounded-full border-0 bg-[var(--tint)] p-0 text-[15px] text-foreground';
export const SHEET_BODY = 'ms-body overflow-y-auto px-3.5 pb-2.5 [-webkit-overflow-scrolling:touch]';

// ---- sheet contents
/** drawing tools grid (4 per row); .on = current tool */
export const M_TOOLS = 'm-tools grid grid-cols-4 gap-2 [&_button]:flex [&_button]:flex-col [&_button]:items-center [&_button]:gap-1.5 [&_button]:px-1 [&_button]:py-3 [&_button]:text-[11.5px] [&_button]:leading-[1.25] [&_button_span]:text-center [&_button.on]:border-[#2962ff] [&_button.on]:bg-[#2962ff22] [&_button.on]:text-strong [&_button]:rounded-xl [&_button]:border [&_button]:border-hover [&_button]:bg-surface-2 [&_button]:text-foreground';
export const M_ROW2 = 'm-row2 mt-3 flex flex-wrap items-center gap-2 [&>button]:rounded-[10px] [&>button]:px-3 [&>button]:py-2.5';
export const M_SWITCH = 'm-switch flex min-h-11 flex-[1_1_100%] items-center gap-2.5 text-[15px] [&_input]:size-5';
export const M_SEC = 'm-sec mt-3 mb-1.5 text-[12px] font-semibold text-muted-foreground';
/** segmented choice chips; .on = chosen */
export const M_SEG = 'm-seg flex flex-wrap gap-1.5 [&_button]:rounded-[18px] [&_button]:border [&_button]:border-hover [&_button]:bg-surface-2 [&_button]:px-3.5 [&_button]:py-[9px] [&_button]:text-[14px] [&_button]:text-foreground [&_button.on]:border-[#2962ff] [&_button.on]:bg-[#2962ff] [&_button.on]:text-white';
export const M_LIST = 'm-list mt-3 flex flex-col border-t border-t-hover [&>button]:border-0 [&>button]:bg-transparent [&>button]:px-1 [&>button]:py-[13px] [&>button]:text-left [&>button]:text-[15px] [&>button]:text-foreground [&>label]:px-1 [&>label]:py-[13px]';
/** symbol sheet: add form, list rows (name · price · change), note */
export const M_ADD = 'm-add mb-2.5 flex gap-2 [&_input]:min-h-11 [&_input]:flex-1 [&_input]:rounded-[10px] [&_input]:px-3 [&_input]:py-0 [&_input]:text-[16px] [&_button]:rounded-[10px] [&_button]:border-0 [&_button]:bg-[#2962ff] [&_button]:px-4 [&_button]:py-0 [&_button]:font-semibold [&_button]:text-white';
export const M_SYMS = 'm-syms flex flex-col [&_button]:grid [&_button]:grid-cols-[1fr_auto_72px] [&_button]:items-center [&_button]:gap-2.5 [&_button]:rounded-none [&_button]:border-0 [&_button]:border-b [&_button]:bg-transparent [&_button]:px-1.5 [&_button]:py-3.5 [&_button]:text-left [&_button]:text-[15px] [&_button]:text-foreground [&_button.on_b]:text-link [&_.ms-px]:tabular-nums [&_button_span:last-child]:text-right [&_button_span:last-child]:text-[13px]';
export const M_NOTE = 'm-note mt-2.5 text-[12px]';

// ---- price header + timeframe row (#mtfrow) + chart buttons
export const M_CARET = 'm-caret -ml-1 text-[12px] text-muted-foreground';
export const M_TFROW = 'flex h-[var(--mt)] items-center gap-1.5 border-b bg-background pr-1.5 pl-2.5';
export const M_TFS = 'm-tfs min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden';
export const M_ACTS = 'm-acts flex shrink-0 gap-0.5 border-l pl-1 [&_button]:grid [&_button]:h-9 [&_button]:w-10 [&_button]:place-items-center [&_button]:rounded-lg [&_button]:border-0 [&_button]:bg-transparent [&_button]:p-0 [&_button]:text-foreground [&_button:active]:bg-[var(--tint)]';
export const M_DOTS = 'm-dots text-[22px] leading-none tracking-[1px]';
/** floating draw button (bottom right of the chart); .on while a tool is active */
export const M_DRAW = 'absolute right-16 bottom-[34px] z-12 grid size-[46px] place-items-center rounded-full border bg-surface-2 p-0 text-foreground shadow-[0_4px_16px_var(--shadow)] [&.on]:border-[#2962ff] [&.on]:bg-[#2962ff] [&.on]:text-white';
/** active tool pill (top centre): icon · name + hint · undo · ✕ */
export const M_PILL = 'absolute top-2 left-1/2 z-13 flex max-w-[calc(100%-20px)] -translate-x-1/2 items-center gap-2 rounded-[20px] bg-[#2962ff] py-1 pr-1 pl-3 text-[13px] text-white shadow-[0_4px_14px_var(--shadow)] [&_.mp-t]:truncate [&_button]:size-[30px] [&_button]:shrink-0 [&_button]:rounded-full [&_button]:border-0 [&_button]:bg-[#ffffff2a] [&_button]:p-0 [&_button]:text-[15px] [&_button]:text-white';

// ---- full-screen pages: header with back, "more" page, bottom nav
export const M_PAGE_H = 'flex h-[var(--mt)] shrink-0 items-center gap-1.5 border-b px-3 [&_b]:text-[17px]';
export const M_BACK = 'mph-back -ml-2 size-[34px] border-0 bg-transparent p-0 text-[28px] leading-none text-foreground';
export const M_MORE = 'm-more flex flex-col gap-1.5 pt-1.5 [&>button]:relative [&>button]:flex [&>button]:items-center [&>button]:gap-3.5 [&>button]:rounded-xl [&>button]:border [&>button]:bg-surface-2 [&>button]:px-3.5 [&>button]:py-3 [&>button]:text-left [&>button]:text-[20px] [&>button]:text-foreground [&>button_span]:flex [&>button_span]:flex-col [&>button_span]:gap-0.5 [&>button_span]:text-[15px] [&>button_small]:text-[12px] [&>button_small]:text-muted-foreground [&>button_i]:absolute [&>button_i]:right-3.5 [&>button_i]:rounded-[10px] [&>button_i]:bg-[#ef5350] [&>button_i]:px-[7px] [&>button_i]:py-px [&>button_i]:text-[11px] [&>button_i]:text-white [&>button_i]:not-italic [&>button_i:empty]:hidden!';
export const M_MORE_SEC = 'm-sec mx-0.5 mt-3.5 mb-1 text-[12px] font-semibold tracking-[.4px] text-muted-foreground uppercase';
/** the data source <select> row moved here from the watchlist */
export const M_SRC = 'm-src [&_.row]:m-0! [&_.row]:rounded-xl [&_.row]:border [&_.row]:bg-surface-2 [&_.row]:px-3.5 [&_.row]:py-2.5';
export const M_VER = 'm-ver mt-2.5 text-center text-[12px]';
export const M_NAV = 'fixed right-0 bottom-0 left-0 z-50 flex h-[var(--mn)] border-t bg-panel [&_button]:relative [&_button]:flex [&_button]:flex-1 [&_button]:flex-col [&_button]:items-center [&_button]:justify-center [&_button]:gap-[3px] [&_button]:border-0 [&_button]:bg-transparent [&_button]:p-0 [&_button]:text-[11px] [&_button]:text-muted-foreground [&_button.on]:text-strong [&_button.on_svg]:text-link [&_button.on]:before:absolute [&_button.on]:before:top-0 [&_button.on]:before:right-[28%] [&_button.on]:before:left-[28%] [&_button.on]:before:h-[3px] [&_button.on]:before:rounded-b-[3px] [&_button.on]:before:bg-[#2962ff] [&_button.on]:before:content-[""] [&_.nb]:absolute [&_.nb]:top-1.5 [&_.nb]:left-[54%] [&_.nb]:rounded-[9px] [&_.nb]:bg-[#ef5350] [&_.nb]:px-[5px] [&_.nb]:text-[10px] [&_.nb]:leading-4 [&_.nb]:text-white [&_.nb]:not-italic [&_.nb:empty]:hidden!';
