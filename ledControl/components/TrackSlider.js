import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, StyleSheet, Text, Animated, PanResponder } from 'react-native';
import { Feather } from '@expo/vector-icons';
import debounce from 'lodash.debounce';
import { THEME, isLightHex } from '../constants/theme';

/**
 * Paylaşılan dokunmatik/mouse yatay kaydırıcı (Parlaklık ve Hız için).
 */
export default function TrackSlider({
    label,
    iconName = 'sun',
    initialValue = 255,
    fillColor = '#F4F5F7',
    onValueChange,
}) {
    const [sliderValue, setSliderValue] = useState(initialValue);
    const containerWidthRef = useRef(0);
    const startXRef = useRef(0);
    const fillWidthAnim = useRef(new Animated.Value(0)).current;
    const isDragging = useRef(false);

    useEffect(() => {
        if (!isDragging.current) {
            setSliderValue(initialValue);
            if (containerWidthRef.current > 0) {
                const targetWidth = (initialValue / 255) * containerWidthRef.current;
                Animated.timing(fillWidthAnim, {
                    toValue: targetWidth,
                    duration: 220,
                    useNativeDriver: false,
                }).start();
            }
        }
    }, [initialValue, fillWidthAnim]);

    const debouncedOnValueChange = useCallback(
        debounce((val) => {
            if (onValueChange) onValueChange(val);
        }, 140),
        [onValueChange]
    );

    useEffect(() => () => debouncedOnValueChange.cancel(), [debouncedOnValueChange]);

    const updateValue = (x) => {
        const w = containerWidthRef.current;
        if (w <= 0 || typeof x !== 'number' || Number.isNaN(x)) return;
        const clampedX = Math.max(0, Math.min(x, w));
        const newValue = Math.round((clampedX / w) * 255);
        setSliderValue(newValue);
        debouncedOnValueChange(newValue);
        fillWidthAnim.setValue(clampedX);
    };

    const panResponder = useRef(
        PanResponder.create({
            onStartShouldSetPanResponder: () => true,
            onMoveShouldSetPanResponder: () => true,
            onPanResponderGrant: (evt) => {
                isDragging.current = true;
                const localX = evt.nativeEvent.locationX ?? 0;
                startXRef.current = localX;
                updateValue(localX);
            },
            onPanResponderMove: (_, gestureState) => {
                updateValue(startXRef.current + gestureState.dx);
            },
            onPanResponderRelease: () => {
                isDragging.current = false;
            },
            onPanResponderTerminate: () => {
                isDragging.current = false;
            },
        })
    ).current;

    const percentage = Math.round((sliderValue / 255) * 100);
    const lightFill = isLightHex(fillColor);
    const iconColor = sliderValue > 28 ? (lightFill ? '#08090C' : '#F4F5F7') : THEME.text.primary;
    const textColor = sliderValue > 210 ? (lightFill ? '#08090C' : '#F4F5F7') : THEME.text.primary;

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <Text style={styles.label}>{label}</Text>
            </View>

            <View
                style={styles.sliderWrapper}
                onLayout={(e) => {
                    const w = e.nativeEvent.layout.width;
                    containerWidthRef.current = w;
                    if (!isDragging.current && w > 0) {
                        fillWidthAnim.setValue((sliderValue / 255) * w);
                    }
                }}
                {...panResponder.panHandlers}
            >
                <View style={styles.trackBase} pointerEvents="none">
                    <Animated.View
                        style={[
                            styles.trackFill,
                            { width: fillWidthAnim, backgroundColor: fillColor },
                        ]}
                    />
                    <View style={styles.contentOverlay}>
                        <View style={styles.iconWrap}>
                            <Feather name={iconName} size={20} color={iconColor} />
                        </View>
                        <Text style={[styles.percentageText, { color: textColor }]}>
                            %{percentage}
                        </Text>
                    </View>
                </View>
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
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 10,
    },
    label: {
        fontSize: 11,
        fontFamily: THEME.fonts.semibold,
        color: THEME.text.secondary,
        letterSpacing: 1.4,
    },
    valueText: {
        fontSize: 12,
        fontFamily: THEME.fonts.semibold,
        color: THEME.text.muted,
        fontVariant: ['tabular-nums'],
    },
    sliderWrapper: {
        height: 56,
        width: '100%',
        justifyContent: 'center',
    },
    trackBase: {
        width: '100%',
        height: 56,
        borderRadius: 16,
        backgroundColor: THEME.bg.track,
        overflow: 'hidden',
        position: 'relative',
    },
    trackFill: {
        height: '100%',
        position: 'absolute',
        top: 0,
        left: 0,
    },
    contentOverlay: {
        ...StyleSheet.absoluteFillObject,
        height: 56,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 18,
    },
    iconWrap: {
        width: 24,
        height: 24,
        justifyContent: 'center',
        alignItems: 'center',
    },
    percentageText: {
        fontSize: 15,
        fontFamily: THEME.fonts.bold,
        fontVariant: ['tabular-nums'],
    },
});
