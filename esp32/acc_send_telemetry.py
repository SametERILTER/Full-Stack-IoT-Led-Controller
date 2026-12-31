import ctypes
import mmap
import socket
import time
from ctypes import c_float, c_int32, c_wchar

# AYARLAR
ESP32_IP = "192.168.1.32"
ESP32_PORT = 4210
NUM_LEDS = 58
UPDATE_HZ = 60
MIN_RPM_RATIO = 0.84    # Vites yükseltince (~7600 RPM) direksiyon gibi tamamen sönük kalır
SHIFT_RPM_RATIO = 0.96  # ~8900+ RPM civarında vites atma flaşı

EDGE_LEDS = 10                                # Sol 10 LED: Fren/ABS, Sağ 10 LED: Gaz/TC
RPM_HALF = (NUM_LEDS - EDGE_LEDS * 2) // 2    # Ortada 38 LED -> 19 sağ + 19 sol


class SPageFilePhysics(ctypes.Structure):
    _pack_ = 4
    _fields_ = [
        ("packetId", c_int32),
        ("gas", c_float),
        ("brake", c_float),
        ("fuel", c_float),
        ("gear", c_int32),
        ("rpm", c_int32),
        ("steerAngle", c_float),
        ("speedKmh", c_float),
        ("velocity", c_float * 3),
        ("accG", c_float * 3),
        ("wheelSlip", c_float * 4),
        ("wheelLoad", c_float * 4),
        ("wheelsPressure", c_float * 4),
        ("wheelAngularSpeed", c_float * 4),
        ("tyreWear", c_float * 4),
        ("tyreDirtyLevel", c_float * 4),
        ("tyreCoreTemperature", c_float * 4),
        ("camberRAD", c_float * 4),
        ("suspensionTravel", c_float * 4),
        ("drs", c_float),
        ("tc", c_float),
        ("heading", c_float),
        ("pitch", c_float),
        ("roll", c_float),
        ("cgHeight", c_float),
        ("carDamage", c_float * 5),
        ("numberOfTyresOut", c_int32),
        ("pitLimiterOn", c_int32),
        ("abs", c_float),
    ]


class SPageFileGraphics(ctypes.Structure):
    _pack_ = 4
    _fields_ = [
        ("packetId", c_int32),
        ("status", c_int32),
        ("session", c_int32),
        ("currentTime", c_wchar * 15),
        ("lastTime", c_wchar * 15),
        ("bestTime", c_wchar * 15),
        ("split", c_wchar * 15),
        ("completedLaps", c_int32),
        ("position", c_int32),
        ("iCurrentTime", c_int32),
        ("iLastTime", c_int32),
        ("iBestTime", c_int32),
        ("sessionTimeLeft", c_float),
        ("distanceTraveled", c_float),
        ("isInPit", c_int32),
        ("currentSectorIndex", c_int32),
        ("lastSectorTime", c_int32),
        ("numberOfLaps", c_int32),
        ("tyreCompound", c_wchar * 33),
        ("replayTimeMultiplier", c_float),
        ("normalizedCarPosition", c_float),
        ("carCoordinates", c_float * 3),
        ("penaltyTime", c_float),
        ("flag", c_int32),
        ("idealLineOn", c_int32),
        ("isInPitLane", c_int32),
    ]


class SPageFileStatic(ctypes.Structure):
    _pack_ = 4
    _fields_ = [
        ("smVersion", c_wchar * 15),
        ("acVersion", c_wchar * 15),
        ("numberOfSessions", c_int32),
        ("numCars", c_int32),
        ("carModel", c_wchar * 33),
        ("track", c_wchar * 33),
        ("playerName", c_wchar * 33),
        ("playerSurname", c_wchar * 33),
        ("playerNick", c_wchar * 33),
        ("sectorCount", c_int32),
        ("maxTorque", c_float),
        ("maxPower", c_float),
        ("maxRpm", c_int32),
    ]


def open_shared_memory():
    buf_physics = mmap.mmap(-1, ctypes.sizeof(SPageFilePhysics), tagname="acpmf_physics", access=mmap.ACCESS_READ)
    buf_graphics = mmap.mmap(-1, ctypes.sizeof(SPageFileGraphics), tagname="acpmf_graphics", access=mmap.ACCESS_READ)
    buf_static = mmap.mmap(-1, ctypes.sizeof(SPageFileStatic), tagname="acpmf_static", access=mmap.ACCESS_READ)
    return buf_physics, buf_graphics, buf_static


def format_gear(gear: int) -> str:
    if gear == 0:
        return "R"
    if gear == 1:
        return "N"
    return str(gear - 1)


def set_led(buf: bytearray, idx: int, r: int, g: int, b: int):
    if 0 <= idx < NUM_LEDS:
        base = idx * 3
        buf[base] = r
        buf[base + 1] = g
        buf[base + 2] = b


def rpm_color(ratio: float):
    if ratio < 0.40:
        return (0, 255, 40)      # Yeşil (Dış)
    if ratio < 0.75:
        return (255, 200, 0)     # Sarı (Orta)
    return (255, 15, 0)          # Kırmızı (İç)


