import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { hexToRgba } from '../constants/theme';

export default function AmbientGlow({ color, alpha = 0.12, height = 200 }) {
    const [layers, setLayers] = useState({ prev: color, cur: color });
    const fadeAnim = useRef(new Animated.Value(1)).current;

    useEffect(() => {
        if (color === layers.cur) return;
        setLayers({ prev: layers.cur, cur: color });
        fadeAnim.setValue(0);
        Animated.timing(fadeAnim, {
            toValue: 1,
            duration: 420,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
        }).start();
    }, [color]);

    return (
        <>
            <LinearGradient
                colors={[hexToRgba(layers.prev, alpha), 'transparent']}
                style={[styles.glow, { height }]}
                pointerEvents="none"
            />
            <Animated.View
                pointerEvents="none"
                style={[styles.glow, { height, opacity: fadeAnim }]}
            >
                <LinearGradient
                    colors={[hexToRgba(layers.cur, alpha), 'transparent']}
                    style={StyleSheet.absoluteFill}
                />
            </Animated.View>
        </>
    );
}

const styles = StyleSheet.create({
    glow: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
    },
});
