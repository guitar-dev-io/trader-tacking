import { MODAL, MODAL_BOX, MODAL_H, ROW, ROW_END } from './dialog';
import { PANEL, PANEL_MKT, PANEL_FOOT, PANEL_H_MKT, FOLD_SUM, FOLD_N, ADD_FORM, ALERT_FORM, WL, WL_TIP, RO_NOTE } from './panel';
// Tailwind classes for the static app shell in index.html (title bar, …). Applied once at start (applyShell), before
// the app modules run; code that rewrites one of these elements' className (state classes) uses the same constant.
// Tailwind scans this file (src/styles/app.css @source), so every class here is generated.
export const SHELL: Record<string, string> = {
  titlebar: 'relative flex h-[38px] items-center gap-3.5 border-b pr-3.5 pl-[84px] [-webkit-app-region:drag] [&_button]:[-webkit-app-region:no-drag] [&_select]:[-webkit-app-region:no-drag] [&>*:not(.drag)]:relative mobile:h-11 mobile:gap-2 mobile:pl-2.5 m2:h-[var(--mh)] m2:gap-2 m2:border-b-0 m2:bg-background m2:px-3',
  'sym-title': 'flex min-w-0 items-baseline gap-2.5 overflow-hidden text-[14px] font-semibold whitespace-nowrap m2:flex-1 m2:cursor-pointer m2:gap-2',
  'cur-sym': 'm2:text-[18px] m2:font-extrabold m2:tracking-[.2px]',
  'cur-bid': 'tabular-nums m2:text-[17px] m2:font-semibold',
  'net-text': 'm2:hidden!',
  'conn-text': 'mobile:inline-block mobile:max-w-[34vw] mobile:truncate mobile:align-bottom mobile:text-[11px] m2:hidden!',
  conn: 'flex items-center gap-1.5 text-muted-foreground [&_.dot]:size-2 [&_.dot]:rounded-full [&_.dot]:bg-down [&.ok_.dot]:bg-up [&.ok_.dot]:shadow-[0_0_6px_var(--up)] m2:p-1.5',
  'sync-pill': 'ml-auto cursor-pointer text-[11px] whitespace-nowrap text-muted-foreground [#netbanner:not(.hidden)+&]:ml-0 [&.offline]:text-warn m2:hidden!',
  'netbanner-text': 'truncate',
  'netbanner-x': 'cursor-pointer border-0 bg-transparent px-1 py-0 text-inherit opacity-70 hover:bg-transparent hover:opacity-100',
  'side-btn': '[&.on]:text-muted-foreground m2:hidden!', 'settings-btn': 'm2:hidden!',
};
/** classes that state code rewrites with className = …: base + the state word */
export const NET = 'ml-auto flex cursor-default items-center gap-[5px] text-muted-foreground tabular-nums [#sync-pill:not(.hidden)+&]:ml-0 [#netbanner:not(.hidden)+#sync-pill.hidden+&]:ml-0 [&_.nd]:size-2 [&_.nd]:rounded-full [&_.nd]:bg-[#787b86] [&.ok_.nd]:bg-up [&.slow_.nd]:bg-warn [&.stale_.nd]:bg-warn [&.down_.nd]:bg-down [&.offline_.nd]:bg-down m2:p-1.5';
export const NETBANNER = 'ml-auto flex max-w-[38vw] items-center gap-1.5 rounded-[10px] py-0.5 pr-1 pl-2.5 text-[11px] font-medium [-webkit-app-region:no-drag] mobile:max-w-[45vw] [&>[data-icon]]:mr-2 [&.slow]:bg-warn-bg [&.slow]:text-warn-fg [&.stale]:bg-warn-bg [&.stale]:text-warn-fg [&.down]:bg-[var(--bad-bg)] [&.down]:text-bad-fg [&.offline]:bg-[var(--bad-bg)] [&.offline]:text-bad-fg [body.hide-netbanner_&]:hidden! [body.m2:not(.hide-side)>&]:hidden!';
export const TREND = 'rounded-[10px] px-2 py-0.5 text-[11px] font-medium [&.up]:bg-[#26a69a22] [&.down]:bg-[#ef535022] [&.flat]:bg-[#787b8622] [&.flat]:text-muted-foreground m2:hidden!';
export const CHG = 'text-[12px] m2:text-[13px]';
SHELL.net = NET; SHELL.netbanner = NETBANNER; SHELL['trend-badge'] = TREND; SHELL['cur-chg'] = CHG;
/** chart toolbar buttons with an icon + label (อินดิเคเตอร์, วิเคราะห์, MTF, HTF, link, การตั้งค่าทั้งหมด) */
export const TB = 'tb-btn inline-flex items-center gap-1.5 [&>i]:inline-flex [&>[data-icon]]:mr-0 [#toolbar_&]:max-[1320px]:px-1.5';
/** timeframe buttons (renderTfs); on the phone they sit in #mtfrow as pills */
export const TF = 'rounded-md border border-transparent bg-transparent px-[7px] py-1 [&.active]:border-primary/50 [&.active]:bg-primary/15 [&.active]:font-semibold [&.active]:text-primary [#mtfrow_&]:h-8 [#mtfrow_&]:min-w-11 [#mtfrow_&]:rounded-2xl [#mtfrow_&]:px-2.5 [#mtfrow_&]:py-0 [#mtfrow_&]:text-[14px] [#mtfrow_&]:font-semibold [#mtfrow_&]:text-muted-foreground [#mtfrow_&.active]:border-[#2962ff88] [#mtfrow_&.active]:bg-[#2962ff22] [#mtfrow_&.active]:text-[var(--strong)]';
Object.assign(SHELL, {
  toolbar: 'relative z-25 flex h-10 min-w-0 items-center gap-1 overflow-visible border-b px-2 [&_.grow]:min-w-1 [&_.chk]:shrink-0 [&_.chk]:whitespace-nowrap [&_.chk]:max-[1320px]:hidden! mobile:[&_.chk]:hidden! [&_button]:shrink-0 [&_button]:whitespace-nowrap',
  'tb-scroll': 'flex min-w-0 flex-[1_1_auto] items-center gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*:not(#hint)]:shrink-0',
  hint: 'ml-auto min-w-0 shrink truncate text-[11px] text-muted-foreground max-[1450px]:hidden! mobile:hidden!',
  'tb-end': 'flex flex-none items-center gap-0.5 border-l pl-1',
  tfs: 'flex gap-0.5 [#mtfrow_&]:gap-1',
  'ind-btn': TB, 'an-btn': TB, 'open-settings': TB,
});
SHELL['#titlebar > .drag'] = 'drag absolute inset-0 m2:hidden!';

