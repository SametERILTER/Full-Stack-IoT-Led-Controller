export const THEME = {
    bg: {
        canvas: '#08090C',
        surface: '#111318',
        elevated: '#181B22',
        track: '#171920',
    },
    border: {
        subtle: 'rgba(255, 255, 255, 0.07)',
        active: 'rgba(255, 255, 255, 0.16)',
    },
    text: {
        primary: '#F4F5F7',
        secondary: '#8B92A5',
        muted: '#52586A',
    },
    status: {
        danger: '#EF4444',
        warning: '#F59E0B',
        success: '#10B981',
    },
    fonts: {
        regular: 'Sora-Regular',
        medium: 'Sora-Medium',
        semibold: 'Sora-SemiBold',
        bold: 'Sora-Bold',
    },
    radius: {
        sm: 10,
        md: 14,
        lg: 18,
        xl: 22,
        pill: 999,
    },
    layout: {
        screenPadding: 12,
    },
};

export const hexToRgba = (hex, alpha = 1) => {
    if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) {
        return `rgba(228, 231, 236, ${alpha})`;
    }
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return `rgba(228, 231, 236, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

export const rgbToHex = (r = 255, g = 255, b = 255) => {
    const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
    return (
        '#' +
        [clamp(r), clamp(g), clamp(b)]
            .map((v) => v.toString(16).padStart(2, '0'))
            .join('')
            .toUpperCase()
    );
};

export const isLightHex = (hex) => {
    if (!hex || !hex.startsWith('#') || hex.length !== 7) return false;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.62;
};
