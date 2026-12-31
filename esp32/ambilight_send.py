import mss
import numpy as np
import socket
import cv2
import time

# --- AYARLAR ---
ESP32_IP = "192.168.1.32"  # Senin ESP32 IP adresin
PORT = 4210                # ESP32'deki UDP portu
LED_COUNT = 58             # Şeritteki LED sayısı

# Ekran Çözünürlüğü (Tüm ekranı tarar)
SCAN_REGION = {"top": 0, "left": 0, "width": 1920, "height": 1080}

# UDP Soketini Hazırla
sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)

# Ekran Yakalayıcıyı Başlat
sct = mss.mss()

print(f"🚀 Ambilight Başlatıldı!")
print(f"📡 Hedef: {ESP32_IP}:{PORT}")
print("Çıkış için Ctrl+C yapabilirsin.")

try:
    while True:
        # 1. Ekranın tamamını yakala
        sct_img = sct.grab(SCAN_REGION)
        
        # 2. Görüntüyü işle (Diziye çevir)
        img = np.array(sct_img)

        # 3. Sütun Bazlı Ortalama (Resmi 58x1 piksele küçült)
        # Bu işlem, ekranın altındaki renklerin de LED'lere yansımasını sağlar
        resized_img = cv2.resize(img, (LED_COUNT, 1), interpolation=cv2.INTER_AREA)

        # 4. Renk Formatını Ayarla (BGRA -> RGB)
        # FastLED GRB veya RGB bekler, OpenCV ise BGR üretir.
        # Eğer renkler ters gelirse burayı cv2.COLOR_BGRA2BGR yap.
        rgb_data = cv2.cvtColor(resized_img, cv2.COLOR_BGRA2RGB)
        
        # 5. Veriyi Ham Byte olarak gönder (58 LED * 3 renk = 174 byte)
        packet = rgb_data.tobytes()
        if len(packet) > 0:
            sock.sendto(packet, (ESP32_IP, PORT))
            print(f"Veri gönderiliyor... Paket boyutu: {len(packet)}")
        sock.sendto(packet, (ESP32_IP, PORT))

        
        
        # 60 FPS civarında stabil kalması için çok minik bir bekleme
        time.sleep(0.016)

except KeyboardInterrupt:
    print("\n🛑 Ambilight durduruldu.")
except Exception as e:
    print(f"\n❌ Bir hata oluştu: {e}")