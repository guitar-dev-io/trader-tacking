# Price Tracker bridge for MetaTrader 5, in Python (runs with Windows Python inside the app's Wine bottle).
# It stands in for the PriceTrackerBridge EA: same TCP link (127.0.0.1:<port>) and the same JSON lines, so the app
# does not care which one it talks to. Uses MetaQuotes' MetaTrader5 package, which starts the terminal itself, so
# no EA has to be attached to a chart and no WebRequest / algo-trading setting is needed.
# READ-ONLY: it never sends an order. TRADE commands are answered "not available"; chart drawing is not supported.
import argparse, ctypes, json, os, socket, sys, time
from urllib.parse import unquote
from datetime import datetime, timezone

import MetaTrader5 as mt5

BUILD = 110          # same protocol level as EA 1.10 (the app compares it with its bundled EA build)
PY_VERSION = 4       # this script's own version: the app restarts an older bridge (keep in sync with PY_BRIDGE_VERSION in mt5-bottle.ts)
TF = {"M1": mt5.TIMEFRAME_M1, "M5": mt5.TIMEFRAME_M5, "M15": mt5.TIMEFRAME_M15, "M30": mt5.TIMEFRAME_M30,
      "H1": mt5.TIMEFRAME_H1, "H4": mt5.TIMEFRAME_H4, "D1": mt5.TIMEFRAME_D1, "W1": mt5.TIMEFRAME_W1}
ORDER_TYPES = {2: "buy_limit", 3: "sell_limit", 4: "buy_stop", 5: "sell_stop", 6: "buy_stop_limit", 7: "sell_stop_limit"}
ENTRY = {0: "in", 1: "out", 2: "inout", 3: "outby"}

ap = argparse.ArgumentParser()
ap.add_argument("--port", type=int, default=7788)
ap.add_argument("--host", default="127.0.0.1")
ap.add_argument("--terminal", required=True, help=r"C:\...\terminal64.exe")
ap.add_argument("--portable", action="store_true")
ap.add_argument("--hide", action="store_true", help="hide the terminal's windows")
ap.add_argument("--timer-ms", type=int, default=100)
ap.add_argument("--log", default="")
A = ap.parse_args()

_logf = open(A.log, "a", encoding="utf-8") if A.log else None
def log(*a):
    line = time.strftime("%Y-%m-%d %H:%M:%S ") + " ".join(str(x) for x in a)
    print(line, flush=True)
    if _logf:
        _logf.write(line + "\n"); _logf.flush()

# ------------------------------------------------------------------ hide the terminal (Win32, through Wine)
user32 = ctypes.windll.user32 if os.name == "nt" else None
WNDENUMPROC = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p) if user32 else None
hide = A.hide          # the app can switch it with SHOW|1 / SHOW|0 (e.g. to use MT5's own "Open an Account")
def show_terminal(visible):
    """Hide (SW_HIDE) or show (SW_SHOW + to front) the terminal's main windows."""
    if not user32: return
    changed = []
    def cb(hwnd, _):
        buf = ctypes.create_unicode_buffer(256)
        user32.GetClassNameW(hwnd, buf, 256)
        if buf.value.startswith("MetaQuotes::MetaTrader") and bool(user32.IsWindowVisible(hwnd)) != visible:
            user32.ShowWindow(hwnd, 5 if visible else 0)
            if visible: user32.SetForegroundWindow(hwnd)
            changed.append(buf.value)
        return True
    user32.EnumWindows(WNDENUMPROC(cb), 0)
    if changed:
        log("showed" if visible else "hid", "terminal window(s):", ", ".join(changed))
def hide_terminal(): show_terminal(False)

# ------------------------------------------------------------------ terminal
# The link to the app comes first and never waits for the terminal: a terminal with no account (first run, after
# sign-out) cannot be initialised without a login, and the app has to be told so it can ask for one.
term_ok = False       # mt5.initialize() succeeded (the terminal runs and this script is attached to it)
next_init = 0.0
def try_terminal(**creds):
    """Attach to (and if needed start) the terminal; with login/password/server it also logs in."""
    global term_ok, next_init
    ok = mt5.initialize(path=A.terminal, portable=A.portable, timeout=60000 if creds else 20000, **creds)
    term_ok = bool(ok)
    if ok:
        ti = mt5.terminal_info()
        log("terminal ready:", ti.name if ti else "?", "build", mt5.version())
    else:
        next_init = time.time() + 15
        log("terminal not ready:", mt5.last_error(), "(no account logged in yet?)" if not creds else "")
    return ok
def logged_in():
    if not term_ok: return False
    a = mt5.account_info()
    return bool(a and a.login)