/** add the classes to the static shell (keeps the classes already in index.html: hidden, ib, …) */
export function applyShell(): void {
  for (const [id, cls] of Object.entries(SHELL)) {
    const el = /[#.> ]/.test(id) ? document.querySelector(id) : document.getElementById(id);
    if (el) el.className = (el.className ? el.className + ' ' : '') + cls;
  }
}
/** className for an element whose state class is rewritten: base + state (e.g. net level) */
export const withState = (base: string, state: string): string => base + (state ? ' ' + state : '');

// ---- chart overlays, bottom bar, right panel frame
/** legend rows (renderLegend in src/chart/ind-chart.ts): OHLC row, then one row per indicator */
export const LEGEND_ROW = 'row flex items-center gap-2';
export const LEGEND_IND = 'ind pointer-events-auto inline-flex items-center gap-1.5 rounded-sm bg-[rgba(15,17,21,.6)] px-1 [&.off]:opacity-65 [&_b]:font-medium [&_.err]:text-bad-fg [&>button]:border-0 [&>button]:bg-transparent [&>button]:px-1 [&>button]:py-0 [&>button]:text-[11px] [&>button]:text-muted-foreground [&>button:hover]:text-foreground [&>button:disabled]:cursor-default [&>button:disabled]:opacity-35 [&>button_svg]:align-[-2px] [[data-theme=light]_&]:bg-[rgba(255,255,255,.75)] mobile:flex-wrap';
export const LEGEND_BADGE = 'ind-badge rounded-lg bg-info-bg px-[5px] text-[10px] whitespace-nowrap text-link [&.warn]:bg-warn-bg [&.warn]:text-warn-fg';
Object.assign(SHELL, {
  legend: 'pointer-events-none absolute top-2 left-2.5 z-5 leading-[1.7] tabular-nums mobile:text-[10.5px] m2:max-w-[calc(100%-70px)] m2:text-[11px]',
  loading: 'pointer-events-none absolute inset-0 z-4 flex items-center justify-center px-[18px] text-center leading-[1.6] whitespace-normal text-muted-foreground',
  zoombar: 'absolute bottom-3.5 left-1/2 z-6 flex -translate-x-1/2 gap-1 opacity-0 transition-opacity duration-200 [#chart-wrap:hover_&]:opacity-100 [body.replaying_&]:right-20 [body.replaying_&]:left-auto [body.replaying_&]:translate-x-0 mobile:bottom-2 mobile:opacity-100 [&>button]:flex [&>button]:h-7 [&>button]:w-[30px] [&>button]:items-center [&>button]:justify-center [&>button]:bg-surface [&>button]:p-0 [&>button]:shadow-[0_1px_4px_var(--shadow)] [&>button:hover]:bg-hover [&>span]:w-1.5',
  bottombar: 'flex h-[30px] shrink-0 flex-nowrap items-center gap-0.5 overflow-x-auto overflow-y-hidden border-t px-2 whitespace-nowrap text-muted-foreground [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*]:shrink-0 mobile:h-[34px] [&_button]:border-transparent [&_button]:bg-transparent [&_button]:px-[7px] [&_button]:py-0.5 [&_button]:text-text-2 [&_button]:rounded-md [&_button.active]:bg-primary/15 [&_button.active]:font-semibold [&_button.active]:text-primary mobile:[&_#sess-status_small]:hidden! mobile:[&_#tz-sel]:hidden!',
  ranges: 'flex items-center',
  clock: 'tabular-nums mobile:hidden!',
  'side-rail': '[display:none] w-[52px] shrink-0 flex-col items-center gap-0.5 border-l py-1.5 [body.hide-side:not(.mobile)_&]:flex [&>button]:flex [&>button]:w-[46px] [&>button]:flex-col [&>button]:items-center [&>button]:gap-0.5 [&>button]:border-transparent [&>button]:bg-transparent [&>button]:px-0 [&>button]:py-1.5 [&>button]:text-[9.5px] [&>button]:text-text-2 [&>button:hover]:bg-surface [&>button:hover]:text-strong [&>.sep]:mx-0 [&>.sep]:my-1 [&>.sep]:h-px [&>.sep]:w-7',
  /* tab strip: [data-tab] buttons (.active, .popped = open as a page), then #side-pop / #side-collapse pinned right */
  tabs: 'flex shrink-0 overflow-x-auto border-b [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>button]:rounded-none [&>button]:border-0 [&>button]:bg-transparent [&>button]:text-muted-foreground [&>button[data-tab]]:min-w-0 [&>button[data-tab]]:flex-[1_0_auto] [&>button[data-tab]]:border-b-2 [&>button[data-tab]]:border-transparent [&>button[data-tab]]:px-1.5 [&>button[data-tab]]:py-[9px] [&>button[data-tab]]:text-[11.5px] [&>button[data-tab]]:whitespace-nowrap [&>button[data-tab]]:transition-colors [&>button[data-tab]:hover]:text-foreground [&>button[data-tab].active]:border-b-primary [&>button[data-tab].active]:font-semibold [&>button[data-tab].active]:text-foreground [&>button.popped]:opacity-55 [&>button.popped]:after:ml-1 [&>button.popped]:after:inline-block [&>button.popped]:after:size-[5px] [&>button.popped]:after:rounded-full [&>button.popped]:after:bg-primary [&>button.popped]:after:align-middle [&>button.popped]:after:content-[""] [&>button.ib]:sticky [&>button.ib]:right-0 [&>button.ib]:flex [&>button.ib]:flex-[0_0_28px] [&>button.ib]:items-center [&>button.ib]:justify-center [&>button.ib]:bg-panel [&>button.ib]:p-0 [&>#side-pop]:right-7',
  'log-badge': 'rounded-lg bg-down px-[5px] text-[10px] text-white empty:hidden!',
  'side-resizer': 'absolute top-0 bottom-0 -left-[3px] z-20 w-1.5 cursor-col-resize hover:bg-[#2962ff55] [body.resizing_&]:bg-[#2962ff55]',
});

// ---- popover menus (indicator / analysis / chart settings / layout dropdowns, object tree, market hours)
// On the phone a menu is moved into the bottom sheet (#msheet) with .in-sheet: flat, full width, bigger rows.
const SHEET = '[#msheet_&.in-sheet]:static! [#msheet_&.in-sheet]:m-0 [#msheet_&.in-sheet]:block [#msheet_&.in-sheet]:max-h-none [#msheet_&.in-sheet]:w-auto [#msheet_&.in-sheet]:min-w-0 [#msheet_&.in-sheet]:border-0 [#msheet_&.in-sheet]:bg-transparent [#msheet_&.in-sheet]:p-0 [#msheet_&.in-sheet]:shadow-none [#msheet_&.in-sheet>.pop-x]:hidden! [#msheet_&.in-sheet_.item]:min-h-11 [#msheet_&.in-sheet_.item]:text-[15px] [#msheet_&.in-sheet_label]:min-h-11 [#msheet_&.in-sheet_label]:text-[15px] [#msheet_&.in-sheet_input[type=checkbox]]:size-5';
/** the popover box; position comes from DROPDOWN (under its toolbar button) or the element's own entry */
export const MENU = 'menu absolute z-60 min-w-[260px] overflow-y-auto rounded-[10px] border bg-panel p-1.5 shadow-[0_10px_38px_-10px_rgb(0_0_0/.35),0_10px_20px_-15px_rgb(0_0_0/.2)] [&>.group:first-of-type]:pr-7 [&>.item:first-of-type]:pr-7 mobile:fixed mobile:top-[90px] mobile:right-2 mobile:left-2! mobile:max-h-[70vh] mobile:min-w-0 ' + SHEET;
const DROPDOWN = MENU + ' top-[34px] left-0 max-h-[calc(100vh-120px)] [&.right]:right-0 [&.right]:left-auto';
const ITEM_BASE = 'item flex cursor-pointer rounded-md px-2 py-1.5 hover:bg-hover [&_small]:text-muted-foreground [&_input[type=number]]:w-[60px]';
/** a menu row: label left, value / control right */
export const ITEM = ITEM_BASE + ' justify-between';
/** a checkbox row (<label>): box then text */
export const ITEM_CHK = ITEM_BASE + ' justify-start gap-2';
export const GROUP = 'group px-2 pt-1.5 pb-0.5 text-[11px] tracking-[.05em] text-muted-foreground uppercase';
/** ✕ in a popover's corner (added by src/app/ui.ts) */
export const POPX = 'pop-x absolute top-1 right-1 z-2 border-0! bg-transparent! px-1.5 py-0.5 text-muted-foreground';
/** the same ✕ in a header row (MTF pane) */
export const POPX_INLINE = POPX + ' static!';
Object.assign(SHELL, {
  'ind-menu': DROPDOWN + ' [&.ind-picker]:p-2.5', 'an-menu': DROPDOWN, 'cs-menu': DROPDOWN,
  'layout-menu': DROPDOWN + ' min-w-[290px]! p-1!',
  /* object tree + market hours (bottom bar) share this box */
  'layers-pop': MENU + ' top-10 left-[54px] max-h-[60%] [&>.pop-x]:sticky [&>.pop-x]:float-right [&>.pop-x]:top-0 [&>.pop-x]:-mt-0.5 [&>.pop-x]:-mr-1 [&_.item.sel]:bg-info-bg [&_.item.is-hidden]:opacity-55 [&_[data-del].is-locked]:opacity-55 [&_.lp-lock]:gap-2 [&_.lp-lock]:text-warn [&_.lp-lock_button]:px-2.5 [&_.lp-lock_button]:py-0.5 [&_.group_[data-showall]]:ml-1.5 [&_.group_[data-showall]]:px-2 [&_.group_[data-showall]]:py-px [&_.group_[data-showall]]:text-[11px]',
});
/** layout menu rows (src/app/layout.ts): icon, label, shortcut / note; .on = current choice; .lay-2l = note on a 2nd line */
export const LAY_ITEM = ITEM_BASE + ' lay-item items-center justify-start gap-2 [&_.lay-t]:flex-auto [&_kbd]:font-[inherit] [&_kbd]:text-[11px] [&_kbd]:whitespace-nowrap [&_kbd]:text-muted-foreground [&_small]:text-[11px] [&_small]:whitespace-nowrap [&.lay-2l]:flex-wrap [&.lay-2l_small]:flex-[1_0_100%] [&.lay-2l_small]:pl-6 [&.lay-2l_small]:whitespace-normal! [&.on]:bg-hover [&.on]:text-strong [&.on_.ic]:text-primary focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary';
export const LAY_NOTE = 'lay-note pt-0.5 pr-2 pb-1.5 pl-8 text-[11px] leading-[1.4] text-muted-foreground';
export const LAY_SEP = 'lay-sep my-1 h-px bg-border';

// ---- data source: the pill in the watchlist header (+ the same pill in Settings), its switch menu, the hint line
/** state word appended: ok / wait / bad (dot colour) */
export const PILL = 'src-pill inline-flex max-w-full items-center gap-1.5 overflow-hidden rounded-full border bg-surface-2 px-2.5 py-[3px] text-[12px] text-ellipsis whitespace-nowrap text-foreground before:size-[7px] before:flex-[0_0_7px] before:rounded-full before:bg-muted-foreground before:content-[""] [&.bad]:before:bg-down [&.ok]:before:bg-up [&.ok]:before:shadow-[0_0_6px_var(--up)] [&.wait]:before:bg-warn [[data-theme=light]_&]:bg-surface [[data-theme=light]_&]:text-text-2';
/** the watchlist header's pill opens the menu (▾) */
export const SRC_PILL = PILL + ' ml-auto max-w-[62%]! cursor-pointer font-medium after:ml-0.5 after:text-[10px] after:opacity-60 after:content-["▾"]';
export const SRC_MENU = 'fixed z-[9500] w-[260px] rounded-[10px] border bg-surface-2 p-1.5 shadow-[0_10px_30px_var(--shadow)] [&_button]:flex [&_button]:w-full [&_button]:cursor-pointer [&_button]:items-center [&_button]:gap-2.5 [&_button]:rounded-[7px] [&_button]:border-0 [&_button]:bg-transparent [&_button]:px-2.5 [&_button]:py-2 [&_button]:text-left [&_button:disabled]:cursor-default [&_button:disabled]:opacity-45 [&_button:hover:not(:disabled)]:bg-hover [&_button_i]:inline-flex [&_button_i]:w-5 [&_button_i]:justify-center [&_button_i]:text-primary [&_button_i]:not-italic [&_button_span]:min-w-0 [&_button_span]:flex-1 [&_button_b]:block [&_button_b]:text-[13px] [&_button_small]:block [&_button_small]:text-[11px] [&_button_small]:text-muted-foreground [&_hr]:my-1 [&_hr]:border-0 [&_hr]:border-t';
/** the <select> row (kept for the phone "more" page; parked in the hidden #src-sel-home on desktop) */
export const SRC_ROW = 'row src-row mt-2 flex items-center gap-1.5';
Object.assign(SHELL, {
  'src-pill': SRC_PILL,
  'src-hint': '-mt-0.5 mb-2 text-[11.5px] leading-[1.5] text-muted-foreground empty:hidden!',
  'src-sel-home': '[display:none]',
});

// ---- toasts (src/ui/toast.ts): kind = info / ok / warn / error → icon colour + left edge
export const TOAST = 'toast flex [&.jr-qt]:items-center max-w-[min(360px,100%)] wrap-anywhere m2:max-w-none animate-in items-start gap-2 rounded-[10px] border border-l-[3px] border-l-primary bg-panel px-3 py-2.5 leading-[1.45] shadow-[0_8px_24px_-6px_rgb(0_0_0/.35)] fade-in-0 slide-in-from-bottom-1.5 duration-200 [&_.toast-ic]:mt-px [&_.toast-ic]:flex-none [&_.toast-ic]:text-primary [&.error]:border-l-down [&.error_.toast-ic]:text-down [&.ok]:border-l-up [&.ok_.toast-ic]:text-up [&.warn]:border-l-warn [&.warn_.toast-ic]:text-warn m2:px-2.5 m2:py-2 m2:text-[12.5px] m2:[&:nth-last-child(n+3)]:hidden!';
SHELL.toasts = 'pointer-events-none fixed right-[calc(var(--side-w,330px)+10px)] bottom-11 z-60 flex max-w-[calc(100vw-var(--side-w,330px)-70px)] flex-col items-end gap-1.5 [body.hide-side_&]:right-[70px] [body.hide-side_&]:max-w-[calc(100vw-140px)] [body.lay-focus:not(.mobile)_&]:right-[70px] [body.lay-focus:not(.mobile)_&]:max-w-[calc(100vw-140px)] [body.lay-side-auto:not(.mobile)_&]:right-[70px] [body.lay-side-auto:not(.mobile)_&]:max-w-[calc(100vw-140px)] m2:right-2.5! m2:bottom-[calc(var(--mn)+10px)] m2:left-2.5 m2:max-w-none! m2:items-stretch';

// drag a drawings file over the chart (src/chart/drawings-transfer.ts)
SHELL['chart-wrap'] = '[&.io-drop]:outline-2 [&.io-drop]:-outline-offset-6 [&.io-drop]:outline-primary [&.io-drop]:outline-dashed';
// the script editor dialog (index.html)
Object.assign(SHELL, {
  'modal-script': MODAL, '#modal-script > .modal-box': MODAL_BOX, '#modal-script .modal-h': MODAL_H,
  '#modal-script .modal-box > .row:not(.end)': ROW, '#modal-script .row.end': ROW_END, 'modal-settings': MODAL,
});


// ---- chart chips: "drawings hidden" (draw.ts) and data trust (src/app/data-trust.ts: level ok / warn / bad, + wide)
export const HIDDEN_CHIP = 'absolute top-10 left-2.5 z-6 cursor-pointer rounded-xl border border-warn bg-panel px-2.5 py-[3px] text-[12px] text-warn';
export const TRUST = 'trust-chip inline-flex cursor-help items-center gap-1.5 rounded-[10px] bg-[color-mix(in_srgb,var(--muted)_12%,transparent)] px-2 py-px text-[11px] font-medium whitespace-nowrap text-muted-foreground [&_.dot]:inline-block [&_.dot]:size-[7px] [&_.dot]:rounded-full [&_.dot]:bg-muted-foreground [&.ok_.dot]:bg-up [&.warn_.dot]:bg-[#f6c343] [&.bad_.dot]:bg-down [&.bad_b]:text-down [&.wide_span:nth-of-type(1)]:text-[#f6c343] [&_.src]:max-w-40 [&_.src]:truncate [&_.src]:opacity-80 max-[1320px]:[&_.src]:hidden!';

// ---- multi-timeframe pane (src/chart/mtf.ts) + its toolbar buttons
export const MTF_ROW = 'flex min-h-0 flex-1 [&>#chart-wrap]:min-w-0 [&>#chart-wrap]:flex-[1_1_60%]';
export const MTF_PANE = 'flex min-w-0 flex-[0_0_40%] flex-col border-l';
export const MTF_HEAD = 'mtf-head flex items-center gap-2 overflow-hidden border-b px-2 py-1 whitespace-nowrap [&_.chk]:text-[11px] [&_select]:px-1 [&_select]:py-0.5';
export const MTF_CHART_WRAP = 'relative min-h-0 flex-1 [&>#mtf-chart]:absolute [&>#mtf-chart]:inset-0 [&>#mtf-msg]:pointer-events-none [&>#mtf-msg]:absolute [&>#mtf-msg]:inset-0 [&>#mtf-msg]:z-4 [&>#mtf-msg]:flex [&>#mtf-msg]:items-center [&>#mtf-msg]:justify-center [&>#mtf-msg]:text-muted-foreground';
/** trend word in the pane header / badge in the title bar: + up / down / flat */
export const MTF_TREND = 'text-[11px] [&.flat]:text-muted-foreground';
export const MTF_BADGE = 'tbadge rounded-[10px] px-2 py-0.5 text-[11px] font-medium [&.down]:bg-[#ef535022] [&.flat]:bg-[#787b8622] [&.flat]:text-muted-foreground [&.up]:bg-[#26a69a22]';
export const MTF_BTN = TB + ' [&.active]:border-[#2962ff] [&.active]:bg-[#2962ff] [&.active]:text-white';
export const HTF_BTN = TB + ' [&.active]:border-[#6a1b9a] [&.active]:bg-[#6a1b9a] [&.active]:text-white';
/** link group A / B / C: --lk is the group colour (set by mtf.ts) */
export const LINK_BTN = TB + ' link-chip [&_b]:min-w-2.5 [&_b]:text-[11px] [&.active]:border-[var(--lk)] [&.active]:text-[var(--lk)] [&.active]:shadow-[inset_0_0_0_1px_var(--lk)]';

// ---- page tabs over the chart (src/app/pages.ts; full-bleed pages: dashboard, journal, learn, news): .pg buttons (.active), ✕ .pg-x; #pages holds the popped-out tabs
export const PAGEBAR = 'flex flex-none items-end gap-0.5 overflow-x-auto border-b bg-background px-2 pt-1 [scrollbar-width:none] [&_.pg]:inline-flex [&_.pg]:h-[30px] [&_.pg]:items-center [&_.pg]:gap-1.5 [&_.pg]:rounded-t-lg [&_.pg]:rounded-b-none [&_.pg]:border [&_.pg]:border-b-0 [&_.pg]:border-transparent [&_.pg]:bg-transparent [&_.pg]:px-2.5 [&_.pg]:py-0 [&_.pg]:whitespace-nowrap [&_.pg]:text-muted-foreground [&_.pg:hover]:bg-hover [&_.pg:hover]:text-foreground [&_.pg.active]:relative [&_.pg.active]:top-px [&_.pg.active]:border-border [&_.pg.active]:bg-panel [&_.pg.active]:text-foreground [&_.pg-x]:inline-flex [&_.pg-x]:rounded-sm [&_.pg-x]:p-0.5 [&_.pg-x]:opacity-55 [&_.pg-x:hover]:bg-hover [&_.pg-x:hover]:opacity-100 mobile:hidden!';
export const PAGES = 'min-h-0 flex-1 overflow-auto bg-panel [&_.page]:mx-auto [&_.page]:max-w-[1040px] [&_.page]:px-6 [&_.page]:pt-[18px] [&_.page]:pb-10 [&_.page[data-page=dashboard]]:h-full [&_.page[data-page=dashboard]]:max-w-none [&_.page[data-page=dashboard]]:p-0 [&_.page[data-page=journal]]:h-full [&_.page[data-page=journal]]:max-w-none [&_.page[data-page=journal]]:p-0 [&_.page[data-page=learn]]:h-full [&_.page[data-page=learn]]:max-w-none [&_.page[data-page=learn]]:p-0 [&_.page[data-page=news]]:h-full [&_.page[data-page=news]]:max-w-none [&_.page[data-page=news]]:p-0 [&_.page-body]:block! [&_.page-body]:h-auto! [&_.page-body]:overflow-visible! [&_.page-body]:text-[14px]';

// ---- my orders: P/L pill in the title bar (positions.ts: pnl-up / pnl-down / pnl-flat) and the risk banner (risk-guard.ts)
export const PNL_PILL = 'mx-1.5 cursor-pointer rounded-full border bg-surface px-2.5 py-0.5 text-[12px] whitespace-nowrap text-foreground tabular-nums [-webkit-app-region:no-drag] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary [&.pnl-down]:border-[color-mix(in_srgb,var(--down)_45%,transparent)] [&.pnl-down]:text-down [&.pnl-up]:border-[color-mix(in_srgb,var(--up)_45%,transparent)] [&.pnl-up]:text-up mobile:px-2 mobile:py-px mobile:text-[11px]';
export const RISK_BANNER = 'fixed top-[42px] right-[calc(var(--side-w,330px)+10px)] z-44 flex max-w-[min(460px,calc(100vw-var(--side-w,330px)-30px))] flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg bg-bad-bg px-3 py-2 text-[12.5px] text-bad-fg shadow-[0_4px_14px_var(--shadow)] data-[kind=cool]:bg-warn-bg data-[kind=cool]:text-warn-fg [body.hide-side_&]:right-[70px] [body.hide-side_&]:max-w-[min(460px,calc(100vw-90px))] [body.lay-focus:not(.mobile)_&]:right-[70px] [body.lay-focus:not(.mobile)_&]:max-w-[min(460px,calc(100vw-90px))] [body.lay-side-auto:not(.mobile)_&]:right-[70px] [body.lay-side-auto:not(.mobile)_&]:max-w-[min(460px,calc(100vw-90px))] [&_span]:flex-[1_1_260px] [&_span]:font-medium [&_small]:text-[10.5px] [&_small]:opacity-85 [&_button]:ml-auto [&_button]:cursor-pointer [&_button]:rounded-md [&_button]:border [&_button]:border-current [&_button]:bg-transparent [&_button]:px-2 [&_button]:py-0.5 [&_button]:text-[11px] [&_button]:text-inherit m2:right-2! m2:left-2 m2:max-w-none!';
Object.assign(SHELL, { 'positions-panel': 'border-b p-3 text-[12px]' });

// side-panel sections in index.html (ราคา / วิเคราะห์ / ฝึก tabs); the tab components use the same constants
Object.assign(SHELL, { '#tab-market .wl-h': PANEL_H_MKT, '[data-fold="alerts"] > summary': FOLD_SUM, '[data-fold="tools"] > summary': FOLD_SUM, 'alerts-n': FOLD_N,
  'tab-market': '[--row-line:color-mix(in_srgb,var(--line)_75%,transparent)]', 'add-form': ADD_FORM, 'alert-form': ALERT_FORM, alerts: 'mt-2 mb-0 list-none p-0', wl: WL, '#tab-market .wl-tip': WL_TIP, '#tab-market .ro-note': RO_NOTE,
  planner: 'block overflow-x-hidden px-3 py-2.5', 'theme-btn': 'text-[15px] leading-none', 'sc-delete': 'text-bad-fg',
  'sc-code': 'h-[52vh] w-full resize-y rounded-md border bg-background p-2.5 font-mono text-[12px] leading-normal text-foreground [tab-size:2]' });
const addPanel = (sel: string, cls: string): void => { for (const el of document.querySelectorAll(sel)) el.className += ' ' + cls; };
addPanel('#tab-market > .panel:not(.panel-foot)', PANEL_MKT);
addPanel('#tab-market > .panel-foot', PANEL_FOOT);
addPanel('#tab-analysis > .panel, #tab-practice > .panel', PANEL);

// last: every SHELL entry above is in place
applyShell();
