import sounddevice as sd
import numpy as np
import socket
import time
import asyncio
import colorsys
import io
import json
import os
import re
import threading
import tkinter as tk
import urllib.request
from collections import deque

try:
    from PIL import Image
    from winrt.windows.media.control import GlobalSystemMediaTransportControlsSessionManager as GSMTCSM
    from winrt.windows.storage.streams import DataReader
    HAS_ALBUM_SYNC = True
except Exception:
    HAS_ALBUM_SYNC = False

# ═══════════════════════════════════════════════════════════════
#  KULLANICI AYARLARI
# ═══════════════════════════════════════════════════════════════
ESP32_IP = "192.168.1.32"  # Kendi ESP32 IP'ni yaz
PORT = 4210
NUM_LEDS = 58
TARGET_FPS = 60

# ═══════════════════════════════════════════════════════════════
#  BASS VE MELODİ (ZEMİN) AYARLARI 
# ═══════════════════════════════════════════════════════════════
BASS_THRESHOLD = 260000    # Bas patlama sınırı
BASS_SPIKE = 1.4           # Sıçrama oranı
MIN_BASS_INTERVAL = 0.15   # Patlama aralığı

FADE_SPEED = 0.94          # Bas kuyruğunun sönme hızı
MIN_BRIGHTNESS = 0.02      # Şarkı tamamen sustuğunda minimum loşluk
MELODY_BRIGHTNESS = 0.75   # YENİ: Bas yokken şarkı yükseldiğinde ulaşacağı maksimum melodi parlaklığı!
MAX_BRIGHTNESS = 1.0       # Bas patlama anındaki parlaklık
SMOOTH_FACTOR = 0.90       # Melodi dalgasının süspansiyonu (titremeyi önler)

# ═══════════════════════════════════════════════════════════════
#  MOD VE RENK SEÇİMİ
# ═══════════════════════════════════════════════════════════════

#  GÖRSELLEŞTİRME MODLARI AÇIKLAMALARI (VIS_MODE):
# ═══════════════════════════════════════════════════════════════
#  flash       : Bas vurduğunda tüm şeridi anlık olarak parlatır.
#  wave_out    : Merkezden uçlara doğru bir enerji dalgası yayar.
#  wave_lr     : Sol taraftan sağa doğru tekli dalga gönderir.
#  converge    : İki uçtan merkeze doğru birleşen dalgalar oluşturur.
#  sparkle     : Şerit üzerinde rastgele noktada kıvılcımlar çaktırır.
#  center_fill : Merkezden başlayarak tüm şeridi dolgu efektli doldurur.
#  vu_meter    : Merkezden uçlara doğru ses şiddetine göre (RMS) yayılır.
#  strobe      : Bas hızıyla senkronize hızlı beyaz çakmalar yapar.
#  wipe        : Sol-sağ veya sağ-sol yönlü dolgulu geçiş yapar.
#  meteor      : Arkasında kuyruk bırakan hızlı bir kayan yıldız efekti.
#  shatter     : Patlama etkisiyle merkezden rastgele hızda parçalar yayar.
#  flip_flop   : Şeridin sağ ve sol yarısını sırayla yakar.
#  glitch      : Rastgele bölgelerde kısa süreli parazitlenmeler oluşturur.
#  raindrop    : Rastgele bir noktaya düşen yağmur damlası ve dalgalanması.
#  heartbeat   : Kalp atışı ritmi (GÜM-güm) şeklinde çift vuruş yapar.
#  ripple      : Suya atılan taş gibi iç içe halkalar yayar.
#  zigzag      : Bas vurdukça yön değiştiren zıplayan dalga.
#  emergency   : Bas vurdukça Kırmızı-Mavi arası sert geçiş (Polis).
#  dna         : İki uçtan merkeze sarmal şeklinde ilerleyen dalgalar.
#  fireworks   : Rastgele yerlerde patlayan havai fişekler.
#  plasma      : Yumuşak geçişli, müzikle dalgalanan renk bulutları.
#  lightning   : Müzikteki ani ses çıkışlarına tepki veren yıldırım çakması.
#  bounce      : İki uç arasında seken ve basla hızlanan enerji topu.
#  elastic_center : Merkezde yaylanan ve basla tüm şeride zıplayan elastik mod.
#  piano       : Piyanodaki gibi her ses (nota) farklı bir LED grubunu yakar.
#
#  ── YENİ SES EFEKTLERİ (PİYASA / WLED / GOVEE SEVİYESİ) ──────
#  gravcentric    : Yerçekimli merkez VU metre + tepede asılı kalan Peak Hold noktası.
#  three_band     : Bas (merkez), Vokal/Mid (zemin) ve Tiz (uç kıvılcım) 3 katmanlı sahne.
#  freq_split     : Şeridi 3 bölgeye böler: Sol=Bas, Orta=Vokal/Mid, Sağ=Tiz.
#  dancing_flames : Sessizken loş kor, müzik yükseldikçe harlanan ses tepkili şömine.
#  calm_ambient   : Flaşsız/strobesuz, şarkının enerjisine göre yumuşak nefes alan akşam modu.
#  beat_drop      : Ani enerji sıçramalarını (drop) yakalayıp şok dalgası yayan mod.
#  cinema         : Sinema Modu (Interstellar/Oppenheimer gibi film müzikleri için 4096 FFT, log AGC ve orkestra rengi).


#  RENK MODLARI AÇIKLAMALARI (COLOR_MODE):
# ═══════════════════════════════════════════════════════════════
#  cyberpunk   : Neon Pembe ve Turkuaz (Night City).
#  sunset      : Sıcak Turuncu, Kırmızı ve Mor tonları.
#  vaporwave   : Pastel Mor, Mavi ve Pembe tonları.
#  aurora      : Kuzey ışıkları (Yeşil ve Mor dalgalanması).
#  fire        : Canlı alev renkleri (Kırmızı, Turuncu, Sarı).
#  ocean       : Derin deniz mavileri ve Turkuaz.
#  forest      : Doğa ve orman yeşilleri.
#  party       : Yüksek kontrastlı, çok renkli parti modu.
#  space       : Derin Mor, Mavi ve Pembe tonları (Uzay teması).
# ═══════════════════════════════════════════════════════════════



# ════════════════ MOD VE RENK PALTESİ SEÇİMİ ════════════════

VIS_MODE = "cinema"   # Görselleştirme modu
COLOR_MODE = "ocean"    # Yeni eklenen Uzay temalı renk paleti

# ════════════════ MOD VE RENK PALTESİ SEÇİMİ ════════════════



PIANO_SENSITIVITY = 120000 
CHUNK = 2048
RATE = 44100
BASS_RANGE = (20, 100)
MID_RANGE = (250, 2000)
TREBLE_RANGE = (3500, 12000)

# ═══════════════════════════════════════════════════════════════
#  OTOMATİK KAZANÇ KONTROLÜ (AGC - DÜŞÜK/YÜKSEK SES DENGELEME)
# ═══════════════════════════════════════════════════════════════
USE_AGC = True             # True: Kısık seste bile dinamik tepki verir
AGC_BASS_FLOOR = 65000.0   # Bas gürültü kapısı (Squelch)
AGC_MID_FLOOR = 18000.0    # Mid/Vokal gürültü kapısı
AGC_TREBLE_FLOOR = 6000.0  # Tiz/Hi-Hat gürültü kapısı

COLORS = {
    "fire": (255, 80, 0),
    "ocean": (0, 150, 255),
    "purple": (180, 0, 255),
    "white": (255, 255, 255),
    "red": (255, 0, 0),
    "green": (0, 255, 0),
    "blue": (0, 0, 255),
    "cyan": (0, 255, 255),
    "pink": (255, 0, 150),
    "orange": (255, 100, 0),
    "yellow": (255, 255, 0),
}

PALETTES = {
    "cyberpunk": [(255, 0, 150), (0, 255, 255), (100, 0, 255)],
    "sunset":    [(255, 0, 0), (255, 100, 0), (128, 0, 128)],
    "vaporwave": [(255, 100, 255), (100, 100, 255), (0, 255, 200)],
    "aurora":    [(0, 255, 100), (150, 0, 255), (0, 100, 255)],
    "fire":      [(255, 0, 0), (255, 80, 0), (255, 255, 0)],
    "ocean":     [(0, 0, 255), (0, 150, 255), (0, 255, 255)],
    "forest":    [(0, 100, 0), (0, 255, 50), (150, 255, 0)],
    "party":     [(255, 0, 0), (0, 255, 0), (0, 0, 255), (255, 255, 0), (255, 0, 255)],
    "space":     [(120, 0, 255), (0, 30, 255), (255, 0, 150), (80, 0, 200)],
    "album":     [(0, 229, 255), (120, 40, 255), (255, 0, 150)],
}


def resolve_firebase_url() -> str:
    """Yerel .env veya wifiLed/config.h dosyasından Firebase RTDB URL'ini okur."""
    base_dir = os.path.dirname(os.path.abspath(__file__))
    env_path = os.path.normpath(os.path.join(base_dir, "..", "ledControl", ".env"))
    if os.path.exists(env_path):
        try:
            with open(env_path, "r", encoding="utf-8") as f:
                for line in f:
                    if line.strip().startswith("EXPO_PUBLIC_FIREBASE_URL="):
                        return line.split("=", 1)[1].strip().strip('"').strip("'").rstrip("/")
        except Exception:
            pass

    for cfg_rel in ("wifiLed/config.h", "config.h"):
        cfg_path = os.path.join(base_dir, cfg_rel)
        if os.path.exists(cfg_path):
            try:
                with open(cfg_path, "r", encoding="utf-8") as f:
                    m = re.search(r'#define\s+(?:FIREBASE_)?DATABASE_URL\s+"([^"]+)"', f.read())
                    if m:
                        return m.group(1).strip().rstrip("/")
            except Exception:
                pass
    return ""


