// ESP32 İLE ADRESLENEBİLİR RGB LED KONTROLÜ
// LED BİLGİLERİ FİREBASE'DEN ALINACAK
// F1 TELEMETRİ VERİLERİ PYTHON'DAN ALINACAK
// SINRIC PRO İLE GEMINI ÜZERİNDEN YAPAY ZEKA SESLİ KONTROL
//



/************* FASTLED RMT *************/
#define FASTLED_ESP32_RMT
#include <FastLED.h>
#include "config.h"

#include <WiFi.h>
#include <Firebase_ESP_Client.h>
#include <WiFiUdp.h>

/************* SINRIC PRO  *************/
#include <SinricPro.h>
#include <SinricProLight.h>

/************* LED AYARLARI *************/
#define LED_PIN 26        // ESP32 GPIO 26
#define NUM_LEDS 58       // LED sayısı
#define LED_TYPE WS2812B  // LED tipi
#define COLOR_ORDER GRB   // LED renk sırası

/************* F1 TELEMETRI  *************/

volatile int f1_led_sayisi = 0;  // Python'dan gelen vites ışığı miktarı
volatile bool f1RgbMode = false;  // true: 174 byte RGB, false: 1 byte LED sayısı
WiFiUDP udp;
unsigned int localUdpPort = 4210;  // Python'un veri göndereceği port

/************* MÜZİK REAKTİF LED İÇİN BUFFER *************/
#define UDP_BUFFER_SIZE (NUM_LEDS * 3 + 100)
uint8_t udpBuffer[UDP_BUFFER_SIZE];

/************* WIFI & FIREBASE *************/
// Kimlik bilgileri config.h dosyasından okunur (GitHub için config.example.h şablonuna bakın)
#define API_KEY FIREBASE_API_KEY
#define DATABASE_URL FIREBASE_DATABASE_URL

/************* SINRIC PRO AYARLARI *************/
#define APP_KEY SINRIC_APP_KEY
#define APP_SECRET SINRIC_APP_SECRET
#define LIGHT_ID SINRIC_LIGHT_ID




/************* ENUM (STRING'TEN DAHA PERFORMANSLI) *************/
enum LedMode { MODE_SOLID,
               MODE_ANIMATION,
               MODE_GYRO,
               MODE_DJ,
               MODE_GRADIENT,
               MODE_F1,
               MODE_AMBILIGHT,
               MODE_MUSIC,
               MODE_PING_PONG,
               MODE_CUSTOM_GRADIENT,
               MODE_POMODORO };
enum Animation {
  ANIM_RAINBOW,
  ANIM_BREATHING,
  ANIM_METEOR,
  ANIM_FIRE,
  ANIM_COMET,
  ANIM_WAVE,
  ANIM_THEATER,
  ANIM_LARSON,
  ANIM_FIREWORKS,
  ANIM_DUEL,
  ANIM_AURORA,
  ANIM_PLASMA,
  ANIM_CONVERGE,
  ANIM_TETRIS,
  ANIM_LIGHTSPEED,
  ANIM_PARTY,
  ANIM_DUALSCAN,
  ANIM_PALETTE,
  ANIM_COLOR_WAVES,
  ANIM_HORIZON,
  ANIM_BREATHING_SPECTRUM
};




/************* PAYLAŞILAN DURUMLAR *************/
volatile bool ledPower = false;
volatile bool wifiConnectedFlag = false;
volatile uint8_t ledBrightness = 25;
volatile uint8_t r = 255, g = 255, b = 255;
volatile uint8_t ledSpeed = 128;
volatile float tilt_x = 0.0;
volatile float tilt_y = 0.0;
volatile uint64_t djTimestamp = 0;
volatile uint64_t lastProcessedTimestamp = 0;
volatile uint64_t pongActionTimestamp = 0;
volatile uint64_t lastProcessedPongAction = 0;
volatile uint64_t powerupTimestamp = 0;
volatile uint64_t lastProcessedPowerup = 0;
volatile unsigned long sonSinricZamani = 0;
String djTrigger = "";
String pongColorMode = "dynamic";
String activePowerup = "";
volatile bool scoreChanged = false;
volatile int currentHitCount = 0;

volatile LedMode ledMode = MODE_SOLID;
volatile Animation activeAnimation = ANIM_RAINBOW;
volatile bool gradientAnimation = false;
CRGB customColors[3] = { CRGB::Red, CRGB::Green, CRGB::Blue };
String pingPongMode = "single";
String multiStatus = "waiting";
volatile uint64_t p1ActionTimestamp = 0;
volatile uint64_t p2ActionTimestamp = 0;
volatile uint64_t lastProcessedP1Action = 0;
volatile uint64_t lastProcessedP2Action = 0;
volatile uint64_t startTriggerTimestamp = 0;
volatile uint64_t lastProcessedStartTrigger = 0;
volatile int p1Score = 0;
volatile int p2Score = 0;
volatile bool multiScoreChanged = false;

volatile int pomoWorkMin = 25;
volatile int pomoBreakMin = 5;
volatile int pomoRounds = 4;
volatile uint8_t pomoWorkR = 0;
volatile uint8_t pomoWorkG = 230;
volatile uint8_t pomoWorkB = 118;
volatile uint64_t pomoTrigger = 0;
volatile uint64_t lastProcessedPomoTrigger = 0;

CRGBPalette16 currentPalette = PartyColors_p;
CRGBPalette16 targetPalette = OceanColors_p;



/************* FIREBASE *************/
FirebaseData fbdoStream;
FirebaseData fbdoUpdate;  // Sadece yazma/güncelleme işlemleri için yeni nesne
FirebaseAuth auth;
FirebaseConfig config;

/************* LED TASK *************/
TaskHandle_t LEDTask;
uint8_t gHue = 0;


/************* SINRIC CALLBACK FONKSİYONLARI *************/

// 1. AÇMA / KAPATMA (Google: "Işıkları aç/kapat")
bool onPowerState(const String &deviceId, bool &state) {
  ledPower = state;
  // Firebase'i de güncelle
  Firebase.RTDB.setBool(&fbdoUpdate, "/led_status/power", state);
  return true;
}

// 2. PARLAKLIK (Google: "Işıkları %50 yap")
bool onBrightness(const String &deviceId, int &brightness) {
  ledBrightness = map(brightness, 0, 100, 0, 255);
  Firebase.RTDB.setInt(&fbdoUpdate, "/led_status/brightness", ledBrightness);
  return true;
}

// 3. RENK (Google: "Işıkları Mavi yap")
bool onColor(const String &deviceId, byte &red, byte &green, byte &blue) {
  sonSinricZamani = millis();  // Komutun geldiği anı kaydet
  r = red;
  g = green;
  b = blue;
  ledMode = MODE_SOLID;  // Sesle renk gelince sabit moda geçsin

  // Firebase'i güncelle
  FirebaseJson json;
  json.set("r", r);
  json.set("g", g);
  json.set("b", b);
  Firebase.RTDB.setJSON(&fbdoUpdate, "/led_status/color", &json);
  Firebase.RTDB.setString(&fbdoUpdate, "/led_status/mode", "solid");
  return true;
}











CRGB leds[NUM_LEDS];
CRGB leds_secondary[NUM_LEDS]; // Cross-fade için ikinci buffer
CRGB targetLeds[NUM_LEDS];



// Sabit Gradient Temaları
struct GradientTheme {
  CRGB color1;
  CRGB color2;
  CRGB color3;
};

// Aktif gradient renklerini tutan dizi
CRGB activeColors[3] = { CRGB::Black, CRGB::Black, CRGB::Black };

// KAYITLI GRADIENT RENKLER
void setGradientTheme(String themeId) {
  if (themeId == "gradient1") {  // Cyberpunk (Neon Pembe - Mor - Derin Mavi)
    activeColors[0] = 0xFF00FF;
    activeColors[1] = 0x7A00FF;
    activeColors[2] = 0x0000FF;
  } else if (themeId == "gradient2") {  // Miami Vice (Turkuaz - Parlak Pembe - Turuncu)
    activeColors[0] = 0x00FFF9;
    activeColors[1] = 0xFF00FF;
    activeColors[2] = 0xFF8000;
  } else if (themeId == "gradient3") {  // Toxic (Limon Yeşili - Sarı - Siyah/Koyu Yeşil)
    activeColors[0] = 0xADFF2F;
    activeColors[1] = 0xFFFF00;
    activeColors[2] = 0x006400;
  } else if (themeId == "gradient4") {  // Ice & Fire (Buz Mavisi - Beyaz - Kan Kırmızısı)
    activeColors[0] = 0x0000FF;
    activeColors[1] = 0xFFFFFF;
    activeColors[2] = 0xFF0000;
  } else if (themeId == "gradient5") {  // Deep Space (Koyu Lacivert - Mor - Magenta)
    activeColors[0] = 0x000080;
    activeColors[1] = 0x4B0082;
    activeColors[2] = 0xFF00FF;
  } else if (themeId == "gradient6") {  // Gold Rush (Altın Sarısı - Turuncu - Kahverengi)
    activeColors[0] = 0xFFD700;
    activeColors[1] = 0xFF8C00;
    activeColors[2] = 0x8B4513;
  }
}





