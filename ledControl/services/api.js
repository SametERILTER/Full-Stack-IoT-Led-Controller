const FIREBASE_DB_URL = (process.env.EXPO_PUBLIC_FIREBASE_URL || '').replace(/\/$/, '');

export const hexToRgb = (hex) => {
    const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
    return result
        ? {
              r: parseInt(result[1], 16),
              g: parseInt(result[2], 16),
              b: parseInt(result[3], 16),
          }
        : { r: 255, g: 255, b: 255 };
};

export const LedService = {
    getStatus: async () => {
        try {
            const response = await fetch(`${FIREBASE_DB_URL}/led_status.json`);
            if (!response.ok) return null;
            return await response.json();
        } catch (error) {
            console.error('Durum çekilemedi:', error);
            return null;
        }
    },

    updateStatus: async (updates) => {
        try {
            const response = await fetch(`${FIREBASE_DB_URL}/led_status.json`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(updates),
            });
            return response.ok;
        } catch (error) {
            console.error('Güncelleme hatası:', error);
            return false;
        }
    },

    togglePower: async (isOn) => {
        return await LedService.updateStatus({ power: isOn });
    },

    setColor: async (hexColor) => {
        const rgb = hexToRgb(hexColor);
        return await LedService.updateStatus({
            mode: 'solid',
            color: rgb,
        });
    },

    updateColor: async (hexColor) => {
        const rgb = hexToRgb(hexColor);
        return await LedService.updateStatus({
            color: rgb,
        });
    },

    setGradient: async (gradientId) => {
        const themeValue = gradientId.replace('g', 'gradient');
        return await LedService.updateStatus({
            mode: 'gradient',
            gradient_theme: themeValue,
        });
    },

    setAnimation: async (animationId) => {
        return await LedService.updateStatus({
            mode: 'animation',
            active_animation: animationId,
        });
    },

    setBrightness: async (value) => {
        return await LedService.updateStatus({ brightness: value });
    },

    setSpeed: async (value) => {
        return await LedService.updateStatus({ speed: value });
    },

    setGradientAnimation: async (enabled) => {
        return await LedService.updateStatus({ gradient_animation: enabled });
    },

    // --- PING PONG MULTIPLAYER ---
    createRoom: async (roomId) => {
        return await LedService.updateStatus({
            ping_pong_mode: 'multi',
            multi_status: 'waiting',
            room_id: roomId,
            p1_score: 0,
            p2_score: 0,
            p1_action: 0,
            p2_action: 0,
            start_trigger: 0,
        });
    },

    joinRoom: async () => {
        return await LedService.updateStatus({
            multi_status: 'ready',
        });
    },

    startMultiGame: async () => {
        return await LedService.updateStatus({
            multi_status: 'playing',
            start_trigger: Date.now(),
        });
    },

    sendPongAction: async (player) => {
        const key = player === 1 ? 'p1_action' : 'p2_action';
        return await LedService.updateStatus({
            [key]: Date.now(),
        });
    },

    resetMultiGame: async () => {
        return await LedService.updateStatus({
            multi_status: 'ready',
            p1_score: 0,
            p2_score: 0,
            start_trigger: 0,
        });
    },

    setCustomGradient: async (colors) => {
        return await LedService.updateStatus({
            mode: 'custom_gradient',
            custom_gradient: {
                c1: colors[0],
                c2: colors[1],
                c3: colors[2],
            },
        });
    },
};