offset = 0            # broker server time - UTC (seconds), rounded to 15 min
def calc_offset(symbols):
    """Server time from the newest tick (a 24/7 symbol such as BTC keeps it right on weekends)."""
    global offset
    now = time.time(); best = None
    for s in symbols:
        t = mt5.symbol_info_tick(s)
        if t and t.time and (best is None or t.time > best):
            best = t.time
    if best is not None:
        d = best - now
        cand = int(round(d / 900.0) * 900)
        if abs(d - cand) < 600:               # a fresh tick: trust it
            offset = cand

def digits(sym):
    i = mt5.symbol_info(sym)
    return i.digits if i else 5

def bar(r, dg):
    return [int(r["time"]) - offset, round(float(r["open"]), dg), round(float(r["high"]), dg), round(float(r["low"]), dg),
            round(float(r["close"]), dg), int(r["tick_volume"])]

# ------------------------------------------------------------------ link to the app
sock = None; rx = b""
watch = {}            # sym -> last time_msc
subs = {}             # slot -> dict(sym, tf, tfName, last)
pos_sub = False; pos_last = ""; pos_at = 0.0
day_open = {}         # sym -> (fetched_at, open)

def send(obj):
    global sock
    if not sock: return False
    try:
        sock.sendall((json.dumps(obj, separators=(",", ":"), ensure_ascii=False) + "\n").encode("utf-8"))
        return True
    except OSError as e:
        log("send failed:", e, "- reconnecting"); drop(); return False

def drop():
    global sock, rx
    try:
        if sock: sock.close()
    except OSError: pass
    sock = None; rx = b""

def market_watch():
    syms = mt5.symbols_get() or []
    return [s.name for s in syms if s.select][:300]

def hello():
    a = mt5.account_info() if term_ok else None
    send({"t": "hello", "v": 3, "build": BUILD, "bridge": "python", "pyv": PY_VERSION, "caps": ["pos", "deals", "balance", "acct", "syms", "login"], "loggedIn": bool(a and a.login), "terminal": term_ok,
          "broker": a.company if a else "", "company": a.company if a else "", "server": a.server if a else "",
          "login": a.login if a else 0, "currency": a.currency if a else "", "port": A.port, "offset": offset,
          "symbols": market_watch()})

def ensure_link():
    global sock, last_try, watch, subs, pos_sub, pos_last
    if sock: return True
    if time.time() - last_try < 3: return False
    last_try = time.time()
    try:
        s = socket.create_connection((A.host, A.port), timeout=1)
        s.setblocking(False); s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    except OSError:
        return False
    sock = s; watch = {}; subs = {}; pos_sub = False; pos_last = ""
    if term_ok: calc_offset(market_watch())
    log("connected to Price Tracker on port", A.port)
    hello()
    return sock is not None
last_try = 0.0
quitting = False

def read_commands():
    global rx
    try:
        while True:
            d = sock.recv(65536)
            if not d:
                log("app closed the link"); drop(); return
            rx += d
    except BlockingIOError:
        pass
    except OSError as e:
        log("read failed:", e); drop(); return
    while b"\n" in rx:
        line, rx_rest = rx.split(b"\n", 1)
        rx = rx_rest
        line = line.decode("utf-8", "replace").strip()
        if line:
            try: handle(line)
            except Exception as e: log("command failed:", line[:80], repr(e))
        if not sock: return

# ------------------------------------------------------------------ commands (same as the EA)
def handle(line):
    global pos_sub, hide, quitting
    f = line.split("|"); c = f[0]
    if c == "PING": send({"t": "pong"})
    elif c == "WATCH" and len(f) >= 2:
        watch.clear()
        for s in f[1].split(","):
            if not s: continue
            if not mt5.symbol_select(s, True): send({"t": "unknown", "s": s}); continue
            watch[s] = 0
    elif c == "HIST" and len(f) >= 6: history(f[1], f[2], f[3], int(f[4] or 0), int(f[5] or 0))
    elif c == "POS": pos_sub = not (len(f) >= 2 and f[1] == "0"); positions(True)
    elif c == "DEALS" and len(f) >= 4: deals(f[1], int(f[2] or 0), int(f[3] or 0))
    elif c == "SYMS" and len(f) >= 2: symbols(f[1])
    elif c == "SUB" and len(f) >= 4:
        mt5.symbol_select(f[2], True)
        subs[f[1]] = {"sym": f[2], "tfName": f[3], "tf": TF.get(f[3], mt5.TIMEFRAME_M5), "last": None}
    elif c in ("OBJSYNC", "OBJCLR") and len(f) >= 3:
        send({"t": "objs", "id": int(f[1] or 0), "s": f[2], "charts": 0, "del": 0})    # no chart drawing from Python
    elif c == "OBJ": pass
    elif c == "LOGIN" and len(f) >= 5: login(f[1], f[2], unquote(f[3]), unquote("|".join(f[4:])))
    elif c == "QUIT":
        log("asked to quit by the app"); quitting = True
    elif c == "SHOW" and len(f) >= 2:
        hide = f[1] == "0"; show_terminal(not hide)
    elif c == "TRADE" and len(f) >= 2:
        send({"t": "trade", "id": int(f[1] or 0), "ok": False, "ticket": 0, "code": 0,
              "msg": "sending orders is not available with the Python bridge (read-only)"})