/*************************************************
 * CORE 0 → SADECE LED (WiFi YOK)
 *************************************************/
void LEDEngine(void *pvParameters) {

  FastLED.addLeds<LED_TYPE, LED_PIN, COLOR_ORDER>(leds, NUM_LEDS);

  // --- GÜVENLİK SATIRI ---
  // 5V sistemde 600mA sınırı. Bu sınır arttırılabilir.
  FastLED.setMaxPowerInVoltsAndMilliamps(5, 600);

  FastLED.clear();
  FastLED.show();

  delay(500);

  // ==========================================================
  //  AÇILIŞ ANİMASYONU (3 Ortadaki LED: Kırmızı -> WiFi -> Yeşil -> Sönüş)
  // ==========================================================
  static bool isIntroPlayed = false;
  if (!isIntroPlayed) {
    FastLED.clear();
    int center = NUM_LEDS / 2;

    auto setCenter3 = [&](CRGB color) {
      leds[center] = color;
      if (center + 1 < NUM_LEDS) leds[center + 1] = color;
      if (center - 1 >= 0) leds[center - 1] = color;
      FastLED.show();
    };

    // 1. Ortadaki 3 LED kırmızı olarak yavaşça yanar
    for (int b = 0; b <= 200; b += 5) {
      setCenter3(CRGB(b, 0, 0));
      delay(12);
    }

    // 2. WiFi bağlantısını bekle (en fazla 10 saniye)
    unsigned long wifiWaitStart = millis();
    while (!wifiConnectedFlag && (millis() - wifiWaitStart < 10000)) {
      delay(20);
    }

    if (wifiConnectedFlag) {
      // WiFi bağlandı: kırmızıdan yeşile geç ve yavaşça sön
      for (int step = 0; step <= 200; step += 10) {
        setCenter3(CRGB(200 - step, step, 0));
        delay(12);
      }
      delay(200);
      for (int b = 200; b >= 0; b -= 5) {
        setCenter3(CRGB(0, b, 0));
        delay(12);
      }
    } else {
      // WiFi bağlanamadı: kırmızı yavaşça sönsün
      for (int b = 200; b >= 0; b -= 5) {
        setCenter3(CRGB(b, 0, 0));
        delay(12);
      }
    }

    FastLED.clear();
    FastLED.show();
    isIntroPlayed = true;
  }

  static int djStep = -1;
  static uint8_t slowCounter = 0;

  TickType_t lastWake = xTaskGetTickCount();
  static LedMode currentMode = ledMode;
  static Animation currentAnim = activeAnimation;
  static uint8_t currentR = r, currentG = g, currentB = b;
  static bool currentPower = ledPower;
  static bool currentGradAnim = gradientAnimation;
  static enum { T_NORMAL, T_FADEOUT } tState = T_NORMAL;

  for (;;) {
    FastLED.setBrightness(ledBrightness);

    // 1. Değişiklik Algılama
    bool changed = (ledMode != currentMode || activeAnimation != currentAnim || ledPower != currentPower || gradientAnimation != currentGradAnim);
    if (ledMode == MODE_SOLID && (r != currentR || g != currentG || b != currentB)) changed = true;

    static uint8_t blendAmount = 0; // 0-255

    if (changed && tState == T_NORMAL) {
        tState = T_FADEOUT;
        // Mevcut durumu secondary buffer'a kopyala ki geçiş pürüzsüz başlasın
        memcpy(leds_secondary, leds, NUM_LEDS * sizeof(CRGB));
        blendAmount = 0;
    }

    if (tState == T_FADEOUT) {
        if (blendAmount < 255) {
            blendAmount = qadd8(blendAmount, 10); 
        } else {
            currentMode = ledMode; currentAnim = activeAnimation;
            currentR = r; currentG = g; currentB = b;
            currentPower = ledPower; currentGradAnim = gradientAnimation;
            tState = T_NORMAL;
            blendAmount = 0;
        }
    }

    int passes = (tState == T_FADEOUT) ? 2 : 1;

    for (int pass = 0; pass < passes; pass++) {
      LedMode renderMode;
      Animation renderAnim;
      uint8_t renderR, renderG, renderB;
      bool renderPower, renderGradAnim;
      CRGB* renderBuffer;

      if (tState == T_FADEOUT && pass == 0) {
        // ESKİ DURUM RENDER (Secondary Buffer)
        renderBuffer = leds_secondary;
        renderMode = currentMode; renderAnim = currentAnim;
        renderR = currentR; renderG = currentG; renderB = currentB;
        renderPower = currentPower; renderGradAnim = currentGradAnim;
      } else {
        // YENİ/GÜNCEL DURUM RENDER (Primary Buffer)
        renderBuffer = leds;
        renderMode = ledMode; renderAnim = activeAnimation;
        renderR = r; renderG = g; renderB = b;
        renderPower = ledPower; renderGradAnim = gradientAnimation;
      }

      // Buffer temizliği artık her karede yapılmıyor (Trail efektleri için)
      // Sadece güç kapalıysa veya mod değişiminde özel durumlar için gerekebilir
      if (!renderPower) {
          fill_solid(renderBuffer, NUM_LEDS, CRGB::Black);
      }

      if (!renderPower) {
        // Kapalıyken bişey çizme
      } else {
      if (renderMode == MODE_SOLID) {
        fill_solid(renderBuffer, NUM_LEDS, CRGB(renderR, renderG, renderB));
      }

      else if (renderMode == MODE_GRADIENT) {
        if (!renderGradAnim) {
          fill_gradient_RGB(renderBuffer, 0, activeColors[0], 28, activeColors[1]);
          fill_gradient_RGB(renderBuffer, 28, activeColors[1], 57, activeColors[2]);
        } else {
          static uint16_t colorIndex = 0;
          colorIndex += map(ledSpeed, 0, 255, 128, 1024);
          CRGBPalette16 gradPalette = CRGBPalette16(activeColors[0], activeColors[1], activeColors[2], activeColors[0]);
          for (int i = 0; i < NUM_LEDS; i++) {
            uint8_t index = (colorIndex >> 8) + (i * 255 / NUM_LEDS);
            renderBuffer[i] = ColorFromPalette(gradPalette, index, 255, LINEARBLEND);
          }
        }
      }

      else if (renderMode == MODE_CUSTOM_GRADIENT) {
        if (!renderGradAnim) {
          fill_gradient_RGB(renderBuffer, 0, customColors[0], 28, customColors[1]);
          fill_gradient_RGB(renderBuffer, 28, customColors[1], 57, customColors[2]);
        } else {
          static uint16_t colorIndex = 0;
          colorIndex += map(ledSpeed, 0, 255, 128, 1024);
          CRGBPalette16 gradPalette = CRGBPalette16(customColors[0], customColors[1], customColors[2], customColors[0]);
          for (int i = 0; i < NUM_LEDS; i++) {
            uint8_t index = (colorIndex >> 8) + (i * 255 / NUM_LEDS);
            renderBuffer[i] = ColorFromPalette(gradPalette, index, 255, LINEARBLEND);
          }
        }
      }


      // Telefondan gelen ivmeölçer verileri ile ledleri kontrol etme
      else if (renderMode == MODE_GYRO) {
        fadeToBlackBy(renderBuffer, NUM_LEDS, 40);

        float targetPos = (tilt_x + 1.0) * (NUM_LEDS - 1) / 2.0;

        static float currentPos = NUM_LEDS / 2.0;
        currentPos += (targetPos - currentPos) * 0.1;

        for (int i = 0; i < NUM_LEDS; i++) {
          float dist = fabs(currentPos - i);
          if (dist < 1.5) {
            float intensity = 1.0 - (dist / 1.5);
            uint8_t bVal = ease8InOutQuad(intensity * 255);

            renderBuffer[i] |= CRGB(scale8(renderR, bVal), scale8(renderG, bVal), scale8(renderB, bVal));
          }
        }
      }

      // DJ Modu
      else if (renderMode == MODE_DJ) {
        static String activeTrigger = "";
        static int effectStep = -1;  // -1: Beklemede, 0: Oynatılıyor

        // YENİ TETİKLEME KONTROLÜ
        if (djTimestamp > lastProcessedTimestamp) {
          lastProcessedTimestamp = djTimestamp;
          activeTrigger = djTrigger;
          effectStep = 0;  // Animasyonu baştan başlat
          FastLED.clear();
        }

        if (effectStep >= 0) {
          // --- 1. EXPLOSION (Patlama) ---
          if (activeTrigger == "explosion") {
            fadeToBlackBy(renderBuffer, NUM_LEDS, 30);

            int mid = NUM_LEDS / 2;
            static uint8_t slowCounter = 0;

            if (mid + djStep < NUM_LEDS) renderBuffer[mid + djStep] = CRGB(renderR, renderG, renderB);
            if (mid - djStep >= 0) renderBuffer[mid - djStep] = CRGB(renderR, renderG, renderB);

            slowCounter++;
            if (slowCounter >= 4) {  // 4 karede 1 adım ilerle (Hızı buradan ayarla)
              djStep++;
              slowCounter = 0;
            }

            if (djStep > NUM_LEDS / 2 + 1) {
              djStep = -1;  // Animasyon bitti
              slowCounter = 0;
            }
          }

          // --- 2. STROBE (Flaş Patlaması) ---
          else if (activeTrigger == "strobe") {
            if (effectStep % 2 == 0) fill_solid(renderBuffer, NUM_LEDS, CRGB::White);
            else FastLED.clear();

            effectStep++;
            if (effectStep > 10) effectStep = -1;  // 5 kez çakar ve biter
          }

          // --- 3. WAVE_PUSH (Sağa İtme) ---
          else if (activeTrigger == "wave_push") {
            FastLED.clear();
            for (int i = 0; i < 4; i++) {  // 4 LED'lik bir blok kaysın
              if (effectStep - i >= 0 && effectStep - i < NUM_LEDS)
                renderBuffer[effectStep - i] = CRGB(renderR, renderG, renderB);
            }
            effectStep++;
            if (effectStep > NUM_LEDS + 4) effectStep = -1;
          }

          // --- 4. SPARKLE (Kıvılcım Yağmuru) ---
          else if (activeTrigger == "sparkle") {
            fadeToBlackBy(renderBuffer, NUM_LEDS, 20);
            for (int i = 0; i < 3; i++) {  // Her adımda 3 rastgele LED
              renderBuffer[random8(NUM_LEDS)] = CRGB::White;
            }
            effectStep++;
            if (effectStep > 20) effectStep = -1;
          }
        } else {
          // Animasyon bittiğinde veya tetikleme yokken sönük kal
          fadeToBlackBy(renderBuffer, NUM_LEDS, 50);
        }
      }

      // F1 Telemetri modu. Sadece F1 2020 oyununda test edilmiştir.
      // Oyundan telemetri verisi alabilmek için F1 2020 oyununun ayarlarından UDP telemetrisini açmanız ve IP adresini ESP32'nin IP adresi olarak değiştirmeniz gerekmektedir.
      // scripts klasörü içindeki f1_send_telemetry.py dosyasını çalıştırarak ESP32'ye telemetri verisi gönderebilirsiniz.
      else if (renderMode == MODE_F1) {
        if (f1RgbMode) {
          for (int i = 0; i < NUM_LEDS; i++) {
            renderBuffer[i] = blend(renderBuffer[i], targetLeds[i], 220);
          }
        } else {
          FastLED.clear();

          static float smoothPos = 0.0;
          float targetPos = (float)f1_led_sayisi;

          smoothPos += (targetPos - smoothPos) * 0.2;

          for (int i = 0; i < NUM_LEDS; i++) {
            if (i < (int)smoothPos + 1) {
              float dist = smoothPos - i;
              uint8_t brightness = 255;

              if (dist < 1.0 && dist > 0.0) {
                brightness = ease8InOutQuad(dist * 255);
              } else if (dist <= 0.0) {
                brightness = 0;
              }

              // Renk Bölgeleri (Yeşil -> Kırmızı -> Mavi)
              CRGB pixelColor;
              if (i < (NUM_LEDS * 0.4)) {
                pixelColor = CRGB::Green;
              } else if (i < (NUM_LEDS * 0.8)) {
                pixelColor = CRGB::Red;
              } else {
                pixelColor = CRGB::Blue;
              }
              renderBuffer[i] = pixelColor.nscale8(brightness);
            }
          }

          // Vites Atma Uyarısı
          // Eğer tüm LED'ler dolduysa Beyaz yanıp sönsün
          if (f1_led_sayisi >= NUM_LEDS) {
            if (millis() % 100 < 50) {
              fill_solid(renderBuffer, NUM_LEDS, CRGB::White);
            }
          }
        }
      }

      // Ambilight modu
      // scripts klasörü içindeki ambilight_send.py dosyasını çalıştırarak ESP32'ye ambilight verisi gönderebilirsiniz.
      else if (renderMode == MODE_AMBILIGHT) {
        for (int i = 0; i < NUM_LEDS; i++) {
          renderBuffer[i] = blend(renderBuffer[i], targetLeds[i], 64);
        }
      }

      else if (renderMode == MODE_MUSIC) {
        // Python'dan targetLeds dizisine gelen verileri pürüzsüzce ana diziye aktar
        for (int i = 0; i < NUM_LEDS; i++) {
          renderBuffer[i] = blend(renderBuffer[i], targetLeds[i], 200);  // 200 = Daha hızlı tepki
        }
      }

      else if (renderMode == MODE_PING_PONG) {
        static unsigned long hitEffectTime = 0;

        if (pingPongMode == "single") {
          static float ballPos = 0;
          static int direction = 1;  // 1: sona dogru, -1: basa dogru
          static bool gameOver = false;
          static unsigned long gameOverTime = 0;
          static int hitCount = 0;
          static int shieldHits = 0;
          static unsigned long slowMoEnd = 0;

          // Power-up tetikleme
          if (powerupTimestamp > lastProcessedPowerup) {
            lastProcessedPowerup = powerupTimestamp;
            if (activePowerup == "shield") {
              shieldHits = 2; // 2 vuruşluk kalkan
            } else if (activePowerup == "slow_mo") {
              slowMoEnd = millis() + 5000; // 5 saniye yavaşlatma
            }
          }

          if (gameOver) {
            if ((millis() / 200) % 2 == 0) fill_solid(renderBuffer, NUM_LEDS, CRGB::Red);
            else FastLED.clear();

            if (millis() - gameOverTime > 2000) {
              gameOver = false;
              ballPos = 0; direction = 1; hitCount = 0; currentHitCount = 0;
              scoreChanged = true; shieldHits = 0; slowMoEnd = 0;
              lastProcessedPongAction = pongActionTimestamp;
            }
          } else {
            FastLED.clear();

            // --- VURUŞ ALANINI BELİRT (Sol Taraf) ---
            for(int i=0; i<8; i++) renderBuffer[i] = CRGB(30, 10, 0); 
            if (direction == -1 && ballPos < 8.0) { for(int i=0; i<8; i++) renderBuffer[i] += CRGB(30, 30, 30); }

            float baseSpeed = 0.4;
            float speed = baseSpeed + (hitCount * 0.05); 
            if (millis() < slowMoEnd) speed *= 0.5;
            if (speed > 1.5) speed = 1.5;

            ballPos += (direction * speed);
            if (ballPos >= NUM_LEDS - 1) { ballPos = NUM_LEDS - 1; direction = -1; }
            if (ballPos < -5) {
              if (shieldHits > 0) { shieldHits--; direction = 1; ballPos = 0; hitEffectTime = millis(); }
              else { gameOver = true; gameOverTime = millis(); }
            }

            if (pongActionTimestamp > lastProcessedPongAction) {
              lastProcessedPongAction = pongActionTimestamp;
              if (direction == -1 && ballPos < 8.0) {
                direction = 1; ballPos = 0; hitCount++;
                currentHitCount = hitCount; scoreChanged = true;
                hitEffectTime = millis();
              } else {
                gameOver = true; gameOverTime = millis();
              }
            }

            int pixel = (int)ballPos;
            if (pixel >= 0 && pixel < NUM_LEDS) {
              CRGB ballColor = CRGB::White;
              if (millis() < slowMoEnd) ballColor = CRGB::Purple;
              else {
                if (pongColorMode == "red") ballColor = CRGB::Red;
                else if (pongColorMode == "blue") ballColor = CRGB::Blue;
                else if (pongColorMode == "green") ballColor = CRGB::Green;
                else if (pongColorMode == "white") ballColor = CRGB::White;
                else if (pongColorMode == "orange") ballColor = CRGB::Orange;
                else if (pongColorMode == "purple") ballColor = CRGB::Purple;
                else if (pongColorMode == "rainbow") ballColor = CHSV(millis() / 5, 255, 255);
              }
              leds[pixel] = ballColor;
              for(int i=1; i<4; i++) {
                int trailIdx = pixel - (direction * i);
                if (trailIdx >= 0 && trailIdx < NUM_LEDS) { leds[trailIdx] = ballColor; leds[trailIdx].nscale8(120 >> i); }
              }
            }

            if (shieldHits > 0) { for(int i=0; i<5; i++) renderBuffer[i] |= CRGB(0, 0, 150); }

            if (millis() - hitEffectTime < 400) {
              float wavePos = (float)(millis() - hitEffectTime) / 400.0 * 10.0;
              uint8_t fadeOut = map(millis() - hitEffectTime, 0, 400, 255, 0);
              for (int i = 0; i < 18; i++) {
                float dist = abs(i - wavePos);
                if (dist < 3.0) {
                  uint8_t br = map(dist * 10, 0, 30, 200, 0);
                  CRGB waveColor = CRGB(br, br / 2, 0);
                  waveColor.nscale8(fadeOut); renderBuffer[i] += waveColor;
                }
              }
            }
          }
        } else {
          // --- MULTIPLAYER PING PONG LOGIC ---
          static float mBallPos = NUM_LEDS / 2.0;
          static int mDirection = 0; // 0: Beklemede
          static int mTotalHits = 0;
          static int mShieldHits = 0;
          static unsigned long mSlowMoEnd = 0;

          // Power-up tetikleme (Ortak)
          if (powerupTimestamp > lastProcessedPowerup) {
            lastProcessedPowerup = powerupTimestamp;
            if (activePowerup == "shield") { mShieldHits = 1; }
            else if (activePowerup == "slow_mo") { mSlowMoEnd = millis() + 5000; }
          }

          // Start Trigger Check
          if (startTriggerTimestamp > lastProcessedStartTrigger) {
              lastProcessedStartTrigger = startTriggerTimestamp;
              mDirection = (random8() % 2 == 0) ? 1 : -1;
              mBallPos = NUM_LEDS / 2.0;
              mTotalHits = 0;
              mShieldHits = 0; mSlowMoEnd = 0;
              multiStatus = "playing"; 
          }

          if (multiStatus == "waiting" || multiStatus == "ready") {
            FastLED.clear();
            mBallPos = NUM_LEDS / 2.0; mDirection = 0; mTotalHits = 0;
            leds[(int)mBallPos] = CRGB::White; leds[(int)mBallPos + 1] = CRGB::White; leds[(int)mBallPos - 1] = CRGB::White;
          } 
          else if (multiStatus == "playing") {
            if (mDirection == 0) mDirection = (random8() % 2 == 0) ? 1 : -1;

            FastLED.clear();

            // --- KALE ALANLARINI ÇİZ ---
            for(int i=0; i<12; i++) {
                if (mShieldHits > 0) {
                    renderBuffer[i] = CRGB(0, 0, 80); // Kalkan varken Mavi
                    renderBuffer[NUM_LEDS - 1 - i] = CRGB(0, 0, 80);
                } else {
                    renderBuffer[i] = CRGB(50, 15, 0); 
                    renderBuffer[NUM_LEDS - 1 - i] = CRGB(25, 0, 50);
                }
            }

            // Top bu bölgelere girerse kaleyi parlat
            if (mBallPos < 12.0) { for(int i=0; i<12; i++) renderBuffer[i] += CRGB(30, 30, 30); }
            if (mBallPos > (NUM_LEDS - 12)) { for(int i=0; i<12; i++) renderBuffer[NUM_LEDS-1-i] += CRGB(30, 30, 30); }

            float mSpeed = 0.45 + (mTotalHits * 0.04);
            if (millis() < mSlowMoEnd) mSpeed *= 0.5; // Yavaşlatma etkisi
            if (mSpeed > 1.6) mSpeed = 1.6;
            mBallPos += (mDirection * mSpeed);

            // --- VURUŞ KONTROLLERİ ---
            if (p1ActionTimestamp > lastProcessedP1Action) {
                lastProcessedP1Action = p1ActionTimestamp;
                if (mDirection == -1 && mBallPos < 12.0) { 
                    mDirection = 1; mBallPos = 0; mTotalHits++; hitEffectTime = millis(); 
                } 
                else if (mDirection == -1) { 
                    if (mShieldHits > 0) { mShieldHits--; mDirection = 1; mBallPos = 0; hitEffectTime = millis(); }
                    else { p2Score++; multiScoreChanged = true; multiStatus = "ready"; }
                }
            }
            if (p2ActionTimestamp > lastProcessedP2Action) {
                lastProcessedP2Action = p2ActionTimestamp;
                if (mDirection == 1 && mBallPos > (NUM_LEDS - 12)) { 
                    mDirection = -1; mBallPos = NUM_LEDS - 1; mTotalHits++; hitEffectTime = millis(); 
                } 
                else if (mDirection == 1) { 
                    if (mShieldHits > 0) { mShieldHits--; mDirection = -1; mBallPos = NUM_LEDS - 1; hitEffectTime = millis(); }
                    else { p1Score++; multiScoreChanged = true; multiStatus = "ready"; }
                }
            }

            // --- KAÇIRMA KONTROLLERİ ---
            if (mBallPos < -3) { 
                if (mShieldHits > 0) { mShieldHits--; mDirection = 1; mBallPos = 0; hitEffectTime = millis(); }
                else { p2Score++; multiScoreChanged = true; multiStatus = "ready"; }
            } 
            else if (mBallPos > NUM_LEDS + 2) { 
                if (mShieldHits > 0) { mShieldHits--; mDirection = -1; mBallPos = NUM_LEDS - 1; hitEffectTime = millis(); }
                else { p1Score++; multiScoreChanged = true; multiStatus = "ready"; }
            }

            // Topu Çiz
            int mPixel = (int)mBallPos;
            if (mPixel >= 0 && mPixel < NUM_LEDS) {
                CRGB mBallColor = (millis() < mSlowMoEnd) ? CRGB::Purple : CRGB::White;
                renderBuffer[mPixel] = mBallColor;
                if (mPixel + 1 < NUM_LEDS) renderBuffer[mPixel + 1] = mBallColor;
                for(int i=1; i<5; i++) {
                    int trailIdx = mPixel - (mDirection * i);
                    if (trailIdx >= 0 && trailIdx < NUM_LEDS) { renderBuffer[trailIdx] = mBallColor; renderBuffer[trailIdx].nscale8(150 >> i); }
                }
            }

            // Vuruş efekti
            if (millis() - hitEffectTime < 400) {
              float wavePos = (float)(millis() - hitEffectTime) / 400.0 * 20.0;
              for (int i = 0; i < 20; i++) {
                int idx = (mDirection == 1) ? i : (NUM_LEDS - 1 - i);
                if (idx >= 0 && idx < NUM_LEDS) {
                  float dist = abs(i - wavePos);
                  if (dist < 3.0) {
                    uint8_t br = map(dist * 10, 0, 30, 255, 0);
                    renderBuffer[idx] += CRGB(br, br/2, 0);
                  }
                }
              }
            }
          }
        }
      }

    // Pomodoro Odak Sayacı Modu
    else if (renderMode == MODE_POMODORO) {
      static int pomoPhase = 0; // 0: Work, 1: Alert Break, 2: Break, 3: Alert Work, 4: Done
      static int pomoCurrentRound = 1;
      static unsigned long pomoPhaseStartMs = 0;

      if (pomoTrigger != lastProcessedPomoTrigger) {
        lastProcessedPomoTrigger = pomoTrigger;
        pomoPhase = 0;
        pomoCurrentRound = 1;
        pomoPhaseStartMs = millis();
      }
      if (pomoPhaseStartMs == 0) {
        pomoPhaseStartMs = millis();
      }

      unsigned long nowMs = millis();
      unsigned long elapsed = nowMs - pomoPhaseStartMs;

      if (pomoPhase == 0) {
        // Çalışma Süresi: 58 LED orantılı yanar, süre geçtikçe bir bir söner
        unsigned long totalMs = (unsigned long)pomoWorkMin * 60000UL;
        if (elapsed >= totalMs) {
          pomoPhase = 1;
          pomoPhaseStartMs = nowMs;
        } else {
          float remRatio = 1.0f - ((float)elapsed / (float)totalMs);
          float exactLeds = remRatio * NUM_LEDS;
          int fullLeds = (int)exactLeds;
          float frac = exactLeds - fullLeds;
          for (int i = 0; i < NUM_LEDS; i++) {
            if (i < fullLeds) {
              renderBuffer[i] = CRGB(pomoWorkR, pomoWorkG, pomoWorkB);
            } else if (i == fullLeds) {
              renderBuffer[i] = CRGB((uint8_t)(pomoWorkR * frac), (uint8_t)(pomoWorkG * frac), (uint8_t)(pomoWorkB * frac));
            } else {
              renderBuffer[i] = CRGB::Black;
            }
          }
        }
      } else if (pomoPhase == 1) {
        // Çalışma bitti -> Mola bildirimi (3 kez yumuşak nefes)
        if (elapsed >= 3600) {
          pomoPhase = 2;
          pomoPhaseStartMs = nowMs;
        } else {
          float wave = 0.5f - 0.5f * cosf((elapsed / 1200.0f) * 2.0f * PI);
          CRGB c = CRGB((uint8_t)(50 * wave), (uint8_t)(210 * wave), (uint8_t)(190 * wave));
          fill_solid(renderBuffer, NUM_LEDS, c);
        }
      } else if (pomoPhase == 2) {
        // Mola Süresi: Sakin renkte 58 LED mola süresine oranla bir bir söner
        unsigned long totalMs = (unsigned long)pomoBreakMin * 60000UL;
        if (elapsed >= totalMs) {
          if (pomoCurrentRound < pomoRounds) {
            pomoCurrentRound++;
            pomoPhase = 3;
            pomoPhaseStartMs = nowMs;
          } else {
            pomoPhase = 4;
            pomoPhaseStartMs = nowMs;
          }
        } else {
          float remRatio = 1.0f - ((float)elapsed / (float)totalMs);
          float exactLeds = remRatio * NUM_LEDS;
          int fullLeds = (int)exactLeds;
          float frac = exactLeds - fullLeds;
          const uint8_t brR = 55, brG = 165, brB = 225;
          for (int i = 0; i < NUM_LEDS; i++) {
            if (i < fullLeds) {
              renderBuffer[i] = CRGB(brR, brG, brB);
            } else if (i == fullLeds) {
              renderBuffer[i] = CRGB((uint8_t)(brR * frac), (uint8_t)(brG * frac), (uint8_t)(brB * frac));
            } else {
              renderBuffer[i] = CRGB::Black;
            }
          }
        }
      } else if (pomoPhase == 3) {
        // Mola bitti -> Yeni çalışma turu bildirimi (2 yumuşak nabız)
        if (elapsed >= 2400) {
          pomoPhase = 0;
          pomoPhaseStartMs = nowMs;
        } else {
          float wave = 0.5f - 0.5f * cosf((elapsed / 1200.0f) * 2.0f * PI);
          CRGB c = CRGB((uint8_t)(pomoWorkR * wave), (uint8_t)(pomoWorkG * wave), (uint8_t)(pomoWorkB * wave));
          fill_solid(renderBuffer, NUM_LEDS, c);
        }
      } else {
        // Tüm tekrarlar tamamlandı: sakin nefes alan tamamlama ışığı
        float wave = 0.15f + 0.55f * (0.5f + 0.5f * sinf(nowMs / 900.0f));
        fill_solid(renderBuffer, NUM_LEDS, CRGB((uint8_t)(40 * wave), (uint8_t)(220 * wave), (uint8_t)(160 * wave)));
      }
    }

    // Animasyon modu
    else if (renderMode == MODE_ANIMATION) {

        if (renderAnim == ANIM_RAINBOW) {
          fill_rainbow(renderBuffer, NUM_LEDS, gHue, 7);
          gHue += (ledSpeed / 30 + 1);
        }

        else if (renderAnim == ANIM_BREATHING) {
          float breathe =
            (exp(sin(millis() / (2000.0 * (256.0 - ledSpeed) / 128.0) * PI))
             - 0.36787944)
            * 108.0;

          uint8_t br = constrain(
            breathe * (ledBrightness / 255.0),
            0, 255);

          fill_solid(renderBuffer, NUM_LEDS, CRGB(renderR, renderG, renderB));
          FastLED.setBrightness(br);
        }


        else if (renderAnim == ANIM_METEOR) {
          static float floatPos = 0.0;
          static uint32_t lastUpdate = 0;
          uint32_t now = millis();
          uint32_t delta = now - lastUpdate;
          lastUpdate = now;

          fadeToBlackBy(renderBuffer, NUM_LEDS, 30);

          float speedFactor = (float)ledSpeed / 1000.0;
          floatPos += speedFactor * (delta / 10.0);

          if (floatPos >= NUM_LEDS) floatPos = 0;

          for (int i = 0; i < NUM_LEDS; i++) {
            float distance = fabs(floatPos - i);
            if (distance < 1.5) {
              float intensity = 1.0 - (distance / 1.5);
              if (intensity < 0) intensity = 0;

              uint8_t finalBrightness = ease8InOutQuad(intensity * 255);
              renderBuffer[i] |= CRGB(
                scale8(r, finalBrightness),
                scale8(g, finalBrightness),
                scale8(b, finalBrightness));
            }
          }
        }

        else if (renderAnim == ANIM_FIRE) {
          // --- FIRE2012 YAVAŞLATILMIŞ AYARLAR ---
          static byte heat[NUM_LEDS];

          for (int i = 0; i < NUM_LEDS; i++) {
            heat[i] = qsub8(heat[i], random8(0, ((35 * 10) / NUM_LEDS) + 2));
          }

          for (int k = NUM_LEDS - 1; k >= 2; k--) {
            heat[k] = (heat[k - 1] + heat[k - 2] + heat[k - 2]) / 3;
          }

          if (random8() < 90) {
            int y = random8(5);
            heat[y] = qadd8(heat[y], random8(160, 255));
          }

          for (int j = 0; j < NUM_LEDS; j++) {
            renderBuffer[j] = HeatColor(heat[j]);
          }
        }

        else if (renderAnim == ANIM_COMET) {
          static int pos = 0;
          static int direction = 1;

          fadeToBlackBy(renderBuffer, NUM_LEDS, 60);

          renderBuffer[pos] = CRGB(renderR, renderG, renderB);
          
          static uint8_t cometCounter = 0;
          if (++cometCounter >= map(ledSpeed, 0, 255, 10, 1)) {
              pos += direction;
              if (pos >= (NUM_LEDS - 1) || pos <= 0) direction *= -1;
              cometCounter = 0;
          }
        }

        else if (renderAnim == ANIM_WAVE) {
          uint8_t waveSpeed = map(ledSpeed, 0, 255, 10, 50);  // Dalga hızı
          for (int i = 0; i < NUM_LEDS; i++) {
            uint8_t brightness = beatsin8(waveSpeed, 10, 255, 0, i * (255 / NUM_LEDS));
            renderBuffer[i] = CRGB(renderR, renderG, renderB);
            renderBuffer[i].nscale8(brightness);
          }
        }

        else if (renderAnim == ANIM_THEATER) {
          static int offset = 0;
          static uint32_t lastMove = 0;
          uint32_t now = millis();

          uint16_t moveInterval = map(ledSpeed, 0, 255, 200, 30);

          if (now - lastMove >= moveInterval) {
            offset++;
            if (offset >= 3) offset = 0;
            lastMove = now;
          }

          // Çizimi her karede yap (Flicker engellemek için)
          for (int i = 0; i < NUM_LEDS; i++) {
            if ((i + offset) % 3 == 0) {
              renderBuffer[i] = CRGB(renderR, renderG, renderB);
            } else {
              renderBuffer[i] = CRGB::Black;
            }
          }
        }

        else if (renderAnim == ANIM_LARSON) {
          static float pos = 0.0;
          static int direction = 1;
          static uint32_t lastUpdate = 0;

          uint32_t now = millis();
          uint32_t delta = now - lastUpdate;
          lastUpdate = now;

          fadeToBlackBy(renderBuffer, NUM_LEDS, 70);

          float speedFactor = (float)ledSpeed / 800.0;
          pos += (direction * speedFactor * (delta / 10.0));
          if (pos >= (NUM_LEDS - 1)) {
            pos = NUM_LEDS - 1;
            direction = -1;
          } else if (pos <= 0) {
            pos = 0;
            direction = 1;
          }

          for (int i = 0; i < NUM_LEDS; i++) {
            float dist = fabs(pos - i);
            if (dist < 1.5) {
              float intensity = 1.0 - (dist / 1.5);
              uint8_t finalB = ease8InOutQuad(intensity * 255);

              renderBuffer[i] |= CRGB(scale8(renderR, finalB), scale8(renderG, finalB), scale8(renderB, finalB));
            }
          }

        }

        else if (renderAnim == ANIM_FIREWORKS) {
          static uint32_t lastRender = 0;
          static uint32_t lastLogic = 0;
          uint32_t now = millis();

          if (now - lastRender >= 10) {
            lastRender = now;
          }

          // Çizimi her karede yap
          for (int i = 0; i < NUM_LEDS; i++) {
            renderBuffer[i] = blend(renderBuffer[i], targetLeds[i], 120);
          }

          uint16_t logicInterval = map(ledSpeed, 0, 255, 50, 5);

          if (now - lastLogic >= logicInterval) {
            lastLogic = now;

            fadeToBlackBy(targetLeds, NUM_LEDS, 40);

            for (int i = 0; i < NUM_LEDS; i++) {
              if (targetLeds[i].getAverageLight() > 60) {
                // %30 ihtimalle yayıl
                if (random8() < 80) {
                  int dir = random8(2) ? -1 : 1;
                  int pos = i + dir;

                  if (pos >= 0 && pos < NUM_LEDS) {
                    targetLeds[pos] += targetLeds[i].nscale8(200);
                  }
                }
              }
            }

            // C) Yeni Patlama
            if (random8(30) == 0) {
              uint16_t center = random16(4, NUM_LEDS - 4);
              uint8_t radius = random8(2, 5);
              CHSV baseColor = rgb2hsv_approximate(CRGB(renderR, renderG, renderB));
              baseColor.h += random8(30);
              baseColor.s = 255;
              baseColor.v = 255;

              for (int i = -radius; i <= radius; i++) {
                int pos = center + i;
                if (pos >= 0 && pos < NUM_LEDS) {
                  uint8_t falloff = 255 - abs(i) * (255 / radius);
                  targetLeds[pos] += CHSV(baseColor.h, baseColor.s, scale8(baseColor.v, falloff));
                }
              }
            }
          }
        }



        else if (renderAnim == ANIM_DUEL) {
          // 0:Doldur, 1:Bekle(5sn), 2:Yan/Sön, 3:Bekle(5sn), 4:Sil, 5:Döngü Sonu
          static uint8_t state = 0;
          static float currentPos = 0.0;
          static int blinkCount = 0;
          static uint32_t lastUpdate = 0;
          static bool blinkState = false;

          uint32_t now = millis();
          float center = NUM_LEDS / 2.0;

          float speedFactor = map(ledSpeed, 0, 255, 50, 400) / 1000.0;

          if (state == 0) {
            currentPos += speedFactor;

            if (currentPos < center) {
              FastLED.clear();
              int pixelIndex = (int)currentPos;
              float fractional = currentPos - pixelIndex;
              uint8_t brightness = fractional * 255;

              fill_solid(renderBuffer, pixelIndex, CRGB::White);
              renderBuffer[pixelIndex] = CRGB(brightness, brightness, brightness);

              int rightIndex = NUM_LEDS - 1 - pixelIndex;
              fill_solid(renderBuffer + rightIndex + 1, pixelIndex, CRGB::Red);
              renderBuffer[rightIndex] = CRGB(brightness, 0, 0);

            } else {
              state = 1;
              currentPos = center;
              lastUpdate = now;
              fill_solid(renderBuffer, (int)center, CRGB::White);
              fill_solid(renderBuffer + (int)center, NUM_LEDS - (int)center, CRGB::Red);
            }
          }

          else if (state == 1) {
            if (now - lastUpdate >= 5000) {
              state = 2;
              blinkCount = 0;
              lastUpdate = now;
              blinkState = true;
            }
          }

          else if (state == 2) {
            if (now - lastUpdate >= 300) {
              lastUpdate = now;
              blinkState = !blinkState;

              if (blinkState) {
                fill_solid(renderBuffer, (int)center, CRGB::White);
                fill_solid(renderBuffer + (int)center, NUM_LEDS - (int)center, CRGB::Red);
              } else {
                FastLED.clear();
              }

              if (!blinkState) blinkCount++;

              if (blinkCount >= 5) {
                fill_solid(renderBuffer, (int)center, CRGB::White);
                fill_solid(renderBuffer + (int)center, NUM_LEDS - (int)center, CRGB::Red);

                state = 3;
                lastUpdate = now;
              }
            }
          }

          else if (state == 3) {
            if (now - lastUpdate >= 5000) {
              state = 4;
              currentPos = 0.0;
            }
          }

          else if (state == 4) {
            currentPos += speedFactor;

            if (currentPos < center) {
              fill_solid(renderBuffer, (int)center, CRGB::White);
              fill_solid(renderBuffer + (int)center, NUM_LEDS - (int)center, CRGB::Red);

              int pixelIndex = (int)currentPos;
              float fractional = currentPos - pixelIndex;
              uint8_t brightness = (1.0 - fractional) * 255;

              int leftEraseIdx = (int)center - 1 - pixelIndex;
              fill_solid(renderBuffer + leftEraseIdx + 1, pixelIndex, CRGB::Black);
              if (leftEraseIdx >= 0) renderBuffer[leftEraseIdx].nscale8(brightness);
              int rightEraseIdx = (int)center + pixelIndex;
              fill_solid(renderBuffer + (int)center, pixelIndex, CRGB::Black);
              if (rightEraseIdx < NUM_LEDS) renderBuffer[rightEraseIdx].nscale8(brightness);

            } else {
              state = 5;
              lastUpdate = now;
            }
          } else if (state == 5) {
            FastLED.clear();
            if (now - lastUpdate >= 1000) {
              state = 0;
              currentPos = 0.0;
            }
          }
        }

        else if (renderAnim == ANIM_AURORA) {

          static uint32_t lastUpdate = 0;
          static uint16_t noiseOffset = 0;
          uint32_t now = millis();

          uint16_t interval = map(ledSpeed, 0, 255, 60, 10);

          if (now - lastUpdate >= interval) {
            lastUpdate = now;
            fadeToBlackBy(targetLeds, NUM_LEDS, 25);

            for (int i = 0; i < NUM_LEDS; i++) {
              uint8_t noise = inoise8(i * 30, noiseOffset);
              uint8_t brightness = qsub8(noise, 80);
              brightness = scale8(brightness, 200);
              uint8_t hue = map(noise, 0, 255, 96, 160);

              targetLeds[i] += CHSV(hue, 200, brightness);
            }
            noiseOffset += map(ledSpeed, 0, 255, 1, 4);
          }

          // Çizimi her karede yap (Lag engellemek için)
          for (int i = 0; i < NUM_LEDS; i++) {
            renderBuffer[i] = targetLeds[i];
          }
        }

        else if (renderAnim == ANIM_PLASMA) {
          static uint16_t dist = 0;

          dist += ledSpeed / 8;

          for (int i = 0; i < NUM_LEDS; i++) {
            uint8_t noise = inoise8(i * 50, dist);
            uint8_t hue = map(noise, 50, 200, 0, 255);
            renderBuffer[i] = CHSV(hue, 255, 255);
          }
        }

        else if (renderAnim == ANIM_CONVERGE) {
          static uint8_t state = 0;
          static float currentPos = 0.0;
          static uint32_t lastUpdate = 0;

          uint32_t now = millis();
          float center = NUM_LEDS / 2.0;

          float speedFactor = map(ledSpeed, 0, 255, 80, 500) / 1000.0;

          if (state == 0) {
            currentPos += speedFactor;

            FastLED.clear();

            int pixelIndex = (int)currentPos;
            float fractional = currentPos - pixelIndex;
            uint8_t bright = ease8InOutQuad(fractional * 255);

            if (pixelIndex >= center) {
              pixelIndex = (int)center;
              bright = 255;
            }
            for (int i = 0; i <= pixelIndex; i++) {
              CRGB col = (i % 2 == 0) ? CRGB::White : CRGB::Red;
              uint8_t currentBrightness = (i == pixelIndex) ? bright : 255;

              if (i < center) {
                renderBuffer[i] = col;
                renderBuffer[i].nscale8(currentBrightness);
              }

              int rightIdx = NUM_LEDS - 1 - i;
              if (rightIdx >= center) {
                renderBuffer[rightIdx] = col;
                renderBuffer[rightIdx].nscale8(currentBrightness);
              }
            }

            if (currentPos >= center) {
              state = 1;
              lastUpdate = now;
              for (int i = 0; i < center; i++) {
                CRGB col = (i % 2 == 0) ? CRGB::White : CRGB::Red;
                renderBuffer[i] = col;
                leds[NUM_LEDS - 1 - i] = col;
              }
            }
          }

          else if (state == 1) {
            if (now - lastUpdate >= 5000) {
              state = 2;
              currentPos = 0.0;
            }
          }

          else if (state == 2) {
            currentPos += speedFactor;

            for (int i = 0; i < center; i++) {
              CRGB col = (i % 2 == 0) ? CRGB::White : CRGB::Red;
              renderBuffer[i] = col;
              renderBuffer[NUM_LEDS - 1 - i] = col;
            }

            int pixelIndex = (int)currentPos;
            float fractional = currentPos - pixelIndex;
            uint8_t opacity = ease8InOutQuad(fractional * 255);

            if (pixelIndex > center) pixelIndex = (int)center;
            for (int i = 0; i <= pixelIndex; i++) {
              int leftIdx = (int)center - 1 - i;
              int rightIdx = (int)center + i;

              uint8_t currentOpacity = (i == pixelIndex) ? opacity : 255;

              if (leftIdx >= 0) {
                leds[leftIdx] = blend(leds[leftIdx], CRGB::Red, currentOpacity);
              }
              if (rightIdx < NUM_LEDS) {
                leds[rightIdx] = blend(leds[rightIdx], CRGB::Red, currentOpacity);
              }
            }

            if (currentPos >= center) {
              state = 3;
              lastUpdate = now;
              fill_solid(renderBuffer, NUM_LEDS, CRGB::Red);
            }
          }

          else if (state == 3) {
            if (now - lastUpdate >= 2000) {
              state = 4;
              currentPos = 0.0;
            }
          }

          else if (state == 4) {
            currentPos += speedFactor;

            fill_solid(renderBuffer, NUM_LEDS, CRGB::Red);

            int pixelIndex = (int)currentPos;
            float fractional = currentPos - pixelIndex;
            uint8_t opacity = ease8InOutQuad(fractional * 255);

            if (pixelIndex > center) pixelIndex = (int)center;

            for (int i = 0; i <= pixelIndex; i++) {
              int leftIdx = (int)center - 1 - i;
              int rightIdx = (int)center + i;

              uint8_t currentOpacity = (i == pixelIndex) ? opacity : 255;

              if (leftIdx >= 0) {
                leds[leftIdx] = blend(leds[leftIdx], CRGB::Black, currentOpacity);
              }
              if (rightIdx < NUM_LEDS) {
                leds[rightIdx] = blend(leds[rightIdx], CRGB::Black, currentOpacity);
              }
            }

            if (currentPos >= center) {
              state = 5;
              lastUpdate = now;
              FastLED.clear();
            }
          }

          else if (state == 5) {
            if (now - lastUpdate >= 2000) {
              state = 0;
              currentPos = 0.0;
            }
          }
        }

        else if (renderAnim == ANIM_TETRIS) {
          static int stackHeight = NUM_LEDS;
          static float currentPos = 0;

          float speed = map(ledSpeed, 0, 255, 300, 1500) / 1000.0;

          fadeToBlackBy(renderBuffer, NUM_LEDS, 100);

          for (int i = stackHeight; i < NUM_LEDS; i++) {
            renderBuffer[i] = CRGB(renderR, renderG, renderB);
          }

          if (stackHeight > 0) {
            currentPos += speed;

            if (currentPos >= stackHeight - 1) {
              stackHeight--;
              currentPos = 0;
            } else {
              int pixel = (int)currentPos;
              leds[pixel] = CRGB::White;
            }
          } else {
            FastLED.clear();
            FastLED.show();
            stackHeight = NUM_LEDS;
            currentPos = 0;
          }
        }

        else if (renderAnim == ANIM_LIGHTSPEED) {
          fadeToBlackBy(renderBuffer, NUM_LEDS, 40);

          if (random8() < map(ledSpeed, 0, 255, 10, 60)) {
            int center = NUM_LEDS / 2;

            leds[center] = CRGB::White;
          }

          for (int i = 0; i < NUM_LEDS / 2 - 1; i++) {
            renderBuffer[i] = leds[i + 1];
          }

          for (int i = NUM_LEDS - 1; i > NUM_LEDS / 2; i--) {
            renderBuffer[i] = leds[i - 1];
          }
          renderBuffer[NUM_LEDS / 2] = CRGB::Black;
        }

        else if (renderAnim == ANIM_PARTY) {
          CRGBPalette16 palette = PartyColors_p;

          uint8_t beat = beatsin8(map(ledSpeed, 0, 255, 30, 100), 64, 255);

          for (int i = 0; i < NUM_LEDS; i++) {
            uint8_t colorIndex = beat + (i * 2);

            renderBuffer[i] = ColorFromPalette(palette, colorIndex);

            renderBuffer[i].nscale8(ledBrightness);
          }
        }

        else if (renderAnim == ANIM_DUALSCAN) {
          fadeToBlackBy(renderBuffer, NUM_LEDS, 20);

          int pos = beatsin16(map(ledSpeed, 0, 255, 10, 60), 0, NUM_LEDS / 2);
          renderBuffer[pos] += CRGB(renderR, renderG, renderB);

          renderBuffer[NUM_LEDS - 1 - pos] += CRGB(renderR, renderG, renderB);
        }

        else if (renderAnim == ANIM_PALETTE) {
          static uint32_t lastPaletteChange = 0;
          if (millis() - lastPaletteChange > 10000) {
            lastPaletteChange = millis();
            static uint8_t paletteIdx = 0;
            paletteIdx = (paletteIdx + 1) % 4;

            if (paletteIdx == 0) targetPalette = ForestColors_p;
            else if (paletteIdx == 1) targetPalette = OceanColors_p;
            else if (paletteIdx == 2) targetPalette = LavaColors_p;
            else if (paletteIdx == 3) targetPalette = PartyColors_p;
          }

          nblendPaletteTowardPalette(currentPalette, targetPalette, 12);
          static uint16_t colorIndex = 0;
          colorIndex += map(ledSpeed, 0, 255, 5, 50);

          fill_palette(leds, NUM_LEDS, colorIndex >> 8, 7, currentPalette, 255, LINEARBLEND);
        }

        else if (renderAnim == ANIM_COLOR_WAVES) {
          CRGB c1 = CRGB(renderR, renderG, renderB);

          CHSV hsv1 = rgb2hsv_approximate(c1);
          CRGB c2 = CHSV(hsv1.h + 128, 255, 255);
          uint8_t waveSpeed = map(ledSpeed, 0, 255, 5, 40);

          for (int i = 0; i < NUM_LEDS; i++) {
            uint8_t blender = beatsin8(waveSpeed, 0, 255, 0, i * 15);
            renderBuffer[i] = blend(c1, c2, blender);
          }
        }

        else if (renderAnim == ANIM_HORIZON) {
          CRGB colorSea = CRGB(0, 10, 80);
          CRGB colorSun = CRGB(255, 100, 10);
          uint8_t waveBPM = map(ledSpeed, 0, 255, 4, 15);
          uint16_t center = beatsin16(waveBPM, 0, NUM_LEDS - 1);
          uint8_t blurSize = 20;

          for (int i = 0; i < NUM_LEDS; i++) {
            int dist = i - center;
            uint8_t blendAmount = 0;

            if (dist < -blurSize) {
              blendAmount = 0;
            } else if (dist > blurSize) {
              blendAmount = 255;
            } else {
              blendAmount = map(dist, -blurSize, blurSize, 0, 255);
            }

            renderBuffer[i] = blend(colorSea, colorSun, blendAmount);
          }
          if (random8() < 10) {
            int pos = random16(NUM_LEDS);
            if (pos < center - (blurSize / 2)) {
              leds[pos] += CRGB(50, 50, 70);
            }
        } // if random8 end
      } // ANIM_HORIZON end

        else if (renderAnim == ANIM_BREATHING_SPECTRUM) {
          static float breathPhase = 0.0f;
          static uint32_t lastBreathMs = 0;
          static float baseHue = 0.0f;

          uint32_t now = millis();
          if (lastBreathMs == 0) lastBreathMs = now;
          float dt = (now - lastBreathMs) / 1000.0f;
          lastBreathMs = now;
          if (dt > 0.1f) dt = 0.1f;

          float rate = 0.55f + (ledSpeed / 255.0f) * 2.25f;
          float prevSin = sinf(breathPhase);
          breathPhase += dt * rate;
          float curSin = sinf(breathPhase);

          baseHue += dt * (4.0f + (ledSpeed / 255.0f) * 10.0f);
          if (prevSin < -0.95f && curSin >= -0.95f) {
            baseHue += 22.0f;
          }
          if (baseHue >= 256.0f) baseHue -= 256.0f;

          float expVal = (expf(curSin) - 0.36787944f) / 2.35040238f;
          uint8_t breathScale = (uint8_t)constrain((int)(10 + expVal * 245.0f), 10, 255);

          for (int i = 0; i < NUM_LEDS; i++) {
            uint8_t h = (uint8_t)((int)baseHue + (i * 40) / NUM_LEDS);
            CRGB c = CHSV(h, 215, 255);
            c.nscale8_video(breathScale);
            renderBuffer[i] = c;
          }
        } // ANIM_BREATHING_SPECTRUM end
    } // MODE_ANIMATION end
  } // renderPower else end
} // passes loop end

  // --- BLEND AŞAMASI ---
  if (tState == T_FADEOUT) {
    for (int i = 0; i < NUM_LEDS; i++) {
      leds[i] = blend(leds_secondary[i], leds[i], blendAmount);
    }
  }

  FastLED.show();

  /* SABİT 60 FPS */
  vTaskDelayUntil(&lastWake, pdMS_TO_TICKS(16));
} // for(;;) end
} // LEDEngine end

