// Classes for page / feature elements that are built as DOM or HTML strings outside Svelte (smart alerts, news
// markers, the pages' roots, title-bar page buttons, widget drawing bars, the setup guide). Tailwind scans this file.

/** title-bar "ข่าวแรงใน X นาที" (smart-alerts.ts toggles .urgent / .hidden) */
export const NEWS_SOON = 'news-soon mr-1.5 rounded-[10px] border border-warn bg-transparent px-2 py-0.5 text-[11px] whitespace-nowrap text-warn [-webkit-app-region:no-drag] [&.urgent]:bg-warn [&.urgent]:text-background';
/** chart news-marker tooltip */
export const NEWS_TIP = 'news-tip pointer-events-none absolute z-[6] max-w-[220px] rounded-md border bg-panel px-2 py-1.5 text-[11px] text-foreground shadow-[0_4px_16px_var(--shadow)] [&_.muted]:mt-0.5';

// ---- page roots (index.ts of each page). Phone: `m-full` = a full-screen page above the bottom nav (+ .hidden).
const M_FULL = '[&.m-full]:fixed [&.m-full]:inset-x-0 [&.m-full]:top-0 [&.m-full]:bottom-[calc(56px+env(safe-area-inset-bottom))] [&.m-full]:z-40 [&.m-full]:pt-[env(safe-area-inset-top)]';
export const NP_ROOT = `np flex h-full min-h-0 flex-col bg-background ${M_FULL} [&.m-full]:block [&.m-full]:overflow-auto`;
export const LC_ROOT = `lc flex h-full min-h-0 bg-background text-foreground ${M_FULL} [&_.ic]:m-0`;
export const DASH_ROOT = `dash relative flex h-full min-h-0 flex-col bg-background text-foreground ${M_FULL} [&.is-dragging]:cursor-grabbing! [&.is-dragging]:select-none [&.is-dragging_*]:cursor-grabbing! [&.is-dragging_*]:select-none [&.m-full_.dash-grid]:auto-rows-[140px] [&.m-full_.dash-grid]:grid-cols-1 [&.m-full_.dash-grid]:p-2.5 [&.m-full_.dash-grid>.wd]:col-[1/-1]!`;
/** journal: .pos / .neg money colours and the .spin loader inside it */
export const JR_ROOT = `jr h-full overflow-auto bg-background text-foreground ${M_FULL} [&.m-full]:z-41 [&_.neg]:text-down [&_.pos]:text-up [&_.spin]:animate-spin`;
/** the journal's "ปิดไม้ … จดไว้ก่อนลืม" toast: TOAST + these */
export const JR_QT = 'jr-qt [&_.jr-qt-b]:ml-auto [&_.jr-qt-b]:cursor-pointer [&_.jr-qt-b]:rounded-md [&_.jr-qt-b]:border [&_.jr-qt-b]:border-primary [&_.jr-qt-b]:bg-primary [&_.jr-qt-b]:px-2.5 [&_.jr-qt-b]:py-[3px] [&_.jr-qt-b]:text-[12px] [&_.jr-qt-b]:whitespace-nowrap [&_.jr-qt-b]:text-white [&_.jr-qt-x]:inline-flex [&_.jr-qt-x]:cursor-pointer [&_.jr-qt-x]:border-0 [&_.jr-qt-x]:bg-transparent [&_.jr-qt-x]:p-0.5 [&_.jr-qt-x]:text-inherit';

// ---- title-bar page buttons (icon + label; the label hides on narrow windows)
const TB_PAGE = 'relative inline-flex w-auto items-center gap-1.5 rounded-lg px-2.5 py-0 text-[13px] whitespace-nowrap [-webkit-app-region:no-drag] max-[1180px]:px-1.5 max-[1180px]:[&_.tb-lbl]:[display:none] [&_.ic]:m-0';
export const LEARN_BTN = `${TB_PAGE} text-text-2 hover:bg-hover hover:text-foreground [&.on]:bg-primary/12 [&.on]:text-primary max-[1180px]:[&_span]:[display:none]`;
export const NEWS_BTN = 'relative [-webkit-app-region:no-drag] hover:bg-hover hover:text-foreground [&.on]:bg-primary/12 [&.on]:text-primary';
export const JOURNAL_BTN = TB_PAGE;
export const DASH_BTN = `${TB_PAGE} [&.on]:text-primary`;
export const NEWS_BADGE = 'not-empty:absolute not-empty:top-0.5 not-empty:right-0 not-empty:h-[15px] not-empty:min-w-[15px] not-empty:rounded-lg not-empty:bg-primary not-empty:px-1 not-empty:text-center not-empty:text-[9.5px] not-empty:leading-[15px] not-empty:font-bold not-empty:text-white';

// ---- dashboard chart widgets: drawing selection bar + "แสดงที่ซ่อนไว้ (N)" (widget-drawings.ts; .hidden toggles)
export const WDD_BAR = 'wdd-bar absolute top-1.5 left-1/2 z-[4] flex -translate-x-1/2 gap-1 rounded-[7px] border bg-panel p-[3px] shadow-[0_4px_14px_rgba(0,0,0,.25)] [&_button]:inline-flex [&_button]:cursor-pointer [&_button]:items-center [&_button]:gap-1 [&_button]:rounded-[5px] [&_button]:border-0 [&_button]:bg-transparent [&_button]:px-2 [&_button]:py-[3px] [&_button]:text-[11.5px] [&_button]:text-foreground [&_button:hover]:bg-muted-foreground/16 [&_button[data-b=del]:hover]:text-down [&_button.is-locked]:cursor-not-allowed [&_button.is-locked]:opacity-50';
export const WDD_UNHIDE = 'wdd-unhide absolute top-1.5 left-1/2 z-[4] inline-flex -translate-x-1/2 cursor-pointer items-center gap-1 rounded-[7px] border bg-panel px-2 py-[3px] text-[11.5px] whitespace-nowrap text-muted-foreground hover:text-primary';

// ---- setup guide overlay (src/ui/setup/index.ts; .hidden toggles). Its content styles are on .su-body (Setup.svelte).
export const SETUP_ROOT = 'fixed inset-0 z-[9000] flex items-center justify-center bg-black/60 p-4 mobile:items-stretch mobile:p-0';