def login(rid, login_no, server, password):
    """Log the terminal in to a broker account. The password is used once and never logged or stored here (MT5 keeps
    the account itself, like logging in from its own dialog)."""
    try: n = int(login_no)
    except ValueError:
        send({"t": "login", "id": int(rid), "ok": False, "code": -2, "msg": "account number must be digits"}); return
    log("login to", n, "on", server, "(saved password)" if not password else "")
    # no password: MT5 uses the one it saved for this account (switching between accounts it already knows)
    creds = {"login": n, "server": server, **({"password": password} if password else {})}
    if term_ok: ok = mt5.login(n, password=password, server=server, timeout=60000) if password else mt5.login(n, server=server, timeout=60000)
    else: ok = try_terminal(**creds)
    err = mt5.last_error()
    a = mt5.account_info() if ok else None
    send({"t": "login", "id": int(rid), "ok": bool(ok), "code": err[0] if err else 0, "msg": err[1] if err else "",
          "login": a.login if a else n, "server": a.server if a else server, "company": a.company if a else ""})
    log("login", "ok" if ok else "failed", err)
    if ok:
        calc_offset(market_watch()); hello()

def history(rid, sym, tfName, count, to_unix):
    if not mt5.symbol_select(sym, True):
        send({"t": "err", "id": int(rid), "msg": "unknown symbol " + sym}); return
    count = max(10, min(count, 5000)); tf = TF.get(tfName, mt5.TIMEFRAME_M5)
    r = mt5.copy_rates_from(sym, tf, to_unix + offset, count) if to_unix > 0 else mt5.copy_rates_from_pos(sym, tf, 0, count)
    if r is None or len(r) == 0:
        send({"t": "err", "id": int(rid), "retry": 1, "msg": "history not ready (%s)" % (mt5.last_error(),)}); return
    dg = digits(sym)
    send({"t": "bars", "id": int(rid), "s": sym, "tf": tfName, "dg": dg, "bars": [bar(x, dg) for x in r]})

def send_ticks():
    for s in list(watch):
        t = mt5.symbol_info_tick(s)
        if not t or t.time_msc == watch[s]: continue
        watch[s] = t.time_msc; dg = digits(s)
        fo = day_open.get(s)
        if not fo or time.time() - fo[0] > 60:
            d1 = mt5.copy_rates_from_pos(s, mt5.TIMEFRAME_D1, 0, 1)
            fo = (time.time(), float(d1[0]["open"]) if d1 is not None and len(d1) else 0.0); day_open[s] = fo
        send({"t": "tick", "s": s, "bid": round(t.bid, dg), "ask": round(t.ask, dg), "ms": int(t.time_msc) - offset * 1000,
              "dg": dg, "open": round(fo[1], dg)})

def send_subs():
    for slot, sb in list(subs.items()):
        r = mt5.copy_rates_from_pos(sb["sym"], sb["tf"], 0, 2)
        if r is None or len(r) != 2: continue
        cur = (int(r[1]["time"]), float(r[1]["close"]), float(r[1]["high"]), float(r[1]["low"]))
        last = sb["last"]
        if last == cur: continue
        dg = digits(sb["sym"]); new_bar = last is None or last[0] != cur[0]
        bars = [bar(r[0], dg), bar(r[1], dg)] if new_bar else [bar(r[1], dg)]
        send({"t": "bar", "slot": slot, "s": sb["sym"], "tf": sb["tfName"], "bars": bars})
        sb["last"] = cur

def money(sym, dg):
    i = mt5.symbol_info(sym)
    return {"dg": dg, "tv": i.trade_tick_value if i else 0, "tsz": i.trade_tick_size if i else 0, "cs": i.trade_contract_size if i else 0}

