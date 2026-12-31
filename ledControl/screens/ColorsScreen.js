import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    Modal,
    Animated,
    Switch,
    Dimensions,
    Pressable,
    Easing,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { throttle } from 'lodash';
import { useLed } from '../context/LedContext';
import { COLORS, GRADIENTS, TEMP_PRESETS } from '../constants/ledConfig';
import { THEME, hexToRgba, rgbToHex, isLightHex } from '../constants/theme';

const { height } = Dimensions.get('window');
const QUICK_STOP_COLORS = ['#FF2A2A', '#FF9500', '#FFD600', '#00E676', '#00E5FF', '#2979FF', '#9D4EDD', '#FF2E93'];
import ColorPicker from '../components/ColorPicker';
import BrightnessSlider from '../components/BrightnessSlider';
import SpeedSlider from '../components/SpeedSlider';
import AmbientGlow from '../components/AmbientGlow';

function ColorSwatch({ color, isActive, onPress }) {
    const scale = useRef(new Animated.Value(1)).current;
    useEffect(() => {
        Animated.spring(scale, {
            toValue: isActive ? 1.12 : 1,
            useNativeDriver: true,
            speed: 22,
            bounciness: 6,
        }).start();
    }, [isActive, scale]);

    return (
        <TouchableOpacity onPress={onPress} activeOpacity={0.8}>
            <Animated.View
                style={[
                    styles.swatchRing,
                    isActive && { backgroundColor: hexToRgba(color.hex, 0.24) },
                    { transform: [{ scale }] },
                ]}
            >
                <View style={[styles.swatchCircle, { backgroundColor: color.hex }]} />
            </Animated.View>
        </TouchableOpacity>
    );
}