def build_acc_frame(
    rpm: int,
    max_rpm: int,
    gas: float,
    brake: float,
    tc: float,
    abs_val: float,
    in_pit: bool,
) -> bytearray:
    buf = bytearray(NUM_LEDS * 3)
    now_ms = int(time.monotonic() * 1000)

    # 1. Pit'e Girince: Tüm LED'lerde Beyaz Yanıp Sönme
    if in_pit:
        if (now_ms % 360) < 180:
            for i in range(NUM_LEDS):
                set_led(buf, i, 255, 255, 255)
        return buf

    # 2. Vites Atma Flaşı (%96+)
    rpm_ratio = (rpm / float(max_rpm)) if (max_rpm > 0 and rpm > 0) else 0.0
    if rpm_ratio >= SHIFT_RPM_RATIO:
        if (now_ms % 100) < 50:
            for i in range(NUM_LEDS):
                set_led(buf, i, 255, 255, 255)
        return buf

    # 3. Ortadaki 38 LED: Dışarıdan İçeri Doğru Simetrik RPM Barı (Yeşil -> Sarı -> Kırmızı)
    outer_left = EDGE_LEDS                      # 10
    outer_right = NUM_LEDS - 1 - EDGE_LEDS      # 47
    if rpm_ratio <= MIN_RPM_RATIO:
        fill = 0.0
    else:
        fill = min(1.0, (rpm_ratio - MIN_RPM_RATIO) / (SHIFT_RPM_RATIO - MIN_RPM_RATIO)) * RPM_HALF

    for step in range(RPM_HALF):
        diff = fill - step
        if diff <= 0.0:
            continue
        brightness = 1.0 if diff >= 1.0 else diff
        r, g, b = rpm_color(step / float(RPM_HALF))
        cr = int(r * brightness)
        cg = int(g * brightness)
        cb = int(b * brightness)
        set_led(buf, outer_left + step, cr, cg, cb)
        set_led(buf, outer_right - step, cr, cg, cb)

    # 4. Sol 10 LED: ABS Devreye Girince Kırmızı Yanıp Sönsün (yoksa fren barı)
    if abs_val > 0.0:
        if (now_ms % 140) < 70:
            for i in range(EDGE_LEDS):
                set_led(buf, i, 255, 0, 0)
    elif brake > 0.02:
        brake_fill = min(1.0, brake) * EDGE_LEDS
        for i in range(EDGE_LEDS):
            diff = brake_fill - i
            if diff > 0.0:
                b_scale = 1.0 if diff >= 1.0 else diff
                set_led(buf, i, int(255 * b_scale), 0, 0)

    # 5. Sağ 10 LED: TCS Devreye Girince Sarı Yanıp Sönsün (yoksa gaz barı)
    if tc > 0.0:
        if (now_ms % 140) < 70:
            for i in range(EDGE_LEDS):
                set_led(buf, NUM_LEDS - 1 - i, 255, 200, 0)
    elif gas > 0.02:
        gas_fill = min(1.0, gas) * EDGE_LEDS
        for i in range(EDGE_LEDS):
            diff = gas_fill - i
            if diff > 0.0:
                g_scale = 1.0 if diff >= 1.0 else diff
                set_led(buf, NUM_LEDS - 1 - i, 0, int(255 * g_scale), int(40 * g_scale))

    return buf


def main():
    print("🏁 ACC Gelişmiş RGB Telemetri İzleyici Başlatıldı...")
    udp_socket_esp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    buf_physics = None
    buf_graphics = None
    buf_static = None
    interval = 1.0 / UPDATE_HZ

    try:
        while True:
            try:
                if buf_physics is None or buf_graphics is None or buf_static is None:
                    buf_physics, buf_graphics, buf_static = open_shared_memory()
                    print("✅ ACC Shared Memory bağlantısı kuruldu! Piste çıkabilirsiniz.")

                physics = SPageFilePhysics.from_buffer_copy(buf_physics)
                graphics = SPageFileGraphics.from_buffer_copy(buf_graphics)
                static = SPageFileStatic.from_buffer_copy(buf_static)

                rpm = physics.rpm
                max_rpm = static.maxRpm
                speed = physics.speedKmh
                gear_str = format_gear(physics.gear)
                in_pit = (graphics.isInPitLane == 1 or graphics.isInPit == 1 or physics.pitLimiterOn == 1)

                frame = build_acc_frame(
                    rpm=rpm,
                    max_rpm=max_rpm,
                    gas=physics.gas,
                    brake=physics.brake,
                    tc=physics.tc,
                    abs_val=physics.abs,
                    in_pit=in_pit,
                )
                udp_socket_esp.sendto(frame, (ESP32_IP, ESP32_PORT))

                flags = []
                if in_pit:
                    flags.append("PIT")
                if physics.tc > 0.0:
                    flags.append("TCS")
                if physics.abs > 0.0:
                    flags.append("ABS")
                flag_str = "/".join(flags) if flags else "OK"

                print(
                    f"Vites: {gear_str} | Hız: {speed:5.1f} km/h | RPM: {rpm:5d}/{max_rpm:5d} | {flag_str:11s}   ",
                    end="\r",
                )
                time.sleep(interval)

            except FileNotFoundError:
                print("⏳ ACC çalışmıyor. Oyun bekleniyor (2 sn)...                          ", end="\r")
                time.sleep(2)
            except OSError as e:
                print(f"\n⚠️ Bellek okuma hatası, yeniden bağlanılıyor: {e}")
                for b in (buf_physics, buf_graphics, buf_static):
                    if b:
                        b.close()
                buf_physics = None
                buf_graphics = None
                buf_static = None
                time.sleep(2)

    except KeyboardInterrupt:
        print("\n🛑 Durduruldu.")
    finally:
        udp_socket_esp.sendto(bytearray(NUM_LEDS * 3), (ESP32_IP, ESP32_PORT))
        for b in (buf_physics, buf_graphics, buf_static):
            if b:
                b.close()
        udp_socket_esp.close()


if __name__ == "__main__":
    main()
