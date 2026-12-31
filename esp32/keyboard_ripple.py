import colorsys
import math
import random
import socket
import threading
import time
import tkinter as tk
from tkinter import colorchooser
from collections import deque

import numpy as np
from pynput import keyboard, mouse

# ═══════════════════════════════════════════════════════════════
#  ESP32 & ŞERİT AYARLARI
# ═══════════════════════════════════════════════════════════════
ESP32_IP = "192.168.1.32"
PORT = 4210
NUM_LEDS = 58
TARGET_FPS = 60

# Klavye tuşlarının yatay fiziksel konumuna göre 0.0 (sol) -> 1.0 (sağ) haritası
KEY_POS_MAP = {
    # Sol bölge
    "esc": 0.04, "`": 0.05, "tab": 0.06, "caps_lock": 0.07, "shift": 0.08, "ctrl_l": 0.06, "alt_l": 0.14,
    "1": 0.08, "q": 0.10, "a": 0.12, "z": 0.14,
    "2": 0.15, "w": 0.17, "s": 0.19, "x": 0.21,
    "3": 0.22, "e": 0.24, "d": 0.26, "c": 0.28,
    "4": 0.29, "r": 0.31, "f": 0.33, "v": 0.35,
    "5": 0.36, "t": 0.38, "g": 0.40, "b": 0.42,
    # Orta bölge
    "6": 0.44, "y": 0.46, "h": 0.48, "n": 0.50, "space": 0.50,
    "7": 0.52, "u": 0.54, "j": 0.56, "m": 0.58,
    "8": 0.60, "i": 0.62, "k": 0.64, ",": 0.66, "ö": 0.66,
    # Sağ bölge
    "9": 0.68, "o": 0.70, "l": 0.72, ".": 0.74, "ç": 0.74,
    "0": 0.76, "p": 0.78, "ş": 0.80, "ğ": 0.82, "ü": 0.85, "ı": 0.62,
    "-": 0.82, "=": 0.86, "backspace": 0.90, "enter": 0.88, "shift_r": 0.88,
    "left": 0.86, "up": 0.90, "down": 0.90, "right": 0.94, "delete": 0.92,
}

EFFECT_MODES = [
    ("ripple", "Işık Dalgası (Ripple)", "Tuşun konumundan iki yana yayılan klasik dalga"),
    ("shockwave", "Şok Dalgası", "Parlak çekirdekle genişleyen kalın enerji halkası"),
    ("mirror_wave", "Aynalı Dalga", "Tuşun karşı simetriğinde de eşzamanlı dalga üretir"),
    ("spark", "Kıvılcım Noktası", "Basılan tuş hizasında keskin parıltı ve yumuşak sönüm"),
    ("meteor", "Kayan İz (Meteor)", "Tuş noktasından şerit ucuna doğru süzülen iz"),
    ("lightning", "Şimşek Çakması", "Tuş bölgesinde ani elektrik arkı parlaması"),
    ("confetti", "Konfeti Patlaması", "Her tuşta şeride dağılan renkli kıvılcım taneleri"),
    ("rain", "Dijital Yağmur", "Tuşlarla tetiklenen ve şeritte kayan ışık damlaları"),
    ("heatmap", "Yazma Isısı", "Hızlı yazdıkça biriken enerji ve renk yoğunluğu"),
    ("wpm_bar", "Yazma Hızı (WPM)", "Tuş hızına göre genişleyen canlı performans barı"),
    ("center_burst", "Merkez Patlama", "Her tuşta merkezden iki uca simetrik enerji dalgası"),
    ("ambient_pulse", "Zemin + Dalga", "Loş masaüstü ışığı üzerine binen yumuşak tuş dalgaları"),
]

COLOR_MODES = [
    ("rainbow", "Gökkuşağı", "#00E5FF"),
    ("cyberpunk", "Cyberpunk", "#FF0096"),
    ("aurora", "Kuzey Işıkları", "#00E676"),
    ("fire", "Ateş", "#FF5500"),
    ("ocean", "Okyanus", "#2979FF"),
    ("custom", "Özel Renk", "#E4E7EC"),
]

