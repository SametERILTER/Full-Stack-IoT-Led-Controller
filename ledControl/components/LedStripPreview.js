import React, { useEffect, useState, useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { GRADIENTS } from '../constants/ledConfig';
import { THEME } from '../constants/theme';

const DOT_COUNT = 14;

const clampByte = (v) => Math.max(0, Math.min(255, Math.round(v)));

const hslToRgb = (h, s = 1, l = 0.5) => {
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return [clampByte((r + m) * 255), clampByte((g + m) * 255), clampByte((b + m) * 255)];
};

const hexToRgbTuple = (hex) => {
    if (!hex || !hex.startsWith('#') || hex.length !== 7) return [255, 255, 255];
    return [
        parseInt(hex.slice(1, 3), 16),
        parseInt(hex.slice(3, 5), 16),
        parseInt(hex.slice(5, 7), 16),
    ];
};

const lerpColor = (c1, c2, t) => [
    clampByte(c1[0] + (c2[0] - c1[0]) * t),
    clampByte(c1[1] + (c2[1] - c1[1]) * t),
    clampByte(c1[2] + (c2[2] - c1[2]) * t),
];

const sampleGradient = (stops, pos) => {
    const p = ((pos % 1) + 1) % 1;
    const scaled = p * (stops.length - 1);
    const idx = Math.floor(scaled);
    const frac = scaled - idx;
    const c1 = stops[idx];
    const c2 = stops[Math.min(idx + 1, stops.length - 1)];
    return lerpColor(c1, c2, frac);
};

function computeFrame(status, tick) {
    if (!status.power) {
        return Array(DOT_COUNT).fill(null);
    }

    const bScale = Math.max(0.45, (status.brightness ?? 255) / 255);
    const speedFactor = 0.5 + ((status.speed ?? 128) / 255) * 1.8;
    const t = tick * 0.08 * speedFactor;

    const baseRgb = status.color
        ? [status.color.r ?? 255, status.color.g ?? 255, status.color.b ?? 255]
        : [255, 255, 255];

    const makeLed = ([r, g, b]) => {
        const sr = clampByte(r * bScale);
        const sg = clampByte(g * bScale);
        const sb = clampByte(b * bScale);
        if (sr < 6 && sg < 6 && sb < 6) return null;
        // Çekirdek biraz daha beyaza yakın parlar (gerçek LED lens hissi)
        const cr = clampByte(sr + (255 - sr) * 0.42);
        const cg = clampByte(sg + (255 - sg) * 0.42);
        const cb = clampByte(sb + (255 - sb) * 0.42);
        return {
            glow: `rgb(${sr}, ${sg}, ${sb})`,
            halo: `rgba(${sr}, ${sg}, ${sb}, 0.52)`,
            core: `rgb(${cr}, ${cg}, ${cb})`,
        };
    };

    const mode = status.mode;

    if (mode === 'solid') {
        const led = makeLed(baseRgb);
        return Array(DOT_COUNT).fill(led);
    }

    if (mode === 'gradient' || mode === 'custom_gradient') {
        let hexStops = ['#FF00FF', '#7A00FF', '#0000FF'];
        if (mode === 'gradient') {
            const grad = GRADIENTS.find((g) => g.theme === status.gradient_theme);
            if (grad) hexStops = grad.colors;
        } else if (status.custom_gradient) {
            hexStops = [
                status.custom_gradient.c1 || '#FF0000',
                status.custom_gradient.c2 || '#00FF00',
                status.custom_gradient.c3 || '#0000FF',
            ];
        }
        const stops = hexStops.map(hexToRgbTuple);
        const shift = status.gradient_animation ? t * 0.35 : 0;
        return Array.from({ length: DOT_COUNT }, (_, i) =>
            makeLed(sampleGradient(stops, i / (DOT_COUNT - 1) + shift))
        );
    }

    if (mode === 'f1') {
        const half = Math.floor(DOT_COUNT / 2);
        const fill = (Math.sin(t * 2.2) * 0.5 + 0.5) * half;
        return Array.from({ length: DOT_COUNT }, (_, i) => {
            const distFromEdge = Math.min(i, DOT_COUNT - 1 - i);
            if (distFromEdge > fill) return null;
            const ratio = distFromEdge / half;
            if (ratio < 0.45) return makeLed([0, 255, 50]);
            if (ratio < 0.8) return makeLed([255, 200, 0]);
            return makeLed([255, 20, 0]);
        });
    }

    if (mode === 'music') {
        const mid = Math.floor(DOT_COUNT / 2);
        const level = (Math.sin(t * 3.5) * 0.4 + Math.cos(t * 6.1) * 0.3 + 0.7) * mid * 0.7;
        return Array.from({ length: DOT_COUNT }, (_, i) => {
            const d = Math.abs(i - mid);
            if (d > level) return null;
            return makeLed(hslToRgb((d * 16 + t * 80) % 360, 1, 0.5));
        });
    }

    if (mode === 'ambilight') {
        const stops = [[0, 229, 255], [157, 78, 221], [255, 109, 0], [0, 229, 255]];
        return Array.from({ length: DOT_COUNT }, (_, i) =>
            makeLed(sampleGradient(stops, i / DOT_COUNT + t * 0.25))
        );
    }

    if (mode === 'gyro') {
        const pos = ((status.tilt_x ?? 0) + 1) * 0.5 * (DOT_COUNT - 1);
        return Array.from({ length: DOT_COUNT }, (_, i) => {
            const d = Math.abs(i - pos);
            if (d > 2.2) return null;
            const k = 1 - d / 2.2;
            return makeLed([baseRgb[0] * k, baseRgb[1] * k, baseRgb[2] * k]);
        });
    }

    if (mode === 'ping_pong') {
        const ball = Math.round((Math.sin(t * 2.5) * 0.5 + 0.5) * (DOT_COUNT - 3)) + 1;
        return Array.from({ length: DOT_COUNT }, (_, i) => {
            if (i === 0) return makeLed([255, 109, 0]);
            if (i === DOT_COUNT - 1) return makeLed([0, 229, 255]);
            if (Math.abs(i - ball) <= 1) return makeLed([255, 255, 255]);
            return null;
        });
    }

    if (mode === 'dj') {
        const pulse = Math.sin(t * 5) * 0.5 + 0.5;
        return Array.from({ length: DOT_COUNT }, (_, i) =>
            i % 2 === Math.floor(t * 4) % 2
                ? makeLed([255 * pulse, 171 * pulse, 0])
                : null
        );
    }

    const anim = status.active_animation || 'rainbow';
    return Array.from({ length: DOT_COUNT }, (_, i) => {
        const norm = i / (DOT_COUNT - 1);
        switch (anim) {
            case 'rainbow':
                return makeLed(hslToRgb((norm * 360 - t * 90) % 360, 1, 0.5));
            case 'breathing': {
                const br = 0.15 + 0.85 * (0.5 + 0.5 * Math.sin(t * 2.2));
                return makeLed([baseRgb[0] * br, baseRgb[1] * br, baseRgb[2] * br]);
            }
            case 'breathing_spectrum': {
                const br = 0.12 + 0.88 * (0.5 + 0.5 * Math.sin(t * 1.6));
                const hue = (t * 24 + norm * 55) % 360;
                const rgb = hslToRgb(hue, 0.85, 0.55);
                return makeLed([rgb[0] * br, rgb[1] * br, rgb[2] * br]);
            }
            case 'fire': {
                const flicker = 0.55 + 0.45 * Math.sin(i * 1.9 + t * 9) * Math.cos(i * 0.7 - t * 5);
                return makeLed([255 * flicker, 95 * flicker * flicker, 0]);
            }
            case 'larson': {
                const pos = (Math.sin(t * 2.5) * 0.5 + 0.5) * (DOT_COUNT - 1);
                const d = Math.abs(i - pos);
                const k = Math.max(0, 1 - d / 3);
                return k > 0 ? makeLed([baseRgb[0] * k, baseRgb[1] * k, baseRgb[2] * k]) : null;
            }
            case 'meteor':
            case 'comet': {
                const head = (t * 7) % DOT_COUNT;
                const dist = (head - i + DOT_COUNT) % DOT_COUNT;
                const k = dist < 6 ? 1 - dist / 6 : 0;
                return k > 0 ? makeLed([baseRgb[0] * k, baseRgb[1] * k, baseRgb[2] * k]) : null;
            }
            case 'aurora': {
                const stops = [[0, 255, 170], [130, 50, 255], [0, 200, 110], [0, 255, 170]];
                return makeLed(sampleGradient(stops, norm + Math.sin(t * 0.8 + norm * 3) * 0.2));
            }
            case 'plasma':
            case 'color_waves':
            case 'palette': {
                const mix = 0.5 + 0.5 * Math.sin(norm * 5 + t * 2);
                const waveRgb = hslToRgb((norm * 180 + t * 60) % 360, 0.95, 0.5);
                return makeLed(lerpColor(baseRgb, waveRgb, mix * 0.55));
            }
            case 'wave': {
                const w = 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(i * 0.55 - t * 4));
                return makeLed([baseRgb[0] * w, baseRgb[1] * w, baseRgb[2] * w]);
            }
            case 'theater': {
                return (i + Math.floor(t * 4)) % 3 === 0 ? makeLed(baseRgb) : null;
            }
            case 'duel': {
                const p1 = (t * 6) % DOT_COUNT;
                const p2 = DOT_COUNT - 1 - p1;
                if (Math.abs(i - p1) < 1.8) return makeLed([255, 30, 30]);
                if (Math.abs(i - p2) < 1.8) return makeLed([40, 120, 255]);
                return null;
            }
            case 'converge': {
                const p = (t * 5) % (DOT_COUNT / 2);
                const dEdge = Math.min(i, DOT_COUNT - 1 - i);
                return Math.abs(dEdge - p) < 1.6 ? makeLed([0, 230, 160]) : null;
            }
            case 'dualscan': {
                const p = (Math.sin(t * 2.5) * 0.5 + 0.5) * (DOT_COUNT / 2);
                const dEdge = Math.min(i, DOT_COUNT - 1 - i);
                return Math.abs(dEdge - p) < 1.6 ? makeLed(baseRgb) : null;
            }
            case 'horizon': {
                const stops = [[253, 187, 45], baseRgb, [253, 187, 45]];
                return makeLed(sampleGradient(stops, norm + t * 0.25));
            }
            case 'party':
                return makeLed(hslToRgb(((i * 37 + Math.floor(t * 6) * 53) % 360), 1, 0.5));
            case 'lightspeed': {
                const active = ((i + Math.floor(t * 8)) % 4) === 0;
                return active ? makeLed(baseRgb) : null;
            }
            case 'fireworks':
            case 'tetris': {
                const active = ((i * 7 + Math.floor(t * 6)) % 5) === 0;
                return active ? makeLed(baseRgb) : null;
            }
            default:
                return makeLed(hslToRgb((norm * 360 - t * 80) % 360, 1, 0.5));
        }
    });
}

