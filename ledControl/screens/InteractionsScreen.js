import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    Modal,
    Pressable,
    Animated,
    Dimensions,
    Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons, FontAwesome5 } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Accelerometer } from 'expo-sensors';
import { useLed } from '../context/LedContext';
import { ANIMATIONS, COLORS, GRADIENTS } from '../constants/ledConfig';
import { THEME, hexToRgba } from '../constants/theme';
import { LedService } from '../services/api';
import BrightnessSlider from '../components/BrightnessSlider';
import AmbientGlow from '../components/AmbientGlow';

const { height } = Dimensions.get('window');

const INTERACTIONS = [
    {
        id: 'f1',
        name: 'F1 / ACC Telemetri',
        description: 'Canlı devir, DRS, ABS, TC ve pit sinyalleri',
        icon: 'flag-checkered',
        iconType: 'FontAwesome5',
        accent: '#E10600',
    },
    {
        id: 'music',
        name: 'Müzik Ritmi',
        description: 'Bilgisayar sesine anlık FFT senkronizasyonu',
        icon: 'equalizer',
        iconType: 'MaterialIcons',
        accent: '#2979FF',
    },
    {
        id: 'ambilight',
        name: 'Ambilight',
        description: 'Ekran kenar renklerini şeride yansıtır',
        icon: 'personal-video',
        iconType: 'MaterialIcons',
        accent: '#00E5FF',
    },
    {
        id: 'keyboard',
        name: 'Klavye / Fare Reaktif',
        description: 'Tuş vuruşu ve tıklamalara anlık dalga tepkisi',
        icon: 'keyboard',
        iconType: 'MaterialIcons',
        accent: '#A78BFA',
    },
    {
        id: 'soundboard',
        name: 'DJ Soundboard',
        description: 'Tek dokunuşla anlık flaş ve patlama',
        icon: 'music-note',
        iconType: 'MaterialIcons',
        accent: '#FFAB00',
    },
    {
        id: 'tilt',
        name: 'Eğim Sensörü',
        description: 'Telefon eğimiyle ışık akışı kontrolü',
        icon: 'screen-rotation',
        iconType: 'MaterialIcons',
        accent: '#536DFE',
    },
    {
        id: 'shake',
        name: 'Salla Değiştir',
        description: 'Sallayarak rastgele renk veya efekt seç',
        icon: 'vibration',
        iconType: 'MaterialIcons',
        accent: '#00E676',
    },
    {
        id: 'ping_pong',
        name: 'LED Ping Pong',
        description: '58 LED üzerinde tekli veya 2 kişilik oyun',
        icon: 'table-tennis',
        iconType: 'FontAwesome5',
        accent: '#FF6D00',
    },
];

const DJ_PADS = [
    { id: 'explosion', name: 'Patlama', icon: 'flare', color: '#FF2A2A' },
    { id: 'strobe', name: 'Flaş', icon: 'wb-sunny', color: '#00E5FF' },
    { id: 'wave_push', name: 'Dalga', icon: 'waves', color: '#9D4EDD' },
    { id: 'sparkle', name: 'Kıvılcım', icon: 'auto-fix-high', color: '#FFD600' },
];

const PONG_COLORS = [
    { id: 'dynamic', label: 'Dinamik', hex: '#00E5FF' },
    { id: 'red', label: 'Kırmızı', hex: '#FF2A2A' },
    { id: 'blue', label: 'Mavi', hex: '#2979FF' },
    { id: 'green', label: 'Yeşil', hex: '#00E676' },
    { id: 'orange', label: 'Turuncu', hex: '#FF6D00' },
    { id: 'purple', label: 'Mor', hex: '#9D4EDD' },
    { id: 'rainbow', label: 'Gökkuşağı', hex: '#FFD600' },
];

function DjPadButton({ pad, onTrigger }) {
    const scaleAnim = useRef(new Animated.Value(1)).current;
    const flashAnim = useRef(new Animated.Value(0)).current;

    const handlePressIn = () => {
        onTrigger(pad.id);
        Animated.parallel([
            Animated.spring(scaleAnim, {
                toValue: 0.9,
                useNativeDriver: true,
                speed: 45,
                bounciness: 6,
            }),
            Animated.sequence([
                Animated.timing(flashAnim, { toValue: 1, duration: 60, useNativeDriver: true }),
                Animated.timing(flashAnim, { toValue: 0, duration: 260, useNativeDriver: true }),
            ]),
        ]).start();
    };

    const handlePressOut = () => {
        Animated.spring(scaleAnim, {
            toValue: 1,
            useNativeDriver: true,
            speed: 24,
            bounciness: 10,
        }).start();
    };

    return (
        <Animated.View style={[styles.djPadWrap, { transform: [{ scale: scaleAnim }] }]}>
            <TouchableOpacity
                activeOpacity={0.95}
                onPressIn={handlePressIn}
                onPressOut={handlePressOut}
                style={styles.djPad}
            >
                <Animated.View
                    pointerEvents="none"
                    style={[
                        StyleSheet.absoluteFillObject,
                        {
                            backgroundColor: pad.color,
                            borderRadius: 16,
                            opacity: flashAnim.interpolate({
                                inputRange: [0, 1],
                                outputRange: [0, 0.28],
                            }),
                        },
                    ]}
                />
                <View style={[styles.djIconBox, { backgroundColor: hexToRgba(pad.color, 0.16) }]}>
                    <MaterialIcons name={pad.icon} size={24} color={pad.color} />
                </View>
                <Text style={styles.djPadName}>{pad.name}</Text>
            </TouchableOpacity>
        </Animated.View>
    );
}

