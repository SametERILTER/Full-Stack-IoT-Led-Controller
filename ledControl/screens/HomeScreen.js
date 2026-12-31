import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    Alert,
    Modal,
    Pressable,
    TextInput,
    Animated,
    Dimensions,
    KeyboardAvoidingView,
    Platform,
} from 'react-native';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useLed } from '../context/LedContext';
import { MODE_LABELS, QUICK_SCENES, COLORS, ANIMATIONS, GRADIENTS } from '../constants/ledConfig';
import { THEME, hexToRgba, isLightHex, rgbToHex } from '../constants/theme';
import BrightnessSlider from '../components/BrightnessSlider';
import LedStripPreview from '../components/LedStripPreview';
import ColorPicker from '../components/ColorPicker';
import AmbientGlow from '../components/AmbientGlow';

const { height } = Dimensions.get('window');

const TIMER_OPTIONS = [
    { minutes: 15, label: '15 dk' },
    { minutes: 30, label: '30 dk' },
    { minutes: 60, label: '1 sa' },
];

export default function HomeScreen() {
    const insets = useSafeAreaInsets();
    const {
        status,
        latency,
        isConnected,
        accentColor,
        favoriteIds,
        customScenes,
        saveCustomScene,
        deleteCustomScene,
        pomodoroConfig,
        pomodoroRun,
        savePomodoroConfig,
        startPomodoro,
        stopPomodoro,
        updateLocalStatus,
        applyUpdate,
    } = useLed();
    const favoriteAnimations = ANIMATIONS.filter((a) => favoriteIds.includes(a.id));
    const [sleepRemainingSec, setSleepRemainingSec] = useState(null);
    const [saveModalVisible, setSaveModalVisible] = useState(false);
    const [sceneName, setSceneName] = useState('');
    const saveSlideAnim = useRef(new Animated.Value(height)).current;

    const [pomoModalVisible, setPomoModalVisible] = useState(false);
    const [draftPomo, setDraftPomo] = useState(pomodoroConfig);
    const pomoSlideAnim = useRef(new Animated.Value(height)).current;

    const openPomoModal = () => {
        setDraftPomo(pomodoroConfig);
        setPomoModalVisible(true);
        pomoSlideAnim.setValue(height);
        Animated.spring(pomoSlideAnim, {
            toValue: 0,
            useNativeDriver: true,
            tension: 65,
            friction: 11,
        }).start();
    };

    const closePomoModal = () => {
        Animated.timing(pomoSlideAnim, {
            toValue: height,
            duration: 240,
            useNativeDriver: true,
        }).start(() => setPomoModalVisible(false));
    };

    const handleStartFromModal = () => {
        startPomodoro(draftPomo);
        closePomoModal();
    };

    const openSaveModal = () => {
        setSceneName('');
        setSaveModalVisible(true);
        saveSlideAnim.setValue(height);
        Animated.spring(saveSlideAnim, {
            toValue: 0,
            useNativeDriver: true,
            tension: 65,
            friction: 11,
        }).start();
    };

    const closeSaveModal = () => {
        Animated.timing(saveSlideAnim, {
            toValue: height,
            duration: 240,
            useNativeDriver: true,
        }).start(() => setSaveModalVisible(false));
    };

    const handleConfirmSaveScene = () => {
        saveCustomScene(sceneName);
        closeSaveModal();
    };

    useEffect(() => {
        if (sleepRemainingSec === null) return undefined;
        if (sleepRemainingSec <= 0) {
            setSleepRemainingSec(null);
            applyUpdate({ power: false });
            return undefined;
        }
        const timer = setTimeout(() => {
            setSleepRemainingSec((prev) => (prev !== null ? prev - 1 : null));
        }, 1000);
        return () => clearTimeout(timer);
    }, [sleepRemainingSec, applyUpdate]);

    const formatTimer = (sec) => {
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    };

    const handlePowerToggle = async () => {
        const next = !status.power;
        const ok = await applyUpdate({ power: next });
        if (!ok) {
            updateLocalStatus({ power: !next });
            Alert.alert('Bağlantı Hatası', 'ESP32 durumuna ulaşılamadı.');
        }
    };

    const handleScenePress = async (scene) => {
        const ok = await applyUpdate(scene.payload);
        if (!ok) {
            Alert.alert('Bağlantı Hatası', 'Sahne uygulanamadı.');
        }
    };

    const activeHex = status.color
        ? rgbToHex(status.color.r, status.color.g, status.color.b)
        : '#FFFFFF';
    const brightnessPercent = Math.round(((status.brightness ?? 255) / 255) * 100);
    const speedPercent = Math.round(((status.speed ?? 128) / 255) * 100);
    const activeAnimObj = ANIMATIONS.find((a) => a.id === status.active_animation);
    const activeGradObj = GRADIENTS.find((g) => g.theme === status.gradient_theme);

    const sceneEffectDetail =
        status.mode === 'animation'
            ? activeAnimObj?.name || status.active_animation
            : status.mode === 'solid'
            ? activeHex
            : status.mode === 'gradient'
            ? activeGradObj?.name || 'Renk Geçişi'
            : status.mode === 'custom_gradient'
            ? '3 Renk Özel'
            : MODE_LABELS[status.mode] || status.mode;

    const activeModeName = MODE_LABELS[status.mode] || status.mode;
    const powerIconColor = status.power
        ? isLightHex(accentColor)
            ? '#08090C'
            : '#F4F5F7'
        : THEME.text.secondary;

    return (
        <View style={[styles.container, { paddingTop: insets.top }]}>
            <AmbientGlow
                color={status.power ? accentColor : '#FFFFFF'}
                alpha={status.power ? 0.16 : 0.03}
                height={240}
            />

            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.scrollContent}
            >
                {/* Üst Başlık */}
                <View style={styles.header}>
                    <Text style={styles.brand}>Led Paneli</Text>

                    <View style={styles.statusChip}>
                        <View
                            style={[
                                styles.statusDot,
                                { backgroundColor: isConnected ? THEME.status.success : THEME.status.danger },
                            ]}
                        />
                        <Text style={styles.statusText}>
                            {isConnected ? (latency ? `${latency} ms` : 'Çevrimiçi') : 'Bağlantı Yok'}
                        </Text>
                    </View>
                </View>

                {/* Ana Güç ve Canlı Şerit Önizleme Kartı */}
                <View style={styles.heroCard}>
                    <View style={styles.heroTopRow}>
                        <View style={styles.heroInfo}>
                            <Text style={styles.heroEyebrow}>DURUM</Text>
                            <Text style={styles.heroTitle}>
                                {status.power ? activeModeName : 'Işıklar Kapalı'}
                            </Text>
                            <Text style={styles.heroMeta}>
                                {status.power ? `Parlaklık %${brightnessPercent}` : 'Bekleme modunda'}
                            </Text>
                        </View>

                        <TouchableOpacity
                            activeOpacity={0.85}
                            onPress={handlePowerToggle}
                            style={[
                                styles.powerButton,
                                {
                                    backgroundColor: status.power ? accentColor : THEME.bg.elevated,
                                    shadowColor: accentColor,
                                    shadowOpacity: status.power ? 0.45 : 0,
                                },
                            ]}
                        >
                            <Ionicons name="power" size={24} color={powerIconColor} />
                        </TouchableOpacity>
                    </View>

                    <LedStripPreview status={status} />
                </View>

                {/* Parlaklık Kontrolü */}
                <View style={styles.sectionCard}>
                    <BrightnessSlider
                        initialValue={status.brightness ?? 255}
                        onValueChange={(val) => applyUpdate({ brightness: val })}
                    />
                </View>

                {/* Hızlı Sahneler */}
                <View style={styles.sectionHeader}>
                    <Text style={styles.sectionTitle}>HIZLI SAHNELER</Text>
                    <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={openSaveModal}
                        style={styles.saveScenePill}
                    >
                        <MaterialIcons name="add" size={14} color={THEME.text.primary} />
                        <Text style={styles.saveScenePillText}>Sahne Kaydet</Text>
                    </TouchableOpacity>
                </View>

                <View style={styles.scenesGrid}>
                    {[...customScenes, ...QUICK_SCENES].map((scene) => {
                        const isCustom = scene.id.startsWith('custom_');
                        const isActive =
                            status.power &&
                            status.mode === scene.payload.mode &&
                            (!scene.payload.active_animation ||
                                status.active_animation === scene.payload.active_animation) &&
                            (!isCustom || (status.brightness ?? 255) === scene.payload.brightness);

                        return (
                            <TouchableOpacity
                                key={scene.id}
                                activeOpacity={0.8}
                                onPress={() => handleScenePress(scene)}
                                style={[
                                    styles.sceneCard,
                                    isActive && {
                                        backgroundColor: hexToRgba(scene.color, 0.14),
                                    },
                                ]}
                            >
                                <View style={styles.sceneTop}>
                                    <View
                                        style={[
                                            styles.sceneDot,
                                            {
                                                backgroundColor: scene.color,
                                                shadowColor: scene.color,
                                            },
                                        ]}
                                    />
                                    <View style={styles.sceneTopRight}>
                                        {isActive && (
                                            <MaterialIcons name="check" size={16} color={scene.color} />
                                        )}
                                        {isCustom && (
                                            <TouchableOpacity
                                                onPress={() => deleteCustomScene(scene.id)}
                                                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                            >
                                                <MaterialIcons name="close" size={15} color={THEME.text.muted} />
                                            </TouchableOpacity>
                                        )}
                                    </View>
                                </View>
                                <Text style={styles.sceneName} numberOfLines={1}>
                                    {scene.name}
                                </Text>
                                <Text style={styles.sceneSub} numberOfLines={1}>
                                    {scene.subtitle}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>

                {/* Hızlı Renkler */}
                <View style={[styles.sectionHeader, { marginTop: 22 }]}>
                    <Text style={styles.sectionTitle}>HIZLI RENKLER</Text>
                </View>

                <View style={styles.quickColorCard}>
                    {COLORS.slice(0, 8).map((c) => {
                        const isColorActive = status.power && status.mode === 'solid' && activeHex === c.hex;
                        return (
                            <TouchableOpacity
                                key={c.id}
                                activeOpacity={0.8}
                                onPress={() =>
                                    applyUpdate({
                                        power: true,
                                        mode: 'solid',
                                        color: {
                                            r: parseInt(c.hex.slice(1, 3), 16),
                                            g: parseInt(c.hex.slice(3, 5), 16),
                                            b: parseInt(c.hex.slice(5, 7), 16),
                                        },
                                    })
                                }
                                style={[
                                    styles.quickColorRing,
                                    isColorActive && { backgroundColor: hexToRgba(c.hex, 0.28) },
                                ]}
                            >
                                <View style={[styles.quickColorDot, { backgroundColor: c.hex }]} />
                            </TouchableOpacity>
                        );
                    })}
                </View>

                {/* Favori Animasyonlar */}
                <View style={[styles.sectionHeader, { marginTop: 22 }]}>
                    <Text style={styles.sectionTitle}>FAVORİ ANİMASYONLAR</Text>
                </View>

                {favoriteAnimations.length === 0 ? (
                    <View style={styles.emptyFavCard}>
                        <Text style={styles.emptyFavText}>
                            Animasyonlar sayfasından yıldız simgesine dokunarak favori ekleyebilirsin.
                        </Text>
                    </View>
                ) : (
                    <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.favRow}
                    >
                        {favoriteAnimations.map((anim) => {
                            const animColor = anim.colors?.[0] || accentColor;
                            const isAnimActive =
                                status.power &&
                                (anim.isSolid
                                    ? status.mode === 'solid'
                                    : status.mode === 'animation' && status.active_animation === anim.id);
                            return (
                                <TouchableOpacity
                                    key={anim.id}
                                    activeOpacity={0.85}
                                    onPress={() =>
                                        anim.isSolid
                                            ? applyUpdate({ power: true, mode: 'solid' })
                                            : applyUpdate({
                                                  power: true,
                                                  mode: 'animation',
                                                  active_animation: anim.id,
                                              })
                                    }
                                    style={[
                                        styles.favChip,
                                        isAnimActive && { backgroundColor: hexToRgba(animColor, 0.18) },
                                    ]}
                                >
                                    <View style={[styles.favDot, { backgroundColor: animColor }]} />
                                    <Text style={styles.favText}>{anim.name}</Text>
                                </TouchableOpacity>
                            );
                        })}
                    </ScrollView>
                )}

                {/* Uyku Zamanlayıcısı */}
                <View style={[styles.sectionHeader, { marginTop: 22 }]}>
                    <Text style={styles.sectionTitle}>UYKU ZAMANLAYICISI</Text>
                    {sleepRemainingSec !== null && (
                        <Text style={styles.sectionHint}>
                            {`Kapanıyor: ${formatTimer(sleepRemainingSec)}`}
                        </Text>
                    )}
                </View>

                <View style={styles.timerCard}>
                    {TIMER_OPTIONS.map((opt) => (
                        <TouchableOpacity
                            key={opt.minutes}
                            activeOpacity={0.85}
                            onPress={() => setSleepRemainingSec(opt.minutes * 60)}
                            style={styles.timerBtn}
                        >
                            <MaterialIcons name="timer" size={14} color={THEME.text.secondary} />
                            <Text style={styles.timerBtnText}>{opt.label}</Text>
                        </TouchableOpacity>
                    ))}
                    {sleepRemainingSec !== null && (
                        <TouchableOpacity
                            activeOpacity={0.85}
                            onPress={() => setSleepRemainingSec(null)}
                            style={[styles.timerBtn, { backgroundColor: hexToRgba(THEME.status.danger, 0.18) }]}
                        >
                            <MaterialIcons name="close" size={14} color={THEME.status.danger} />
                            <Text style={[styles.timerBtnText, { color: THEME.status.danger }]}>İptal</Text>
                        </TouchableOpacity>
                    )}
                </View>

                {/* Pomodoro Odak Sayacı */}
                <View style={[styles.sectionHeader, { marginTop: 22 }]}>
                    <Text style={styles.sectionTitle}>POMODORO ODAK SAYACI</Text>
                    <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={openPomoModal}
                        style={styles.saveScenePill}
                    >
                        <MaterialIcons name="tune" size={14} color={THEME.text.primary} />
                        <Text style={styles.saveScenePillText}>Özelleştir</Text>
                    </TouchableOpacity>
                </View>

                <View style={styles.pomoCard}>
                    <View style={styles.pomoTopRow}>
                        <View style={styles.pomoInfo}>
                            <View style={styles.pomoBadgeRow}>
                                <View
                                    style={[
                                        styles.pomoDot,
                                        {
                                            backgroundColor:
                                                pomodoroRun.active && pomodoroRun.phase === 'break'
                                                    ? '#37A5E1'
                                                    : pomodoroConfig.color,
                                        },
                                    ]}
                                />
                                <Text style={styles.pomoTitle}>
                                    {pomodoroRun.active
                                        ? `${pomodoroRun.phase === 'break' ? 'Mola' : 'Odak'} · Tur ${pomodoroRun.round}/${pomodoroConfig.rounds}`
                                        : `${pomodoroConfig.workMin} dk Odak · ${pomodoroConfig.breakMin} dk Mola`}
                                </Text>
                            </View>
                            <Text style={styles.pomoSub}>
                                {pomodoroRun.active
                                    ? `Kalan: ${formatTimer(pomodoroRun.remainingSec)}`
                                    : `${pomodoroConfig.rounds} tekrar · 58 LED ilerleme`}
                            </Text>
                        </View>

                        <TouchableOpacity
                            activeOpacity={0.85}
                            onPress={() =>
                                pomodoroRun.active ? stopPomodoro() : startPomodoro(pomodoroConfig)
                            }
                            style={[
                                styles.pomoActionBtn,
                                {
                                    backgroundColor: pomodoroRun.active
                                        ? hexToRgba(THEME.status.danger, 0.18)
                                        : THEME.bg.elevated,
                                },
                            ]}
                        >
                            <MaterialIcons
                                name={pomodoroRun.active ? 'stop' : 'play-arrow'}
                                size={18}
                                color={
                                    pomodoroRun.active
                                        ? THEME.status.danger
                                        : THEME.text.primary
                                }
                            />
                            <Text
                                style={[
                                    styles.pomoActionText,
                                    {
                                        color: pomodoroRun.active
                                            ? THEME.status.danger
                                            : THEME.text.primary,
                                    },
                                ]}
                            >
                                {pomodoroRun.active ? 'Durdur' : 'Başlat'}
                            </Text>
                        </TouchableOpacity>
                    </View>

                    {pomodoroRun.active && pomodoroRun.totalSec > 0 && (
                        <View style={styles.pomoProgressTrack}>
                            <View
                                style={[
                                    styles.pomoProgressFill,
                                    {
                                        width: `${Math.max(
                                            0,
                                            Math.min(100, (pomodoroRun.remainingSec / pomodoroRun.totalSec) * 100)
                                        )}%`,
                                        backgroundColor:
                                            pomodoroRun.phase === 'break'
                                                ? '#37A5E1'
                                                : pomodoroConfig.color,
                                    },
                                ]}
                            />
                        </View>
                    )}
                </View>
            </ScrollView>

            {/* Özel Sahne Kaydet Modalı */}
            <Modal
                visible={saveModalVisible}
                transparent
                animationType="fade"
                onRequestClose={closeSaveModal}
            >
                <Pressable style={styles.modalBackdrop} onPress={closeSaveModal}>
                    <KeyboardAvoidingView
                        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                        style={{ width: '100%' }}
                    >
                        <Animated.View
                            style={[styles.saveModalSheet, { transform: [{ translateY: saveSlideAnim }] }]}
                        >
                            <Pressable style={{ flex: 1 }} onPress={(e) => e.stopPropagation()}>
                                <View style={styles.modalHandle} />
                                <View style={styles.modalHeaderRow}>
                                    <View>
                                        <Text style={styles.modalTitle}>Özel Sahne Kaydet</Text>
                                        <Text style={styles.modalSubtitle}>
                                            Mevcut ayarların tek dokunuşluk sahne olarak saklanır
                                        </Text>
                                    </View>
                                    <TouchableOpacity onPress={closeSaveModal} style={styles.modalCloseBtn}>
                                        <MaterialIcons name="close" size={18} color={THEME.text.secondary} />
                                    </TouchableOpacity>
                                </View>

                                <ScrollView
                                    style={{ flex: 1 }}
                                    showsVerticalScrollIndicator={false}
                                    keyboardShouldPersistTaps="handled"
                                >
                                    <View style={styles.summaryGrid}>
                                        <View style={styles.summaryBox}>
                                            <Text style={styles.summaryLabel}>MOD</Text>
                                            <Text style={styles.summaryValue} numberOfLines={1}>
                                                {activeModeName}
                                            </Text>
                                        </View>

                                        <View style={styles.summaryBox}>
                                            <Text style={styles.summaryLabel}>SEÇİLİ EFEKT / RENK</Text>
                                            <View style={styles.summaryValueRow}>
                                                <View
                                                    style={[
                                                        styles.summaryDot,
                                                        { backgroundColor: accentColor },
                                                    ]}
                                                />
                                                <Text style={styles.summaryValue} numberOfLines={1}>
                                                    {sceneEffectDetail}
                                                </Text>
                                            </View>
                                        </View>

                                        <View style={styles.summaryBox}>
                                            <Text style={styles.summaryLabel}>PARLAKLIK</Text>
                                            <Text style={styles.summaryValue}>{`%${brightnessPercent}`}</Text>
                                        </View>

                                        <View style={styles.summaryBox}>
                                            <Text style={styles.summaryLabel}>HIZ</Text>
                                            <Text style={styles.summaryValue}>
                                                {status.mode === 'animation' || status.gradient_animation
                                                    ? `%${speedPercent}`
                                                    : 'Sabit'}
                                            </Text>
                                        </View>
                                    </View>

                                    <Text style={styles.inputLabel}>SAHNE ADI</Text>
                                    <TextInput
                                        value={sceneName}
                                        onChangeText={setSceneName}
                                        placeholder="Örn. Gece Filmim, Odak Işığım"
                                        placeholderTextColor={THEME.text.muted}
                                        style={styles.sceneInput}
                                        maxLength={24}
                                    />
                                </ScrollView>

                                <View style={styles.modalActions}>
                                    <TouchableOpacity onPress={closeSaveModal} style={styles.modalCancel}>
                                        <Text style={styles.modalCancelText}>İptal</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        onPress={handleConfirmSaveScene}
                                        style={[styles.modalSave, { backgroundColor: accentColor }]}
                                    >
                                        <Text
                                            style={[
                                                styles.modalSaveText,
                                                { color: isLightHex(accentColor) ? '#08090C' : '#F4F5F7' },
                                            ]}
                                        >
                                            Kaydet
                                        </Text>
                                    </TouchableOpacity>
                                </View>
                            </Pressable>
                        </Animated.View>
                    </KeyboardAvoidingView>
                </Pressable>
            </Modal>

            {/* Pomodoro Özelleştir Modalı */}
            <Modal
                visible={pomoModalVisible}
                transparent
                animationType="fade"
                onRequestClose={closePomoModal}
            >
                <Pressable style={styles.modalBackdrop} onPress={closePomoModal}>
                    <Animated.View
                        style={[styles.pomoModalSheet, { transform: [{ translateY: pomoSlideAnim }] }]}
                    >
                        <Pressable style={{ flex: 1 }} onPress={(e) => e.stopPropagation()}>
                            <View style={styles.modalHandle} />
                            <View style={styles.modalHeaderRow}>
                                <View>
                                    <Text style={styles.modalTitle}>Pomodoro Ayarları</Text>
                                    <Text style={styles.modalSubtitle}>
                                        Süre, tekrar ve çalışma LED rengini belirle
                                    </Text>
                                </View>
                                <TouchableOpacity onPress={closePomoModal} style={styles.modalCloseBtn}>
                                    <MaterialIcons name="close" size={18} color={THEME.text.secondary} />
                                </TouchableOpacity>
                            </View>

                            <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
                                <View style={styles.stepperList}>
                                    {[
                                        {
                                            key: 'workMin',
                                            label: 'Çalışma Süresi',
                                            unit: 'dk',
                                            min: 1,
                                            max: 180,
                                            step: 5,
                                        },
                                        {
                                            key: 'breakMin',
                                            label: 'Mola Süresi',
                                            unit: 'dk',
                                            min: 1,
                                            max: 60,
                                            step: 1,
                                        },
                                        {
                                            key: 'rounds',
                                            label: 'Tekrar Sayısı',
                                            unit: 'tur',
                                            min: 1,
                                            max: 12,
                                            step: 1,
                                        },
                                    ].map((cfg) => (
                                        <View key={cfg.key} style={styles.stepperRow}>
                                            <Text style={styles.stepperLabel}>{cfg.label}</Text>
                                            <View style={styles.stepperControls}>
                                                <TouchableOpacity
                                                    onPress={() =>
                                                        setDraftPomo((p) => ({
                                                            ...p,
                                                            [cfg.key]: Math.max(cfg.min, p[cfg.key] - cfg.step),
                                                        }))
                                                    }
                                                    style={styles.stepBtn}
                                                >
                                                    <MaterialIcons name="remove" size={16} color={THEME.text.primary} />
                                                </TouchableOpacity>
                                                <Text style={styles.stepVal}>{`${draftPomo[cfg.key]} ${cfg.unit}`}</Text>
                                                <TouchableOpacity
                                                    onPress={() =>
                                                        setDraftPomo((p) => ({
                                                            ...p,
                                                            [cfg.key]: Math.min(cfg.max, p[cfg.key] + cfg.step),
                                                        }))
                                                    }
                                                    style={styles.stepBtn}
                                                >
                                                    <MaterialIcons name="add" size={16} color={THEME.text.primary} />
                                                </TouchableOpacity>
                                            </View>
                                        </View>
                                    ))}
                                </View>

                                <Text style={[styles.inputLabel, { marginTop: 16 }]}>ÇALIŞMA LED RENGİ</Text>
                                <View style={styles.pomoPresetRow}>
                                    {COLORS.slice(0, 8).map((c) => {
                                        const isSel = draftPomo.color === c.hex;
                                        return (
                                            <TouchableOpacity
                                                key={c.id}
                                                activeOpacity={0.8}
                                                onPress={() =>
                                                    setDraftPomo((p) => ({ ...p, color: c.hex }))
                                                }
                                                style={[
                                                    styles.quickColorRing,
                                                    isSel && { backgroundColor: hexToRgba(c.hex, 0.28) },
                                                ]}
                                            >
                                                <View style={[styles.quickColorDot, { backgroundColor: c.hex }]} />
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                                <ColorPicker
                                    initialColor={draftPomo.color}
                                    onColorChange={(hex) =>
                                        setDraftPomo((p) => ({ ...p, color: hex.toUpperCase() }))
                                    }
                                />
                            </ScrollView>

                            <View style={styles.modalActions}>
                                <TouchableOpacity
                                    onPress={handleStartFromModal}
                                    style={[styles.modalSave, { backgroundColor: '#E4E7EC' }]}
                                >
                                    <Text style={[styles.modalSaveText, { color: '#08090C' }]}>
                                        Başlat
                                    </Text>
                                </TouchableOpacity>
                            </View>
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
        height: 240,
    },
    scrollContent: {
        paddingHorizontal: THEME.layout.screenPadding,
        paddingTop: 14,
        paddingBottom: 120,
    },
    header: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 20,
    },
    brand: {
        fontFamily: THEME.fonts.bold,
        fontSize: 24,
        color: THEME.text.primary,
    },
    statusChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: THEME.bg.surface,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: THEME.radius.pill,
    },
    statusDot: {
        width: 7,
        height: 7,
        borderRadius: 4,
    },
    statusText: {
        fontFamily: THEME.fonts.medium,
        fontSize: 11,
        color: THEME.text.secondary,
        fontVariant: ['tabular-nums'],
    },
    heroCard: {
        backgroundColor: THEME.bg.surface,
        borderRadius: THEME.radius.xl,
        padding: 18,
        marginBottom: 12,
    },
    heroTopRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 18,
    },
    heroInfo: {
        flex: 1,
        marginRight: 16,
    },
    heroEyebrow: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 11,
        color: THEME.text.muted,
        letterSpacing: 1.4,
    },
    heroTitle: {
        fontFamily: THEME.fonts.bold,
        fontSize: 22,
        color: THEME.text.primary,
        marginTop: 4,
    },
    heroMeta: {
        fontFamily: THEME.fonts.regular,
        fontSize: 13,
        color: THEME.text.secondary,
        marginTop: 2,
        fontVariant: ['tabular-nums'],
    },
    powerButton: {
        width: 58,
        height: 58,
        borderRadius: 18,
        justifyContent: 'center',
        alignItems: 'center',
        shadowOffset: { width: 0, height: 6 },
        shadowRadius: 14,
        elevation: 6,
    },
    sectionCard: {
        backgroundColor: THEME.bg.surface,
        borderRadius: THEME.radius.xl,
        paddingHorizontal: 16,
        paddingVertical: 10,
        marginBottom: 20,
    },
    sectionHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 12,
    },
    sectionTitle: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 11,
        color: THEME.text.secondary,
        letterSpacing: 1.4,
    },
    sectionHint: {
        fontFamily: THEME.fonts.regular,
        fontSize: 11,
        color: THEME.text.muted,
    },
    scenesGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 10,
    },
    sceneCard: {
        width: '48.4%',
        backgroundColor: THEME.bg.surface,
        borderRadius: THEME.radius.lg,
        padding: 16,
    },
    sceneTop: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 14,
    },
    sceneDot: {
        width: 14,
        height: 14,
        borderRadius: 7,
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.7,
        shadowRadius: 8,
    },
    quickColorCard: {
        backgroundColor: THEME.bg.surface,
        borderRadius: THEME.radius.xl,
        paddingHorizontal: 12,
        paddingVertical: 12,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    quickColorRing: {
        width: 36,
        height: 36,
        borderRadius: 18,
        justifyContent: 'center',
        alignItems: 'center',
    },
    quickColorDot: {
        width: 24,
        height: 24,
        borderRadius: 12,
    },
    favRow: {
        gap: 8,
    },
    favChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: THEME.bg.surface,
        paddingHorizontal: 14,
        paddingVertical: 11,
        borderRadius: 14,
    },
    favDot: {
        width: 9,
        height: 9,
        borderRadius: 5,
    },
    favText: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 13,
        color: THEME.text.primary,
    },
    emptyFavCard: {
        backgroundColor: THEME.bg.surface,
        borderRadius: THEME.radius.lg,
        padding: 14,
    },
    emptyFavText: {
        fontFamily: THEME.fonts.regular,
        fontSize: 12,
        color: THEME.text.muted,
    },
    timerCard: {
        flexDirection: 'row',
        gap: 8,
    },
    timerBtn: {
        flex: 1,
        height: 44,
        backgroundColor: THEME.bg.surface,
        borderRadius: 14,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    timerBtnText: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 13,
        color: THEME.text.primary,
    },
    saveScenePill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: THEME.bg.surface,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 10,
    },
    saveScenePillText: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 11,
        color: THEME.text.primary,
    },
    sceneTopRight: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.74)',
        justifyContent: 'flex-end',
    },
    saveModalSheet: {
        backgroundColor: THEME.bg.surface,
        borderTopLeftRadius: 26,
        borderTopRightRadius: 26,
        paddingHorizontal: 18,
        paddingTop: 12,
        paddingBottom: 34,
        minHeight: height * 0.66,
        maxHeight: height * 0.88,
    },
    summaryGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 10,
        marginBottom: 20,
    },
    summaryBox: {
        width: '48.4%',
        backgroundColor: THEME.bg.elevated,
        borderRadius: 16,
        padding: 14,
        gap: 6,
    },
    summaryLabel: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 10,
        color: THEME.text.muted,
        letterSpacing: 1.2,
    },
    summaryValueRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    summaryDot: {
        width: 11,
        height: 11,
        borderRadius: 6,
    },
    summaryValue: {
        fontFamily: THEME.fonts.bold,
        fontSize: 15,
        color: THEME.text.primary,
        flexShrink: 1,
    },
    modalHandle: {
        width: 38,
        height: 4,
        borderRadius: 2,
        backgroundColor: 'rgba(255,255,255,0.16)',
        alignSelf: 'center',
        marginBottom: 16,
    },
    modalHeaderRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        marginBottom: 18,
    },
    modalTitle: {
        fontFamily: THEME.fonts.bold,
        fontSize: 18,
        color: THEME.text.primary,
    },
    modalSubtitle: {
        fontFamily: THEME.fonts.regular,
        fontSize: 12,
        color: THEME.text.secondary,
        marginTop: 2,
    },
    modalCloseBtn: {
        width: 32,
        height: 32,
        borderRadius: 10,
        backgroundColor: THEME.bg.elevated,
        justifyContent: 'center',
        alignItems: 'center',
    },
    inputLabel: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 10,
        color: THEME.text.muted,
        letterSpacing: 1.4,
        marginBottom: 8,
    },
    sceneInput: {
        backgroundColor: THEME.bg.elevated,
        borderRadius: 14,
        paddingHorizontal: 14,
        paddingVertical: 13,
        fontFamily: THEME.fonts.medium,
        fontSize: 14,
        color: THEME.text.primary,
        marginBottom: 18,
    },
    modalActions: {
        flexDirection: 'row',
        gap: 10,
    },
    modalCancel: {
        flex: 1,
        height: 46,
        borderRadius: 14,
        backgroundColor: THEME.bg.elevated,
        justifyContent: 'center',
        alignItems: 'center',
    },
    modalCancelText: {
        fontFamily: THEME.fonts.medium,
        fontSize: 14,
        color: THEME.text.secondary,
    },
    modalSave: {
        flex: 1,
        height: 46,
        borderRadius: 14,
        justifyContent: 'center',
        alignItems: 'center',
    },
    modalSaveText: {
        fontFamily: THEME.fonts.bold,
        fontSize: 14,
    },
    pomoCard: {
        backgroundColor: THEME.bg.surface,
        borderRadius: THEME.radius.xl,
        padding: 16,
        gap: 12,
    },
    pomoTopRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 12,
    },
    pomoInfo: {
        flex: 1,
        gap: 4,
    },
    pomoBadgeRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    pomoDot: {
        width: 10,
        height: 10,
        borderRadius: 5,
    },
    pomoTitle: {
        fontFamily: THEME.fonts.bold,
        fontSize: 15,
        color: THEME.text.primary,
    },
    pomoSub: {
        fontFamily: THEME.fonts.regular,
        fontSize: 12,
        color: THEME.text.secondary,
        fontVariant: ['tabular-nums'],
    },
    pomoActionBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 14,
    },
    pomoActionText: {
        fontFamily: THEME.fonts.bold,
        fontSize: 13,
    },
    pomoProgressTrack: {
        height: 6,
        borderRadius: 3,
        backgroundColor: THEME.bg.elevated,
        overflow: 'hidden',
    },
    pomoProgressFill: {
        height: 6,
        borderRadius: 3,
    },
    pomoModalSheet: {
        backgroundColor: THEME.bg.surface,
        borderTopLeftRadius: 26,
        borderTopRightRadius: 26,
        paddingHorizontal: 18,
        paddingTop: 12,
        paddingBottom: 34,
        minHeight: height * 0.88,
        maxHeight: height * 0.95,
    },
    pomoPresetRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 12,
    },
    stepperList: {
        gap: 10,
    },
    stepperRow: {
        backgroundColor: THEME.bg.elevated,
        borderRadius: 16,
        paddingHorizontal: 14,
        paddingVertical: 12,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    stepperLabel: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 14,
        color: THEME.text.primary,
    },
    stepperControls: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    stepBtn: {
        width: 32,
        height: 32,
        borderRadius: 10,
        backgroundColor: THEME.bg.surface,
        justifyContent: 'center',
        alignItems: 'center',
    },
    stepVal: {
        fontFamily: THEME.fonts.bold,
        fontSize: 14,
        color: THEME.text.primary,
        minWidth: 54,
        textAlign: 'center',
        fontVariant: ['tabular-nums'],
    },
    sceneName: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 15,
        color: THEME.text.primary,
    },
    sceneSub: {
        fontFamily: THEME.fonts.regular,
        fontSize: 12,
        color: THEME.text.secondary,
        marginTop: 2,
    },
});