export default function ColorsScreen() {
    const insets = useSafeAreaInsets();
    const { status, accentColor, savedGradientColors, saveCustomGradientColors, applyUpdate } = useLed();

    const [tab, setTab] = useState('color');
    const [gradientModalVisible, setGradientModalVisible] = useState(false);
    const [customColors, setCustomColors] = useState(savedGradientColors);
    const [activeColorIndex, setActiveColorIndex] = useState(0);
    const gradientSlideAnim = useRef(new Animated.Value(height)).current;

    useEffect(() => {
        setCustomColors(savedGradientColors);
    }, [savedGradientColors]);

    const openGradientModal = () => {
        setGradientModalVisible(true);
        gradientSlideAnim.setValue(height);
        Animated.spring(gradientSlideAnim, {
            toValue: 0,
            useNativeDriver: true,
            tension: 65,
            friction: 11,
        }).start();
    };

    const closeGradientModal = () => {
        Animated.timing(gradientSlideAnim, {
            toValue: height,
            duration: 240,
            useNativeDriver: true,
        }).start(() => setGradientModalVisible(false));
    };

    const activeHex = status.color
        ? rgbToHex(status.color.r, status.color.g, status.color.b)
        : '#FFFFFF';

    const throttledColor = useCallback(
        throttle(
            (hex) => {
                applyUpdate({
                    mode: 'solid',
                    color: {
                        r: parseInt(hex.slice(1, 3), 16),
                        g: parseInt(hex.slice(3, 5), 16),
                        b: parseInt(hex.slice(5, 7), 16),
                    },
                });
            },
            100,
            { leading: true, trailing: true }
        ),
        [applyUpdate]
    );

    useEffect(() => () => throttledColor.cancel(), [throttledColor]);

    const handleSelectPreset = (color) => {
        applyUpdate({
            mode: 'solid',
            color: {
                r: parseInt(color.hex.slice(1, 3), 16),
                g: parseInt(color.hex.slice(3, 5), 16),
                b: parseInt(color.hex.slice(5, 7), 16),
            },
        });
    };

    const handleSelectTemp = (preset) => {
        applyUpdate({ mode: 'solid', color: preset.rgb });
    };

    const handleSelectGradient = (grad) => {
        applyUpdate({ mode: 'gradient', gradient_theme: grad.theme });
    };

    const handleSaveCustomGradient = () => {
        saveCustomGradientColors(customColors);
        applyUpdate({
            mode: 'custom_gradient',
            custom_gradient: {
                c1: customColors[0],
                c2: customColors[1],
                c3: customColors[2],
            },
        });
        closeGradientModal();
    };

    const isGradientMode = status.mode === 'gradient' || status.mode === 'custom_gradient';

    return (
        <View style={[styles.container, { paddingTop: insets.top }]}>
            <AmbientGlow color={accentColor} alpha={0.12} height={200} />

            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.scrollContent}
            >
                <View style={styles.header}>
                    <Text style={styles.title}>Renkler</Text>
                </View>

                {/* Segment Seçici */}
                <View style={styles.segmentWrap}>
                    {[
                        { key: 'color', label: 'Renkler' },
                        { key: 'white', label: 'Beyaz Ton' },
                    ].map((item) => {
                        const active = tab === item.key;
                        return (
                            <TouchableOpacity
                                key={item.key}
                                activeOpacity={0.85}
                                onPress={() => setTab(item.key)}
                                style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                            >
                                <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                                    {item.label}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>

                {tab === 'color' ? (
                    <>
                        {/* Sabit Renkler */}
                        <View style={styles.card}>
                            <Text style={styles.cardLabel}>HAZIR RENKLER</Text>
                            <View style={styles.swatchGrid}>
                                {COLORS.map((c) => (
                                    <ColorSwatch
                                        key={c.id}
                                        color={c}
                                        isActive={status.mode === 'solid' && activeHex === c.hex}
                                        onPress={() => handleSelectPreset(c)}
                                    />
                                ))}
                            </View>
                        </View>

                        {/* Spektrum */}
                        <View style={styles.card}>
                            <ColorPicker
                                initialColor={activeHex}
                                onColorChange={throttledColor}
                                onSelect={throttledColor}
                            />
                        </View>

                        {/* Parlaklık */}
                        <View style={styles.card}>
                            <BrightnessSlider
                                initialValue={status.brightness ?? 255}
                                onValueChange={(val) => applyUpdate({ brightness: val })}
                            />
                        </View>

                        {/* Renk Geçişleri */}
                        <View style={styles.card}>
                            <View style={styles.cardHeaderRow}>
                                <Text style={styles.cardLabel}>RENK GEÇİŞLERİ</Text>
                                <TouchableOpacity
                                    onPress={openGradientModal}
                                    style={styles.customBtn}
                                >
                                    <MaterialIcons name="tune" size={14} color={THEME.text.primary} />
                                    <Text style={styles.customBtnText}>Özel 3 Renk</Text>
                                </TouchableOpacity>
                            </View>

                            <View style={styles.gradGrid}>
                                {GRADIENTS.map((grad) => {
                                    const isActive =
                                        status.mode === 'gradient' && status.gradient_theme === grad.theme;
                                    return (
                                        <TouchableOpacity
                                            key={grad.id}
                                            activeOpacity={0.85}
                                            onPress={() => handleSelectGradient(grad)}
                                            style={[
                                                styles.gradCard,
                                                isActive && {
                                                    backgroundColor: hexToRgba(grad.colors[0], 0.16),
                                                },
                                            ]}
                                        >
                                            <LinearGradient
                                                colors={grad.colors}
                                                start={{ x: 0, y: 0 }}
                                                end={{ x: 1, y: 0 }}
                                                style={styles.gradStrip}
                                            />
                                            <Text style={styles.gradName}>{grad.name}</Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>

                            {isGradientMode && (
                                <View style={styles.animToggleRow}>
                                    <View>
                                        <Text style={styles.toggleTitle}>Akış Animasyonu</Text>
                                        <Text style={styles.toggleSub}>Renkleri şerit boyunca kaydırır</Text>
                                    </View>
                                    <Switch
                                        value={!!status.gradient_animation}
                                        onValueChange={(val) => applyUpdate({ gradient_animation: val })}
                                        trackColor={{ false: '#232631', true: hexToRgba(accentColor, 0.45) }}
                                        thumbColor={status.gradient_animation ? accentColor : '#8B92A5'}
                                    />
                                </View>
                            )}
                        </View>
                    </>
                ) : (
                    <>
                        <View style={styles.card}>
                            <Text style={styles.cardLabel}>KELVIN SICAKLIĞI</Text>
                            <View style={styles.tempGrid}>
                                {TEMP_PRESETS.map((preset) => {
                                    const isActive = status.mode === 'solid' && activeHex === preset.hex;
                                    return (
                                        <TouchableOpacity
                                            key={preset.id}
                                            activeOpacity={0.85}
                                            onPress={() => handleSelectTemp(preset)}
                                            style={[
                                                styles.tempCard,
                                                isActive && {
                                                    backgroundColor: hexToRgba(preset.hex, 0.16),
                                                },
                                            ]}
                                        >
                                            <View style={[styles.tempDot, { backgroundColor: preset.hex }]} />
                                            <Text style={styles.tempLabel}>{preset.label}</Text>
                                            <Text style={styles.tempKelvin}>{preset.kelvin}</Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </View>
                        </View>

                        <View style={styles.card}>
                            <BrightnessSlider
                                initialValue={status.brightness ?? 255}
                                onValueChange={(val) => applyUpdate({ brightness: val })}
                            />
                        </View>
                    </>
                )}

                {tab === 'color' && isGradientMode && status.gradient_animation && (
                    <View style={styles.card}>
                        <SpeedSlider
                            initialValue={status.speed ?? 128}
                            onValueChange={(val) => applyUpdate({ speed: val })}
                        />
                    </View>
                )}
            </ScrollView>

            {/* Özel 3 Renk Gradient Modal */}
            <Modal
                visible={gradientModalVisible}
                transparent
                animationType="fade"
                onRequestClose={closeGradientModal}
            >
                <Pressable style={styles.modalBackdrop} onPress={closeGradientModal}>
                    <Animated.View
                        style={[styles.modalCard, { transform: [{ translateY: gradientSlideAnim }] }]}
                    >
                        <Pressable style={{ flex: 1 }} onPress={(e) => e.stopPropagation()}>
                            <View style={styles.modalHandle} />

                            <View style={styles.modalHeaderRow}>
                                <View>
                                    <Text style={styles.modalTitle}>Özel 3 Renk Geçişi</Text>
                                    <Text style={styles.modalSubtitle}>Şerit boyunca yumuşak 3 duraklı geçiş tasarla</Text>
                                </View>
                                <TouchableOpacity onPress={closeGradientModal} style={styles.modalCloseBtn}>
                                    <MaterialIcons name="close" size={18} color={THEME.text.secondary} />
                                </TouchableOpacity>
                            </View>

                            <ScrollView
                                style={{ flex: 1 }}
                                showsVerticalScrollIndicator={false}
                                contentContainerStyle={styles.modalScroll}
                            >
                                <LinearGradient
                                    colors={customColors}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 0 }}
                                    style={styles.modalPreview}
                                />

                                <View style={styles.slotRow}>
                                    {customColors.map((c, idx) => {
                                        const isSel = activeColorIndex === idx;
                                        return (
                                            <TouchableOpacity
                                                key={idx}
                                                activeOpacity={0.85}
                                                onPress={() => setActiveColorIndex(idx)}
                                                style={[
                                                    styles.slotBtn,
                                                    isSel && { backgroundColor: hexToRgba(c, 0.22) },
                                                ]}
                                            >
                                                <View style={[styles.slotDot, { backgroundColor: c }]} />
                                                <View>
                                                    <Text style={styles.slotLabel}>Renk {idx + 1}</Text>
                                                    <Text style={styles.slotHex}>{c}</Text>
                                                </View>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>

                                <ColorPicker
                                    initialColor={customColors[activeColorIndex]}
                                    onColorChange={(hex) => {
                                        const updated = [...customColors];
                                        updated[activeColorIndex] = hex.toUpperCase();
                                        setCustomColors(updated);
                                    }}
                                />

                                <View style={styles.quickStopRow}>
                                    {QUICK_STOP_COLORS.map((hex) => (
                                        <TouchableOpacity
                                            key={hex}
                                            activeOpacity={0.8}
                                            onPress={() => {
                                                const updated = [...customColors];
                                                updated[activeColorIndex] = hex;
                                                setCustomColors(updated);
                                            }}
                                            style={[
                                                styles.quickStopDot,
                                                { backgroundColor: hex },
                                                customColors[activeColorIndex] === hex && styles.quickStopDotActive,
                                            ]}
                                        />
                                    ))}
                                </View>

                                <View style={styles.modalToggleRow}>
                                    <View>
                                        <Text style={styles.toggleTitle}>Akış Animasyonu</Text>
                                        <Text style={styles.toggleSub}>Geçişi şerit boyunca akıcı kaydırır</Text>
                                    </View>
                                    <Switch
                                        value={!!status.gradient_animation}
                                        onValueChange={(val) => applyUpdate({ gradient_animation: val })}
                                        trackColor={{ false: '#232631', true: hexToRgba(customColors[0], 0.45) }}
                                        thumbColor={status.gradient_animation ? customColors[0] : '#8B92A5'}
                                    />
                                </View>
                            </ScrollView>

                            <View style={styles.modalActions}>
                                <TouchableOpacity
                                    onPress={closeGradientModal}
                                    style={styles.modalCancel}
                                >
                                    <Text style={styles.modalCancelText}>İptal</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    onPress={handleSaveCustomGradient}
                                    style={[styles.modalSave, { backgroundColor: customColors[0] }]}
                                >
                                    <Text
                                        style={[
                                            styles.modalSaveText,
                                            { color: isLightHex(customColors[0]) ? '#08090C' : '#F4F5F7' },
                                        ]}
                                    >
                                        Uygula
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
        height: 200,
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
        marginBottom: 18,
    },
    title: {
        fontFamily: THEME.fonts.bold,
        fontSize: 26,
        color: THEME.text.primary,
    },
    hexBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: THEME.bg.surface,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: THEME.radius.pill,
    },
    hexDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
    },
    hexLabel: {
        fontFamily: THEME.fonts.medium,
        fontSize: 11,
        color: THEME.text.secondary,
        fontVariant: ['tabular-nums'],
    },
    segmentWrap: {
        flexDirection: 'row',
        backgroundColor: THEME.bg.surface,
        borderRadius: THEME.radius.md,
        padding: 4,
        marginBottom: 16,
    },
    segmentBtn: {
        flex: 1,
        height: 38,
        borderRadius: 10,
        justifyContent: 'center',
        alignItems: 'center',
    },
    segmentBtnActive: {
        backgroundColor: THEME.bg.elevated,
    },
    segmentText: {
        fontFamily: THEME.fonts.medium,
        fontSize: 13,
        color: THEME.text.secondary,
    },
    segmentTextActive: {
        fontFamily: THEME.fonts.semibold,
        color: THEME.text.primary,
    },
    card: {
        backgroundColor: THEME.bg.surface,
        borderRadius: THEME.radius.xl,
        padding: 16,
        marginBottom: 14,
    },
    cardHeaderRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 12,
    },
    cardLabel: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 11,
        color: THEME.text.secondary,
        letterSpacing: 1.4,
        marginBottom: 12,
    },
    swatchGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 12,
        justifyContent: 'space-between',
    },
    swatchRing: {
        width: 48,
        height: 48,
        borderRadius: 24,
        justifyContent: 'center',
        alignItems: 'center',
    },
    swatchCircle: {
        width: 38,
        height: 38,
        borderRadius: 19,
    },
    customBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: THEME.bg.elevated,
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 10,
        marginBottom: 12,
    },
    customBtnText: {
        fontFamily: THEME.fonts.medium,
        fontSize: 11,
        color: THEME.text.primary,
    },
    gradGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 10,
    },
    gradCard: {
        width: '48.4%',
        backgroundColor: '#0D0F14',
        borderRadius: 14,
        padding: 10,
    },
    gradStrip: {
        height: 22,
        borderRadius: 8,
        marginBottom: 8,
    },
    gradName: {
        fontFamily: THEME.fonts.medium,
        fontSize: 13,
        color: THEME.text.primary,
    },
    animToggleRow: {
        marginTop: 14,
        paddingTop: 14,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    toggleTitle: {
        fontFamily: THEME.fonts.medium,
        fontSize: 14,
        color: THEME.text.primary,
    },
    toggleSub: {
        fontFamily: THEME.fonts.regular,
        fontSize: 11,
        color: THEME.text.secondary,
        marginTop: 2,
    },
    tempGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 10,
    },
    tempCard: {
        width: '31%',
        backgroundColor: '#0D0F14',
        borderRadius: 14,
        padding: 12,
        alignItems: 'center',
    },
    tempDot: {
        width: 24,
        height: 24,
        borderRadius: 12,
        marginBottom: 8,
    },
    tempLabel: {
        fontFamily: THEME.fonts.medium,
        fontSize: 12,
        color: THEME.text.primary,
    },
    tempKelvin: {
        fontFamily: THEME.fonts.regular,
        fontSize: 11,
        color: THEME.text.muted,
        marginTop: 2,
        fontVariant: ['tabular-nums'],
    },
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.75)',
        justifyContent: 'flex-end',
    },
    modalCard: {
        backgroundColor: THEME.bg.surface,
        borderTopLeftRadius: 26,
        borderTopRightRadius: 26,
        paddingHorizontal: 18,
        paddingTop: 12,
        paddingBottom: 34,
        minHeight: height * 0.85,
        maxHeight: height * 0.94,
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
        marginBottom: 16,
    },
    modalTitle: {
        fontFamily: THEME.fonts.bold,
        fontSize: 19,
        color: THEME.text.primary,
    },
    modalSubtitle: {
        fontFamily: THEME.fonts.regular,
        fontSize: 12,
        color: THEME.text.secondary,
        marginTop: 2,
    },
    modalCloseBtn: {
        width: 34,
        height: 34,
        borderRadius: 11,
        backgroundColor: THEME.bg.elevated,
        justifyContent: 'center',
        alignItems: 'center',
    },
    modalScroll: {
        paddingBottom: 16,
    },
    modalPreview: {
        height: 64,
        borderRadius: 18,
        marginBottom: 16,
    },
    slotRow: {
        flexDirection: 'row',
        gap: 10,
        marginBottom: 16,
    },
    slotBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: THEME.bg.elevated,
        borderRadius: 14,
        paddingVertical: 11,
        paddingHorizontal: 12,
    },
    slotDot: {
        width: 18,
        height: 18,
        borderRadius: 9,
    },
    slotLabel: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 12,
        color: THEME.text.primary,
    },
    slotHex: {
        fontFamily: THEME.fonts.regular,
        fontSize: 10,
        color: THEME.text.muted,
        marginTop: 1,
    },
    quickStopRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        marginTop: 12,
        marginBottom: 16,
        paddingHorizontal: 4,
    },
    quickStopDot: {
        width: 28,
        height: 28,
        borderRadius: 14,
    },
    quickStopDotActive: {
        transform: [{ scale: 1.18 }],
    },
    modalToggleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: THEME.bg.elevated,
        borderRadius: 16,
        padding: 14,
    },
    modalActions: {
        flexDirection: 'row',
        gap: 10,
        marginTop: 12,
    },
    modalCancel: {
        flex: 1,
        height: 48,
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
        height: 48,
        borderRadius: 14,
        justifyContent: 'center',
        alignItems: 'center',
    },
    modalSaveText: {
        fontFamily: THEME.fonts.bold,
        fontSize: 14,
        color: '#08090C',
    },
});