/*************************************************
 * FIREBASE STREAM CALLBACK (CORE 1)
 *************************************************/
void streamCallback(FirebaseStream data) {
  // Eğer son 2 saniye içinde sesli komut geldiyse, Firebase'den gelen veriyi yoksay
  if (millis() - sonSinricZamani < 2000) {
    return;
  }
  if (data.dataType() == "json") {
    FirebaseJson &json = data.jsonObject();
    FirebaseJsonData d;

    if (json.get(d, "power")) ledPower = d.boolValue;
    if (json.get(d, "brightness")) ledBrightness = d.intValue;
    if (json.get(d, "speed")) ledSpeed = d.intValue;
    if (json.get(d, "gradient_animation")) gradientAnimation = d.boolValue;

    if (json.get(d, "color/r")) r = d.intValue;
    if (json.get(d, "color/g")) g = d.intValue;
    if (json.get(d, "color/b")) b = d.intValue;
    if (json.get(d, "tilt_x")) tilt_x = d.floatValue;
    if (json.get(d, "tilt_y")) tilt_y = d.floatValue;
    if (json.get(d, "dj_timestamp")) djTimestamp = (uint64_t)d.doubleValue;
    if (json.get(d, "dj_trigger")) djTrigger = d.stringValue;
    if (json.get(d, "ping_pong_action")) pongActionTimestamp = (uint64_t)d.doubleValue;
    if (json.get(d, "ping_pong_color_mode")) pongColorMode = d.stringValue;
    if (json.get(d, "ping_pong_powerup")) activePowerup = d.stringValue;
    if (json.get(d, "powerup_timestamp")) powerupTimestamp = (uint64_t)d.doubleValue;
    
    // MULTIPLAYER KEYS
    if (json.get(d, "ping_pong_mode")) pingPongMode = d.stringValue;
    if (json.get(d, "multi_status")) multiStatus = d.stringValue;
    if (json.get(d, "p1_action")) p1ActionTimestamp = (uint64_t)d.doubleValue;
    if (json.get(d, "p2_action")) p2ActionTimestamp = (uint64_t)d.doubleValue;
    if (json.get(d, "start_trigger")) startTriggerTimestamp = (uint64_t)d.doubleValue;
    if (json.get(d, "p1_score")) p1Score = d.intValue;
    if (json.get(d, "p2_score")) p2Score = d.intValue;

    if (json.get(d, "pomodoro/work_min")) pomoWorkMin = constrain(d.intValue, 1, 180);
    if (json.get(d, "pomodoro/break_min")) pomoBreakMin = constrain(d.intValue, 1, 60);
    if (json.get(d, "pomodoro/rounds")) pomoRounds = constrain(d.intValue, 1, 12);
    if (json.get(d, "pomodoro/r")) pomoWorkR = d.intValue;
    if (json.get(d, "pomodoro/g")) pomoWorkG = d.intValue;
    if (json.get(d, "pomodoro/b")) pomoWorkB = d.intValue;
    if (json.get(d, "pomodoro/trigger")) pomoTrigger = (uint64_t)d.doubleValue;

    // JSON içinden okuma (İlk bağlantı için)
    if (json.get(d, "gradient_theme")) {
      setGradientTheme(d.stringValue);
      Serial.println("Gradient Tema yüklendi: " + d.stringValue);
    }

    // Mod Kontrolü
    if (json.get(d, "mode")) {
      String m = d.stringValue;
      Serial.print("Firebase'den gelen mod: ");
      Serial.println(m);
      if (m == "solid") ledMode = MODE_SOLID;
      else if (m == "gradient") ledMode = MODE_GRADIENT;
      else if (m == "animation") ledMode = MODE_ANIMATION;
      else if (m == "gyro") ledMode = MODE_GYRO;
      else if (m == "dj") ledMode = MODE_DJ;
      else if (m == "f1") ledMode = MODE_F1;
      else if (m == "ambilight") ledMode = MODE_AMBILIGHT;
      else if (m == "music") ledMode = MODE_MUSIC;
      else if (m == "ping_pong") ledMode = MODE_PING_PONG;
      else if (m == "custom_gradient") ledMode = MODE_CUSTOM_GRADIENT;
      else if (m == "pomodoro") ledMode = MODE_POMODORO;
    }

    // Özel Gradient Renklerini Çek
    if (json.get(d, "custom_gradient/c1")) customColors[0] = (uint32_t)strtol(d.stringValue.substring(1).c_str(), NULL, 16);
    if (json.get(d, "custom_gradient/c2")) customColors[1] = (uint32_t)strtol(d.stringValue.substring(1).c_str(), NULL, 16);
    if (json.get(d, "custom_gradient/c3")) customColors[2] = (uint32_t)strtol(d.stringValue.substring(1).c_str(), NULL, 16);

    if (json.get(d, "active_animation")) {
      String anim = d.stringValue;
      if (anim == "rainbow") activeAnimation = ANIM_RAINBOW;
      else if (anim == "breathing") activeAnimation = ANIM_BREATHING;
      else if (anim == "meteor") activeAnimation = ANIM_METEOR;
      else if (anim == "fire") activeAnimation = ANIM_FIRE;
      else if (anim == "comet") activeAnimation = ANIM_COMET;
      else if (anim == "wave") activeAnimation = ANIM_WAVE;
      else if (anim == "theater") activeAnimation = ANIM_THEATER;
      else if (anim == "larson") activeAnimation = ANIM_LARSON;
      else if (anim == "fireworks") activeAnimation = ANIM_FIREWORKS;
      else if (anim == "duel") activeAnimation = ANIM_DUEL;
      else if (anim == "aurora") activeAnimation = ANIM_AURORA;
      else if (anim == "plasma") activeAnimation = ANIM_PLASMA;
      else if (anim == "converge") activeAnimation = ANIM_CONVERGE;
      else if (anim == "tetris") activeAnimation = ANIM_TETRIS;
      else if (anim == "lightspeed") activeAnimation = ANIM_LIGHTSPEED;
      else if (anim == "party") activeAnimation = ANIM_PARTY;
      else if (anim == "dualscan") activeAnimation = ANIM_DUALSCAN;
      else if (anim == "palette") activeAnimation = ANIM_PALETTE;
      else if (anim == "color_waves") activeAnimation = ANIM_COLOR_WAVES;
      else if (anim == "horizon") activeAnimation = ANIM_HORIZON;
      else if (anim == "breathing_spectrum") activeAnimation = ANIM_BREATHING_SPECTRUM;
    }
  }
}