export default function LedStripPreview({ status }) {
    const [tick, setTick] = useState(0);

    const needsAnimation =
        status.power &&
        status.mode !== 'solid' &&
        !((status.mode === 'gradient' || status.mode === 'custom_gradient') && !status.gradient_animation);

    useEffect(() => {
        if (!needsAnimation) return;
        const id = setInterval(() => {
            setTick((prev) => (prev + 1) % 10000);
        }, 75);
        return () => clearInterval(id);
    }, [needsAnimation]);

    const leds = useMemo(() => computeFrame(status, tick), [status, tick]);
    const activeColors = leds.filter(Boolean);
    const leftGlow = activeColors[0]?.halo || 'transparent';
    const midGlow = activeColors[Math.floor(activeColors.length / 2)]?.halo || leftGlow;
    const rightGlow = activeColors[activeColors.length - 1]?.halo || midGlow;

    return (
        <View style={styles.stripContainer}>
            {/* Şeridin arkaya yaydığı yumuşak ortam ışığı */}
            {status.power && activeColors.length > 0 && (
                <LinearGradient
                    colors={[leftGlow, midGlow, rightGlow]}
                    start={{ x: 0, y: 0.5 }}
                    end={{ x: 1, y: 0.5 }}
                    style={styles.wallWash}
                    pointerEvents="none"
                />
            )}

            {/* İnce FPCB Şerit İzi */}
            <View style={styles.pcbRibbon} pointerEvents="none" />

            {/* Gerçekçi SMD 5050 LED Sırası */}
            <View style={styles.ledRow}>
                {leds.map((led, idx) => (
                    <View key={idx} style={styles.smdSlot}>
                        {/* Yan lehim padleri */}
                        <View style={styles.solderPadTopLeft} />
                        <View style={styles.solderPadBottomLeft} />
                        <View style={styles.solderPadTopRight} />
                        <View style={styles.solderPadBottomRight} />

                        {/* SMD 5050 Seramik Gövde */}
                        <View
                            style={[
                                styles.smdBody,
                                led && { shadowColor: led.glow, shadowOpacity: 0.9, shadowRadius: 10 },
                            ]}
                        >
                            {/* Silikon Lens Çukuru */}
                            <View style={styles.lensCavity}>
                                {led ? (
                                    <View
                                        style={[
                                            styles.ledEmitter,
                                            {
                                                backgroundColor: led.glow,
                                                shadowColor: led.glow,
                                            },
                                        ]}
                                    >
                                        <View style={[styles.ledCore, { backgroundColor: led.core }]} />
                                    </View>
                                ) : (
                                    <View style={styles.ledOff}>
                                        <View style={styles.deadDie} />
                                    </View>
                                )}
                            </View>
                        </View>
                    </View>
                ))}
            </View>

            {/* En soldan ve en sağdan yumuşak kaybolma gölgesi */}
            <LinearGradient
                colors={[THEME.bg.surface, 'rgba(17, 19, 24, 0)']}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={styles.edgeFadeLeft}
                pointerEvents="none"
            />
            <LinearGradient
                colors={['rgba(17, 19, 24, 0)', THEME.bg.surface]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={styles.edgeFadeRight}
                pointerEvents="none"
            />
        </View>
    );
}

const styles = StyleSheet.create({
    stripContainer: {
        position: 'relative',
        overflow: 'hidden',
        paddingVertical: 16,
        justifyContent: 'center',
    },
    wallWash: {
        ...StyleSheet.absoluteFillObject,
        borderRadius: 16,
        opacity: 0.45,
    },
    pcbRibbon: {
        position: 'absolute',
        left: 0,
        right: 0,
        height: 10,
        backgroundColor: 'rgba(255, 255, 255, 0.03)',
    },
    ledRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 2,
    },
    smdSlot: {
        width: 20,
        height: 20,
        justifyContent: 'center',
        alignItems: 'center',
        position: 'relative',
    },
    smdBody: {
        width: 18,
        height: 18,
        borderRadius: 3,
        backgroundColor: '#272C38',
        justifyContent: 'center',
        alignItems: 'center',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0,
        shadowRadius: 0,
    },
    lensCavity: {
        width: 13,
        height: 13,
        borderRadius: 3,
        backgroundColor: '#101218',
        justifyContent: 'center',
        alignItems: 'center',
    },
    ledOff: {
        width: 11,
        height: 11,
        borderRadius: 2.5,
        backgroundColor: '#161922',
        justifyContent: 'center',
        alignItems: 'center',
    },
    deadDie: {
        width: 3,
        height: 3,
        borderRadius: 1,
        backgroundColor: '#2D3240',
    },
    ledEmitter: {
        width: 12,
        height: 12,
        borderRadius: 3,
        justifyContent: 'center',
        alignItems: 'center',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 1,
        shadowRadius: 12,
        elevation: 8,
    },
    ledCore: {
        width: 6,
        height: 6,
        borderRadius: 1.5,
    },
    solderPadTopLeft: {
        position: 'absolute',
        left: 0,
        top: 3.5,
        width: 2.5,
        height: 4,
        borderRadius: 1,
        backgroundColor: '#4B5263',
    },
    solderPadBottomLeft: {
        position: 'absolute',
        left: 0,
        bottom: 3.5,
        width: 2.5,
        height: 4,
        borderRadius: 1,
        backgroundColor: '#4B5263',
    },
    solderPadTopRight: {
        position: 'absolute',
        right: 0,
        top: 3.5,
        width: 2.5,
        height: 4,
        borderRadius: 1,
        backgroundColor: '#4B5263',
    },
    solderPadBottomRight: {
        position: 'absolute',
        right: 0,
        bottom: 3.5,
        width: 2.5,
        height: 4,
        borderRadius: 1,
        backgroundColor: '#4B5263',
    },
    edgeFadeLeft: {
        position: 'absolute',
        left: 0,
        top: 0,
        bottom: 0,
        width: 42,
    },
    edgeFadeRight: {
        position: 'absolute',
        right: 0,
        top: 0,
        bottom: 0,
        width: 42,
    },
});
