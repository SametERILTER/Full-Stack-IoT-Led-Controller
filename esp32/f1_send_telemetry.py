import math
import socket
import struct
import time

# AYARLAR
ESP32_IP = "192.168.1.32"
ESP32_PORT = 4210
GAME_PORT = 20777
NUM_LEDS = 58
HALF_LEDS = NUM_LEDS // 2
PEDAL_LEDS = 12    # Sol: 0..11 Fren (Kırmızı), Sağ: 46..57 Gaz (Yeşil)
RPM_START = 13     # Orta RPM başlangıcı (12 ve 45 ayırıcı boşluk)
RPM_END = 45       # Orta RPM bitişi (exclusive -> 13..44 = 32 LED, 16 simetrik adım)
RPM_HALF = (RPM_END - RPM_START) // 2
START_LIGHT_PODS = [
    (0, 10),   # 1. Kırmızı Işık
    (12, 22),  # 2. Kırmızı Işık
    (24, 34),  # 3. Kırmızı Işık
    (36, 46),  # 4. Kırmızı Işık
    (48, 58),  # 5. Kırmızı Işık
]

HEADER_FORMAT = "<HBBBBQfIBB"
HEADER_SIZE = struct.calcsize(HEADER_FORMAT)       # 24 byte
CAR_TELEMETRY_HEAD_FORMAT = "<HfffBbHBB"           # Packet ID 6: speed, throttle, steer, brake, clutch, gear, rpm, drs, rev_percent
ERS_TAIL_OFFSET = 13                               # CarStatusData sonundaki 13 byte: m_ersDeployMode(1) + 3*float(12)

CAR_SIZE_BY_FORMAT = {
    2020: 58,
    2021: 60,
    2022: 60,
}


def set_led(buf: bytearray, idx: int, r: int, g: int, b: int):
    if 0 <= idx < NUM_LEDS:
        base = idx * 3
        buf[base] = max(0, min(255, r))
        buf[base + 1] = max(0, min(255, g))
        buf[base + 2] = max(0, min(255, b))


def rpm_color(ratio: float):
    if ratio < 0.45:
        return (0, 255, 50)      # Neon Yeşil
    if ratio < 0.80:
        return (255, 15, 0)      # Parlak Kırmızı
    return (170, 0, 255)         # F1 Moru


def build_start_lights_frame(start_lights: int) -> bytearray:
    buf = bytearray(NUM_LEDS * 3)
    lit = max(0, min(5, start_lights))
    for pod_idx in range(lit):
        start_i, end_i = START_LIGHT_PODS[pod_idx]
        for i in range(start_i, end_i):
            set_led(buf, i, 255, 0, 0)
    return buf


