import React, { createContext, useState, useEffect, useContext, useCallback, useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LedService } from '../services/api';
import { ANIMATIONS, GRADIENTS, MODE_LABELS } from '../constants/ledConfig';
import { rgbToHex } from '../constants/theme';

const STORAGE_KEYS = {
    FAVORITES: '@ledcontrol/favorites',
    CUSTOM_GRADIENT: '@ledcontrol/custom_gradient',
    CUSTOM_SCENES: '@ledcontrol/custom_scenes',
    POMODORO: '@ledcontrol/pomodoro',
};
const DEFAULT_FAVORITES = ['aurora', 'breathing_spectrum', 'fire', 'rainbow'];
const DEFAULT_GRADIENT = ['#FF2A2A', '#00E676', '#2979FF'];
const DEFAULT_POMODORO = {
    workMin: 25,
    breakMin: 5,
    rounds: 4,
    color: '#00E676',
};

const LedContext = createContext();

const INITIAL_STATUS = {
    power: false,
    brightness: 255,
    speed: 128,
    mode: 'solid',
    active_animation: 'rainbow',
    gradient_theme: 'gradient1',
    gradient_animation: false,
    color: { r: 255, g: 255, b: 255 },
};

export const LedProvider = ({ children }) => {
    const [status, setStatus] = useState(INITIAL_STATUS);
    const [latency, setLatency] = useState(null);
    const [isConnected, setIsConnected] = useState(true);
    const [favoriteIds, setFavoriteIds] = useState(DEFAULT_FAVORITES);
    const [savedGradientColors, setSavedGradientColors] = useState(DEFAULT_GRADIENT);
    const [customScenes, setCustomScenes] = useState([]);
    const [pomodoroConfig, setPomodoroConfig] = useState(DEFAULT_POMODORO);
    const [pomodoroRun, setPomodoroRun] = useState({
        active: false,
        phase: 'work',
        round: 1,
        remainingSec: 0,
        totalSec: 1500,
    });

    useEffect(() => {
        let mounted = true;
        (async () => {
            try {
                const [favRaw, gradRaw, scenesRaw, pomoRaw] = await Promise.all([
                    AsyncStorage.getItem(STORAGE_KEYS.FAVORITES),
                    AsyncStorage.getItem(STORAGE_KEYS.CUSTOM_GRADIENT),
                    AsyncStorage.getItem(STORAGE_KEYS.CUSTOM_SCENES),
                    AsyncStorage.getItem(STORAGE_KEYS.POMODORO),
                ]);
                if (!mounted) return;
                if (favRaw) {
                    const parsed = JSON.parse(favRaw);
                    if (Array.isArray(parsed)) setFavoriteIds(parsed);
                }
                if (gradRaw) {
                    const parsed = JSON.parse(gradRaw);
                    if (Array.isArray(parsed) && parsed.length === 3) setSavedGradientColors(parsed);
                }
                if (scenesRaw) {
                    const parsed = JSON.parse(scenesRaw);
                    if (Array.isArray(parsed)) setCustomScenes(parsed);
                }
                if (pomoRaw) {
                    const parsed = JSON.parse(pomoRaw);
                    if (parsed && typeof parsed === 'object') {
                        setPomodoroConfig({ ...DEFAULT_POMODORO, ...parsed });
                    }
                }
            } catch (e) {
                console.warn('AsyncStorage okuma hatası:', e);
            }
        })();
        return () => {
            mounted = false;
        };
    }, []);

    useEffect(() => {
        if (!pomodoroRun.active) return undefined;
        if (status.mode !== 'pomodoro' || !status.power) {
            setPomodoroRun((prev) => ({ ...prev, active: false }));
            return undefined;
        }
        const t = setTimeout(() => {
            setPomodoroRun((prev) => {
                if (!prev.active) return prev;
                if (prev.remainingSec > 1) {
                    return { ...prev, remainingSec: prev.remainingSec - 1 };
                }
                if (prev.phase === 'work') {
                    const brSec = pomodoroConfig.breakMin * 60;
                    return { ...prev, phase: 'break', remainingSec: brSec, totalSec: brSec };
                }
                if (prev.round < pomodoroConfig.rounds) {
                    const wkSec = pomodoroConfig.workMin * 60;
                    return {
                        ...prev,
                        phase: 'work',
                        round: prev.round + 1,
                        remainingSec: wkSec,
                        totalSec: wkSec,
                    };
                }
                return { ...prev, active: false, phase: 'done', remainingSec: 0 };
            });
        }, 1000);
        return () => clearTimeout(t);
    }, [pomodoroRun, status.mode, status.power, pomodoroConfig]);

    const toggleFavorite = useCallback((animId) => {
        setFavoriteIds((prev) => {
            const next = prev.includes(animId)
                ? prev.filter((id) => id !== animId)
                : [...prev, animId];
            AsyncStorage.setItem(STORAGE_KEYS.FAVORITES, JSON.stringify(next)).catch(() => {});
            return next;
        });
    }, []);

    const saveCustomGradientColors = useCallback((colors) => {
        setSavedGradientColors(colors);
        AsyncStorage.setItem(STORAGE_KEYS.CUSTOM_GRADIENT, JSON.stringify(colors)).catch(() => {});
    }, []);

    const fetchStatus = useCallback(async () => {
        const startTime = Date.now();
        const data = await LedService.getStatus();
        const elapsed = Date.now() - startTime;

        if (data) {
            setStatus((prev) => ({ ...prev, ...data }));
            setLatency(elapsed);
            setIsConnected(true);
        } else {
            setIsConnected(false);
        }
    }, []);

    useEffect(() => {
        fetchStatus();
        const interval = setInterval(fetchStatus, 3000);
        return () => clearInterval(interval);
    }, [fetchStatus]);

    const updateLocalStatus = useCallback((updates) => {
        setStatus((prev) => ({ ...prev, ...updates }));
    }, []);

    const applyUpdate = useCallback(async (updates) => {
        setStatus((prev) => ({ ...prev, ...updates }));
        const ok = await LedService.updateStatus(updates);
        if (!ok) {
            setIsConnected(false);
        }
        return ok;
    }, []);

    // O an LED şeridinde yanan renge göre dinamik aksan rengi
    const accentColor = useMemo(() => {
        if (!status.power) return '#6B7280';

        if (status.mode === 'solid' && status.color) {
            const hex = rgbToHex(status.color.r, status.color.g, status.color.b);
            return hex === '#000000' ? '#F4F5F7' : hex;
        }
        if (status.mode === 'animation') {
            if (status.active_animation === 'rainbow') return '#00E5FF';
            const anim = ANIMATIONS.find((a) => a.id === status.active_animation);
            if (anim?.hasColorPicker && status.color) {
                const hex = rgbToHex(status.color.r, status.color.g, status.color.b);
                if (hex !== '#000000') return hex;
            }
            return anim?.colors?.[0] || '#00E5FF';
        }
        if (status.mode === 'gradient') {
            const grad = GRADIENTS.find((g) => g.theme === status.gradient_theme);
            return grad?.colors?.[0] || '#9D4EDD';
        }
        if (status.mode === 'custom_gradient' && status.custom_gradient?.c1) {
            return status.custom_gradient.c1;
        }
        if (status.mode === 'f1') return '#E10600';
        if (status.mode === 'ambilight') return '#00E5FF';
        if (status.mode === 'music') return '#2979FF';
        if (status.mode === 'ping_pong') return '#FF6D00';
        if (status.mode === 'dj') return '#FFAB00';
        if (status.mode === 'gyro') return '#536DFE';
        if (status.mode === 'pomodoro') return pomodoroConfig.color || '#00E676';

        return '#F4F5F7';
    }, [status]);

    const saveCustomScene = useCallback(
        (rawName) => {
            const name = (rawName || '').trim() || 'Özel Sahne';
            const brightnessPercent = Math.round(((status.brightness ?? 255) / 255) * 100);
            const modeLabel =
                status.mode === 'animation'
                    ? ANIMATIONS.find((a) => a.id === status.active_animation)?.name || 'Animasyon'
                    : MODE_LABELS[status.mode] || 'Özel';

            const payload = {
                power: true,
                mode: status.mode,
                brightness: status.brightness ?? 255,
                speed: status.speed ?? 128,
            };
            if (status.mode === 'solid' || status.mode === 'animation') {
                if (status.color) payload.color = status.color;
            }
            if (status.mode === 'animation') {
                payload.active_animation = status.active_animation;
            }
            if (status.mode === 'gradient') {
                payload.gradient_theme = status.gradient_theme;
                payload.gradient_animation = !!status.gradient_animation;
            }
            if (status.mode === 'custom_gradient') {
                payload.custom_gradient = status.custom_gradient;
                payload.gradient_animation = !!status.gradient_animation;
            }

            const newScene = {
                id: `custom_${Date.now()}`,
                name,
                subtitle: `${modeLabel} · %${brightnessPercent}`,
                color: accentColor === '#6B7280' ? '#00E5FF' : accentColor,
                payload,
            };

            setCustomScenes((prev) => {
                const next = [newScene, ...prev];
                AsyncStorage.setItem(STORAGE_KEYS.CUSTOM_SCENES, JSON.stringify(next)).catch(() => {});
                return next;
            });
            return newScene;
        },
        [status, accentColor]
    );

    const deleteCustomScene = useCallback((sceneId) => {
        setCustomScenes((prev) => {
            const next = prev.filter((s) => s.id !== sceneId);
            AsyncStorage.setItem(STORAGE_KEYS.CUSTOM_SCENES, JSON.stringify(next)).catch(() => {});
            return next;
        });
    }, []);

    const savePomodoroConfig = useCallback((cfg) => {
        const clean = {
            workMin: Math.max(1, Math.min(180, Number(cfg.workMin) || 25)),
            breakMin: Math.max(1, Math.min(60, Number(cfg.breakMin) || 5)),
            rounds: Math.max(1, Math.min(12, Number(cfg.rounds) || 4)),
            color: cfg.color || '#00E676',
        };
        setPomodoroConfig(clean);
        AsyncStorage.setItem(STORAGE_KEYS.POMODORO, JSON.stringify(clean)).catch(() => {});
        return clean;
    }, []);

    const startPomodoro = useCallback(
        async (overrideCfg) => {
            const cfg = savePomodoroConfig(overrideCfg || pomodoroConfig);
            const hex = cfg.color.replace('#', '');
            const r = parseInt(hex.slice(0, 2), 16) || 0;
            const g = parseInt(hex.slice(2, 4), 16) || 230;
            const b = parseInt(hex.slice(4, 6), 16) || 118;
            const workSec = cfg.workMin * 60;
            setPomodoroRun({
                active: true,
                phase: 'work',
                round: 1,
                remainingSec: workSec,
                totalSec: workSec,
            });
            return applyUpdate({
                power: true,
                mode: 'pomodoro',
                pomodoro: {
                    work_min: cfg.workMin,
                    break_min: cfg.breakMin,
                    rounds: cfg.rounds,
                    r,
                    g,
                    b,
                    trigger: Date.now(),
                },
            });
        },
        [pomodoroConfig, savePomodoroConfig, applyUpdate]
    );

    const stopPomodoro = useCallback(async () => {
        setPomodoroRun((prev) => ({ ...prev, active: false }));
        return applyUpdate({ mode: 'solid' });
    }, [applyUpdate]);

    return (
        <LedContext.Provider
            value={{
                status,
                latency,
                isConnected,
                accentColor,
                favoriteIds,
                toggleFavorite,
                savedGradientColors,
                saveCustomGradientColors,
                customScenes,
                saveCustomScene,
                deleteCustomScene,
                pomodoroConfig,
                pomodoroRun,
                savePomodoroConfig,
                startPomodoro,
                stopPomodoro,
                fetchStatus,
                updateLocalStatus,
                applyUpdate,
            }}
        >
            {children}
        </LedContext.Provider>
    );
};

export const useLed = () => useContext(LedContext);