export default function InteractionsScreen() {
    const insets = useSafeAreaInsets();
    const { status, accentColor, applyUpdate } = useLed();

    const [selectedId, setSelectedId] = useState(null);
    const [tiltData, setTiltData] = useState({ x: 0, y: 0 });
    const [tiltBarWidth, setTiltBarWidth] = useState(0);
    const [lastShakeItem, setLastShakeItem] = useState(null);
    const [pongMode, setPongMode] = useState('single');
    const [pongPlayer, setPongPlayer] = useState(1);

    const lastShakeTime = useRef(0);
    const lastTiltSent = useRef(0);
    const pongBtnScale = useRef(new Animated.Value(1)).current;
    const modalSlideAnim = useRef(new Animated.Value(height)).current;
    const shakeAnim = useRef(new Animated.Value(0)).current;
    const shakeResultScale = useRef(new Animated.Value(1)).current;

    // Tilt sensörü (yön tersliği düzeltildi: -x)
    useEffect(() => {
        if (selectedId !== 'tilt' || Platform.OS === 'web') return;
        let sub = null;
        let mounted = true;
        (async () => {
            try {
                const available = await Accelerometer.isAvailableAsync();
                if (!available || !mounted) return;
                Accelerometer.setUpdateInterval(100);
                sub = Accelerometer.addListener(({ x, y }) => {
                    const correctedX = Math.max(-1, Math.min(1, -x));
                    const correctedY = Math.max(-1, Math.min(1, y));
                    setTiltData({ x: correctedX, y: correctedY });
                    const now = Date.now();
                    if (now - lastTiltSent.current > 100) {
                        lastTiltSent.current = now;
                        LedService.updateStatus({
                            mode: 'gyro',
                            tilt_x: Number(correctedX.toFixed(2)),
                            tilt_y: Number(correctedY.toFixed(2)),
                        });
                    }
                });
            } catch {
                // Desteklenmeyen ortamda sessizce yoksay
            }
        })();
        return () => {
            mounted = false;
            if (sub) sub.remove();
        };
    }, [selectedId]);

    // Salla Değiştir
    useEffect(() => {
        if (selectedId !== 'shake' || Platform.OS === 'web') return;
        let sub = null;
        let mounted = true;
        (async () => {
            try {
                const available = await Accelerometer.isAvailableAsync();
                if (!available || !mounted) return;
                Accelerometer.setUpdateInterval(100);
                sub = Accelerometer.addListener(({ x, y, z }) => {
                    const magnitude = Math.sqrt(x * x + y * y + z * z);
                    const now = Date.now();
                    if (magnitude > 2.2 && now - lastShakeTime.current > 900) {
                        lastShakeTime.current = now;
                        triggerRandomShake();
                    }
                });
            } catch {
                // Desteklenmeyen ortamda sessizce yoksay
            }
        })();
        return () => {
            mounted = false;
            if (sub) sub.remove();
        };
    }, [selectedId]);

    const playShakeAnimation = () => {
        shakeAnim.setValue(0);
        shakeResultScale.setValue(0.92);
        Animated.parallel([
            Animated.sequence([
                Animated.timing(shakeAnim, { toValue: 1, duration: 70, useNativeDriver: true }),
                Animated.timing(shakeAnim, { toValue: -1, duration: 70, useNativeDriver: true }),
                Animated.timing(shakeAnim, { toValue: 0.7, duration: 60, useNativeDriver: true }),
                Animated.timing(shakeAnim, { toValue: -0.7, duration: 60, useNativeDriver: true }),
                Animated.timing(shakeAnim, { toValue: 0, duration: 60, useNativeDriver: true }),
            ]),
            Animated.spring(shakeResultScale, {
                toValue: 1,
                useNativeDriver: true,
                speed: 22,
                bounciness: 10,
            }),
        ]).start();
    };

    const triggerRandomShake = () => {
        const pool = [
            ...ANIMATIONS.filter((a) => !a.isSolid).map((a) => ({
                type: 'animation',
                typeLabel: 'Animasyon',
                id: a.id,
                name: a.name,
                color: a.colors?.[0] || '#00E676',
            })),
            ...COLORS.map((c) => ({
                type: 'color',
                typeLabel: 'Sabit Renk',
                hex: c.hex,
                name: c.name,
                color: c.hex,
            })),
            ...GRADIENTS.map((g) => ({
                type: 'gradient',
                typeLabel: 'Renk Geçişi',
                theme: g.theme,
                name: g.name,
                color: g.colors?.[0] || '#9D4EDD',
            })),
        ];
        const pick = pool[Math.floor(Math.random() * pool.length)];
        setLastShakeItem(pick);
        playShakeAnimation();

        if (pick.type === 'animation') {
            applyUpdate({ mode: 'animation', active_animation: pick.id });
        } else if (pick.type === 'gradient') {
            applyUpdate({ mode: 'gradient', gradient_theme: pick.theme });
        } else {
            LedService.setColor(pick.hex);
        }
    };

    const handleOpenInteraction = (item) => {
        setSelectedId(item.id);
        modalSlideAnim.setValue(height);
        Animated.spring(modalSlideAnim, {
            toValue: 0,
            useNativeDriver: true,
            tension: 65,
            friction: 11,
        }).start();

        if (item.id === 'f1') applyUpdate({ mode: 'f1' });
        else if (item.id === 'music') applyUpdate({ mode: 'music' });
        else if (item.id === 'ambilight' || item.id === 'keyboard') applyUpdate({ mode: 'ambilight' });
        else if (item.id === 'soundboard') applyUpdate({ mode: 'dj' });
        else if (item.id === 'tilt') applyUpdate({ mode: 'gyro' });
        else if (item.id === 'ping_pong') applyUpdate({ mode: 'ping_pong', ping_pong_mode: pongMode });
    };

    const closeModal = () => {
        Animated.timing(modalSlideAnim, {
            toValue: height,
            duration: 240,
            useNativeDriver: true,
        }).start(() => setSelectedId(null));
    };

    const handleDJAction = (triggerId) => {
        LedService.updateStatus({
            mode: 'dj',
            dj_trigger: triggerId,
            dj_timestamp: Date.now(),
        });
    };

    const handlePongPressIn = () => {
        Animated.spring(pongBtnScale, {
            toValue: 0.88,
            useNativeDriver: true,
            speed: 45,
            bounciness: 4,
        }).start();

        if (pongMode === 'single') {
            LedService.updateStatus({ mode: 'ping_pong', ping_pong_action: Date.now() });
        } else {
            LedService.sendPongAction(pongPlayer);
        }
    };

    const handlePongPressOut = () => {
        Animated.spring(pongBtnScale, {
            toValue: 1,
            useNativeDriver: true,
            speed: 22,
            bounciness: 12,
        }).start();
    };

    const activeItem = INTERACTIONS.find((i) => i.id === selectedId);
    const activePongColor =
        PONG_COLORS.find((c) => c.id === (status.ping_pong_color_mode || 'dynamic'))?.hex || '#00E5FF';

    const renderModalBody = () => {
        if (!activeItem) return null;

        if (
            activeItem.id === 'f1' ||
            activeItem.id === 'music' ||
            activeItem.id === 'ambilight' ||
            activeItem.id === 'keyboard'
        ) {
            const modeMeta = {
                f1: {
                    badge: 'YARIŞ TELEMETRİSİ · UDP 4210',
                    desc: 'ESP32 yarış telemetri moduna geçti. Bilgisayardan oyunu ve ilgili Python köprüsünü başlattığında canlı veriler şeride akar.',
                    features: [
                        { title: 'RPM & Vites', sub: 'Simetrik devir + flaş' },
                        { title: 'DRS & ERS', sub: 'Yeşil / sarı sinüs' },
                        { title: 'Bayrak & Pit', sub: 'Sarı bayrak, Lockup' },
                    ],
                    commands: [
                        { tag: 'F1 2020', cmd: 'python esp32/f1_send_telemetry.py' },
                        { tag: 'ACC', cmd: 'python esp32/acc_send_telemetry.py' },
                    ],
                },
                music: {
                    badge: 'SES ANALİZİ · UDP 4210',
                    desc: 'ESP32 yüksek hızlı ses akışına hazır. Bilgisayardaki görsel kontrol panelini açarak 35+ müzik modunu ve Sinema modunu yönetebilirsin.',
                    features: [
                        { title: '3-Bant FFT', sub: 'Bas, Mid, Tiz ayrımı' },
                        { title: 'Sinema Modu', sub: '4096 FFT film skoru' },
                        { title: 'Otomatik AGC', sub: 'Dengeli ses tepkisi' },
                    ],
                    commands: [
                        { tag: 'PC PANEL', cmd: 'python esp32/music_send.py' },
                    ],
                },
                ambilight: {
                    badge: 'EKRAN SENKRONU · UDP 4210',
                    desc: 'ESP32 ekran kenar renklerini dinliyor. Film veya oyun sırasında monitöründeki renkler düşük gecikmeyle şeride yansıtılır.',
                    features: [
                        { title: 'Canlı Yakalama', sub: 'Kenar piksel analizi' },
                        { title: '60 FPS Akış', sub: 'Düşük gecikme UDP' },
                        { title: 'Yumuşak Geçiş', sub: 'Göz yormayan filtre' },
                    ],
                    commands: [
                        { tag: 'PC EKRAN', cmd: 'python esp32/ambilight_send.py' },
                    ],
                },
                keyboard: {
                    badge: 'KLAVYE & FARE · UDP 4210',
                    desc: 'ESP32 canlı UDP akışını dinliyor. Bilgisayardan klavye kontrol panelini çalıştırdığında her tuş vuruşu ve tıklama şeride yansır.',
                    features: [
                        { title: 'Tuş Konumu', sub: 'Sol / orta / sağ eşleme' },
                        { title: '6 Efekt', sub: 'Ripple, Meteor, Isı' },
                        { title: 'Fare Tepkisi', sub: 'Tıklamada vurgu' },
                    ],
                    commands: [
                        { tag: 'PC PANEL', cmd: 'python esp32/keyboard_ripple.py' },
                    ],
                },
            }[activeItem.id];

            return (
                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.infoPanel}>
                    <View style={[styles.liveBanner, { backgroundColor: hexToRgba(activeItem.accent, 0.12) }]}>
                        <View style={styles.liveRow}>
                            <View style={[styles.liveDot, { backgroundColor: activeItem.accent }]} />
                            <Text style={[styles.liveLabel, { color: activeItem.accent }]}>{modeMeta.badge}</Text>
                        </View>
                        <Text style={styles.infoDesc}>{modeMeta.desc}</Text>
                    </View>

                    <View style={styles.streamSliderCard}>
                        <BrightnessSlider
                            initialValue={status.brightness ?? 255}
                            onValueChange={(val) => applyUpdate({ brightness: val })}
                        />
                    </View>

                    {activeItem.id !== 'f1' && (
                        <View style={styles.featureGrid}>
                            {modeMeta.features.map((feat) => (
                                <View key={feat.title} style={styles.featureCard}>
                                    <Text style={styles.featureTitle}>{feat.title}</Text>
                                    <Text style={styles.featureSub}>{feat.sub}</Text>
                                </View>
                            ))}
                        </View>
                    )}

                    <View style={styles.cmdList}>
                        <Text style={styles.metricLabel}>BİLGİSAYAR KOMUTU</Text>
                        {modeMeta.commands.map((item) => (
                            <View key={item.tag} style={styles.cmdRow}>
                                <View style={[styles.cmdTag, { backgroundColor: hexToRgba(activeItem.accent, 0.18) }]}>
                                    <Text style={[styles.cmdTagText, { color: activeItem.accent }]}>{item.tag}</Text>
                                </View>
                                <Text style={styles.codeText} selectable>
                                    {item.cmd}
                                </Text>
                            </View>
                        ))}
                    </View>
                </ScrollView>
            );
        }

        if (activeItem.id === 'soundboard') {
            return (
                <View style={styles.djGrid}>
                    {DJ_PADS.map((pad) => (
                        <DjPadButton key={pad.id} pad={pad} onTrigger={handleDJAction} />
                    ))}
                </View>
            );
        }

        if (activeItem.id === 'tilt') {
            const normX = (tiltData.x + 1) / 2; // 0..1
            const indicatorLeft = Math.max(0, Math.min(tiltBarWidth - 28, normX * (tiltBarWidth - 28)));
            const angleDeg = Math.round(tiltData.x * 90);

            return (
                <View style={styles.infoPanel}>
                    <Text style={styles.infoDesc}>
                        {Platform.OS === 'web'
                            ? 'İvmeölçer sensörü tarayıcıda desteklenmiyor. Bu modu telefondan test edebilirsin.'
                            : 'Telefonu sağa veya sola eğerek LED şeridindeki ışık pozisyonunu kontrol et.'}
                    </Text>

                    {/* Anlık Eğim Göstergesi */}
                    <View style={styles.tiltGaugeCard}>
                        <View style={styles.tiltGaugeHeader}>
                            <Text style={styles.metricLabel}>CANLI EĞİM</Text>
                            <Text style={styles.tiltAngle}>{angleDeg > 0 ? `+${angleDeg}°` : `${angleDeg}°`}</Text>
                        </View>
                        <View
                            style={styles.tiltTrack}
                            onLayout={(e) => setTiltBarWidth(e.nativeEvent.layout.width)}
                        >
                            <View style={styles.tiltCenterMark} />
                            {tiltBarWidth > 0 && (
                                <View
                                    style={[
                                        styles.tiltBubble,
                                        {
                                            left: indicatorLeft,
                                            backgroundColor: activeItem.accent,
                                            shadowColor: activeItem.accent,
                                        },
                                    ]}
                                />
                            )}
                        </View>
                        <View style={styles.tiltEndsRow}>
                            <Text style={styles.tiltEndLabel}>SOL</Text>
                            <Text style={styles.tiltEndLabel}>MERKEZ</Text>
                            <Text style={styles.tiltEndLabel}>SAĞ</Text>
                        </View>
                    </View>

                    <View style={styles.telemetryPair}>
                        <View style={styles.metricBox}>
                            <Text style={styles.metricLabel}>X EKSENİ</Text>
                            <Text style={styles.metricVal}>{tiltData.x.toFixed(2)}</Text>
                        </View>
                        <View style={styles.metricBox}>
                            <Text style={styles.metricLabel}>Y EKSENİ</Text>
                            <Text style={styles.metricVal}>{tiltData.y.toFixed(2)}</Text>
                        </View>
                    </View>
                </View>
            );
        }

        if (activeItem.id === 'shake') {
            const rotateInterp = shakeAnim.interpolate({
                inputRange: [-1, 1],
                outputRange: ['-16deg', '16deg'],
            });

            return (
                <View style={styles.infoPanel}>
                    <View style={styles.shakeHero}>
                        <Animated.View
                            style={[
                                styles.shakeIconCircle,
                                {
                                    backgroundColor: hexToRgba(lastShakeItem?.color || activeItem.accent, 0.16),
                                    transform: [{ rotate: rotateInterp }],
                                },
                            ]}
                        >
                            <MaterialIcons
                                name="vibration"
                                size={34}
                                color={lastShakeItem?.color || activeItem.accent}
                            />
                        </Animated.View>
                        <Text style={styles.shakeHint}>
                            {Platform.OS === 'web'
                                ? 'Sallama sensörü mobilde çalışır; aşağıdan test edebilirsin.'
                                : 'Telefonu salla veya butona dokun'}
                        </Text>
                    </View>

                    <Animated.View
                        style={[
                            styles.shakeSelectedCard,
                            { transform: [{ scale: shakeResultScale }] },
                        ]}
                    >
                        <View style={styles.shakeSelectedTop}>
                            <View
                                style={[
                                    styles.shakeColorDot,
                                    { backgroundColor: lastShakeItem?.color || activeItem.accent },
                                ]}
                            />
                            <Text style={styles.shakeTypeBadge}>
                                {(lastShakeItem?.typeLabel || 'HAZIR').toUpperCase()}
                            </Text>
                        </View>
                        <Text style={styles.shakeSelectedName}>
                            {lastShakeItem?.name || 'Henüz seçilmedi'}
                        </Text>
                    </Animated.View>

                    <TouchableOpacity
                        style={[styles.primaryBtn, { backgroundColor: activeItem.accent }]}
                        onPress={triggerRandomShake}
                    >
                        <Text style={styles.primaryBtnText}>Rastgele Değiştir</Text>
                    </TouchableOpacity>
                </View>
            );
        }

        if (activeItem.id === 'ping_pong') {
            return (
                <View style={styles.pongWrapper}>
                    <View style={styles.segmentWrap}>
                        {[
                            { id: 'single', label: 'Tek Kişilik' },
                            { id: 'multi', label: '2 Kişilik' },
                        ].map((m) => {
                            const active = pongMode === m.id;
                            return (
                                <TouchableOpacity
                                    key={m.id}
                                    onPress={() => {
                                        setPongMode(m.id);
                                        LedService.updateStatus({ mode: 'ping_pong', ping_pong_mode: m.id });
                                    }}
                                    style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                                >
                                    <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                                        {m.label}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    {pongMode === 'single' ? (
                        <View style={styles.metricBox}>
                            <Text style={styles.metricLabel}>SKOR</Text>
                            <Text style={styles.metricVal}>{status.ping_pong_score ?? 0}</Text>
                        </View>
                    ) : (
                        <View style={styles.telemetryPair}>
                            <View style={styles.metricBox}>
                                <Text style={styles.metricLabel}>OYUNCU 1</Text>
                                <Text style={styles.metricVal}>{status.p1_score ?? 0}</Text>
                            </View>
                            <View style={styles.metricBox}>
                                <Text style={styles.metricLabel}>OYUNCU 2</Text>
                                <Text style={styles.metricVal}>{status.p2_score ?? 0}</Text>
                            </View>
                        </View>
                    )}

                    {pongMode === 'multi' && (
                        <View style={styles.powerupRow}>
                            {[1, 2].map((p) => (
                                <TouchableOpacity
                                    key={p}
                                    onPress={() => setPongPlayer(p)}
                                    style={[
                                        styles.powerupBtn,
                                        pongPlayer === p && {
                                            backgroundColor: hexToRgba(activeItem.accent, 0.24),
                                        },
                                    ]}
                                >
                                    <Text style={styles.powerupText}>Oyuncu {p}</Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                    )}

                    <View style={styles.paddleBtnArea}>
                        <Animated.View style={{ transform: [{ scale: pongBtnScale }] }}>
                            <TouchableOpacity
                                activeOpacity={0.95}
                                onPressIn={handlePongPressIn}
                                onPressOut={handlePongPressOut}
                                style={styles.paddleHitOuter}
                            >
                                <View style={[styles.paddleHitInner, { backgroundColor: activeItem.accent }]}>
                                    <FontAwesome5 name="table-tennis" size={26} color="#08090C" />
                                    <Text style={styles.hitBtnText}>
                                        {pongMode === 'single' ? 'VUR' : `P${pongPlayer} VUR`}
                                    </Text>
                                </View>
                            </TouchableOpacity>
                        </Animated.View>
                    </View>

                    {pongMode === 'single' ? (
                        <View style={styles.powerupRow}>
                            <TouchableOpacity
                                style={styles.powerupBtn}
                                onPress={() =>
                                    LedService.updateStatus({
                                        ping_pong_powerup: 'shield',
                                        powerup_timestamp: Date.now(),
                                    })
                                }
                            >
                                <MaterialIcons name="security" size={16} color="#00E5FF" />
                                <Text style={styles.powerupText}>Kalkan</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={styles.powerupBtn}
                                onPress={() =>
                                    LedService.updateStatus({
                                        ping_pong_powerup: 'slow_mo',
                                        powerup_timestamp: Date.now(),
                                    })
                                }
                            >
                                <MaterialIcons name="hourglass-bottom" size={16} color="#9D4EDD" />
                                <Text style={styles.powerupText}>Yavaşlat</Text>
                            </TouchableOpacity>
                        </View>
                    ) : (
                        <View style={styles.powerupRow}>
                            <TouchableOpacity
                                style={styles.powerupBtn}
                                onPress={() => LedService.startMultiGame()}
                            >
                                <MaterialIcons name="play-arrow" size={18} color="#00E676" />
                                <Text style={styles.powerupText}>Başlat</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={styles.powerupBtn}
                                onPress={() => LedService.resetMultiGame()}
                            >
                                <MaterialIcons name="refresh" size={16} color={THEME.text.secondary} />
                                <Text style={styles.powerupText}>Sıfırla</Text>
                            </TouchableOpacity>
                        </View>
                    )}

                    <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.pongColorRow}
                    >
                        {PONG_COLORS.map((c) => {
                            const selected = (status.ping_pong_color_mode || 'dynamic') === c.id;
                            return (
                                <TouchableOpacity
                                    key={c.id}
                                    onPress={() => LedService.updateStatus({ ping_pong_color_mode: c.id })}
                                    style={[
                                        styles.pongColorChip,
                                        selected && { backgroundColor: hexToRgba(c.hex, 0.22) },
                                    ]}
                                >
                                    <View style={[styles.pongColorDot, { backgroundColor: c.hex }]} />
                                    <Text style={styles.pongColorText}>{c.label}</Text>
                                </TouchableOpacity>
                            );
                        })}
                    </ScrollView>
                </View>
            );
        }

        return null;
    };

    const isTallModal =
        selectedId === 'ping_pong' ||
        selectedId === 'f1' ||
        selectedId === 'music' ||
        selectedId === 'ambilight' ||
        selectedId === 'keyboard';

    return (
        <View style={[styles.container, { paddingTop: insets.top }]}>
            <AmbientGlow color={accentColor} alpha={0.12} height={200} />

            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.scrollContent}
            >
                <View style={styles.header}>
                    <Text style={styles.title}>Etkileşimler</Text>
                    <Text style={styles.subtitle}>Canlı senkronizasyon, sensörler ve oyun</Text>
                </View>

                <View style={styles.list}>
                    {INTERACTIONS.map((item) => {
                        const isModeActive =
                            (item.id === 'f1' && status.mode === 'f1') ||
                            (item.id === 'music' && status.mode === 'music') ||
                            (item.id === 'ambilight' && status.mode === 'ambilight') ||
                            (item.id === 'soundboard' && status.mode === 'dj') ||
                            (item.id === 'tilt' && status.mode === 'gyro') ||
                            (item.id === 'ping_pong' && status.mode === 'ping_pong');

                        return (
                            <TouchableOpacity
                                key={item.id}
                                activeOpacity={0.82}
                                onPress={() => handleOpenInteraction(item)}
                                style={[
                                    styles.card,
                                    isModeActive && {
                                        backgroundColor: hexToRgba(item.accent, 0.14),
                                    },
                                ]}
                            >
                                <View
                                    style={[
                                        styles.iconBox,
                                        { backgroundColor: hexToRgba(item.accent, 0.14) },
                                    ]}
                                >
                                    {item.iconType === 'FontAwesome5' ? (
                                        <FontAwesome5 name={item.icon} size={18} color={item.accent} />
                                    ) : (
                                        <MaterialIcons name={item.icon} size={20} color={item.accent} />
                                    )}
                                </View>

                                <View style={styles.cardBody}>
                                    <Text style={styles.cardTitle}>{item.name}</Text>
                                    <Text style={styles.cardDesc} numberOfLines={1}>
                                        {item.description}
                                    </Text>
                                </View>

                                <MaterialIcons
                                    name="chevron-right"
                                    size={20}
                                    color={isModeActive ? item.accent : THEME.text.muted}
                                />
                            </TouchableOpacity>
                        );
                    })}
                </View>
            </ScrollView>

            <Modal
                visible={!!selectedId}
                transparent
                animationType="fade"
                onRequestClose={closeModal}
            >
                <Pressable style={styles.modalBackdrop} onPress={closeModal}>
                    <Animated.View
                        style={[
                            styles.modalSheet,
                            isTallModal && { minHeight: height * 0.82, maxHeight: height * 0.93 },
                            { transform: [{ translateY: modalSlideAnim }] },
                        ]}
                    >
                        <Pressable style={{ flex: 1 }} onPress={(e) => e.stopPropagation()}>
                            <View style={styles.handle} />
                            {activeItem && (
                                <>
                                    <View style={styles.sheetHeader}>
                                        <View>
                                            <Text style={styles.sheetTitle}>{activeItem.name}</Text>
                                            <Text style={styles.sheetSub}>{activeItem.description}</Text>
                                        </View>
                                        <TouchableOpacity
                                            onPress={closeModal}
                                            style={styles.closeBtn}
                                        >
                                            <MaterialIcons name="close" size={18} color={THEME.text.secondary} />
                                        </TouchableOpacity>
                                    </View>
                                    <ScrollView showsVerticalScrollIndicator={false}>
                                        {renderModalBody()}
                                    </ScrollView>
                                </>
                            )}
                        </Pressable>
                    </Animated.View>
                </Pressable>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: THEME.bg.canvas,
    },
    ambientGlow: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: 200,
    },
    scrollContent: {
        paddingHorizontal: THEME.layout.screenPadding,
        paddingTop: 14,
        paddingBottom: 120,
    },
    header: {
        marginBottom: 18,
    },
    title: {
        fontFamily: THEME.fonts.bold,
        fontSize: 26,
        color: THEME.text.primary,
    },
    subtitle: {
        fontFamily: THEME.fonts.regular,
        fontSize: 12,
        color: THEME.text.secondary,
        marginTop: 2,
    },
    list: {
        gap: 10,
    },
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: THEME.bg.surface,
        borderRadius: THEME.radius.lg,
        padding: 14,
    },
    iconBox: {
        width: 42,
        height: 42,
        borderRadius: 13,
        justifyContent: 'center',
        alignItems: 'center',
        marginRight: 14,
    },
    cardBody: {
        flex: 1,
        marginRight: 8,
    },
    cardTitle: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 15,
        color: THEME.text.primary,
    },
    cardDesc: {
        fontFamily: THEME.fonts.regular,
        fontSize: 12,
        color: THEME.text.secondary,
        marginTop: 2,
    },
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.74)',
        justifyContent: 'flex-end',
    },
    modalSheet: {
        backgroundColor: THEME.bg.surface,
        borderTopLeftRadius: 26,
        borderTopRightRadius: 26,
        paddingHorizontal: 18,
        paddingTop: 12,
        paddingBottom: 30,
        minHeight: height * 0.62,
        maxHeight: height * 0.88,
    },
    handle: {
        width: 38,
        height: 4,
        borderRadius: 2,
        backgroundColor: 'rgba(255,255,255,0.16)',
        alignSelf: 'center',
        marginBottom: 18,
    },
    sheetHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 18,
    },
    sheetTitle: {
        fontFamily: THEME.fonts.bold,
        fontSize: 20,
        color: THEME.text.primary,
    },
    sheetSub: {
        fontFamily: THEME.fonts.regular,
        fontSize: 12,
        color: THEME.text.secondary,
        marginTop: 2,
    },
    closeBtn: {
        width: 32,
        height: 32,
        borderRadius: 10,
        backgroundColor: THEME.bg.elevated,
        justifyContent: 'center',
        alignItems: 'center',
    },
    infoPanel: {
        gap: 12,
        paddingBottom: 16,
    },
    liveBanner: {
        borderRadius: 18,
        padding: 14,
        gap: 8,
    },
    liveRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    liveDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
    },
    liveLabel: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 11,
        letterSpacing: 1.2,
    },
    infoDesc: {
        fontFamily: THEME.fonts.regular,
        fontSize: 13,
        color: THEME.text.secondary,
        lineHeight: 19,
    },
    streamSliderCard: {
        backgroundColor: THEME.bg.elevated,
        borderRadius: 16,
        paddingHorizontal: 14,
        paddingVertical: 6,
    },
    featureGrid: {
        flexDirection: 'row',
        gap: 8,
    },
    featureCard: {
        flex: 1,
        backgroundColor: THEME.bg.elevated,
        borderRadius: 14,
        padding: 12,
    },
    featureTitle: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 12,
        color: THEME.text.primary,
    },
    featureSub: {
        fontFamily: THEME.fonts.regular,
        fontSize: 10,
        color: THEME.text.muted,
        marginTop: 3,
        lineHeight: 14,
    },
    cmdList: {
        gap: 8,
        marginTop: 2,
    },
    cmdRow: {
        backgroundColor: '#0A0B0F',
        borderRadius: 14,
        padding: 12,
        gap: 6,
    },
    cmdTag: {
        alignSelf: 'flex-start',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 7,
    },
    cmdTagText: {
        fontFamily: THEME.fonts.bold,
        fontSize: 10,
        letterSpacing: 0.8,
    },
    codeBox: {
        backgroundColor: '#0A0B0F',
        borderRadius: 12,
        padding: 14,
    },
    codeText: {
        fontFamily: THEME.fonts.medium,
        fontSize: 12,
        color: THEME.text.primary,
        lineHeight: 18,
    },
    djGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 10,
        paddingBottom: 16,
    },
    djPadWrap: {
        width: '48.4%',
    },
    djPad: {
        backgroundColor: THEME.bg.elevated,
        borderRadius: 16,
        paddingVertical: 22,
        paddingHorizontal: 16,
        alignItems: 'center',
        gap: 12,
        overflow: 'hidden',
    },
    djIconBox: {
        width: 48,
        height: 48,
        borderRadius: 15,
        justifyContent: 'center',
        alignItems: 'center',
    },
    djPadName: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 14,
        color: THEME.text.primary,
    },
    tiltGaugeCard: {
        backgroundColor: THEME.bg.elevated,
        borderRadius: 16,
        padding: 16,
        gap: 10,
    },
    tiltGaugeHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    tiltAngle: {
        fontFamily: THEME.fonts.bold,
        fontSize: 16,
        color: THEME.text.primary,
        fontVariant: ['tabular-nums'],
    },
    tiltTrack: {
        height: 28,
        backgroundColor: '#0A0B0F',
        borderRadius: 14,
        justifyContent: 'center',
        position: 'relative',
    },
    tiltCenterMark: {
        position: 'absolute',
        left: '50%',
        width: 2,
        height: 16,
        marginLeft: -1,
        backgroundColor: 'rgba(255,255,255,0.2)',
    },
    tiltBubble: {
        position: 'absolute',
        width: 28,
        height: 20,
        borderRadius: 10,
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.7,
        shadowRadius: 8,
    },
    tiltEndsRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
    },
    tiltEndLabel: {
        fontFamily: THEME.fonts.medium,
        fontSize: 10,
        color: THEME.text.muted,
        letterSpacing: 1,
    },
    telemetryPair: {
        flexDirection: 'row',
        gap: 10,
    },
    metricBox: {
        flex: 1,
        backgroundColor: THEME.bg.elevated,
        borderRadius: 14,
        padding: 14,
    },
    metricLabel: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 11,
        color: THEME.text.muted,
        letterSpacing: 1.2,
    },
    metricVal: {
        fontFamily: THEME.fonts.bold,
        fontSize: 20,
        color: THEME.text.primary,
        marginTop: 4,
        fontVariant: ['tabular-nums'],
    },
    shakeHero: {
        alignItems: 'center',
        paddingVertical: 14,
        gap: 10,
    },
    shakeIconCircle: {
        width: 72,
        height: 72,
        borderRadius: 24,
        justifyContent: 'center',
        alignItems: 'center',
    },
    shakeHint: {
        fontFamily: THEME.fonts.regular,
        fontSize: 12,
        color: THEME.text.secondary,
    },
    shakeSelectedCard: {
        backgroundColor: THEME.bg.elevated,
        borderRadius: 16,
        padding: 16,
        gap: 6,
    },
    shakeSelectedTop: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    shakeColorDot: {
        width: 10,
        height: 10,
        borderRadius: 5,
    },
    shakeTypeBadge: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 10,
        color: THEME.text.muted,
        letterSpacing: 1.2,
    },
    shakeSelectedName: {
        fontFamily: THEME.fonts.bold,
        fontSize: 20,
        color: THEME.text.primary,
    },
    primaryBtn: {
        height: 50,
        borderRadius: 14,
        justifyContent: 'center',
        alignItems: 'center',
    },
    primaryBtnText: {
        fontFamily: THEME.fonts.bold,
        fontSize: 14,
        color: '#08090C',
    },
    pongWrapper: {
        gap: 14,
        paddingBottom: 14,
    },
    segmentWrap: {
        flexDirection: 'row',
        backgroundColor: '#0A0B0F',
        borderRadius: 12,
        padding: 4,
    },
    segmentBtn: {
        flex: 1,
        height: 36,
        borderRadius: 8,
        justifyContent: 'center',
        alignItems: 'center',
    },
    segmentBtnActive: {
        backgroundColor: THEME.bg.elevated,
    },
    segmentText: {
        fontFamily: THEME.fonts.medium,
        fontSize: 12,
        color: THEME.text.secondary,
    },
    segmentTextActive: {
        color: THEME.text.primary,
        fontFamily: THEME.fonts.semibold,
    },
    tableSurface: {
        height: 150,
        backgroundColor: '#0B231C',
        borderRadius: 18,
        justifyContent: 'center',
        alignItems: 'center',
        overflow: 'hidden',
        position: 'relative',
    },
    tableCenterLine: {
        position: 'absolute',
        left: 16,
        right: 16,
        height: 2,
        backgroundColor: 'rgba(255,255,255,0.12)',
    },
    tableNet: {
        position: 'absolute',
        top: 12,
        bottom: 12,
        width: 3,
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    netDash: {
        width: 3,
        height: 10,
        borderRadius: 1.5,
        backgroundColor: 'rgba(255,255,255,0.45)',
    },
    paddleLeft: {
        position: 'absolute',
        left: 14,
        width: 6,
        height: 44,
        borderRadius: 3,
        backgroundColor: '#FF6D00',
    },
    paddleRight: {
        position: 'absolute',
        right: 14,
        width: 6,
        height: 44,
        borderRadius: 3,
        backgroundColor: '#00E5FF',
    },
    pingPongBall: {
        width: 14,
        height: 14,
        borderRadius: 7,
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.9,
        shadowRadius: 8,
        elevation: 4,
    },
    tableScoreSingle: {
        position: 'absolute',
        top: 12,
        alignItems: 'center',
    },
    tableScoreMulti: {
        position: 'absolute',
        top: 12,
        left: 24,
        right: 24,
        flexDirection: 'row',
        justifyContent: 'space-between',
    },
    tablePlayerScore: {
        alignItems: 'center',
    },
    tableScoreLabel: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 10,
        color: 'rgba(255,255,255,0.55)',
        letterSpacing: 1.4,
    },
    tableScoreNum: {
        fontFamily: THEME.fonts.bold,
        fontSize: 22,
        color: '#F4F5F7',
        fontVariant: ['tabular-nums'],
    },
    paddleBtnArea: {
        alignItems: 'center',
        paddingVertical: 6,
    },
    paddleHitOuter: {
        width: 128,
        height: 128,
        borderRadius: 64,
        backgroundColor: 'rgba(255, 109, 0, 0.16)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    paddleHitInner: {
        width: 104,
        height: 104,
        borderRadius: 52,
        justifyContent: 'center',
        alignItems: 'center',
        gap: 6,
        shadowColor: '#FF6D00',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.45,
        shadowRadius: 14,
        elevation: 8,
    },
    hitBtnText: {
        fontFamily: THEME.fonts.bold,
        fontSize: 15,
        color: '#08090C',
        letterSpacing: 1.2,
    },
    powerupRow: {
        flexDirection: 'row',
        gap: 10,
    },
    powerupBtn: {
        flex: 1,
        height: 42,
        borderRadius: 12,
        backgroundColor: THEME.bg.elevated,
        flexDirection: 'row',
        gap: 6,
        justifyContent: 'center',
        alignItems: 'center',
    },
    powerupText: {
        fontFamily: THEME.fonts.medium,
        fontSize: 12,
        color: THEME.text.primary,
    },
    pongColorRow: {
        gap: 8,
        paddingTop: 2,
    },
    pongColorChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: THEME.bg.elevated,
        borderRadius: 999,
        paddingHorizontal: 12,
        paddingVertical: 7,
    },
    pongColorDot: {
        width: 10,
        height: 10,
        borderRadius: 5,
    },
    pongColorText: {
        fontFamily: THEME.fonts.medium,
        fontSize: 11,
        color: THEME.text.secondary,
    },
});