def build_f1_frame(
    rev_percent: int,
    drs: int,
    throttle: float,
    brake: float,
    ers_active: bool,
    yellow_flag: bool = False,
    in_pit: bool = False,
    start_lights: int = 0,
    lockup: bool = False,
) -> bytearray:
    if start_lights > 0:
        return build_start_lights_frame(start_lights)

    buf = bytearray(NUM_LEDS * 3)
    t = time.monotonic()
    now_ms = int(t * 1000)

    # 0a. Pit Alanı / Pit Limiter: Tüm LED'ler Buz Mavisi (Cyan) Sinüs Dalgası
    if in_pit:
        for i in range(NUM_LEDS):
            wave = 0.14 + 0.86 * (0.5 + 0.5 * math.sin(i * 0.36 - t * 8.0))
            set_led(buf, i, 0, int(205 * wave), int(255 * wave))
        return buf

    # 0b. Sarı Bayrak / SC / VSC: Tüm LED'ler Sarı Sinüs Dalgası
    if yellow_flag:
        for i in range(NUM_LEDS):
            wave = 0.14 + 0.86 * (0.5 + 0.5 * math.sin(i * 0.38 - t * 9.0))
            set_led(buf, i, int(255 * wave), int(195 * wave), 0)
        return buf

    # 1. Vites Atma Flaşı (%98+)
    if rev_percent >= 98:
        if (now_ms % 100) < 50:
            for i in range(NUM_LEDS):
                set_led(buf, i, 255, 255, 255)
        return buf

    # 2. DRS + Batarya (Overtake) Birlikte Açık: Tüm LED'ler Yeşil-Sarı Karışık Sinüs Dalgası
    if drs == 1 and ers_active:
        for i in range(NUM_LEDS):
            w_green = 0.5 + 0.5 * math.sin(i * 0.35 - t * 9.5)
            w_yellow = 0.5 + 0.5 * math.sin(i * 0.35 + t * 7.5 + 1.6)
            r = int(255 * w_yellow)
            g = int(255 * max(w_green, w_yellow * 0.85))
            b = int(50 * w_green)
            set_led(buf, i, r, g, b)
        return buf

    # 3. Sadece DRS Açık: Tüm LED'ler Yeşil Sinüs Dalgası
    if drs == 1:
        for i in range(NUM_LEDS):
            wave = 0.12 + 0.88 * (0.5 + 0.5 * math.sin(i * 0.38 - t * 10.0))
            set_led(buf, i, 0, int(255 * wave), int(55 * wave))
        return buf

    # 4. Ortadaki RPM Barı (13..44, İki Uçtan Merkeze Simetrik)
    fill_rpm = (rev_percent / 100.0) * RPM_HALF
    for step in range(RPM_HALF):
        diff = fill_rpm - step
        if diff <= 0.0:
            continue
        brightness = 1.0 if diff >= 1.0 else diff
        r, g, b = rpm_color(step / float(RPM_HALF))
        cr = int(r * brightness)
        cg = int(g * brightness)
        cb = int(b * brightness)
        set_led(buf, RPM_START + step, cr, cg, cb)
        set_led(buf, RPM_END - 1 - step, cr, cg, cb)

    # 5. Fren Kilitlenmesi (Lockup) -> Sağ ve Sol Kırmızı Yanıp Söner
    if lockup:
        if (now_ms % 140) < 70:
            for i in range(PEDAL_LEDS):
                set_led(buf, i, 255, 0, 0)
                set_led(buf, NUM_LEDS - 1 - i, 255, 0, 0)
    # 6. Batarya (ERS) Açık: Gaz ve Fren Işıklarını Ezip Sağ/Solda Sarı Sinüs Dalgası
    elif ers_active:
        for i in range(PEDAL_LEDS):
            wave = 0.15 + 0.85 * (0.5 + 0.5 * math.sin(i * 0.55 - t * 10.5))
            set_led(buf, i, int(255 * wave), int(200 * wave), 0)
            set_led(buf, NUM_LEDS - 1 - i, int(255 * wave), int(200 * wave), 0)
    else:
        # Sol Taraf (0..11): Fren Miktarı (Kırmızı)
        fill_brake = max(0.0, min(1.0, brake)) * PEDAL_LEDS
        for i in range(PEDAL_LEDS):
            diff = fill_brake - i
            if diff <= 0.0:
                continue
            br = 1.0 if diff >= 1.0 else diff
            set_led(buf, i, int(255 * br), 0, 0)

        # Sağ Taraf (46..57): Gaz Miktarı (Yeşil)
        fill_throttle = max(0.0, min(1.0, throttle)) * PEDAL_LEDS
        for i in range(PEDAL_LEDS):
            diff = fill_throttle - i
            if diff <= 0.0:
                continue
            br = 1.0 if diff >= 1.0 else diff
            set_led(buf, NUM_LEDS - 1 - i, 0, int(255 * br), int(35 * br))

    return buf