PALETTES = {
    "cyberpunk": [(255, 0, 150), (0, 229, 255), (130, 40, 255)],
    "aurora": [(0, 255, 140), (0, 180, 255), (145, 70, 255)],
    "fire": [(255, 25, 0), (255, 110, 0), (255, 210, 20)],
    "ocean": [(0, 60, 255), (0, 175, 255), (110, 240, 255)],
}


def key_to_label_and_pos(key):
    try:
        if hasattr(key, "char") and key.char:
            ch = key.char.lower()
            pos = KEY_POS_MAP.get(ch, random.uniform(0.15, 0.85))
            return ch.upper(), pos
        name = str(key).replace("Key.", "").lower()
        pos = KEY_POS_MAP.get(name, 0.50)
        return name.upper(), pos
    except Exception:
        return "KEY", 0.50


class KeyRippleEngine:
    def __init__(self):
        self.effect = "ripple"
        self.color_mode = "rainbow"
        self.custom_rgb = (0, 229, 255)
        self.ambient_rgb = (70, 110, 180)
        self.wave_speed = 1.15
        self.fade_rate = 0.90
        self.ambient_floor = 0.04
        self.mouse_enabled = True
        self.allow_repeat = False

        self.lock = threading.Lock()
        self.ripples = []
        self.meteors = []
        self.buffer = np.zeros((NUM_LEDS, 3), dtype=np.float32)
        self.heat = np.zeros(NUM_LEDS, dtype=np.float32)
        self.wpm_smooth = 0.0
        self.hue_step = 0.0

        self.last_key_label = "—"
        self.total_presses = 0
        self.press_times = deque(maxlen=60)

    def _next_color(self):
        if self.color_mode == "custom":
            return self.custom_rgb
        if self.color_mode == "rainbow":
            self.hue_step = (self.hue_step + 0.085) % 1.0
            r, g, b = colorsys.hsv_to_rgb(self.hue_step, 0.92, 1.0)
            return (int(r * 255), int(g * 255), int(b * 255))
        pal = PALETTES.get(self.color_mode, PALETTES["cyberpunk"])
        return random.choice(pal)

    def trigger(self, norm_pos: float, label: str, is_mouse: bool = False):
        if is_mouse and not self.mouse_enabled:
            return
        idx = float(np.clip(norm_pos, 0.0, 1.0) * (NUM_LEDS - 1))
        with self.lock:
            col = (255, 215, 110) if (is_mouse and self.color_mode != "custom") else self._next_color()
            self.last_key_label = label[:12]
            self.total_presses += 1
            self.press_times.append(time.time())

            eff = self.effect
            if eff in ("ripple", "ambient_pulse"):
                self.ripples.append({"pos": idx, "radius": 0.0, "life": 1.0, "color": col, "wide": False})
            elif eff == "shockwave":
                self.ripples.append({"pos": idx, "radius": 0.0, "life": 1.0, "color": col, "wide": True})
                p0 = int(round(idx))
                if 0 <= p0 < NUM_LEDS:
                    self.buffer[p0] = [255.0, 255.0, 255.0]
            elif eff == "mirror_wave":
                self.ripples.append({"pos": idx, "radius": 0.0, "life": 1.0, "color": col, "wide": False})
                self.ripples.append({"pos": float(NUM_LEDS - 1) - idx, "radius": 0.0, "life": 1.0, "color": col, "wide": False})
            elif eff == "center_burst":
                self.ripples.append({"pos": float(NUM_LEDS // 2), "radius": 0.0, "life": 1.0, "color": col, "wide": False})
            elif eff == "spark":
                center = int(round(idx))
                for d in (-1, 0, 1):
                    p = center + d
                    if 0 <= p < NUM_LEDS:
                        k = 1.0 if d == 0 else 0.55
                        self.buffer[p] = np.maximum(self.buffer[p], np.array(col, dtype=np.float32) * k)
            elif eff == "meteor":
                direction = 1.0 if idx < (NUM_LEDS / 2.0) else -1.0
                self.meteors.append({"pos": idx, "dir": direction, "life": 1.0, "color": col, "speed": 1.25})
            elif eff == "rain":
                drop_pos = float(random.randint(0, NUM_LEDS - 1))
                direction = 1.0 if random.random() < 0.5 else -1.0
                self.meteors.append({"pos": drop_pos, "dir": direction, "life": 1.0, "color": col, "speed": 0.55})
            elif eff == "lightning":
                center = int(round(idx))
                span = random.randint(4, 9)
                for _ in range(span):
                    p = center + random.randint(-5, 5)
                    if 0 <= p < NUM_LEDS:
                        arc = np.array([220.0, 240.0, 255.0], dtype=np.float32) if random.random() < 0.4 else np.array(col, dtype=np.float32)
                        self.buffer[p] = np.maximum(self.buffer[p], arc)
            elif eff == "confetti":
                for _ in range(5):
                    p = random.randint(0, NUM_LEDS - 1)
                    c_rand = np.array(self._next_color(), dtype=np.float32)
                    self.buffer[p] = np.maximum(self.buffer[p], c_rand)
            elif eff == "heatmap":
                center = int(round(idx))
                for d in range(-2, 3):
                    p = center + d
                    if 0 <= p < NUM_LEDS:
                        self.heat[p] = min(1.0, self.heat[p] + (0.65 - abs(d) * 0.16))

    def step(self) -> bytes:
        with self.lock:
            eff = self.effect
            fade = self.fade_rate
            spd = self.wave_speed
            self.buffer *= fade

            # Zemin parıltısı
            if eff == "ambient_pulse" or self.ambient_floor > 0.005:
                floor_val = max(self.ambient_floor, 0.08 if eff == "ambient_pulse" else 0.0)
                if floor_val > 0.0:
                    base_c = np.array(self.ambient_rgb, dtype=np.float32)
                    self.buffer = np.maximum(self.buffer, base_c * floor_val)

            # Ripples (Işık Dalgası, Şok Dalgası, Aynalı Dalga, Merkez Patlama, Zemin+Dalga)
            alive_ripples = []
            for rp in self.ripples:
                rp["radius"] += 0.65 * spd
                rp["life"] *= (0.86 + (fade - 0.82) * 0.45)
                if rp["life"] > 0.04 and rp["radius"] < NUM_LEDS:
                    c = np.array(rp["color"], dtype=np.float32) * rp["life"]
                    for side in (-1.0, 1.0):
                        p = int(round(rp["pos"] + side * rp["radius"]))
                        if 0 <= p < NUM_LEDS:
                            self.buffer[p] = np.maximum(self.buffer[p], c)
                        if rp.get("wide"):
                            for w_off in (-1, 1):
                                pw = p + w_off
                                if 0 <= pw < NUM_LEDS:
                                    self.buffer[pw] = np.maximum(self.buffer[pw], c * 0.45)
                    alive_ripples.append(rp)
            self.ripples = alive_ripples

            # Meteors & Rain
            alive_meteors = []
            for mt in self.meteors:
                mt["pos"] += mt["dir"] * (mt.get("speed", 1.25) * spd)
                mt["life"] *= 0.94
                p = int(round(mt["pos"]))
                if 0 <= p < NUM_LEDS and mt["life"] > 0.05:
                    c = np.array(mt["color"], dtype=np.float32) * mt["life"]
                    self.buffer[p] = np.maximum(self.buffer[p], c)
                    alive_meteors.append(mt)
            self.meteors = alive_meteors

            # WPM Bar (Yazma Hızı Göstergesi)
            if eff == "wpm_bar":
                now_t = time.time()
                kps = sum(1 for t in self.press_times if now_t - t <= 1.2)
                target_ratio = min(1.0, kps / 12.0)
                self.wpm_smooth = self.wpm_smooth * 0.85 + target_ratio * 0.15
                half = NUM_LEDS // 2
                fill = int(round(self.wpm_smooth * half))
                for step_i in range(fill):
                    ratio = step_i / float(half)
                    if self.color_mode == "custom":
                        c = np.array(self.custom_rgb, dtype=np.float32)
                    elif ratio < 0.45:
                        c = np.array([0.0, 230.0, 118.0], dtype=np.float32)
                    elif ratio < 0.8:
                        c = np.array([255.0, 180.0, 0.0], dtype=np.float32)
                    else:
                        c = np.array([255.0, 40.0, 40.0], dtype=np.float32)
                    self.buffer[half - 1 - step_i] = np.maximum(self.buffer[half - 1 - step_i], c)
                    self.buffer[half + step_i] = np.maximum(self.buffer[half + step_i], c)

            # Heatmap
            if eff == "heatmap":
                self.heat *= (fade * 0.98)
                self.heat[1:-1] = (self.heat[:-2] * 0.12 + self.heat[1:-1] * 0.76 + self.heat[2:] * 0.12)
                h = np.clip(self.heat, 0.0, 1.0)
                if self.color_mode == "custom":
                    c = np.array(self.custom_rgb, dtype=np.float32)
                    self.buffer = np.maximum(self.buffer, c * h[:, np.newaxis])
                else:
                    heat_rgb = np.zeros((NUM_LEDS, 3), dtype=np.float32)
                    heat_rgb[:, 0] = np.clip(h * 2.2, 0, 1) * 255.0
                    heat_rgb[:, 1] = np.clip((h - 0.3) * 2.0, 0, 1) * 210.0
                    heat_rgb[:, 2] = np.clip((h - 0.65) * 3.0, 0, 1) * 255.0
                    self.buffer = np.maximum(self.buffer, heat_rgb)

            return self.buffer.clip(0, 255).astype(np.uint8).tobytes()

    def keys_per_sec(self) -> int:
        now = time.time()
        with self.lock:
            return sum(1 for t in self.press_times if now - t <= 1.0)


def main():
    engine = KeyRippleEngine()
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.setblocking(False)

    stop_event = threading.Event()
    pressed_keys = set()
    ui_state = {"fps": 0.0, "led_bytes": bytes(NUM_LEDS * 3)}

    def on_key_press(key):
        if not engine.allow_repeat and key in pressed_keys:
            return
        pressed_keys.add(key)
        label, pos = key_to_label_and_pos(key)
        engine.trigger(pos, label, is_mouse=False)

    def on_key_release(key):
        pressed_keys.discard(key)

    def on_click(x, y, button, pressed):
        if pressed:
            btn_name = str(button).replace("Button.", "").upper()
            pos = 0.15 if "LEFT" in btn_name else (0.85 if "RIGHT" in btn_name else 0.50)
            engine.trigger(pos, f"FARE:{btn_name}", is_mouse=True)

    kb_listener = keyboard.Listener(on_press=on_key_press, on_release=on_key_release)
    ms_listener = mouse.Listener(on_click=on_click)
    kb_listener.start()
    ms_listener.start()

    def precise_sleep(duration):
        target = time.perf_counter() + duration
        while time.perf_counter() < target:
            rem = target - time.perf_counter()
            if rem > 0.002:
                time.sleep(0.001)

    def udp_worker():
        fps_count = 0
        fps_t = time.perf_counter()
        try:
            while not stop_event.is_set():
                t0 = time.perf_counter()
                frame = engine.step()
                try:
                    sock.sendto(frame, (ESP32_IP, PORT))
                except Exception:
                    pass
                ui_state["led_bytes"] = frame
                fps_count += 1
                now_p = time.perf_counter()
                if now_p - fps_t >= 0.5:
                    ui_state["fps"] = fps_count / (now_p - fps_t)
                    fps_count = 0
                    fps_t = now_p
                wait = (1.0 / TARGET_FPS) - (time.perf_counter() - t0)
                if wait > 0:
                    precise_sleep(wait)
        finally:
            try:
                sock.sendto(bytearray(NUM_LEDS * 3), (ESP32_IP, PORT))
            except Exception:
                pass
            sock.close()

    worker = threading.Thread(target=udp_worker, daemon=True)
    worker.start()

    # ═══════════════════════════════════════════════════════════
    #  KOYU TEMA TKINTER ARAYÜZÜ
    # ═══════════════════════════════════════════════════════════
    BG_CANVAS = "#08090C"
    BG_CARD = "#111318"
    BG_BTN = "#181B22"
    BG_ACTIVE = "#E4E7EC"
    TEXT_PRI = "#F4F5F7"
    TEXT_SEC = "#8B92A5"

    root = tk.Tk()
    root.title("Klavye & Fare Reaktif LED Paneli")
    root.geometry("1080x660")
    root.minsize(920, 580)
    root.configure(bg=BG_CANVAS)

    container = tk.Frame(root, bg=BG_CANVAS, padx=14, pady=14)
    container.pack(fill="both", expand=True)
    container.grid_columnconfigure(0, weight=3)
    container.grid_columnconfigure(1, weight=4)
    container.grid_columnconfigure(2, weight=2)
    container.grid_rowconfigure(0, weight=1)

    # --- SOL PANEL: KAYDIRILABİLİR EFEKTLER ---
    left_card = tk.Frame(container, bg=BG_CARD, padx=12, pady=12)
    left_card.grid(row=0, column=0, sticky="nsew", padx=(0, 10))
    tk.Label(left_card, text="KLAVYE EFEKTLERİ", bg=BG_CARD, fg=TEXT_SEC, font=("Segoe UI", 9, "bold")).pack(anchor="w", pady=(0, 8))

    eff_scroll_wrap = tk.Frame(left_card, bg=BG_CARD)
    eff_scroll_wrap.pack(fill="both", expand=True)
    eff_canvas = tk.Canvas(eff_scroll_wrap, bg=BG_CARD, highlightthickness=0)
    eff_scrollbar = tk.Scrollbar(eff_scroll_wrap, orient="vertical", command=eff_canvas.yview)
    eff_list_frame = tk.Frame(eff_canvas, bg=BG_CARD)

    eff_list_frame.bind("<Configure>", lambda e: eff_canvas.configure(scrollregion=eff_canvas.bbox("all")))
    eff_win_id = eff_canvas.create_window((0, 0), window=eff_list_frame, anchor="nw")
    eff_canvas.bind("<Configure>", lambda e: eff_canvas.itemconfig(eff_win_id, width=e.width))
    eff_canvas.configure(yscrollcommand=eff_scrollbar.set)
    eff_canvas.pack(side="left", fill="both", expand=True)
    eff_scrollbar.pack(side="right", fill="y", padx=(4, 0))

    def _on_eff_wheel(event):
        eff_canvas.yview_scroll(int(-1 * (event.delta / 120)), "units")

    eff_canvas.bind("<Enter>", lambda e: eff_canvas.bind_all("<MouseWheel>", _on_eff_wheel))
    eff_canvas.bind("<Leave>", lambda e: eff_canvas.unbind_all("<MouseWheel>"))

    effect_cards = {}

    def select_effect(eff_id):
        engine.effect = eff_id
        refresh_ui_selection()

    for e_id, e_name, e_desc in EFFECT_MODES:
        card = tk.Frame(eff_list_frame, bg=BG_BTN, padx=10, pady=7, cursor="hand2")
        card.pack(fill="x", pady=3, padx=2)
        t_lbl = tk.Label(card, text=e_name, bg=BG_BTN, fg=TEXT_PRI, font=("Segoe UI", 9, "bold"), anchor="w", cursor="hand2")
        t_lbl.pack(fill="x")
        d_lbl = tk.Label(card, text=e_desc, bg=BG_BTN, fg=TEXT_SEC, font=("Segoe UI", 8), anchor="w", cursor="hand2")
        d_lbl.pack(fill="x")
        for w in (card, t_lbl, d_lbl):
            w.bind("<Button-1>", lambda e, eid=e_id: select_effect(eid))
        effect_cards[e_id] = (card, t_lbl, d_lbl)

    # --- ORTA PANEL: CANLI ŞERİT, BİLGİ & AYARLAR ---
    center_col = tk.Frame(container, bg=BG_CANVAS)
    center_col.grid(row=0, column=1, sticky="nsew", padx=4)

    info_card = tk.Frame(center_col, bg=BG_CARD, padx=14, pady=12)
    info_card.pack(fill="x", pady=(0, 10))
    tk.Label(info_card, text="KLAVYE & FARE REAKTİF", bg=BG_CARD, fg=TEXT_PRI, font=("Segoe UI", 14, "bold")).pack(anchor="w")
    lbl_meta = tk.Label(info_card, text=f"ESP32: {ESP32_IP}:{PORT}  |  UDP 4210 (Ambilight/Müzik)  |  FPS: --", bg=BG_CARD, fg=TEXT_SEC, font=("Segoe UI", 9))
    lbl_meta.pack(anchor="w", pady=(2, 10))

    stats_row = tk.Frame(info_card, bg=BG_CARD)
    stats_row.pack(fill="x")
    lbl_last_key = tk.Label(stats_row, text="Son Giriş: —", bg=BG_BTN, fg=TEXT_PRI, font=("Segoe UI", 10, "bold"), padx=10, pady=6)
    lbl_last_key.pack(side="left")
    lbl_kps = tk.Label(stats_row, text="Hız: 0 tuş/sn  |  Toplam: 0", bg=BG_CARD, fg=TEXT_SEC, font=("Segoe UI", 9, "bold"))
    lbl_kps.pack(side="right")

    strip_card = tk.Frame(center_col, bg=BG_CARD, padx=14, pady=12)
    strip_card.pack(fill="x", pady=(0, 10))
    tk.Label(strip_card, text="CANLI LED ŞERİT ÖNİZLEME (58 LED)", bg=BG_CARD, fg=TEXT_SEC, font=("Segoe UI", 9, "bold")).pack(anchor="w", pady=(0, 8))
    led_canvas = tk.Canvas(strip_card, height=34, bg=BG_CANVAS, highlightthickness=0)
    led_canvas.pack(fill="x")
    led_rects = [led_canvas.create_rectangle(0, 0, 1, 1, fill=BG_CARD, outline="") for _ in range(NUM_LEDS)]

    settings_card = tk.Frame(center_col, bg=BG_CARD, padx=14, pady=12)
    settings_card.pack(fill="both", expand=True)
    tk.Label(settings_card, text="HIZ, SÖNÜM & TEPKİ AYARLARI", bg=BG_CARD, fg=TEXT_SEC, font=("Segoe UI", 9, "bold")).pack(anchor="w", pady=(0, 8))

    def make_slider(parent, label, from_, to, res, initial, cmd):
        row = tk.Frame(parent, bg=BG_CARD)
        row.pack(fill="x", pady=4)
        tk.Label(row, text=label, bg=BG_CARD, fg=TEXT_PRI, font=("Segoe UI", 9)).pack(anchor="w")
        s = tk.Scale(
            row,
            from_=from_,
            to=to,
            resolution=res,
            orient="horizontal",
            command=lambda v: cmd(float(v)),
            bg=BG_CARD,
            fg=TEXT_SEC,
            troughcolor=BG_BTN,
            highlightthickness=0,
            bd=0,
            activebackground=BG_ACTIVE,
        )
        s.set(initial)
        s.pack(fill="x")
        return s

    make_slider(settings_card, "Dalga / İz Hızı", 0.4, 2.5, 0.05, engine.wave_speed, lambda v: setattr(engine, "wave_speed", v))
    make_slider(settings_card, "Sönümleme (Uzunluk)", 0.80, 0.96, 0.01, engine.fade_rate, lambda v: setattr(engine, "fade_rate", v))
    make_slider(settings_card, "Zemin Parlaklığı", 0.0, 0.25, 0.01, engine.ambient_floor, lambda v: setattr(engine, "ambient_floor", v))

    toggles_row = tk.Frame(settings_card, bg=BG_CARD)
    toggles_row.pack(fill="x", pady=(10, 0))

    def toggle_mouse():
        engine.mouse_enabled = not engine.mouse_enabled
        btn_mouse.configure(
            text=f"Fare Tıklaması: {'AÇIK' if engine.mouse_enabled else 'KAPALI'}",
            bg=BG_ACTIVE if engine.mouse_enabled else BG_BTN,
            fg="#08090C" if engine.mouse_enabled else TEXT_PRI,
        )

    def toggle_repeat():
        engine.allow_repeat = not engine.allow_repeat
        btn_repeat.configure(
            text=f"Basılı Tekrar: {'AÇIK' if engine.allow_repeat else 'KAPALI'}",
            bg=BG_ACTIVE if engine.allow_repeat else BG_BTN,
            fg="#08090C" if engine.allow_repeat else TEXT_PRI,
        )

    btn_mouse = tk.Button(
        toggles_row,
        text="Fare Tıklaması: AÇIK",
        command=toggle_mouse,
        bg=BG_ACTIVE,
        fg="#08090C",
        relief="flat",
        bd=0,
        font=("Segoe UI", 8, "bold"),
        padx=10,
        pady=6,
        cursor="hand2",
    )
    btn_mouse.pack(side="left", expand=True, fill="x", padx=(0, 4))

    btn_repeat = tk.Button(
        toggles_row,
        text="Basılı Tekrar: KAPALI",
        command=toggle_repeat,
        bg=BG_BTN,
        fg=TEXT_PRI,
        relief="flat",
        bd=0,
        font=("Segoe UI", 8, "bold"),
        padx=10,
        pady=6,
        cursor="hand2",
    )
    btn_repeat.pack(side="left", expand=True, fill="x", padx=(4, 0))

    # --- SAĞ PANEL: RENK PALETLERİ & ÖZEL RENK ---
    right_card = tk.Frame(container, bg=BG_CARD, padx=12, pady=12)
    right_card.grid(row=0, column=2, sticky="nsew", padx=(10, 0))
    tk.Label(right_card, text="RENK SEÇİMİ", bg=BG_CARD, fg=TEXT_SEC, font=("Segoe UI", 9, "bold")).pack(anchor="w", pady=(0, 8))

    color_rows = {}

    def select_color_mode(cid):
        engine.color_mode = cid
        refresh_ui_selection()

    for c_id, c_name, c_hex in COLOR_MODES:
        wrap = tk.Frame(right_card, bg=BG_BTN)
        wrap.pack(fill="x", pady=3)
        dot = tk.Frame(wrap, bg=c_hex, width=10, height=10)
        dot.pack(side="left", padx=(8, 6))
        btn = tk.Button(
            wrap,
            text=c_name,
            command=lambda c=c_id: select_color_mode(c),
            bg=BG_BTN,
            fg=TEXT_PRI,
            activebackground="#232834",
            activeforeground=TEXT_PRI,
            relief="flat",
            bd=0,
            font=("Segoe UI", 9, "bold"),
            anchor="w",
            pady=5,
            cursor="hand2",
        )
        btn.pack(side="left", fill="x", expand=True)
        color_rows[c_id] = (wrap, btn, dot)

    def pick_custom_color():
        initial = "#%02x%02x%02x" % engine.custom_rgb
        picked = colorchooser.askcolor(color=initial, title="Özel LED Rengi Seç")
        if picked and picked[0]:
            r, g, b = [int(x) for x in picked[0]]
            engine.custom_rgb = (r, g, b)
            engine.color_mode = "custom"
            color_rows["custom"][2].configure(bg=f"#{r:02x}{g:02x}{b:02x}")
            refresh_ui_selection()

    tk.Button(
        right_card,
        text="Özel Renk Seç...",
        command=pick_custom_color,
        bg=BG_BTN,
        fg=TEXT_PRI,
        relief="flat",
        bd=0,
        font=("Segoe UI", 9, "bold"),
        pady=8,
        cursor="hand2",
    ).pack(fill="x", pady=(10, 8))

    tk.Label(right_card, text="HAZIR ÖZEL RENKLER", bg=BG_CARD, fg=TEXT_SEC, font=("Segoe UI", 8, "bold")).pack(anchor="w", pady=(8, 6))
    swatches_frame = tk.Frame(right_card, bg=BG_CARD)
    swatches_frame.pack(fill="x")
    PRESET_RGB = [
        ("#00E5FF", (0, 229, 255)),
        ("#FF2A2A", (255, 42, 42)),
        ("#00E676", (0, 230, 118)),
        ("#9D4EDD", (157, 78, 221)),
        ("#FFD600", (255, 214, 0)),
        ("#FF2E93", (255, 46, 147)),
    ]
    for idx, (hx, rgb_t) in enumerate(PRESET_RGB):
        sw = tk.Button(
            swatches_frame,
            bg=hx,
            relief="flat",
            bd=0,
            width=3,
            height=1,
            cursor="hand2",
            command=lambda r_t=rgb_t, h=hx: (
                setattr(engine, "custom_rgb", r_t),
                setattr(engine, "color_mode", "custom"),
                color_rows["custom"][2].configure(bg=h),
                refresh_ui_selection(),
            ),
        )
        sw.grid(row=idx // 3, column=idx % 3, padx=4, pady=4, sticky="ew")
        swatches_frame.grid_columnconfigure(idx % 3, weight=1)

    # Zemin Rengi Seçimi
    tk.Label(right_card, text="ZEMİN PARLAKLIK RENGİ", bg=BG_CARD, fg=TEXT_SEC, font=("Segoe UI", 8, "bold")).pack(anchor="w", pady=(14, 6))
    amb_row = tk.Frame(right_card, bg=BG_BTN)
    amb_row.pack(fill="x", pady=(0, 6))
    amb_dot = tk.Frame(amb_row, bg="#466EB4", width=12, height=12)
    amb_dot.pack(side="left", padx=(8, 6))

    def pick_ambient_color():
        initial = "#%02x%02x%02x" % engine.ambient_rgb
        picked = colorchooser.askcolor(color=initial, title="Zemin Rengi Seç")
        if picked and picked[0]:
            r, g, b = [int(x) for x in picked[0]]
            engine.ambient_rgb = (r, g, b)
            amb_dot.configure(bg=f"#{r:02x}{g:02x}{b:02x}")

    tk.Button(
        amb_row,
        text="Zemin Rengi Seç...",
        command=pick_ambient_color,
        bg=BG_BTN,
        fg=TEXT_PRI,
        activebackground="#232834",
        activeforeground=TEXT_PRI,
        relief="flat",
        bd=0,
        font=("Segoe UI", 9, "bold"),
        anchor="w",
        pady=6,
        cursor="hand2",
    ).pack(side="left", fill="x", expand=True)

    amb_swatches = tk.Frame(right_card, bg=BG_CARD)
    amb_swatches.pack(fill="x")
    AMBIENT_PRESETS = [
        ("#466EB4", (70, 110, 180)),
        ("#FF9329", (255, 147, 41)),
        ("#9D4EDD", (157, 78, 221)),
        ("#00E676", (0, 230, 118)),
        ("#FF2A2A", (255, 42, 42)),
        ("#F4F5F7", (244, 245, 247)),
    ]
    for idx, (hx, rgb_t) in enumerate(AMBIENT_PRESETS):
        asw = tk.Button(
            amb_swatches,
            bg=hx,
            relief="flat",
            bd=0,
            width=3,
            height=1,
            cursor="hand2",
            command=lambda r_t=rgb_t, h=hx: (
                setattr(engine, "ambient_rgb", r_t),
                amb_dot.configure(bg=h),
            ),
        )
        asw.grid(row=idx // 3, column=idx % 3, padx=4, pady=3, sticky="ew")
        amb_swatches.grid_columnconfigure(idx % 3, weight=1)

    def refresh_ui_selection():
        for e_id, (card, t_lbl, d_lbl) in effect_cards.items():
            act = (e_id == engine.effect)
            bg = BG_ACTIVE if act else BG_BTN
            card.configure(bg=bg)
            t_lbl.configure(bg=bg, fg="#08090C" if act else TEXT_PRI)
            d_lbl.configure(bg=bg, fg="#16202A" if act else TEXT_SEC)
        for c_id, (wrap, btn, _) in color_rows.items():
            act = (c_id == engine.color_mode)
            bg = BG_ACTIVE if act else BG_BTN
            wrap.configure(bg=bg)
            btn.configure(bg=bg, fg="#08090C" if act else TEXT_PRI)

    def update_gui():
        if stop_event.is_set():
            return
        lbl_meta.configure(text=f"ESP32: {ESP32_IP}:{PORT}  |  UDP 4210 (Ambilight/Müzik)  |  FPS: {ui_state['fps']:.0f}")
        lbl_last_key.configure(text=f"Son Giriş: {engine.last_key_label}")
        lbl_kps.configure(text=f"Hız: {engine.keys_per_sec()} tuş/sn  |  Toplam: {engine.total_presses}")

        cw = led_canvas.winfo_width()
        ch = led_canvas.winfo_height()
        raw = ui_state["led_bytes"]
        if cw > 10 and len(raw) >= NUM_LEDS * 3:
            step = cw / NUM_LEDS
            for i in range(NUM_LEDS):
                r, g, b = raw[i * 3], raw[i * 3 + 1], raw[i * 3 + 2]
                x0 = int(i * step) + 1
                x1 = max(x0 + 2, int((i + 1) * step) - 1)
                led_canvas.coords(led_rects[i], x0, 6, x1, ch - 6)
                led_canvas.itemconfig(led_rects[i], fill=f"#{r:02x}{g:02x}{b:02x}")

        root.after(33, update_gui)

    def on_close():
        stop_event.set()
        kb_listener.stop()
        ms_listener.stop()
        worker.join(timeout=1.0)
        root.destroy()

    refresh_ui_selection()
    root.protocol("WM_DELETE_WINDOW", on_close)
    root.after(50, update_gui)
    root.mainloop()


if __name__ == "__main__":
    main()