/*************************************************
  SETUP
 *************************************************/
void setup() {
  Serial.begin(115200);

  delay(2000);

  /* LED TASK → CORE 0 */
  xTaskCreatePinnedToCore(
    LEDEngine,
    "LEDTask",
    6000,
    NULL,
    3,
    &LEDTask,
    0);

  /* WIFI + FIREBASE → CORE 1 */
  WiFi.setSleep(false);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  Serial.print("WiFi baglanıyor");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nWiFi baglandi!");
  wifiConnectedFlag = true;
  Serial.print("ESP32 IP Adresi: ");
  Serial.println(WiFi.localIP());

  udp.begin(localUdpPort);  // Python verisi için

  config.api_key = API_KEY;
  config.database_url = DATABASE_URL;

  Firebase.signUp(&config, &auth, "", "");
  Firebase.begin(&config, &auth);
  Firebase.reconnectWiFi(true);

  if (!Firebase.RTDB.beginStream(&fbdoStream, "/led_status")) {
    Serial.println("Stream hata: " + fbdoStream.errorReason());
  }

  Firebase.RTDB.setStreamCallback(
    &fbdoStream,
    streamCallback,
    [](bool timeout) {});


  // SinricPro Kurulumu
  SinricProLight &myLight = SinricPro[LIGHT_ID];
  myLight.onPowerState(onPowerState);
  myLight.onBrightness(onBrightness);
  myLight.onColor(onColor);

  SinricPro.begin(APP_KEY, APP_SECRET);


  Serial.println("Sistem hazir (Titremesiz)");
}

