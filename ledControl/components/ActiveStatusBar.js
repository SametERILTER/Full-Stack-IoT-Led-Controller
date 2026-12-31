import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Animated,
    Dimensions,
    Modal,
    Pressable,
    Alert,
    ScrollView,
} from 'react-native';
import { MaterialIcons, Ionicons, FontAwesome5, Octicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { throttle } from 'lodash';
import { useLed } from '../context/LedContext';
import { ANIMATIONS, GRADIENTS, MODE_LABELS } from '../constants/ledConfig';
import BrightnessSlider from './BrightnessSlider';
import SpeedSlider from './SpeedSlider';
import ColorPicker from './ColorPicker';
import { LedService } from '../services/api';
import { THEME, hexToRgba, isLightHex, rgbToHex } from '../constants/theme';

const { height } = Dimensions.get('window');

export default function ActiveStatusBar() {
    const { status, accentColor, updateLocalStatus, applyUpdate } = useLed();
    const [modalVisible, setModalVisible] = useState(false);
    const slideAnim = useRef(new Animated.Value(height)).current;
    const navigation = useNavigation();
    const insets = useSafeAreaInsets();

    const tabBarTotalHeight = 62 + Math.max(insets.bottom, 10);

    const activeAnim =
        status.mode === 'animation'
            ? ANIMATIONS.find((a) => a.id === status.active_animation)
            : null;

    const getModeInfo = () => {
        if (!status.power) {
            return {
                name: 'Işıklar Kapalı',
                type: 'Bekleme',
                icon: 'power-settings-new',
                iconLib: 'MaterialIcons',
            };
        }
        if (status.mode === 'animation') {
            return {
                name: activeAnim?.name || 'Animasyon',
                type: 'Animasyon',
                icon: activeAnim?.icon || 'magic',
                iconLib: 'MaterialIcons',
            };
        }
        if (status.mode === 'gradient') {
            const grad = GRADIENTS.find((g) => g.theme === status.gradient_theme);
            return {
                name: grad?.name || 'Renk Geçişi',
                type: 'Geçiş',
                icon: 'gradient',
                iconLib: 'MaterialIcons',
            };
        }
        if (status.mode === 'custom_gradient') {
            return { name: 'Özel Geçiş', type: '3 Renk', icon: 'tune', iconLib: 'MaterialIcons' };
        }
        if (status.mode === 'f1') {
            return { name: 'F1 / ACC Telemetri', type: 'Canlı UDP', icon: 'flag-checkered', iconLib: 'FontAwesome5' };
        }
        if (status.mode === 'ambilight') {
            return { name: 'Ambilight', type: 'Ekran Senkron', icon: 'personal-video', iconLib: 'MaterialIcons' };
        }
        if (status.mode === 'music') {
            return { name: 'Müzik Ritmi', type: 'Ses Senkron', icon: 'equalizer', iconLib: 'MaterialIcons' };
        }
        if (status.mode === 'gyro') {
            return { name: 'Eğim Sensörü', type: 'Sensör', icon: 'screen-rotation', iconLib: 'MaterialIcons' };
        }
        if (status.mode === 'dj') {
            return { name: 'DJ Soundboard', type: 'Efekt', icon: 'music-note', iconLib: 'MaterialIcons' };
        }
        if (status.mode === 'ping_pong') {
            return { name: 'LED Ping Pong', type: 'Oyun', icon: 'table-tennis', iconLib: 'FontAwesome5' };
        }
        return {
            name: MODE_LABELS[status.mode] || 'Sabit Renk',
            type: 'Renk Modu',
            icon: 'palette',
            iconLib: 'FontAwesome5',
        };
    };

    const info = getModeInfo();

    const openModal = () => {
        setModalVisible(true);
        Animated.spring(slideAnim, {
            toValue: 0,
            useNativeDriver: true,
            tension: 65,
            friction: 11,
        }).start();
    };

    const closeModal = () => {
        Animated.timing(slideAnim, {
            toValue: height,
            duration: 240,
            useNativeDriver: true,
        }).start(() => setModalVisible(false));
    };

    const handleNavigate = (screen) => {
        closeModal();
        navigation.navigate(screen);
    };

    const handlePowerToggle = async () => {
        const newState = !status.power;
        updateLocalStatus({ power: newState });
        const success = await LedService.togglePower(newState);
        if (!success) {
            updateLocalStatus({ power: !newState });
            Alert.alert('Bağlantı Hatası', 'ESP32 / Firebase durumuna ulaşılamadı.');
        }
    };

    const throttledColor = useCallback(
        throttle(
            (hex) => {
                applyUpdate({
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

    const brightnessPercent = Math.round(((status.brightness ?? 255) / 255) * 100);
    const powerBtnIconColor = status.power
        ? isLightHex(accentColor)
            ? '#08090C'
            : '#F4F5F7'
        : THEME.text.muted;

    const showSpeed =
        status.mode === 'animation' ||
        ((status.mode === 'gradient' || status.mode === 'custom_gradient') && status.gradient_animation);

    const showColorPicker =
        status.mode === 'solid' || (status.mode === 'animation' && activeAnim?.hasColorPicker);

    const currentHex = status.color
        ? rgbToHex(status.color.r, status.color.g, status.color.b)
        : '#00E5FF';

    return (
        <>
            <View style={[styles.barWrapper, { bottom: tabBarTotalHeight + 10 }]}>
                <TouchableOpacity activeOpacity={0.9} onPress={openModal} style={styles.pill}>
                    <View style={styles.leftRow}>
                        <View
                            style={[
                                styles.colorBeacon,
                                {
                                    backgroundColor: status.power ? accentColor : '#262934',
                                    shadowColor: accentColor,
                                    shadowOpacity: status.power ? 0.7 : 0,
                                },
                            ]}
                        />
                        <View style={styles.textGroup}>
                            <Text style={styles.modeTitle} numberOfLines={1}>
                                {info.name}
                            </Text>
                            <Text style={styles.modeSub}>
                                {info.type} · %{brightnessPercent}
                            </Text>
                        </View>
                    </View>

                    <TouchableOpacity
                        activeOpacity={0.8}
                        onPress={handlePowerToggle}
                        style={[
                            styles.powerBtn,
                            {
                                backgroundColor: status.power ? accentColor : THEME.bg.elevated,
                            },
                        ]}
                    >
                        <Ionicons name="power" size={16} color={powerBtnIconColor} />
                    </TouchableOpacity>
                </TouchableOpacity>
            </View>

            <Modal
                animationType="fade"
                transparent
                visible={modalVisible}
                onRequestClose={closeModal}
            >
                <Pressable style={styles.modalBackdrop} onPress={closeModal}>
                    <Animated.View
                        style={[styles.modalSheet, { transform: [{ translateY: slideAnim }] }]}
                    >
                        <Pressable style={{ flex: 1 }} onPress={(e) => e.stopPropagation()}>
                            <View style={styles.handle} />

                            <View style={styles.sheetTopBar}>
                                <View style={styles.sheetTitleRow}>
                                    <View
                                        style={[
                                            styles.sheetIconBox,
                                            { backgroundColor: hexToRgba(accentColor, 0.14) },
                                        ]}
                                    >
                                        {info.iconLib === 'FontAwesome5' ? (
                                            <FontAwesome5 name={info.icon} size={18} color={accentColor} />
                                        ) : (
                                            <MaterialIcons name={info.icon} size={20} color={accentColor} />
                                        )}
                                    </View>
                                    <View>
                                        <Text style={styles.sheetTitle}>{info.name}</Text>
                                        <Text style={styles.sheetSubtitle}>{info.type}</Text>
                                    </View>
                                </View>

                                <TouchableOpacity onPress={closeModal} style={styles.closeBtn}>
                                    <MaterialIcons name="close" size={18} color={THEME.text.secondary} />
                                </TouchableOpacity>
                            </View>

                            <ScrollView
                                style={{ flex: 1 }}
                                showsVerticalScrollIndicator={false}
                                contentContainerStyle={styles.sheetScroll}
                            >
                                <BrightnessSlider
                                    initialValue={status.brightness ?? 255}
                                    onValueChange={(val) => applyUpdate({ brightness: val })}
                                />

                                {showSpeed && (
                                    <SpeedSlider
                                        initialValue={status.speed ?? 128}
                                        onValueChange={(val) => applyUpdate({ speed: val })}
                                    />
                                )}

                                {showColorPicker && (
                                    <ColorPicker
                                        initialColor={currentHex}
                                        onColorChange={throttledColor}
                                        onSelect={throttledColor}
                                    />
                                )}

                                <Text style={styles.navLabel}>HIZLI GEÇİŞ</Text>
                                <View style={styles.navGrid}>
                                    {[
                                        { label: 'Renkler', screen: 'Renkler', icon: 'palette' },
                                        { label: 'Animasyon', screen: 'Animasyonlar', icon: 'magic' },
                                        { label: 'Etkileşim', screen: 'Etkileşim', icon: 'zap' },
                                    ].map((item) => (
                                        <TouchableOpacity
                                            key={item.screen}
                                            style={styles.navItem}
                                            onPress={() => handleNavigate(item.screen)}
                                        >
                                            {item.icon === 'zap' ? (
                                                <Octicons name="zap" size={16} color={THEME.text.primary} />
                                            ) : (
                                                <FontAwesome5 name={item.icon} size={15} color={THEME.text.primary} />
                                            )}
                                            <Text style={styles.navItemText}>{item.label}</Text>
                                        </TouchableOpacity>
                                    ))}
                                </View>
                            </ScrollView>

                            {/* Her zaman altta sabit Güç Tuşu */}
                            <View style={styles.centerPowerWrap}>
                                <TouchableOpacity
                                    activeOpacity={0.85}
                                    onPress={handlePowerToggle}
                                    style={[
                                        styles.centerPowerBtn,
                                        {
                                            backgroundColor: status.power ? accentColor : THEME.bg.elevated,
                                            shadowColor: accentColor,
                                            shadowOpacity: status.power ? 0.5 : 0,
                                        },
                                    ]}
                                >
                                    <Ionicons name="power" size={30} color={powerBtnIconColor} />
                                </TouchableOpacity>
                                <Text style={styles.centerPowerLabel}>
                                    {status.power ? 'AÇIK · KAPATMAK İÇİN DOKUN' : 'KAPALI · AÇMAK İÇİN DOKUN'}
                                </Text>
                            </View>
                        </Pressable>
                    </Animated.View>
                </Pressable>
            </Modal>
        </>
    );
}

const styles = StyleSheet.create({
    barWrapper: {
        position: 'absolute',
        left: THEME.layout.screenPadding,
        right: THEME.layout.screenPadding,
        zIndex: 100,
    },
    pill: {
        height: 58,
        backgroundColor: '#1E222D',
        borderRadius: 18,
        paddingHorizontal: 14,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.45,
        shadowRadius: 16,
        elevation: 10,
    },
    leftRow: {
        flexDirection: 'row',
        alignItems: 'center',
        flex: 1,
        marginRight: 12,
    },
    colorBeacon: {
        width: 12,
        height: 12,
        borderRadius: 6,
        marginRight: 12,
        shadowOffset: { width: 0, height: 0 },
        shadowRadius: 8,
    },
    textGroup: {
        flex: 1,
    },
    modeTitle: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 14,
        color: THEME.text.primary,
    },
    modeSub: {
        fontFamily: THEME.fonts.regular,
        fontSize: 11,
        color: THEME.text.secondary,
        marginTop: 1,
        fontVariant: ['tabular-nums'],
    },
    powerBtn: {
        width: 36,
        height: 36,
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
    },
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.72)',
        justifyContent: 'flex-end',
    },
    modalSheet: {
        backgroundColor: THEME.bg.surface,
        borderTopLeftRadius: 26,
        borderTopRightRadius: 26,
        paddingHorizontal: 18,
        paddingTop: 12,
        minHeight: height * 0.9,
        maxHeight: height * 0.96,
    },
    handle: {
        width: 38,
        height: 4,
        borderRadius: 2,
        backgroundColor: 'rgba(255,255,255,0.16)',
        alignSelf: 'center',
        marginBottom: 18,
    },
    sheetTopBar: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 10,
    },
    sheetTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
    },
    sheetIconBox: {
        width: 44,
        height: 44,
        borderRadius: 14,
        justifyContent: 'center',
        alignItems: 'center',
    },
    sheetTitle: {
        fontFamily: THEME.fonts.bold,
        fontSize: 18,
        color: THEME.text.primary,
    },
    sheetSubtitle: {
        fontFamily: THEME.fonts.regular,
        fontSize: 12,
        color: THEME.text.secondary,
        marginTop: 2,
    },
    closeBtn: {
        width: 34,
        height: 34,
        borderRadius: 11,
        backgroundColor: THEME.bg.elevated,
        justifyContent: 'center',
        alignItems: 'center',
    },
    sheetScroll: {
        paddingBottom: 14,
        gap: 6,
    },
    centerPowerWrap: {
        alignItems: 'center',
        paddingTop: 2,
        paddingBottom: 84,
    },
    centerPowerBtn: {
        width: 74,
        height: 74,
        borderRadius: 24,
        justifyContent: 'center',
        alignItems: 'center',
        shadowOffset: { width: 0, height: 8 },
        shadowRadius: 18,
        elevation: 8,
    },
    centerPowerLabel: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 10,
        color: THEME.text.muted,
        letterSpacing: 1.4,
        marginTop: 12,
    },
    navLabel: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 11,
        color: THEME.text.muted,
        letterSpacing: 1.4,
        marginTop: 14,
        marginBottom: 8,
    },
    navGrid: {
        flexDirection: 'row',
        gap: 10,
    },
    navItem: {
        flex: 1,
        height: 46,
        backgroundColor: THEME.bg.elevated,
        borderRadius: 14,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
    },
    navItemText: {
        fontFamily: THEME.fonts.medium,
        fontSize: 13,
        color: THEME.text.primary,
    },
});
