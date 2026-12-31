import React, { useState, useRef, useEffect, useCallback } from 'react';
import { View, StyleSheet, Animated, Text, PanResponder } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { throttle } from 'lodash';
import { THEME } from '../constants/theme';

const THUMB_SIZE = 28;

const hexToHue = (hex) => {
    if (!hex || typeof hex !== 'string' || !hex.startsWith('#') || hex.length !== 7) return 0;
    const r = parseInt(hex.slice(1, 3), 16) / 255;
    const g = parseInt(hex.slice(3, 5), 16) / 255;
    const b = parseInt(hex.slice(5, 7), 16) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    if (d === 0) return 0;
    let h = 0;
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = Math.round(h * 60);
    return h < 0 ? h + 360 : h;
};

const getThumbXForHex = (hex, width) => {
    const half = THUMB_SIZE / 2;
    if (width <= THUMB_SIZE) return half;
    const hue = hexToHue(hex);
    return half + (hue / 360) * (width - THUMB_SIZE);
};

export default function ColorPicker({ onColorChange, onSelect, initialColor = '#FF2A2A' }) {
    const [currentColor, setCurrentColor] = useState(initialColor);
    const containerWidthRef = useRef(0);
    const startXRef = useRef(0);
    const isDragging = useRef(false);
    const currentColorRef = useRef(initialColor);
    const thumbAnim = useRef(new Animated.Value(THUMB_SIZE / 2)).current;

    const throttledOnColorChange = useCallback(
        throttle((color) => {
            if (onColorChange) onColorChange(color);
        }, 70, { leading: true, trailing: true }),
        [onColorChange]
    );

    useEffect(() => () => throttledOnColorChange.cancel(), [throttledOnColorChange]);

    useEffect(() => {
        if (!isDragging.current && initialColor) {
            setCurrentColor(initialColor);
            currentColorRef.current = initialColor;
            const w = containerWidthRef.current;
            if (w > 0) {
                Animated.timing(thumbAnim, {
                    toValue: getThumbXForHex(initialColor, w),
                    duration: 180,
                    useNativeDriver: true,
                }).start();
            }
        }
    }, [initialColor, thumbAnim]);

    const hslToHex = (h, s, l) => {
        l /= 100;
        const a = (s * Math.min(l, 1 - l)) / 100;
        const f = (n) => {
            const k = (n + h / 30) % 12;
            const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
            return Math.round(255 * color).toString(16).padStart(2, '0');
        };
        return `#${f(0)}${f(8)}${f(4)}`;
    };

    const updateColorFromPosition = (x) => {
        const w = containerWidthRef.current;
        if (w <= 0 || typeof x !== 'number' || Number.isNaN(x)) return;
        const half = THUMB_SIZE / 2;
        const clampedX = Math.max(half, Math.min(x, w - half));
        const ratio = (clampedX - half) / Math.max(1, w - THUMB_SIZE);
        const hue = Math.max(0, Math.min(359, ratio * 360));
        const color = hslToHex(hue, 100, 50);

        currentColorRef.current = color;
        setCurrentColor(color);
        throttledOnColorChange(color);
        thumbAnim.setValue(clampedX);
    };

    const panResponder = useRef(
        PanResponder.create({
            onStartShouldSetPanResponder: () => true,
            onMoveShouldSetPanResponder: () => true,
            onPanResponderGrant: (evt) => {
                isDragging.current = true;
                const localX = evt.nativeEvent.locationX ?? 0;
                startXRef.current = localX;
                updateColorFromPosition(localX);
            },
            onPanResponderMove: (_, gestureState) => {
                updateColorFromPosition(startXRef.current + gestureState.dx);
            },
            onPanResponderRelease: () => {
                isDragging.current = false;
                if (onSelect) onSelect(currentColorRef.current);
            },
            onPanResponderTerminate: () => {
                isDragging.current = false;
            },
        })
    ).current;

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <Text style={styles.label}>SPEKTRUM</Text>
            </View>

            <View
                style={styles.pickerContainer}
                onLayout={(e) => {
                    const w = e.nativeEvent.layout.width;
                    containerWidthRef.current = w;
                    if (!isDragging.current && w > 0) {
                        thumbAnim.setValue(getThumbXForHex(currentColorRef.current, w));
                    }
                }}
                {...panResponder.panHandlers}
            >
                <View style={StyleSheet.absoluteFill} pointerEvents="none">
                    <LinearGradient
                        colors={['#ff0000', '#ffff00', '#00ff00', '#00ffff', '#0000ff', '#ff00ff', '#ff0000']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 0 }}
                        style={styles.gradient}
                    />
                </View>

                <Animated.View
                    pointerEvents="none"
                    style={[
                        styles.thumb,
                        {
                            backgroundColor: currentColor,
                            transform: [{ translateX: Animated.subtract(thumbAnim, THUMB_SIZE / 2) }],
                        },
                    ]}
                />
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        width: '100%',
        paddingVertical: 8,
    },
    header: {
        marginBottom: 10,
    },
    label: {
        fontSize: 11,
        fontFamily: THEME.fonts.semibold,
        color: THEME.text.secondary,
        letterSpacing: 1.4,
    },
    pickerContainer: {
        height: 56,
        borderRadius: 16,
        justifyContent: 'center',
        overflow: 'hidden',
    },
    gradient: {
        flex: 1,
    },
    thumb: {
        width: THUMB_SIZE,
        height: THUMB_SIZE,
        borderRadius: THUMB_SIZE / 2,
        position: 'absolute',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.55,
        shadowRadius: 5,
        elevation: 5,
    },
});
