import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    Modal,
    Pressable,
    Dimensions,
    Animated,
    Easing,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { throttle } from 'lodash';
import { useLed } from '../context/LedContext';
import { ANIMATIONS, ANIMATION_CATEGORIES } from '../constants/ledConfig';
import { THEME, hexToRgba, rgbToHex } from '../constants/theme';
import BrightnessSlider from '../components/BrightnessSlider';
import SpeedSlider from '../components/SpeedSlider';
import ColorPicker from '../components/ColorPicker';
import AmbientGlow from '../components/AmbientGlow';

const { height } = Dimensions.get('window');

export default function AnimationsScreen() {
    const insets = useSafeAreaInsets();
    const { status, accentColor, favoriteIds, toggleFavorite, applyUpdate } = useLed();

    const [selectedCategory, setSelectedCategory] = useState('all');
    const [editingItem, setEditingItem] = useState(null);
    const slideAnim = useRef(new Animated.Value(height)).current;

    const visibleAnimations = useMemo(() => {
        if (selectedCategory === 'all') return ANIMATIONS;
        const cat = ANIMATION_CATEGORIES.find((c) => c.id === selectedCategory);
        if (!cat) return ANIMATIONS;
        return ANIMATIONS.filter((a) => cat.items.includes(a.id));
    }, [selectedCategory]);

    const activeId = status.mode === 'solid' ? 'solid' : status.active_animation;

    const handleSelectAnimation = (item) => {
        if (item.isSolid) {
            applyUpdate({ mode: 'solid' });
        } else {
            applyUpdate({ mode: 'animation', active_animation: item.id });
        }
    };

    const handleOpenSettings = (item) => {
        handleSelectAnimation(item);
        setEditingItem(item);
        slideAnim.setValue(height);
        Animated.spring(slideAnim, {
            toValue: 0,
            useNativeDriver: true,
            tension: 65,
            friction: 11,
        }).start();
    };

    const closeSettingsModal = () => {
        Animated.timing(slideAnim, {
            toValue: height,
            duration: 240,
            useNativeDriver: true,
        }).start(() => setEditingItem(null));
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

    const currentHex = status.color
        ? rgbToHex(status.color.r, status.color.g, status.color.b)
        : '#00E5FF';

    return (
        <View style={[styles.container, { paddingTop: insets.top }]}>
            <AmbientGlow color={accentColor} alpha={0.12} height={200} />

            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.scrollContent}
            >
                <View style={styles.header}>
                    <View>
                        <Text style={styles.title}>Animasyonlar</Text>
                        <Text style={styles.subtitle}>{ANIMATIONS.length} efekt hazır</Text>
                    </View>
                </View>

                {/* Kategori Filtreleri */}
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.categoryRow}
                >
                    {[{ id: 'all', title: 'Tümü' }, ...ANIMATION_CATEGORIES].map((cat) => {
                        const isSelected = selectedCategory === cat.id;
                        return (
                            <TouchableOpacity
                                key={cat.id}
                                onPress={() => setSelectedCategory(cat.id)}
                                style={[
                                    styles.catChip,
                                    isSelected && {
                                        backgroundColor: hexToRgba(accentColor, 0.18),
                                    },
                                ]}
                            >
                                <Text
                                    style={[
                                        styles.catText,
                                        isSelected && { color: THEME.text.primary },
                                    ]}
                                >
                                    {cat.title}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </ScrollView>

                {/* Animasyon Kartları (Mat Koyu + İnce Kenarlık) */}
                <View style={styles.grid}>
                    {visibleAnimations.map((item) => {
                        const isActive =
                            (status.mode === 'animation' || (item.isSolid && status.mode === 'solid')) &&
                            activeId === item.id;
                        const primary = item.colors?.[0] || accentColor;

                        return (
                            <TouchableOpacity
                                key={item.id}
                                activeOpacity={0.82}
                                onPress={() => handleSelectAnimation(item)}
                                style={[
                                    styles.card,
                                    isActive && {
                                        backgroundColor: hexToRgba(primary, 0.14),
                                    },
                                ]}
                            >
                                <View style={styles.cardTop}>
                                    <View
                                        style={[
                                            styles.iconBox,
                                            {
                                                backgroundColor: hexToRgba(primary, 0.14),
                                            },
                                        ]}
                                    >
                                        <MaterialIcons name={item.icon} size={18} color={primary} />
                                    </View>

                                    <View style={styles.cardActions}>
                                        <TouchableOpacity
                                            activeOpacity={0.7}
                                            onPress={() => toggleFavorite(item.id)}
                                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                            style={styles.cardSettingsBtn}
                                        >
                                            <MaterialIcons
                                                name={favoriteIds.includes(item.id) ? 'star' : 'star-border'}
                                                size={17}
                                                color={favoriteIds.includes(item.id) ? '#FFD600' : THEME.text.muted}
                                            />
                                        </TouchableOpacity>

                                        <TouchableOpacity
                                            activeOpacity={0.7}
                                            onPress={() => handleOpenSettings(item)}
                                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                            style={styles.cardSettingsBtn}
                                        >
                                            <MaterialIcons
                                                name="tune"
                                                size={16}
                                                color={isActive ? primary : THEME.text.secondary}
                                            />
                                        </TouchableOpacity>
                                    </View>
                                </View>

                                <View style={styles.dotsRow}>
                                    {(item.colors || []).slice(0, 4).map((c, idx) => (
                                        <View key={idx} style={[styles.colorDot, { backgroundColor: c }]} />
                                    ))}
                                </View>

                                <Text style={styles.cardTitle} numberOfLines={1}>
                                    {item.name}
                                </Text>
                                <Text style={styles.cardDesc} numberOfLines={2}>
                                    {item.description}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>
            </ScrollView>

            {/* Animasyon Ayar Modalı */}
            <Modal
                visible={!!editingItem}
                transparent
                animationType="fade"
                onRequestClose={closeSettingsModal}
            >
                <Pressable style={styles.modalBackdrop} onPress={closeSettingsModal}>
                    <Animated.View style={[styles.modalSheet, { transform: [{ translateY: slideAnim }] }]}>
                        <Pressable style={{ flex: 1 }} onPress={(e) => e.stopPropagation()}>
                            <View style={styles.handle} />

                            {editingItem && (
                                <>
                                    <View style={styles.sheetHeader}>
                                        <View>
                                            <Text style={styles.sheetTitle}>{editingItem.name}</Text>
                                            <Text style={styles.sheetSub}>{editingItem.description}</Text>
                                        </View>
                                        <TouchableOpacity
                                            onPress={closeSettingsModal}
                                            style={styles.closeBtn}
                                        >
                                            <MaterialIcons name="close" size={18} color={THEME.text.secondary} />
                                        </TouchableOpacity>
                                    </View>

                                    <BrightnessSlider
                                        initialValue={status.brightness ?? 255}
                                        onValueChange={(val) => applyUpdate({ brightness: val })}
                                    />

                                    {!editingItem.isSolid && (
                                        <SpeedSlider
                                            initialValue={status.speed ?? 128}
                                            onValueChange={(val) => applyUpdate({ speed: val })}
                                        />
                                    )}

                                    {editingItem.hasColorPicker && (
                                        <ColorPicker
                                            initialColor={currentHex}
                                            onColorChange={throttledColor}
                                            onSelect={throttledColor}
                                        />
                                    )}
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
        marginBottom: 16,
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
    categoryRow: {
        gap: 8,
        paddingBottom: 16,
    },
    catChip: {
        paddingHorizontal: 14,
        paddingVertical: 8,
        borderRadius: THEME.radius.pill,
        backgroundColor: THEME.bg.surface,
    },
    catText: {
        fontFamily: THEME.fonts.medium,
        fontSize: 12,
        color: THEME.text.secondary,
    },
    grid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 10,
    },
    card: {
        width: '48.4%',
        backgroundColor: THEME.bg.surface,
        borderRadius: THEME.radius.lg,
        padding: 14,
    },
    cardTop: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 14,
    },
    iconBox: {
        width: 36,
        height: 36,
        borderRadius: 11,
        justifyContent: 'center',
        alignItems: 'center',
    },
    dotsRow: {
        flexDirection: 'row',
        gap: 4,
        marginBottom: 8,
    },
    cardSettingsBtn: {
        width: 30,
        height: 30,
        borderRadius: 9,
        backgroundColor: '#181B22',
        justifyContent: 'center',
        alignItems: 'center',
    },
    cardActions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    colorDot: {
        width: 7,
        height: 7,
        borderRadius: 3.5,
    },
    cardTitle: {
        fontFamily: THEME.fonts.semibold,
        fontSize: 15,
        color: THEME.text.primary,
    },
    cardDesc: {
        fontFamily: THEME.fonts.regular,
        fontSize: 11,
        color: THEME.text.secondary,
        marginTop: 4,
        lineHeight: 16,
    },
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.74)',
        justifyContent: 'flex-end',
    },
    modalSheet: {
        backgroundColor: THEME.bg.surface,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        paddingHorizontal: 18,
        paddingTop: 12,
        paddingBottom: 34,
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
        marginBottom: 16,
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
});