def main():
    print("🏎️ F1 2020 Gelişmiş RGB Telemetri Başladı (DRS + Batarya Sinüs Dalgalı)...")
    udp_socket_game = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    udp_socket_game.bind(("0.0.0.0", GAME_PORT))
    udp_socket_esp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)

    ers_deploy_mode = 0
    fia_flag = 0
    session_yellow = False
    pit_limiter = 0
    pit_status = 0
    start_lights = 0
    wheel_speeds = (0.0, 0.0, 0.0, 0.0)

    try:
        print("✅ Bağlantı aktif. Lütfen piste çıkıp gaza bas.")
        while True:
            data, _ = udp_socket_game.recvfrom(2048)
            if len(data) < HEADER_SIZE:
                continue

            packet_format, _, _, _, packet_id, _, _, _, p_idx, _ = struct.unpack_from(HEADER_FORMAT, data, 0)

            # Packet ID 0 = Motion Data (Tekerlek Hızları -> Fren Kilitlenme Algılama)
            if packet_id == 0 and len(data) >= 1408:
                wheel_speeds = struct.unpack_from("<4f", data, 1392)
                continue

            # Packet ID 1 = Session Data (Pistteki Herhangi Bir Sektörde Sarı Bayrak / SC / VSC)
            if packet_id == 1 and len(data) >= 149:
                num_zones = min(21, data[42])
                zone_yellow = False
                for z in range(num_zones):
                    flag_val = struct.unpack_from("<b", data, 43 + z * 5 + 4)[0]
                    if flag_val == 3:
                        zone_yellow = True
                        break
                safety_car = data[148]
                session_yellow = zone_yellow or (safety_car in (1, 2))
                continue

            # Packet ID 3 = Event (Yarış Başlangıç 5 Kırmızı Işık: STLG / LGOT)
            if packet_id == 3 and len(data) >= HEADER_SIZE + 4:
                event_code = data[HEADER_SIZE:HEADER_SIZE + 4]
                if event_code == b"STLG" and len(data) > HEADER_SIZE + 4:
                    start_lights = max(0, min(5, data[HEADER_SIZE + 4]))
                    udp_socket_esp.sendto(build_start_lights_frame(start_lights), (ESP32_IP, ESP32_PORT))
                    print(f"🔴 START IŞIKLARI: {start_lights}/5                                              ", end="\r")
                elif event_code in (b"LGOT", b"SSTA"):
                    start_lights = 0
                    udp_socket_esp.sendto(bytearray(NUM_LEDS * 3), (ESP32_IP, ESP32_PORT))
                    if event_code == b"LGOT":
                        print("🟢 LIGHTS OUT! YARIŞ BAŞLADI!                                         ", end="\r")
                continue

            # Packet ID 2 = Lap Data (Pit Durumu: 1 = Pitting, 2 = In Pit Area)
            if packet_id == 2 and packet_format == 2020:
                lap_size = (len(data) - HEADER_SIZE) // 22
                if lap_size > 30:
                    pit_offset = HEADER_SIZE + (p_idx * lap_size) + 30
                    if len(data) > pit_offset:
                        pit_status = data[pit_offset]
                continue

            # Packet ID 7 = Car Status (Pit Limiter, FIA Bayrak, Batarya / ERS Modu)
            if packet_id == 7:
                car_status_size = (len(data) - HEADER_SIZE) // 22
                if car_status_size >= ERS_TAIL_OFFSET:
                    offset = HEADER_SIZE + (p_idx * car_status_size)
                    if len(data) > offset + 28:
                        pit_limiter = data[offset + 4]
                        fia_flag = struct.unpack_from("<b", data, offset + 28)[0]
                    ers_offset = offset + car_status_size - ERS_TAIL_OFFSET
                    if len(data) > ers_offset:
                        ers_deploy_mode = data[ers_offset]
                continue

            # Packet ID 6 = Car Telemetry
            if packet_id == 6:
                car_size = CAR_SIZE_BY_FORMAT.get(packet_format, 58)
                offset = HEADER_SIZE + (p_idx * car_size)
                if len(data) < offset + 20:
                    continue

                speed, throttle, _, brake, _, gear, rpm, drs, rev_percent = struct.unpack_from(
                    CAR_TELEMETRY_HEAD_FORMAT, data, offset
                )
                if start_lights > 0 and speed > 15:
                    start_lights = 0

                rev_percent = max(0, min(100, rev_percent))
                ers_active = (ers_deploy_mode in (2, 3))  # 2 = Hotlap, 3 = Overtake (Batarya Açık)
                yellow_flag = (fia_flag == 3) or session_yellow
                in_pit = (pit_limiter == 1 or pit_status in (1, 2))

                car_speed_ms = speed / 3.6
                lockup = False
                if brake >= 0.35 and speed >= 30 and max(wheel_speeds) > 1.0:
                    if min(wheel_speeds) < car_speed_ms * 0.65:
                        lockup = True

                frame = build_f1_frame(
                    rev_percent,
                    drs,
                    throttle,
                    brake,
                    ers_active,
                    yellow_flag=yellow_flag,
                    in_pit=in_pit,
                    start_lights=start_lights,
                    lockup=lockup,
                )
                udp_socket_esp.sendto(frame, (ESP32_IP, ESP32_PORT))

                gear_str = "R" if gear == -1 else ("N" if gear == 0 else str(gear))
                drs_str = "DRS" if drs == 1 else "---"
                ers_str = f"ERS:{ers_deploy_mode}" if ers_active else f"ers:{ers_deploy_mode}"
                flag_str = "LOCK" if lockup else ("PIT" if in_pit else ("YEL" if yellow_flag else "---"))
                print(
                    f"Vites: {gear_str} | Hız: {speed:3d} km/h | RPM: {rpm:5d} | Işık: %{rev_percent:3d} | {drs_str} | {ers_str} | {flag_str}   ",
                    end="\r",
                )

    except KeyboardInterrupt:
        print("\n🛑 Durduruldu.")
    except Exception as e:
        print(f"\nHata: {e}")
    finally:
        udp_socket_esp.sendto(bytearray(NUM_LEDS * 3), (ESP32_IP, ESP32_PORT))
        udp_socket_game.close()
        udp_socket_esp.close()


if __name__ == "__main__":
    main()