def extract_album_colors(img_bytes: bytes):
    """Albüm kapağından canlı ve birbirinden ayrışan 3 baskın RGB rengi çıkarır."""
    img = Image.open(io.BytesIO(img_bytes)).convert("RGB").resize((48, 48))
    quant = img.quantize(colors=8, method=Image.Quantize.MEDIANCUT)
    palette = quant.getpalette()
    counts = quant.getcolors() or []

    scored = []
    for count, idx in counts:
        r, g, b = palette[idx * 3], palette[idx * 3 + 1], palette[idx * 3 + 2]
        h, s, v = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
        # Çok karanlık veya soluk gri tonları ele
        if v < 0.16 or s < 0.15:
            score = count * 0.1
        else:
            score = count * (0.5 + s * 1.8) * (0.6 + v * 0.6)
        # LED şeritte canlı görünmesi için doygunluk ve parlaklık dengesi
        s_boost = max(s, 0.72) if s > 0.12 else s
        v_boost = max(v, 0.85) if v > 0.15 else 0.75
        br, bg, bb = colorsys.hsv_to_rgb(h, s_boost, v_boost)
        scored.append((score, (int(br * 255), int(bg * 255), int(bb * 255))))

    scored.sort(key=lambda x: x[0], reverse=True)
    picked = []
    for _, rgb in scored:
        if all(sum(abs(rgb[k] - p[k]) for k in range(3)) > 65 for p in picked):
            picked.append(rgb)
        if len(picked) == 3:
            break

    while len(picked) < 3 and scored:
        picked.append(scored[len(picked) % len(scored)][1])
    return picked if len(picked) == 3 else PALETTES["album"]

# ═══════════════════════════════════════════════════════════════
#  BAS ALGILAMA MOTORU
# ═══════════════════════════════════════════════════════════════
class BassDetector:
    def __init__(self):
        self.freq_bins = np.fft.rfftfreq(CHUNK, 1.0/RATE)
        self.bass_history = deque(maxlen=30)
        self.last_bass_time = 0
        self.prev_energy = 0.0
        self.prev_total_energy = 0.0
        self.window = np.hanning(CHUNK) # Sinyal sızıntısını önleyen pencere

        # AGC ve 3-Bant (Bas / Mid / Tiz) durumları
        self.agc_bass_peak = float(BASS_THRESHOLD)
        self.agc_mid_peak = 45000.0
        self.agc_treble_peak = 15000.0
        self.bass_norm = 0.0
        self.mid_norm = 0.0
        self.treble_norm = 0.0
        self.flux_hit = False

        self.bass_idx = (np.argmax(self.freq_bins >= BASS_RANGE[0]), np.argmax(self.freq_bins >= BASS_RANGE[1]))
        self.mid_idx = (np.argmax(self.freq_bins >= MID_RANGE[0]), np.argmax(self.freq_bins >= MID_RANGE[1]))
        self.treble_idx = (np.argmax(self.freq_bins >= TREBLE_RANGE[0]), max(np.argmax(self.freq_bins >= TREBLE_RANGE[1]), np.argmax(self.freq_bins >= TREBLE_RANGE[0]) + 1))

        # SİNEMA MODU İÇİN KAYAN 4096 FFT ANALİZÖRÜ (28 Hz - 8500 Hz)
        self.ring_buffer = np.zeros(4096, dtype=np.float32)
        self.cinema_window = np.hanning(4096).astype(np.float32)
        cinema_freqs = np.fft.rfftfreq(4096, 1.0 / RATE)
        c_targets = np.logspace(np.log10(28.0), np.log10(8500.0), NUM_LEDS + 1)
        self.cinema_bins = []
        for i in range(NUM_LEDS):
            lo = int(np.argmax(cinema_freqs >= c_targets[i]))
            hi = int(np.argmax(cinema_freqs >= c_targets[i + 1]))
            if hi <= lo: hi = lo + 1
            self.cinema_bins.append((lo, hi))
        self.cinema_spectrum = np.zeros(NUM_LEDS, dtype=np.float32)
        self.cinema_peak = 3.5
        self.cinema_centroid = 0.4
        
        # PIANO MODU İÇİN (Resimdeki 1. - 7. Oktav Arası)
        self.led_bins = []
        log_min = np.log10(30.8) # Octave 1 başlangıcı
        log_max = np.log10(4000.0) # Octave 7 sonu
        freq_targets = np.logspace(log_min, log_max, NUM_LEDS + 1)
        for i in range(NUM_LEDS):
            low, high = freq_targets[i], freq_targets[i+1]
            idx_low = np.argmax(self.freq_bins >= low)
            idx_high = np.argmax(self.freq_bins >= high)
            if idx_high <= idx_low: idx_high = idx_low + 1
            self.led_bins.append((idx_low, idx_high))
        
    def detect(self, audio_data):
        # Uygulama öncesi pencereleme yap (Netlik sağlar)
        windowed_data = audio_data * self.window
        fft_data = np.abs(np.fft.rfft(windowed_data))
        
        bass_energy = np.mean(fft_data[self.bass_idx[0]:self.bass_idx[1]])
        mid_energy = np.mean(fft_data[self.mid_idx[0]:self.mid_idx[1]])
        treble_energy = np.mean(fft_data[self.treble_idx[0]:self.treble_idx[1]])
        total_energy = bass_energy + mid_energy + treble_energy

        # AGC Zirve Takibi (Hızlı yükseliş, yavaş sönüm)
        self.agc_bass_peak = max(AGC_BASS_FLOOR, self.agc_bass_peak * 0.992, bass_energy * 0.95)
        self.agc_mid_peak = max(AGC_MID_FLOOR, self.agc_mid_peak * 0.992, mid_energy * 0.95)
        self.agc_treble_peak = max(AGC_TREBLE_FLOOR, self.agc_treble_peak * 0.990, treble_energy * 0.95)

        self.bass_norm = float(np.clip((bass_energy - AGC_BASS_FLOOR * 0.25) / self.agc_bass_peak, 0.0, 1.0))
        self.mid_norm = float(np.clip((mid_energy - AGC_MID_FLOOR * 0.25) / self.agc_mid_peak, 0.0, 1.0))
        self.treble_norm = float(np.clip((treble_energy - AGC_TREBLE_FLOOR * 0.25) / self.agc_treble_peak, 0.0, 1.0))

        self.bass_history.append(bass_energy)
        
        if len(self.bass_history) < 15:
            self.prev_total_energy = total_energy
            return False, 0, fft_data
            
        avg_bass = np.mean(list(self.bass_history)[:-5])
        now = time.time()
        is_hit = False
        self.flux_hit = False

        threshold = AGC_BASS_FLOOR if USE_AGC else BASS_THRESHOLD
        if bass_energy > threshold:
            if bass_energy > avg_bass * BASS_SPIKE:
                if bass_energy > self.prev_energy: 
                    if now - self.last_bass_time > MIN_BASS_INTERVAL:
                        is_hit = True
                        self.last_bass_time = now

        # Ani enerji sıçraması (Drop algılama)
        if self.prev_total_energy > 0 and total_energy > self.prev_total_energy * 1.55 and total_energy > threshold:
            self.flux_hit = True

        self.prev_energy = bass_energy
        self.prev_total_energy = self.prev_total_energy * 0.7 + total_energy * 0.3

        # Sinema Modu: Kayan 4096 FFT + Logaritmik Yavaş AGC + Spectral Centroid
        if VIS_MODE == "cinema":
            n_in = len(audio_data)
            if n_in <= 4096:
                self.ring_buffer[:-n_in] = self.ring_buffer[n_in:]
                self.ring_buffer[-n_in:] = audio_data.astype(np.float32)
            fft_4096 = np.abs(np.fft.rfft(self.ring_buffer * self.cinema_window))
            raw_c = np.array([
                0.5 * np.max(fft_4096[l:h]) + 0.5 * np.mean(fft_4096[l:h])
                for l, h in self.cinema_bins
            ], dtype=np.float32)
            log_c = np.log1p(raw_c / 1400.0)
            frame_max = float(np.max(log_c))
            self.cinema_peak = max(1.6, self.cinema_peak * 0.996, frame_max * 0.96)
            floor_c = max(0.28, float(np.percentile(log_c, 35)) * 1.08)
            norm_c = np.clip((log_c - floor_c) / (self.cinema_peak - floor_c + 1e-5), 0.0, 1.0) ** 1.15
            # Bas (%20..100Hz) vurgusu: sol taraftaki org/çello/bas LED'leri sönük kalmasın
            if self.bass_norm > 0.35:
                norm_c[:16] = np.clip(norm_c[:16] * (1.0 + self.bass_norm * 0.65), 0.0, 1.0)
            # Kıpraşmayı önleyen giriş yumuşatması
            self.cinema_spectrum = self.cinema_spectrum * 0.62 + norm_c * 0.38
            total_w = float(np.sum(self.cinema_spectrum))
            if total_w > 0.2:
                centroid = float(np.sum(self.cinema_spectrum * np.linspace(0.0, 1.0, NUM_LEDS))) / total_w
                self.cinema_centroid = self.cinema_centroid * 0.95 + centroid * 0.05

        return is_hit, bass_energy, fft_data