void loop() {
  SinricPro.handle();  // Sinric dinleyicisi her zaman çalışmalı

  int packetSize = udp.parsePacket();
  //Serial.println(packetSize);

  if (packetSize > 0) {

    // F1 Modu (174 byte RGB veya 1 byte eski mod)
    if (ledMode == MODE_F1) {
      if (packetSize >= NUM_LEDS * 3) {
        int len = udp.read(udpBuffer, min(packetSize, UDP_BUFFER_SIZE));
        for (int i = 0; i < NUM_LEDS && i * 3 + 2 < len; i++) {
          targetLeds[i].r = udpBuffer[i * 3];
          targetLeds[i].g = udpBuffer[i * 3 + 1];
          targetLeds[i].b = udpBuffer[i * 3 + 2];
        }
        while (udp.available()) {
          udp.read();
        }
        f1RgbMode = true;
      } else {
        f1_led_sayisi = udp.read();
        while (udp.available()) {
          udp.read();
        }
        f1RgbMode = false;
      }
    }

    // Ambilight Modu
    else if ((ledMode == MODE_AMBILIGHT || ledMode == MODE_MUSIC) && packetSize >= NUM_LEDS * 3) {
      // Güvenli okuma için buffer kullan
      int len = udp.read(udpBuffer, min(packetSize, UDP_BUFFER_SIZE));

      // Buffer'dan LED dizisine aktar
      for (int i = 0; i < NUM_LEDS && i * 3 < len; i++) {
        targetLeds[i].r = udpBuffer[i * 3];
        targetLeds[i].g = udpBuffer[i * 3 + 1];
        targetLeds[i].b = udpBuffer[i * 3 + 2];
      }

      // Kalan veriyi temizle
      while (udp.available()) {
        udp.read();
      }
    }
  }

  // Sistem ve Firebase yönetimi
  if (!Firebase.ready()) {
    vTaskDelay(pdMS_TO_TICKS(100));  // Bağlantı yokken daha uzun bekle
  } else {
    if (scoreChanged) {
      scoreChanged = false;
      Firebase.RTDB.setInt(&fbdoUpdate, "/led_status/ping_pong_score", currentHitCount);
    }
    if (multiScoreChanged) {
        multiScoreChanged = false;
        FirebaseJson multiJson;
        multiJson.set("p1_score", p1Score);
        multiJson.set("p2_score", p2Score);
        multiJson.set("multi_status", multiStatus);
        Firebase.RTDB.updateNode(&fbdoUpdate, "/led_status", &multiJson);
    }
    vTaskDelay(pdMS_TO_TICKS(1));
  }
}