def positions(force):
    global pos_last, pos_at
    if not force and not pos_sub: return
    if not force and time.time() - pos_at < 1: return
    pos_at = time.time()
    a = mt5.account_info()
    acct = {"currency": a.currency, "balance": a.balance, "equity": a.equity, "margin": a.margin, "free": a.margin_free,
            "leverage": a.leverage, "demo": a.trade_mode != mt5.ACCOUNT_TRADE_MODE_REAL, "credit": a.credit} if a else {}
    ps = []
    for p in mt5.positions_get() or []:
        dg = digits(p.symbol)
        ps.append({"ticket": p.ticket, "s": p.symbol, "side": "buy" if p.type == mt5.POSITION_TYPE_BUY else "sell", "vol": p.volume,
                   "open": p.price_open, "sl": p.sl, "tp": p.tp, "price": p.price_current, "profit": p.profit, "swap": p.swap,
                   "time": p.time - offset, "magic": p.magic, "comment": p.comment, **money(p.symbol, dg)})
    os_ = []
    for o in mt5.orders_get() or []:
        dg = digits(o.symbol)
        os_.append({"ticket": o.ticket, "s": o.symbol, "type": ORDER_TYPES.get(o.type, str(o.type)), "vol": o.volume_current,
                    "price": o.price_open, "sl": o.sl, "tp": o.tp, "time": o.time_setup - offset, **money(o.symbol, dg)})
    msg = {"t": "pos", "acct": acct, "positions": ps, "orders": os_}
    s = json.dumps(msg, separators=(",", ":"))
    if not force and s == pos_last: return
    pos_last = s; send(msg)

def deals(rid, from_unix, to_unix):
    a = datetime.fromtimestamp(from_unix + offset, timezone.utc)
    b = datetime.fromtimestamp((to_unix + offset) if to_unix > 0 else time.time() + offset + 3600, timezone.utc)
    ds = mt5.history_deals_get(a, b)
    if ds is None:
        send({"t": "err", "id": int(rid), "msg": "history_deals_get failed (%s)" % (mt5.last_error(),)}); return
    out = []
    for d in list(ds)[:2000]:
        if d.type == mt5.DEAL_TYPE_BALANCE:
            out.append({"ticket": d.ticket, "pos": 0, "s": "", "side": "balance", "entry": "in", "vol": 0, "price": 0, "profit": d.profit,
                        "commission": 0, "swap": 0, "time": d.time - offset}); continue
        if d.type not in (mt5.DEAL_TYPE_BUY, mt5.DEAL_TYPE_SELL): continue
        out.append({"ticket": d.ticket, "pos": d.position_id, "s": d.symbol, "side": "buy" if d.type == mt5.DEAL_TYPE_BUY else "sell",
                    "entry": ENTRY.get(d.entry, "in"), "vol": d.volume, "price": d.price, "profit": d.profit, "commission": d.commission,
                    "swap": d.swap, "time": d.time - offset})
    send({"t": "deals", "id": int(rid), "deals": out})

def symbols(rid):
    ss = mt5.symbols_get() or []; n = len(ss)
    if n == 0: send({"t": "syms", "id": int(rid), "n": 0, "done": 1, "list": []}); return
    for i in range(0, n, 200):
        chunk = [[s.name, s.description, s.path] for s in ss[i:i + 200]]
        if not send({"t": "syms", "id": int(rid), "n": n, "done": 1 if i + 200 >= n else 0, "list": chunk}): return

# ------------------------------------------------------------------ main loop
def main():
    global term_ok
    log("Price Tracker Python bridge starting, port", A.port, "terminal", A.terminal)
    hidden_at = 0.0; off_at = 0.0; was_logged = None
    while True:
        if hide and time.time() - hidden_at > 2:
            hidden_at = time.time()
            try: hide_terminal()
            except Exception as e: log("hide failed:", repr(e))
        linked = ensure_link()
        if not term_ok and time.time() >= next_init:
            if try_terminal() and sock: hello()
        elif term_ok and mt5.terminal_info() is None:
            log("terminal gone:", mt5.last_error(), "- starting it again"); mt5.shutdown(); term_ok = False
            if sock: hello()
        if linked and sock:
            read_commands()
            if quitting:
                drop(); return
            li = logged_in()
            if was_logged is not None and li != was_logged and sock: hello()     # logged in / out in MT5 itself
            was_logged = li
            if sock and li:
                if time.time() - off_at > 300: off_at = time.time(); calc_offset(list(watch) or market_watch())
                send_ticks(); send_subs(); positions(False)
        time.sleep(max(0.02, A.timer_ms / 1000.0))

if __name__ == "__main__":
    try: main()
    except KeyboardInterrupt: pass
    finally: mt5.shutdown()