# ═══════════════════════════════════════════════════════════════
#  GÖRSELLEŞTİRME VE EFEKT MOTORU
# ═══════════════════════════════════════════════════════════════
# ═══════════════════════════════════════════════════════════════
#  GÖRSELLEŞTİRME VE EFEKT MOTORU (RAINDROP & HEARTBEAT EKLENDİ)
# ═══════════════════════════════════════════════════════════════
class VisualizationEngine:
    def __init__(self):
        self.brightness = np.full(NUM_LEDS, MIN_BRIGHTNESS, dtype=np.float32)
        self.active_waves = [] 
        self.vu_current = 0.0 
        
        self.led_indices = np.arange(NUM_LEDS)
        self.melody_phase = 0.0 
        
        self.wipe_dir = 1
        self.strobe_frames = 0
        self.flip_state = False
        self.zigzag_dir = 1
        self.emergency_state = False
        self.particles = [] # Blizzard ve Fireworks için
        self.plasma_offset = 0.0
        self.bounce_pos = 0.0
        self.bounce_vel = 1.0
        
        # YENİ: Elastic Center (Yaylanma) için motor ayarları
        self.elastic_width = 10.0
        self.elastic_boost = 0.0
        
        # YENİ: Cylon ve Heartbeat değişkenleri
        self.cylon_pos = 0.0
        self.cylon_dir = 1.0
        self.cylon_width = 1.0
        self.heartbeat_step = 0
        
        # PIANO MODU İÇİN DEĞİŞKENLER
        self.latest_spectrum = np.zeros(NUM_LEDS)
        self.current_spectrum = np.zeros(NUM_LEDS) # İnterpolasyonlu spektrum
        self.smooth_spectrum = np.zeros(NUM_LEDS)

        # YENİ SES EFEKTLERİ DEĞİŞKENLERİ
        self.bass_level = 0.0
        self.mid_level = 0.0
        self.treble_level = 0.0
        self.custom_rgb = None
        self.grav_radius = 0.0
        self.grav_vel = 0.0
        self.grav_peak = 0.0
        self.grav_peak_hold = 0
        self.heat = np.zeros(NUM_LEDS, dtype=np.float32)
        self.drop_flash = 0.0

        # SİNEMA MODU DEĞİŞKENLERİ
        self.cinema_env = np.zeros(NUM_LEDS, dtype=np.float32)
        self.cinema_decay = np.linspace(0.965, 0.90, NUM_LEDS, dtype=np.float32)
        self.cinema_target = np.zeros(NUM_LEDS, dtype=np.float32)
        self.cinema_mood = 0.4
        self.cinema_impact = 0.0

        # HIZLANDIRMA: Paletleri NumPy dizisine çevir (Her karede hesaplamayı önler)
        self.palette_arrays = {k: np.array(v, dtype=np.float32) for k, v in PALETTES.items()}
        
    def trigger_bass(self, bass_val=0):
        if VIS_MODE == "flash":
            self.brightness[:] = MAX_BRIGHTNESS
        elif VIS_MODE in ["wave_out", "split"]:
            self.active_waves.append({'pos': float(NUM_LEDS // 2), 'speed': 2.5, 'dir': 0})
        elif VIS_MODE == "wave_lr":
            self.active_waves.append({'pos': 0.0, 'speed': 3.0, 'dir': 1})
        elif VIS_MODE == "converge":
            self.active_waves.append({'pos': 0.0, 'speed': 2.5, 'dir': 1})
            self.active_waves.append({'pos': float(NUM_LEDS - 1), 'speed': 2.5, 'dir': -1})
        elif VIS_MODE == "sparkle":
            num_sparks = np.random.randint(5, 9)
            indices = np.random.choice(NUM_LEDS, num_sparks, replace=False)
            self.brightness[indices] = MAX_BRIGHTNESS
        elif VIS_MODE == "center_fill":
            self.active_waves.append({'pos': float(NUM_LEDS // 2), 'speed': 3.0, 'dir': 2})
        elif VIS_MODE == "vu_meter":
            # VU Meter artık sürekli ses şiddetiyle (animate içinde) güncelleniyor, 
            # bas vurduğunda ekstra bir sıçrama (boost) ekleyelim.
            self.vu_current = min(float(NUM_LEDS), self.vu_current + 15.0)
        elif VIS_MODE == "strobe":
            self.strobe_frames = 6 
        elif VIS_MODE == "wipe":
            if self.wipe_dir == 1:
                self.active_waves.append({'pos': 0.0, 'speed': 4.0, 'dir': 3}) 
            else:
                self.active_waves.append({'pos': float(NUM_LEDS - 1), 'speed': 4.0, 'dir': -3})
            self.wipe_dir *= -1
        elif VIS_MODE == "meteor":
            direction = np.random.choice([1, -1])
            start_pos = 0.0 if direction == 1 else float(NUM_LEDS - 1)
            speed = np.random.uniform(2.5, 4.5)
            self.active_waves.append({'pos': start_pos, 'speed': speed, 'dir': direction})
        elif VIS_MODE == "shatter":
            speeds = [-5.5, -3.0, -1.5, 1.5, 3.0, 5.5]
            for s in speeds:
                self.active_waves.append({'pos': float(NUM_LEDS // 2), 'speed': s, 'dir': 4})
        elif VIS_MODE == "flip_flop":
            self.flip_state = not self.flip_state
            center = NUM_LEDS // 2
            if self.flip_state:
                self.brightness[:center] = MAX_BRIGHTNESS
            else:
                self.brightness[center:] = MAX_BRIGHTNESS
        elif VIS_MODE == "glitch":
            for _ in range(4):
                start = np.random.randint(0, NUM_LEDS - 6)
                length = np.random.randint(2, 7)
                self.brightness[start:start+length] = MAX_BRIGHTNESS
                
        elif VIS_MODE == "raindrop":
            # Şeridin rastgele bir yerine damla düşer ve iki yana yayılır
            drop_center = float(np.random.randint(5, NUM_LEDS - 5))
            self.active_waves.append({'pos': drop_center, 'speed': 2.0, 'dir': 1})
            self.active_waves.append({'pos': drop_center, 'speed': 2.0, 'dir': -1})
            self.brightness[int(drop_center)] = MAX_BRIGHTNESS
            
        elif VIS_MODE == "heartbeat":
            # Kalp atışı animasyonunu başlat (GÜM-güm)
            self.heartbeat_step = 1 
            
        elif VIS_MODE == "ripple":
            # Suya atılan taş gibi çoklu dalgalar
            drop_center = float(np.random.randint(5, NUM_LEDS - 5))
            for i in range(1, 4):
                self.active_waves.append({'pos': drop_center, 'speed': 1.2 * i, 'dir': 1})
                self.active_waves.append({'pos': drop_center, 'speed': 1.2 * i, 'dir': -1})
            self.brightness[int(drop_center)] = MAX_BRIGHTNESS

        elif VIS_MODE == "zigzag":
            # Sol-sağ zıplayan dalga
            if self.zigzag_dir == 1:
                self.active_waves.append({'pos': 0.0, 'speed': 4.5, 'dir': 1})
            else:
                self.active_waves.append({'pos': float(NUM_LEDS - 1), 'speed': 4.5, 'dir': -1})
            self.zigzag_dir *= -1

        elif VIS_MODE == "emergency":
            self.emergency_state = not self.emergency_state
            self.brightness[:] = MAX_BRIGHTNESS

        elif VIS_MODE == "dna":
            self.active_waves.append({'pos': 0.0, 'speed': 2.2, 'dir': 1})
            self.active_waves.append({'pos': float(NUM_LEDS - 1), 'speed': 2.2, 'dir': -1})

        elif VIS_MODE == "fireworks":
            # Rastgele bir konumda patlama oluştur
            burst_pos = float(np.random.randint(10, NUM_LEDS - 10))
            num_sparks = np.random.randint(3, 6)
            for _ in range(num_sparks):
                self.active_waves.append({
                    'pos': burst_pos, 
                    'speed': np.random.uniform(1.5, 3.5), 
                    'dir': np.random.choice([1, -1, 4]) # 4: hızı koru
                })
            self.brightness[int(burst_pos)] = MAX_BRIGHTNESS

        elif VIS_MODE == "lightning":
            self.brightness[:] = MAX_BRIGHTNESS
            # Birkaç kare sonra sönecek şekilde strob'u kullanalım
            self.strobe_frames = np.random.randint(2, 5)

        elif VIS_MODE == "bounce":
            # Bas vurduğunda topu hızlandır veya yön değiştir
            self.bounce_vel = (abs(self.bounce_vel) + 2.0) * np.sign(self.bounce_vel)
            if abs(self.bounce_vel) > 6.0: self.bounce_vel = 6.0 * np.sign(self.bounce_vel)

        elif VIS_MODE == "elastic_center":
            # Zıplama (hız) yerine hedef genişliği (boost) artıralım
            # Bu sayede animate içinde yumuşakça uzayacak
            self.elastic_boost = float(NUM_LEDS)
        elif VIS_MODE == "gravcentric":
            self.grav_radius = min(float(NUM_LEDS // 2), max(self.grav_radius, 8.0 + self.bass_level * 18.0))
            self.grav_vel = 0.0
        elif VIS_MODE == "beat_drop":
            self.drop_flash = 1.0
            self.active_waves.append({'pos': float(NUM_LEDS // 2), 'speed': 3.2, 'dir': 0})
        elif VIS_MODE == "cinema":
            self.cinema_impact = min(1.0, self.cinema_impact + 0.55)

    def animate(self, rms_energy=0.0):
        alive_waves = [] 
        
        # --- VU Meter (Merkezden Dışa) Sürekli Güncelleme ---
        if VIS_MODE == "vu_meter":
            # rms_energy (0.0 - 1.0) arasındadır. Bunu LED sayısına ölçekle.
            target_leds = rms_energy * NUM_LEDS * 1.2 # %20 pay bırakalım daha agresif olsun
            if target_leds > self.vu_current:
                self.vu_current = target_leds
            
            limit = int(self.vu_current)
            if limit > 0:
                center = NUM_LEDS // 2
                half = limit // 2
                start = max(0, center - half)
                end = min(NUM_LEDS, center + half + 1)
                self.brightness[start:end] = MAX_BRIGHTNESS
            
            # VU Meter sönme hızı (biraz daha yavaş sönmesi daha hoş görünür)
            self.vu_current -= 1.2
            if self.vu_current < 0: self.vu_current = 0
        
        # --- Heartbeat (Kalp Atışı) Animasyonu ---
        if self.heartbeat_step > 0:
            if self.heartbeat_step == 1:
                self.brightness[:] = MAX_BRIGHTNESS # İlk güçlü atış
                self.heartbeat_step = 2
            elif self.heartbeat_step <= 5:
                self.heartbeat_step += 1 # 4 kare bekle
            elif self.heartbeat_step == 6:
                self.brightness[:] = MAX_BRIGHTNESS * 0.5 # İkinci zayıf atış
                self.heartbeat_step = 0
                
        # --- Cylon Beat (Kara Şimşek) Animasyonu ---
        if VIS_MODE == "cylon_beat":
            # Sürekli tarama hareketi
            self.cylon_pos += 2.0 * self.cylon_dir
            if self.cylon_pos >= NUM_LEDS - 1:
                self.cylon_pos = NUM_LEDS - 1
                self.cylon_dir = -1.0
            elif self.cylon_pos <= 0:
                self.cylon_pos = 0.0
                self.cylon_dir = 1.0
                
            # Tarayıcıyı ekrana çiz
            c_pos = int(self.cylon_pos)
            w = int(self.cylon_width)
            start = max(0, c_pos - w)
            end = min(NUM_LEDS, c_pos + w + 1)
            self.brightness[start:end] = MAX_BRIGHTNESS
            
            # Bas patlamasından sonra yavaşça incel (Eski haline dön)
            if self.cylon_width > 1.0:
                self.cylon_width -= 0.5
        
        # --- Scanner (Gelişmiş KITT) ---
        if VIS_MODE == "scanner":
            self.cylon_pos += 1.5 * self.cylon_dir
            if self.cylon_pos >= NUM_LEDS - 1 or self.cylon_pos <= 0:
                self.cylon_dir *= -1
            
            c_pos = int(self.cylon_pos)
            self.brightness[c_pos] = MAX_BRIGHTNESS
            # Kuyruk efekti
            for i in range(1, int(self.cylon_width)):
                tail_pos_r = c_pos - (i * int(self.cylon_dir))
                if 0 <= tail_pos_r < NUM_LEDS:
                    self.brightness[tail_pos_r] = MAX_BRIGHTNESS * (1.0 - (i / self.cylon_width))
            
            if self.cylon_width > 3.0: self.cylon_width -= 0.2

        # --- Blizzard (Parçacık Sistemi) ---
        if VIS_MODE == "blizzard":
            new_particles = []
            for p in self.particles:
                p['pos'] += p['vel']
                idx = int(p['pos'])
                if 0 <= idx < NUM_LEDS:
                    self.brightness[idx] = max(self.brightness[idx], p['life'])
                    p['life'] *= 0.92 # Kar tanesi sönsün
                    if p['life'] > 0.05:
                        new_particles.append(p)
            self.particles = new_particles

        # --- Plasma (Renk Bulutları) ---
        if VIS_MODE == "plasma":
            self.plasma_offset += 0.02 + (rms_energy * 0.1)
            for i in range(NUM_LEDS):
                v = np.sin(i * 0.15 + self.plasma_offset) + np.sin(i * 0.08 - self.plasma_offset * 1.2)
                self.brightness[i] = (v + 2.0) / 4.0 * MAX_BRIGHTNESS

        # --- Bounce (Seken Top) ---
        if VIS_MODE == "bounce":
            self.bounce_pos += self.bounce_vel
            if self.bounce_pos >= NUM_LEDS - 1:
                self.bounce_pos = NUM_LEDS - 1
                self.bounce_vel *= -1
            elif self.bounce_pos <= 0:
                self.bounce_pos = 0
                self.bounce_vel *= -1
            
            # Topun kendisi
            b_pos = int(self.bounce_pos)
            self.brightness[max(0, b_pos-1):min(NUM_LEDS, b_pos+2)] = MAX_BRIGHTNESS
            # Sürtünme: Top zamanla yavaşlasın
            self.bounce_vel *= 0.98
            if abs(self.bounce_vel) < 0.5: self.bounce_vel = 0.5 * np.sign(self.bounce_vel)

        # --- Elastic Center (Sade ve Yumuşak Uzama) ---
        if VIS_MODE == "elastic_center":
            # Hedef genişlik hesabı (Melodi/RMS için)
            desired_target = 6.0 + (rms_energy * 40.0)
            
            # 1. BAS DURUMU: Eski hali gibi sert ve anlık (Reactive)
            if self.elastic_boost > desired_target:
                self.elastic_width = self.elastic_boost
                self.elastic_boost *= 0.90 # Sönümleme hızı
            else:
                # 2. MELODİ DURUMU: Daha belirgin ve akıcı geçiş
                # Hassasiyeti net görmek için lerp_factor'ü 0.15 yaptık
                lerp_factor = 0.15 
                self.elastic_width += (desired_target - self.elastic_width) * lerp_factor
            
            curr_w = int(self.elastic_width)
            center = NUM_LEDS // 2
            half = curr_w // 2
            
            # SADECE MERKEZİN YANMASI İÇİN TEMİZLİK
            self.brightness[:] = 0.0
            
            start = max(0, center - half)
            end = min(NUM_LEDS, center + half + 1)
            
            # Ana Blok
            self.brightness[start:end] = MAX_BRIGHTNESS
            
            # KENAR YUMUŞATMA (Anti-Aliasing)
            # Led geçişlerinin "tık tık" atlamasını önler, akıcı bir büyüme sağlar.
            frac = (self.elastic_width / 2.0) - half
            if start > 0: self.brightness[start-1] = frac * MAX_BRIGHTNESS
            if end < NUM_LEDS: self.brightness[end] = frac * MAX_BRIGHTNESS

        # --- Piano (Piyano Notası) Animasyonu - OPTİMİZE ---
        if VIS_MODE == "piano":
            # Hedef veriye yumuşakça yaklaş (İnterpolasyon)
            # Bu adım ses verisi gelmese bile karelerin pürüzsüz dolmasını sağlar
            lerp_speed = 0.45 
            self.current_spectrum += (self.latest_spectrum - self.current_spectrum) * lerp_speed
            
            s = self.current_spectrum
            if np.any(s > 0.01):
                # Vektörize yayılım
                s_l1 = np.zeros_like(s); s_l1[1:] = s[:-1] * 0.45
                s_r1 = np.zeros_like(s); s_r1[:-1] = s[1:] * 0.45
                
                spread = np.maximum(s, np.maximum(s_l1, s_r1))
                spread[spread < 0.05] = 0
                self.brightness = np.maximum(self.brightness, spread)
            
            # Not: latest_spectrum'u burada sıfırlamıyoruz, main loop güncelleyene kadar lerp devam etsin

        # ── YENİ SES EFEKTLERİ ───────────────────────────────────────
        self.custom_rgb = None

        # 1. Gravcentric (Yerçekimli Merkez VU + Peak Hold)
        if VIS_MODE == "gravcentric":
            center = NUM_LEDS // 2
            target_r = (self.bass_level * 0.7 + rms_energy * 0.3) * center * 1.15
            if target_r > self.grav_radius:
                self.grav_radius += (target_r - self.grav_radius) * 0.55
                self.grav_vel = 0.0
            else:
                self.grav_vel += 0.055
                self.grav_radius = max(0.0, self.grav_radius - self.grav_vel)

            if self.grav_radius >= self.grav_peak:
                self.grav_peak = self.grav_radius
                self.grav_peak_hold = 22
            else:
                if self.grav_peak_hold > 0:
                    self.grav_peak_hold -= 1
                else:
                    self.grav_peak = max(0.0, self.grav_peak - 0.35)

            self.brightness[:] = 0.02
            r_int = int(self.grav_radius)
            if r_int > 0:
                l = max(0, center - r_int)
                r = min(NUM_LEDS, center + r_int + 1)
                self.brightness[l:r] = 0.92
            p_int = int(self.grav_peak)
            if p_int > 1:
                if center - p_int >= 0: self.brightness[center - p_int] = 1.0
                if center + p_int < NUM_LEDS: self.brightness[center + p_int] = 1.0

        # 2. Three Band (Bas + Vokal/Mid + Tiz Katmanlı Sahne)
        elif VIS_MODE == "three_band":
            center = NUM_LEDS // 2
            rgb = np.zeros((NUM_LEDS, 3), dtype=np.float32)
            t_now = time.perf_counter()
            # Katman 1: Mid/Vokal zemin nefesi (Mor-Turkuaz)
            wave = 0.5 + 0.5 * np.sin(self.led_indices * 0.22 - t_now * 2.2)
            mid_amp = 0.08 + self.mid_level * 0.75
            rgb[:, 0] = (75 * wave + 20) * mid_amp
            rgb[:, 1] = (140 * (1.0 - wave) + 30) * mid_amp
            rgb[:, 2] = 220 * mid_amp

            # Katman 2: Merkezden Bas patlaması (Kızıl-Pembe)
            bass_r = int(self.bass_level * center * 0.9)
            if bass_r > 0:
                dist = np.abs(self.led_indices - center)
                mask = dist <= bass_r
                falloff = np.clip(1.0 - dist[mask] / max(1, bass_r), 0.0, 1.0)
                rgb[mask, 0] = np.maximum(rgb[mask, 0], 255 * falloff)
                rgb[mask, 1] = rgb[mask, 1] * (1.0 - 0.5 * falloff)
                rgb[mask, 2] = np.maximum(rgb[mask, 2], 140 * falloff)

            # Katman 3: Tiz / Hi-Hat uç kıvılcımları (Buz Beyazı)
            if self.treble_level > 0.22:
                sparks = int(1 + self.treble_level * 5)
                edge_idx = np.concatenate([np.arange(0, 10), np.arange(NUM_LEDS - 10, NUM_LEDS)])
                chosen = np.random.choice(edge_idx, min(sparks, len(edge_idx)), replace=False)
                rgb[chosen] = [235, 250, 255]
            self.custom_rgb = rgb

        # 3. Freq Split (Sol=Bas | Orta=Mid | Sağ=Tiz)
        elif VIS_MODE == "freq_split":
            rgb = np.zeros((NUM_LEDS, 3), dtype=np.float32)
            z1, z2 = 19, 39
            # Sol Bölge: Bas (0..18)
            b_len = int(self.bass_level * z1)
            if b_len > 0:
                rgb[z1 - b_len:z1] = [255, 65, 15]
                rgb[z1 - b_len] = [255, 210, 40]
            # Orta Bölge: Mid/Vokal (19..38, merkezden dışa)
            mid_c = (z1 + z2) // 2
            m_half = int(self.mid_level * ((z2 - z1) // 2))
            if m_half > 0:
                rgb[mid_c - m_half:mid_c + m_half + 1] = [0, 225, 185]
            # Sağ Bölge: Tiz (39..57)
            t_len = int(self.treble_level * (NUM_LEDS - z2))
            if t_len > 0:
                rgb[z2:z2 + t_len] = [145, 95, 255]
                rgb[min(NUM_LEDS - 1, z2 + t_len - 1)] = [245, 250, 255]
            self.custom_rgb = rgb

        # 4. Dancing Flames (Ses Tepkili Şömine)
        elif VIS_MODE == "dancing_flames":
            energy = min(1.0, self.bass_level * 0.7 + self.mid_level * 0.4 + rms_energy * 0.2)
            self.heat *= (0.82 + energy * 0.10)
            # Merkezden dışa ısı yayılımı
            center = NUM_LEDS // 2
            spark_span = max(2, int(4 + energy * 16))
            for _ in range(int(1 + energy * 6)):
                pos = np.random.randint(max(0, center - spark_span), min(NUM_LEDS, center + spark_span + 1))
                self.heat[pos] = min(1.0, self.heat[pos] + 0.45 + energy * 0.55)
            # Komşulara yumuşak ısı aktarımı
            self.heat[1:-1] = (self.heat[:-2] + self.heat[1:-1] * 2.0 + self.heat[2:]) / 4.0
            h = np.clip(self.heat, 0.0, 1.0)
            rgb = np.zeros((NUM_LEDS, 3), dtype=np.float32)
            rgb[:, 0] = np.clip(h * 3.0, 0, 1) * 255.0
            rgb[:, 1] = np.clip((h - 0.35) * 2.5, 0, 1) * 190.0
            rgb[:, 2] = np.clip((h - 0.75) * 4.0, 0, 1) * 180.0
            self.custom_rgb = rgb

        # 5. Calm Ambient (Flaşsız, Göz Yormayan Akşam Modu)
        elif VIS_MODE == "calm_ambient":
            t_now = time.perf_counter()
            ambient = 0.14 + 0.72 * (self.mid_level * 0.65 + rms_energy * 0.35)
            wave = 0.80 + 0.20 * np.sin(self.led_indices * 0.14 - t_now * 0.7)
            self.brightness = np.clip(ambient * wave, 0.08, 0.90)

        # 6. Beat Drop (Ani Enerji Sıçraması Şok Dalgası)
        elif VIS_MODE == "beat_drop":
            self.drop_flash *= 0.86
            if self.drop_flash > 0.05:
                self.brightness = np.maximum(self.brightness, self.drop_flash * 0.65)

        # 7. Cinema (Sinema / Film Müziği Modu)
        elif VIS_MODE == "cinema":
            # Yumuşak yükseliş ve frekansa bağlı akıcı sönüm (kıpraşmasız)
            attack = self.cinema_target > self.cinema_env
            self.cinema_env[attack] += (self.cinema_target[attack] - self.cinema_env[attack]) * 0.26
            self.cinema_env[~attack] *= self.cinema_decay[~attack]

            # Komşu LED'lere hafif yayılım ve temiz karanlık boşluklar
            left = np.zeros_like(self.cinema_env); left[1:] = self.cinema_env[:-1] * 0.16
            right = np.zeros_like(self.cinema_env); right[:-1] = self.cinema_env[1:] * 0.16
            field = np.clip(np.maximum(self.cinema_env, np.maximum(left, right)), 0.0, 1.0)
            field[field < 0.06] = 0.0

            # Timpani / brass darbesi (beyazlatmadan parlaklık vurgusu)
            self.cinema_impact *= 0.88

            # Renk kaynağı: Sağ panelde seçili palet/renk varsa onu kullan;
            # dynamic/rainbow seçiliyse müziğin pes-tiz dengesine (cinema_mood) göre doygun sinematik ton üret
            if COLOR_MODE in self.palette_arrays:
                palette = self.palette_arrays[COLOR_MODE]
                n_colors = len(palette)
                t_shift = (time.perf_counter() * 0.06) % 1.0
                val = (np.linspace(0.0, 1.0, NUM_LEDS) + t_shift) % 1.0
                idx_f = val * (n_colors - 1)
                idx_i = idx_f.astype(int)
                frac = (idx_f - idx_i)[:, np.newaxis]
                base_grad = palette[idx_i] + (palette[np.minimum(idx_i + 1, n_colors - 1)] - palette[idx_i]) * frac
            elif COLOR_MODE in COLORS and COLOR_MODE != "white":
                base_grad = np.tile(np.array(COLORS[COLOR_MODE], dtype=np.float32), (NUM_LEDS, 1))
            else:
                # Doygun 4 duraklı sinematik spektrum (asla gri/bej/beyaz ara tondan geçmez)
                # Bas (Sol): Derin Kızıl -> Ateş Turuncusu | Orta: Altın/Magenta | Tiz (Sağ): Mor -> Camgöbeği
                b_boost = float(np.clip(self.bass_level, 0.0, 1.0))
                stops = np.array([
                    [255.0, 12.0, 12.0],                          # 0: Saf Kızıl (Bas)
                    [255.0, 85.0 - 45.0 * b_boost, 0.0],          # 1: Koyu Turuncu / Kızıl
                    [255.0, 175.0 - 60.0 * b_boost, 20.0],        # 2: Altın / Sıcak Amber
                    [155.0, 40.0, 255.0],                         # 3: Orkestra Moru
                    [0.0, 229.0, 255.0],                          # 4: Camgöbeği (Tiz)
                ], dtype=np.float32)
                pos = np.linspace(0.0, len(stops) - 1, NUM_LEDS, dtype=np.float32)
                idx_i = np.minimum(pos.astype(int), len(stops) - 2)
                frac = (pos - idx_i)[:, np.newaxis]
                base_grad = stops[idx_i] + (stops[idx_i + 1] - stops[idx_i]) * frac

            # Genel ses seviyesine (RMS) göre dinamik parlaklık ölçeklemesi
            vol_gain = 0.38 + 0.72 * min(1.0, rms_energy * 1.35)
            boost = (1.0 + (self.cinema_impact * 0.25)) * vol_gain
            rgb = np.minimum(255.0, base_grad * field[:, np.newaxis] * boost)
            self.custom_rgb = rgb

        # --- Strobe Animasyonu ---
        if self.strobe_frames > 0:
            if self.strobe_frames % 2 == 0:
                self.brightness[:] = MAX_BRIGHTNESS 
            else:
                self.brightness[:] = MIN_BRIGHTNESS 
            self.strobe_frames -= 1
        
        # --- Dalga Hareketi Motoru ---
        for wave in self.active_waves:
            if wave['dir'] == 1:    
                wave['pos'] += wave['speed']
                pos = int(wave['pos'])
                if pos < NUM_LEDS:
                    self.brightness[pos] = MAX_BRIGHTNESS
                    alive_waves.append(wave)
            elif wave['dir'] == -1: 
                wave['pos'] -= wave['speed']
                pos = int(wave['pos'])
                if pos >= 0:
                    self.brightness[pos] = MAX_BRIGHTNESS
                    alive_waves.append(wave)
            elif wave['dir'] == 0:  
                wave['pos'] += wave['speed']
                center = NUM_LEDS // 2
                offset = wave['pos'] - center
                right_pos, left_pos = int(center + offset), int(center - offset)
                
                keep_alive = False
                if right_pos < NUM_LEDS:
                    self.brightness[right_pos] = MAX_BRIGHTNESS
                    keep_alive = True
                if left_pos >= 0:
                    self.brightness[left_pos] = MAX_BRIGHTNESS
                    keep_alive = True
                if keep_alive:
                    alive_waves.append(wave)
            elif wave['dir'] == 2:  
                wave['pos'] += wave['speed']
                center = NUM_LEDS // 2
                offset = int(wave['pos'] - center)
                if offset <= center + 1:
                    left_bound = max(0, center - offset)
                    right_bound = min(NUM_LEDS, center + offset + 1)
                    self.brightness[left_bound:right_bound] = MAX_BRIGHTNESS
                    alive_waves.append(wave)
            elif wave['dir'] == 3:  
                wave['pos'] += wave['speed']
                pos = int(wave['pos'])
                if pos < NUM_LEDS:
                    self.brightness[:pos] = MAX_BRIGHTNESS
                    alive_waves.append(wave)
            elif wave['dir'] == -3: 
                wave['pos'] -= wave['speed']
                pos = int(wave['pos'])
                if pos >= 0:
                    self.brightness[pos:] = MAX_BRIGHTNESS
                    alive_waves.append(wave)
            elif wave['dir'] == 4:
                wave['pos'] += wave['speed']
                pos = int(wave['pos'])
                if 0 <= pos < NUM_LEDS:
                    self.brightness[pos] = MAX_BRIGHTNESS
                    alive_waves.append(wave)

        self.active_waves = alive_waves
        
        self.active_waves = alive_waves

    def fade(self, idle_energy=0.0):
        if VIS_MODE in ["gravcentric", "three_band", "freq_split", "dancing_flames", "calm_ambient", "cinema"]:
            return
        # Strobe, Heartbeat, Elastic Center veya Piano çalışırken zemin animasyonunu geçici olarak ez
        if self.strobe_frames > 0 or self.heartbeat_step > 0 or VIS_MODE in ["elastic_center", "piano"]:
            # Elastic/Piano için sadece sönümleme yap, zemin dalgasını ekleme
            self.brightness *= FADE_SPEED
            # Yanlar kapkaranlık (0.0) olmalı
            floor = 0.0 if VIS_MODE in ["elastic_center", "piano"] else MIN_BRIGHTNESS
            self.brightness = np.maximum(floor, self.brightness)
            return 
            
        self.melody_phase += 0.05 + (idle_energy * 0.4)
        melody_wave = (np.sin(self.led_indices * 0.2 - self.melody_phase) + 1.0) / 2.0 
        dynamic_floor = MIN_BRIGHTNESS + (idle_energy * MELODY_BRIGHTNESS * melody_wave)
        
        decayed = self.brightness * FADE_SPEED
        self.brightness = np.maximum(dynamic_floor, decayed)
        self.brightness = np.minimum(MAX_BRIGHTNESS, self.brightness)

    def get_colors(self):
        # ═══════════════════════════════════════════════════════════════
        #  VEKTÖRİZE RENK MOTORU (HIZLANDIRILMIŞ)
        # ═══════════════════════════════════════════════════════════════
        if self.custom_rgb is not None:
            return self.custom_rgb.clip(0, 255).astype(np.uint8).tobytes()

        if COLOR_MODE == "dynamic":
            br = self.brightness[:, np.newaxis]
            colors = np.zeros((NUM_LEDS, 3), dtype=np.float32)
            mask = self.brightness > 0.85
            colors[mask] = [150, 255, 255]
            colors[~mask] = [100, 0, 255]
            colors *= br
            return colors.clip(0, 255).astype(np.uint8).tobytes()

        elif COLOR_MODE == "rainbow":
            # Windows'ta daha akıcı geçiş için high-res timer kullan
            hue_offset = (time.perf_counter() * 0.15) % 1.0 
            hues = (hue_offset + np.arange(NUM_LEDS) / NUM_LEDS) % 1.0
            
            # Vektörize HSV -> RGB 
            h = hues * 6.0
            i = h.astype(int)
            f = h - i
            v = self.brightness
            q = v * (1.0 - f)
            t = v * f
            
            rgb = np.zeros((NUM_LEDS, 3), dtype=np.float32)
            idx = i % 6
            rgb[idx==0] = np.stack([v[idx==0], t[idx==0], np.zeros_like(v[idx==0])], axis=1)
            rgb[idx==1] = np.stack([q[idx==1], v[idx==1], np.zeros_like(v[idx==1])], axis=1)
            rgb[idx==2] = np.stack([np.zeros_like(v[idx==2]), v[idx==2], t[idx==2]], axis=1)
            rgb[idx==3] = np.stack([np.zeros_like(v[idx==3]), q[idx==3], v[idx==3]], axis=1)
            rgb[idx==4] = np.stack([t[idx==4], np.zeros_like(v[idx==4]), v[idx==4]], axis=1)
            rgb[idx==5] = np.stack([v[idx==5], np.zeros_like(v[idx==5]), q[idx==5]], axis=1)
            return (rgb * 255.0).clip(0, 255).astype(np.uint8).tobytes()

        elif VIS_MODE == "emergency":
            color = np.array([255, 0, 0] if self.emergency_state else [0, 0, 255], dtype=np.float32)
            colors = color * self.brightness[:, np.newaxis]
            return colors.clip(0, 255).astype(np.uint8).tobytes()

        elif COLOR_MODE == "piano_keys":
            oct_colors = np.array([
                (255, 30, 30), (255, 110, 30), (240, 255, 30),
                (30, 255, 30), (30, 255, 255), (30, 30, 255), (180, 30, 255)
            ], dtype=np.float32)
            indices = (np.arange(NUM_LEDS) / NUM_LEDS * 7).astype(int)
            indices = np.clip(indices, 0, 6)
            colors = oct_colors[indices] * self.brightness[:, np.newaxis]
            return colors.clip(0, 255).astype(np.uint8).tobytes()

        elif COLOR_MODE in self.palette_arrays:
            palette = self.palette_arrays[COLOR_MODE]
            n_colors = len(palette)
            # Daha akıcı renk kayması için perf_counter ve hız ayarı
            time_offset = time.perf_counter() * 0.35
            
            # WLED Tarzı Yumuşak Palet Geçişi (Tamamen Vektörize)
            indices = np.arange(NUM_LEDS)
            val = (indices / NUM_LEDS + time_offset) % 1.0
            idx_float = val * (n_colors - 1)
            idx_int = idx_float.astype(int)
            frac = (idx_float - idx_int)[:, np.newaxis]
            
            c1 = palette[idx_int]
            c2 = palette[np.minimum(idx_int + 1, n_colors - 1)]
            
            colors = (c1 + (c2 - c1) * frac) * self.brightness[:, np.newaxis]
            return colors.clip(0, 255).astype(np.uint8).tobytes()

        else:
            base_color = np.array(COLORS.get(COLOR_MODE, COLORS["fire"]), dtype=np.float32)
            colors = base_color * self.brightness[:, np.newaxis]
            return colors.clip(0, 255).astype(np.uint8).tobytes()

# ═══════════════════════════════════════════════════════════════
#  ANA DÖNGÜ + KOYU TEMALI KONTROL PENCERESİ (GUI)
# ═══════════════════════════════════════════════════════════════
MODE_CATEGORIES = [
    ("SİNEMA & SPEKTRUM", [
        ("cinema", "Sinema (Film)", "4096 FFT, film müzikleri ve orkestra"),
        ("gravcentric", "Gravcentric", "Yerçekimli merkez VU + tepe noktası"),
        ("three_band", "3-Band Katman", "Bas, vokal ve tiz kıvılcım bir arada"),
        ("freq_split", "Frekans Bölme", "Sol bas, orta vokal, sağ tiz"),
        ("piano", "Piano", "Her nota kendi LED grubunu yakar"),
        ("vu_meter", "VU Meter", "Ses şiddetine göre merkezden yayılır"),
    ]),
    ("ATMOSFER & AKIŞ", [
        ("dancing_flames", "Dans Eden Alev", "Müzik yükseldikçe harlanan şömine"),
        ("calm_ambient", "Sakin Akşam", "Flaşsız, göz yormayan yumuşak nefes"),
        ("plasma", "Plazma", "Müzikle dalgalanan renk bulutları"),
        ("raindrop", "Yağmur Damlası", "Rastgele düşen damla ve dalgalar"),
        ("blizzard", "Kar Fırtınası", "Uçuşan soğuk ışık taneleri"),
    ]),
    ("BAS & ENERJİ", [
        ("beat_drop", "Beat Drop", "Ani enerji sıçramasında şok dalgası"),
        ("elastic_center", "Elastik Merkez", "Merkezde basla zıplayan yaylı bar"),
        ("flash", "Flaş", "Bas vurduğunda tüm şerit parlar"),
        ("strobe", "Strobe", "Bas hızıyla senkronize çakma"),
        ("fireworks", "Havai Fişek", "Patlayan kıvılcım parçacıkları"),
        ("lightning", "Yıldırım", "Ani ses çıkışlarında şimşek çakar"),
        ("heartbeat", "Kalp Atışı", "Çift vuruşlu (GÜM-güm) nabız ritmi"),
    ]),
    ("DALGA & HAREKET", [
        ("wave_out", "Dalga (Merkez)", "Merkezden iki uca yayılan dalga"),
        ("wave_lr", "Dalga (Sol-Sağ)", "Soldan sağa akan enerji dalgası"),
        ("converge", "Kavuşma", "İki uçtan merkeze birleşen dalgalar"),
        ("ripple", "Su Halkası", "İç içe genişleyen su halkaları"),
        ("dna", "DNA Sarmal", "İki uçtan sarmal ilerleyen dalgalar"),
        ("meteor", "Kayan Yıldız", "Kuyruklu hızlı ışık izi"),
        ("bounce", "Seken Top", "İki uç arasında seken enerji topu"),
        ("cylon_beat", "Cylon Beat", "Basla hızlanan tarayıcı ışık"),
        ("scanner", "Tarayıcı", "Şerit boyunca tarama efekti"),
    ]),
    ("EFEKT & RİTMİK", [
        ("sparkle", "Kıvılcım", "Rastgele noktalarda ani parıltılar"),
        ("glitch", "Glitch", "Kısa süreli dijital parazitlenme"),
        ("shatter", "Parçalanma", "Merkezden dağılan ışık parçaları"),
        ("zigzag", "Zigzag", "Basla yön değiştiren dalga"),
        ("wipe", "Silme", "Uçtan uca dolgulu geçiş"),
        ("center_fill", "Merkez Dolgu", "Merkezden dışa dolgu efekti"),
        ("flip_flop", "Sağ / Sol", "Şeridin iki yarısını sırayla yakar"),
        ("emergency", "Polis (K-M)", "Basla Kırmızı-Mavi sert geçiş"),
    ]),
]

COLOR_UI_LIST = [
    ("album", "Albüm Rengi (Canlı)", "#00E5FF"),
    ("space", "Space", "#7800FF"),
    ("cyberpunk", "Cyberpunk", "#FF0096"),
    ("aurora", "Aurora", "#00FF64"),
    ("sunset", "Sunset", "#FF6400"),
    ("vaporwave", "Vaporwave", "#FF64FF"),
    ("fire", "Fire", "#FF5000"),
    ("ocean", "Ocean", "#0096FF"),
    ("forest", "Forest", "#00FF32"),
    ("party", "Party", "#FFD600"),
    ("rainbow", "Rainbow", "#00E5FF"),
    ("dynamic", "Dynamic", "#96FFFF"),
    ("piano_keys", "Piano Keys", "#F0FF1E"),
    ("purple", "Mor", "#B400FF"),
    ("cyan", "Turkuaz", "#00FFFF"),
    ("pink", "Pembe", "#FF0096"),
    ("red", "Kırmızı", "#FF0000"),
    ("green", "Yeşil", "#00FF00"),
    ("blue", "Mavi", "#0000FF"),
    ("orange", "Turuncu", "#FF6400"),
    ("yellow", "Sarı", "#FFFF00"),
    ("white", "Beyaz", "#FFFFFF"),
]


def main():
    print("╔═══════════════════════════════════════════════════════════╗")
    print("║                LED MÜZİK ALGILAMA SİSTEMİ                 ║")
    print("╚═══════════════════════════════════════════════════════════╝")
    print(f"📡 ESP32: {ESP32_IP}:{PORT} | 💡 LED: {NUM_LEDS}")

    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.setblocking(False)

    bass_detector = BassDetector()
    vis_engine = VisualizationEngine()

    stop_event = threading.Event()
    ui_state = {
        "bass": 0.0,
        "mid": 0.0,
        "treble": 0.0,
        "rms": 0.0,
        "last_hit_power": 0.0,
        "last_hit_time": 0.0,
        "hit_count": 0,
        "fps": 0.0,
        "led_bytes": bytes(NUM_LEDS * 3),
        "reset_mode": False,
        "song_title": "Medya bekleniyor...",
        "album_dot": "#00E5FF",
    }

    def precise_sleep(duration):
        target = time.perf_counter() + duration
        while time.perf_counter() < target:
            remaining = target - time.perf_counter()
            if remaining > 0.002:
                time.sleep(0.001)

    def audio_worker():
        bass_hit_event = False
        current_bass_val = 0.0
        current_fft_data = None
        spectrum_event = False
        smoothed_idle_energy = 0.0
        current_rms_val = 0.0
        fps_counter = 0
        fps_timer = time.perf_counter()

        def audio_callback(indata, frames, time_info, status):
            nonlocal bass_hit_event, current_bass_val, current_rms_val, current_fft_data, spectrum_event
            audio_data = indata[:, 0] if indata.ndim > 1 else indata
            float_data = audio_data.astype(np.float32)
            current_rms_val = np.sqrt(np.mean(float_data**2)) * 32767.0
            raw_int_data = (audio_data * 32767).astype(np.int16)
            is_bass_hit, bass_val, fft_data = bass_detector.detect(raw_int_data)
            current_fft_data = fft_data
            spectrum_event = True
            if is_bass_hit:
                bass_hit_event = True
                current_bass_val = bass_val

        stream = sd.InputStream(callback=audio_callback, channels=1, samplerate=RATE, blocksize=CHUNK)
        stream.start()
        print("\n✅ Sistem hazır (Görsel kontrol penceresi açık).")

        try:
            while not stop_event.is_set():
                start_time = time.perf_counter()

                if ui_state["reset_mode"]:
                    vis_engine.active_waves.clear()
                    vis_engine.particles.clear()
                    vis_engine.custom_rgb = None
                    vis_engine.brightness[:] = MIN_BRIGHTNESS
                    ui_state["reset_mode"] = False

                if bass_hit_event or (VIS_MODE in ["beat_drop", "cinema"] and bass_detector.flux_hit):
                    vis_engine.trigger_bass(current_bass_val)
                    if bass_hit_event:
                        ui_state["last_hit_power"] = float(current_bass_val)
                        ui_state["last_hit_time"] = time.time()
                        ui_state["hit_count"] += 1
                    bass_hit_event = False

                vis_engine.bass_level = vis_engine.bass_level * 0.65 + bass_detector.bass_norm * 0.35
                vis_engine.mid_level = vis_engine.mid_level * 0.72 + bass_detector.mid_norm * 0.28
                vis_engine.treble_level = vis_engine.treble_level * 0.60 + bass_detector.treble_norm * 0.40

                if spectrum_event and current_fft_data is not None:
                    if VIS_MODE == "cinema":
                        vis_engine.cinema_target = bass_detector.cinema_spectrum.copy()
                        vis_engine.cinema_mood = bass_detector.cinema_centroid
                        spectrum_event = False
                    else:
                        raw_spectrum = np.array([np.max(current_fft_data[l:h]) for l, h in bass_detector.led_bins])
                        vis_engine.smooth_spectrum = vis_engine.smooth_spectrum * 0.5 + raw_spectrum * 0.5
                        avg_val = np.mean(vis_engine.smooth_spectrum)
                        proc_spectrum = vis_engine.smooth_spectrum.copy()
                        proc_spectrum[proc_spectrum < avg_val * 1.4] = 0
                        spectrum_pwr = (proc_spectrum / PIANO_SENSITIVITY) ** 3.5
                        vis_engine.latest_spectrum = np.clip(spectrum_pwr, 0, 1.0)
                        spectrum_event = False

                raw_idle_energy = 0.0
                if current_rms_val > 450:
                    raw_idle_energy = min(1.0, current_rms_val / 8000.0)
                smoothed_idle_energy = (raw_idle_energy * (1.0 - SMOOTH_FACTOR)) + (smoothed_idle_energy * SMOOTH_FACTOR)

                vis_engine.animate(smoothed_idle_energy)
                vis_engine.fade(smoothed_idle_energy)

                led_data = vis_engine.get_colors()
                try:
                    sock.sendto(led_data, (ESP32_IP, PORT))
                except Exception:
                    pass

                ui_state["bass"] = vis_engine.bass_level
                ui_state["mid"] = vis_engine.mid_level
                ui_state["treble"] = vis_engine.treble_level
                ui_state["rms"] = smoothed_idle_energy
                ui_state["led_bytes"] = led_data

                fps_counter += 1
                now_p = time.perf_counter()
                if now_p - fps_timer >= 0.5:
                    ui_state["fps"] = fps_counter / (now_p - fps_timer)
                    fps_counter = 0
                    fps_timer = now_p

                elapsed_time = time.perf_counter() - start_time
                sleep_time = (1.0 / TARGET_FPS) - elapsed_time
                if sleep_time > 0:
                    precise_sleep(sleep_time)
        finally:
            stream.stop()
            stream.close()
            try:
                sock.sendto(bytearray([0, 0, 0] * NUM_LEDS), (ESP32_IP, PORT))
            except Exception:
                pass
            sock.close()

    worker = threading.Thread(target=audio_worker, daemon=True)
    worker.start()

    def album_watcher():
        if not HAS_ALBUM_SYNC:
            ui_state["song_title"] = "Albüm senkronu için winrt/PIL gerekli"
            return

        async def _poll_loop():
            last_key = None
            mgr = await GSMTCSM.request_async()
            while not stop_event.is_set():
                try:
                    sess = mgr.get_current_session()
                    if sess:
                        props = await sess.try_get_media_properties_async()
                        title = (props.title or "").strip()
                        artist = (props.artist or "").strip()
                        cur_key = f"{title} - {artist}" if artist else title
                        if cur_key and cur_key != last_key:
                            last_key = cur_key
                            ui_state["song_title"] = cur_key[:52]
                            if props.thumbnail:
                                stream = await props.thumbnail.open_read_async()
                                size = stream.size
                                if size > 0:
                                    reader = DataReader(stream)
                                    await reader.load_async(size)
                                    buf = bytearray(size)
                                    reader.read_bytes(buf)
                                    cols = extract_album_colors(bytes(buf))
                                    PALETTES["album"] = cols
                                    vis_engine.palette_arrays["album"] = np.array(cols, dtype=np.float32)
                                    r0, g0, b0 = cols[0]
                                    ui_state["album_dot"] = f"#{r0:02x}{g0:02x}{b0:02x}"
                    else:
                        if last_key is not None:
                            last_key = None
                            ui_state["song_title"] = "Çalan medya yok"
                except Exception:
                    pass
                await asyncio.sleep(1.5)

        try:
            asyncio.run(_poll_loop())
        except Exception:
            pass

    album_thread = threading.Thread(target=album_watcher, daemon=True)
    album_thread.start()

    # ═══════════════════════════════════════════════════════════
    #  KOYU TEMA TKINTER KONTROL PANELİ
    # ═══════════════════════════════════════════════════════════
    BG_CANVAS = "#08090C"
    BG_CARD = "#111318"
    BG_BTN = "#181B22"
    BG_ACTIVE = "#E4E7EC"
    TEXT_PRI = "#F4F5F7"
    TEXT_SEC = "#8B92A5"
    ACCENT_GUM = "#FF4D6D"

    root = tk.Tk()
    root.title("LED Müzik Kontrol Paneli")
    root.geometry("1120x700")
    root.minsize(980, 620)
    root.configure(bg=BG_CANVAS)

    container = tk.Frame(root, bg=BG_CANVAS, padx=14, pady=14)
    container.pack(fill="both", expand=True)
    container.grid_columnconfigure(0, weight=3)
    container.grid_columnconfigure(1, weight=4)
    container.grid_columnconfigure(2, weight=2)
    container.grid_rowconfigure(0, weight=1)

    # --- SOL SÜTUN: KATEGORİLİ & KAYDIRILABİLİR MODLAR ---
    left_card = tk.Frame(container, bg=BG_CARD, padx=12, pady=12)
    left_card.grid(row=0, column=0, sticky="nsew", padx=(0, 10))
    tk.Label(left_card, text="GÖRSELLEŞTİRME MODLARI", bg=BG_CARD, fg=TEXT_SEC, font=("Segoe UI", 9, "bold")).pack(anchor="w", pady=(0, 8))

    scroll_wrap = tk.Frame(left_card, bg=BG_CARD)
    scroll_wrap.pack(fill="both", expand=True)

    modes_canvas = tk.Canvas(scroll_wrap, bg=BG_CARD, highlightthickness=0)
    modes_scrollbar = tk.Scrollbar(scroll_wrap, orient="vertical", command=modes_canvas.yview)
    modes_list_frame = tk.Frame(modes_canvas, bg=BG_CARD)

    modes_list_frame.bind(
        "<Configure>",
        lambda e: modes_canvas.configure(scrollregion=modes_canvas.bbox("all")),
    )
    modes_window_id = modes_canvas.create_window((0, 0), window=modes_list_frame, anchor="nw")
    modes_canvas.bind(
        "<Configure>",
        lambda e: modes_canvas.itemconfig(modes_window_id, width=e.width),
    )
    modes_canvas.configure(yscrollcommand=modes_scrollbar.set)

    modes_canvas.pack(side="left", fill="both", expand=True)
    modes_scrollbar.pack(side="right", fill="y", padx=(4, 0))

    def _on_mousewheel(event):
        modes_canvas.yview_scroll(int(-1 * (event.delta / 120)), "units")

    modes_canvas.bind("<Enter>", lambda e: modes_canvas.bind_all("<MouseWheel>", _on_mousewheel))
    modes_canvas.bind("<Leave>", lambda e: modes_canvas.unbind_all("<MouseWheel>"))

    mode_buttons = {}

    def select_vis_mode(mode_id):
        global VIS_MODE
        VIS_MODE = mode_id
        ui_state["reset_mode"] = True
        refresh_button_states()

    for cat_idx, (cat_title, items) in enumerate(MODE_CATEGORIES):
        tk.Label(
            modes_list_frame,
            text=cat_title,
            bg=BG_CARD,
            fg=BG_ACTIVE,
            font=("Segoe UI", 8, "bold"),
        ).pack(anchor="w", pady=(10 if cat_idx > 0 else 2, 4), padx=2)

        for m_id, m_label, m_desc in items:
            card = tk.Frame(modes_list_frame, bg=BG_BTN, padx=10, pady=6, cursor="hand2")
            card.pack(fill="x", pady=2, padx=2)
            t_lbl = tk.Label(card, text=m_label, bg=BG_BTN, fg=TEXT_PRI, font=("Segoe UI", 9, "bold"), anchor="w", cursor="hand2")
            t_lbl.pack(fill="x")
            d_lbl = tk.Label(card, text=m_desc, bg=BG_BTN, fg=TEXT_SEC, font=("Segoe UI", 8), anchor="w", cursor="hand2")
            d_lbl.pack(fill="x")

            for w in (card, t_lbl, d_lbl):
                w.bind("<Button-1>", lambda e, m=m_id: select_vis_mode(m))

            mode_buttons[m_id] = (card, t_lbl, d_lbl)

    # --- ORTA SÜTUN: BİLGİ + CANLI ŞERİT + FREKANS + GÜM ---
    center_col = tk.Frame(container, bg=BG_CANVAS)
    center_col.grid(row=0, column=1, sticky="nsew", padx=4)

    info_card = tk.Frame(center_col, bg=BG_CARD, padx=14, pady=12)
    info_card.pack(fill="x", pady=(0, 10))
    info_top = tk.Frame(info_card, bg=BG_CARD)
    info_top.pack(fill="x")
    tk.Label(info_top, text="LED MÜZİK KONTROL", bg=BG_CARD, fg=TEXT_PRI, font=("Segoe UI", 14, "bold")).pack(side="left")

    def activate_esp_music_mode():
        btn_esp_music.configure(text="Gönderiliyor...", state="disabled")

        def _send():
            fb_url = resolve_firebase_url()
            ok = False
            if fb_url:
                try:
                    payload = json.dumps({"power": True, "mode": "music"}).encode("utf-8")
                    req = urllib.request.Request(
                        f"{fb_url}/led_status.json",
                        data=payload,
                        method="PATCH",
                        headers={"Content-Type": "application/json"},
                    )
                    with urllib.request.urlopen(req, timeout=4) as resp:
                        ok = 200 <= resp.status < 300
                except Exception:
                    ok = False

            def _done():
                if stop_event.is_set():
                    return
                if ok:
                    btn_esp_music.configure(text="Müzik Modu Aktif ✓", bg="#10B981", fg="#08090C", state="normal")
                else:
                    btn_esp_music.configure(text="Gönderilemedi!", bg=ACCENT_GUM, fg="#F4F5F7", state="normal")
                root.after(2500, lambda: (
                    not stop_event.is_set() and btn_esp_music.configure(
                        text="ESP32 Müzik Modunu Aç", bg=BG_ACTIVE, fg="#08090C"
                    )
                ))

            if not stop_event.is_set():
                root.after(0, _done)

        threading.Thread(target=_send, daemon=True).start()

    btn_esp_music = tk.Button(
        info_top,
        text="ESP32 Müzik Modunu Aç",
        command=activate_esp_music_mode,
        bg=BG_ACTIVE,
        fg="#08090C",
        relief="flat",
        bd=0,
        font=("Segoe UI", 8, "bold"),
        padx=10,
        pady=5,
        cursor="hand2",
    )
    btn_esp_music.pack(side="right")

    lbl_conn = tk.Label(info_card, text=f"ESP32: {ESP32_IP}:{PORT}  |  {NUM_LEDS} LED  |  FPS: --", bg=BG_CARD, fg=TEXT_SEC, font=("Segoe UI", 9))
    lbl_conn.pack(anchor="w", pady=(2, 2))
    lbl_song = tk.Label(info_card, text="🎵 Medya bekleniyor...", bg=BG_CARD, fg=TEXT_SEC, font=("Segoe UI", 9))
    lbl_song.pack(anchor="w", pady=(0, 8))

    active_row = tk.Frame(info_card, bg=BG_CARD)
    active_row.pack(fill="x")
    lbl_active_mode = tk.Label(active_row, text=f"Mod: {VIS_MODE}", bg=BG_CARD, fg=BG_ACTIVE, font=("Segoe UI", 11, "bold"))
    lbl_active_mode.pack(side="left")
    lbl_active_color = tk.Label(active_row, text=f"Palet: {COLOR_MODE}", bg=BG_CARD, fg=TEXT_PRI, font=("Segoe UI", 10, "bold"))
    lbl_active_color.pack(side="right")

    # Canlı 58-LED Önizleme
    strip_card = tk.Frame(center_col, bg=BG_CARD, padx=14, pady=12)
    strip_card.pack(fill="x", pady=(0, 10))
    tk.Label(strip_card, text="CANLI LED ŞERİT ÖNİZLEME (58 LED)", bg=BG_CARD, fg=TEXT_SEC, font=("Segoe UI", 9, "bold")).pack(anchor="w", pady=(0, 8))
    led_canvas = tk.Canvas(strip_card, height=34, bg="#08090C", highlightthickness=0)
    led_canvas.pack(fill="x")
    led_rects = []
    for i in range(NUM_LEDS):
        r_id = led_canvas.create_rectangle(0, 0, 1, 1, fill="#111318", outline="")
        led_rects.append(r_id)

    # Frekans Analizi Kartı
    freq_card = tk.Frame(center_col, bg=BG_CARD, padx=14, pady=12)
    freq_card.pack(fill="x", pady=(0, 10))
    freq_hdr = tk.Frame(freq_card, bg=BG_CARD)
    freq_hdr.pack(fill="x", pady=(0, 8))
    tk.Label(freq_hdr, text="CANLI FREKANS & ENERJİ", bg=BG_CARD, fg=TEXT_SEC, font=("Segoe UI", 9, "bold")).pack(side="left")

    def toggle_agc():
        global USE_AGC
        USE_AGC = not USE_AGC
        btn_agc.configure(
            text=f"AGC: {'AÇIK' if USE_AGC else 'KAPALI'}",
            bg=BG_ACTIVE if USE_AGC else BG_BTN,
            fg="#08090C" if USE_AGC else TEXT_PRI,
        )

    btn_agc = tk.Button(
        freq_hdr,
        text=f"AGC: {'AÇIK' if USE_AGC else 'KAPALI'}",
        command=toggle_agc,
        bg=BG_ACTIVE if USE_AGC else BG_BTN,
        fg="#08090C" if USE_AGC else TEXT_PRI,
        relief="flat",
        bd=0,
        font=("Segoe UI", 8, "bold"),
        padx=8,
        pady=2,
        cursor="hand2",
    )
    btn_agc.pack(side="right")

    bar_widgets = {}
    for key, label, bar_color in [
        ("bass", "Bas (20–100 Hz)", "#FF4D6D"),
        ("mid", "Mid / Vokal (250–2000 Hz)", "#00E5FF"),
        ("treble", "Tiz / Hi-Hat (3.5–12 kHz)", "#A78BFA"),
        ("rms", "Genel Ses (RMS)", "#10B981"),
    ]:
        row = tk.Frame(freq_card, bg=BG_CARD)
        row.pack(fill="x", pady=4)
        top = tk.Frame(row, bg=BG_CARD)
        top.pack(fill="x")
        tk.Label(top, text=label, bg=BG_CARD, fg=TEXT_PRI, font=("Segoe UI", 9)).pack(side="left")
        pct_lbl = tk.Label(top, text="0%", bg=BG_CARD, fg=TEXT_SEC, font=("Segoe UI", 9, "bold"))
        pct_lbl.pack(side="right")
        c = tk.Canvas(row, height=8, bg="#181B22", highlightthickness=0)
        c.pack(fill="x", pady=(3, 0))
        fill_id = c.create_rectangle(0, 0, 0, 8, fill=bar_color, outline="")
        bar_widgets[key] = (c, fill_id, pct_lbl)

    # GÜM! (Bas Patlama) Kartı
    gum_card = tk.Frame(center_col, bg=BG_CARD, padx=14, pady=14)
    gum_card.pack(fill="both", expand=True)
    tk.Label(gum_card, text="BAS PATLAMA (GÜM)", bg=BG_CARD, fg=TEXT_SEC, font=("Segoe UI", 9, "bold")).pack(anchor="w")
    lbl_gum_status = tk.Label(gum_card, text="BEKLENİYOR...", bg=BG_CARD, fg=TEXT_PRI, font=("Segoe UI", 18, "bold"))
    lbl_gum_status.pack(anchor="w", pady=(8, 4))
    lbl_gum_detail = tk.Label(gum_card, text="Son Bas Gücü: 0  |  Toplam Vuruş: 0", bg=BG_CARD, fg=TEXT_SEC, font=("Segoe UI", 10))
    lbl_gum_detail.pack(anchor="w")

    # --- SAĞ SÜTUN: RENK PALETLERİ ---
    right_card = tk.Frame(container, bg=BG_CARD, padx=12, pady=12)
    right_card.grid(row=0, column=2, sticky="nsew", padx=(10, 0))
    tk.Label(right_card, text="RENK PALETLERİ", bg=BG_CARD, fg=TEXT_SEC, font=("Segoe UI", 9, "bold")).pack(anchor="w", pady=(0, 8))

    color_buttons = {}

    def select_color_mode(c_id):
        global COLOR_MODE
        COLOR_MODE = c_id
        refresh_button_states()

    for c_id, c_label, c_hex in COLOR_UI_LIST:
        row_btn = tk.Frame(right_card, bg=BG_BTN)
        row_btn.pack(fill="x", pady=2)
        dot = tk.Frame(row_btn, bg=c_hex, width=10, height=10)
        dot.pack(side="left", padx=(8, 6))
        btn = tk.Button(
            row_btn,
            text=c_label,
            command=lambda c=c_id: select_color_mode(c),
            bg=BG_BTN,
            fg=TEXT_PRI,
            activebackground="#232834",
            activeforeground=TEXT_PRI,
            relief="flat",
            bd=0,
            font=("Segoe UI", 9, "bold"),
            anchor="w",
            pady=3,
            cursor="hand2",
        )
        btn.pack(side="left", fill="x", expand=True)
        color_buttons[c_id] = (row_btn, btn, dot)

    def refresh_button_states():
        for m_id, (card, t_lbl, d_lbl) in mode_buttons.items():
            active = (m_id == VIS_MODE)
            bg = BG_ACTIVE if active else BG_BTN
            t_fg = "#08090C" if active else TEXT_PRI
            d_fg = "#16202A" if active else TEXT_SEC
            card.configure(bg=bg)
            t_lbl.configure(bg=bg, fg=t_fg)
            d_lbl.configure(bg=bg, fg=d_fg)
        for c_id, (wrap, btn, _) in color_buttons.items():
            active = (c_id == COLOR_MODE)
            bg = BG_ACTIVE if active else BG_BTN
            fg = "#08090C" if active else TEXT_PRI
            wrap.configure(bg=bg)
            btn.configure(bg=bg, fg=fg)
        lbl_active_mode.configure(text=f"Mod: {VIS_MODE}")
        lbl_active_color.configure(text=f"Palet: {COLOR_MODE}")

    def update_gui():
        if stop_event.is_set():
            return

        lbl_conn.configure(text=f"ESP32: {ESP32_IP}:{PORT}  |  {NUM_LEDS} LED  |  FPS: {ui_state['fps']:.0f}")
        lbl_song.configure(text=f"🎵 {ui_state['song_title']}")
        if "album" in color_buttons:
            color_buttons["album"][2].configure(bg=ui_state["album_dot"])

        # Frekans çubukları
        for key in ("bass", "mid", "treble", "rms"):
            val = max(0.0, min(1.0, float(ui_state[key])))
            c, fill_id, pct_lbl = bar_widgets[key]
            w = c.winfo_width()
            if w > 1:
                c.coords(fill_id, 0, 0, int(w * val), 8)
            pct_lbl.configure(text=f"%{int(val * 100)}")

        # Canlı 58-LED Önizleme
        cw = led_canvas.winfo_width()
        ch = led_canvas.winfo_height()
        raw = ui_state["led_bytes"]
        if cw > 10 and len(raw) >= NUM_LEDS * 3:
            step = cw / NUM_LEDS
            for i in range(NUM_LEDS):
                r = raw[i * 3]
                g = raw[i * 3 + 1]
                b = raw[i * 3 + 2]
                x0 = int(i * step) + 1
                x1 = max(x0 + 2, int((i + 1) * step) - 1)
                led_canvas.coords(led_rects[i], x0, 6, x1, ch - 6)
                led_canvas.itemconfig(led_rects[i], fill=f"#{r:02x}{g:02x}{b:02x}")

        # GÜM! Durumu
        hit_age = time.time() - ui_state["last_hit_time"]
        if hit_age < 0.25:
            gum_card.configure(bg="#2A111A")
            lbl_gum_status.configure(text=f"💥 GÜM!  {ui_state['last_hit_power']:,.0f}", bg="#2A111A", fg=ACCENT_GUM)
            lbl_gum_detail.configure(bg="#2A111A")
        else:
            gum_card.configure(bg=BG_CARD)
            lbl_gum_status.configure(text="Hazır / Dinleniyor", bg=BG_CARD, fg=TEXT_PRI)
            lbl_gum_detail.configure(bg=BG_CARD)

        lbl_gum_detail.configure(text=f"Son Bas Gücü: {ui_state['last_hit_power']:,.0f}  |  Toplam Vuruş: {ui_state['hit_count']}")
        root.after(33, update_gui)

    def on_close():
        stop_event.set()
        worker.join(timeout=1.0)
        root.destroy()
        print("\n✅ Kapatıldı!")

    refresh_button_states()
    root.protocol("WM_DELETE_WINDOW", on_close)
    root.after(50, update_gui)
    root.mainloop()

if __name__ == "__main__":
    main()