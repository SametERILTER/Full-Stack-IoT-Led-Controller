export const NUM_LEDS = 58;

export const COLORS = [
    { id: 1, name: 'Kırmızı', hex: '#FF2A2A' },
    { id: 2, name: 'Yeşil', hex: '#00E676' },
    { id: 3, name: 'Mavi', hex: '#2979FF' },
    { id: 4, name: 'Sarı', hex: '#FFD600' },
    { id: 5, name: 'Mor', hex: '#9D4EDD' },
    { id: 6, name: 'Turuncu', hex: '#FF6D00' },
    { id: 7, name: 'Pembe', hex: '#FF2E93' },
    { id: 8, name: 'Turkuaz', hex: '#00E5FF' },
    { id: 9, name: 'Beyaz', hex: '#F4F5F7' },
    { id: 10, name: 'Kehribar', hex: '#FFAB00' },
    { id: 11, name: 'Limon', hex: '#AEEA00' },
    { id: 12, name: 'Gök Mavisi', hex: '#00B0FF' },
    { id: 13, name: 'Mercan', hex: '#FF5252' },
    { id: 14, name: 'Zümrüt', hex: '#00C853' },
    { id: 15, name: 'İndigo', hex: '#536DFE' },
];

export const GRADIENTS = [
    { id: 'g1', name: 'Neon', theme: 'gradient1', colors: ['#FF00FF', '#7A00FF', '#0000FF'] },
    { id: 'g2', name: 'Miami', theme: 'gradient2', colors: ['#00FFF9', '#FF00FF', '#FF8000'] },
    { id: 'g3', name: 'Limon', theme: 'gradient3', colors: ['#ADFF2F', '#FFFF00', '#006400'] },
    { id: 'g4', name: 'Buz & Ateş', theme: 'gradient4', colors: ['#0000FF', '#FFFFFF', '#FF0000'] },
    { id: 'g5', name: 'Uzay', theme: 'gradient5', colors: ['#000080', '#4B0082', '#FF00FF'] },
    { id: 'g6', name: 'Altın', theme: 'gradient6', colors: ['#FFD700', '#FF8C00', '#8B4513'] },
];

export const TEMP_PRESETS = [
    { id: 't1', label: 'Mum', kelvin: '2200K', hex: '#FF9329', rgb: { r: 255, g: 147, b: 41 } },
    { id: 't2', label: 'Sıcak', kelvin: '3000K', hex: '#FFB46B', rgb: { r: 255, g: 180, b: 107 } },
    { id: 't3', label: 'Doğal', kelvin: '4500K', hex: '#FFD5AA', rgb: { r: 255, g: 213, b: 170 } },
    { id: 't4', label: 'Gün Işığı', kelvin: '5000K', hex: '#FFE4C4', rgb: { r: 255, g: 228, b: 196 } },
    { id: 't5', label: 'Soğuk', kelvin: '6500K', hex: '#DCE9FF', rgb: { r: 220, g: 233, b: 255 } },
    { id: 't6', label: 'Buz', kelvin: '8000K', hex: '#C0D8FF', rgb: { r: 192, g: 216, b: 255 } },
];

// ESP32 wifiLed.ino içindeki enum Animation ile birebir uyumlu liste
export const ANIMATIONS = [
    { id: 'solid', name: 'Sabit Renk', description: 'Tek bir renk sürekli yanar', icon: 'lightbulb', colors: ['#FF5252', '#2979FF'], hasColorPicker: true, isSolid: true },
    { id: 'rainbow', name: 'Gökkuşağı', description: 'Spektrum boyunca akıcı geçiş', icon: 'palette', colors: ['#FF0000', '#FFFF00', '#00FF00', '#00FFFF', '#0000FF', '#FF00FF'] },
    { id: 'breathing', name: 'Nefes Alma', description: 'Yavaşça parlar ve söner', icon: 'air', colors: ['#00E676', '#0A3D2E'], hasColorPicker: true },
    { id: 'meteor', name: 'Yıldız Kayması', description: 'Kuyruklu kayan ışık izleri', icon: 'auto-awesome', colors: ['#00E5FF', '#2979FF'], hasColorPicker: true },
    { id: 'fire', name: 'Yangın', description: 'Sıcak alev simülasyonu', icon: 'local-fire-department', colors: ['#FF4500', '#FFCC00', '#FF0000'] },
    { id: 'duel', name: 'İkili Yanma', description: 'İki uçtan gelen çarpışma', icon: 'swap-horiz', colors: ['#FF2A2A', '#2979FF'] },
    { id: 'aurora', name: 'Kuzey Işıkları', description: 'Yumuşak kutup dalgalanması', icon: 'filter-vintage', colors: ['#00FFCC', '#9D4EDD', '#00E676'] },
    { id: 'plasma', name: 'Plazma', description: 'Akışkan enerji dalgaları', icon: 'auto-graph', colors: ['#536DFE', '#FF2E93', '#9D4EDD'] },
    { id: 'comet', name: 'Kuyruklu Yıldız', description: 'Çift yönlü süzülen iz', icon: 'blur-linear', colors: ['#F4F5F7', '#00B0FF'], hasColorPicker: true },
    { id: 'wave', name: 'Sinüs Dalgası', description: 'Yumuşak parlaklık dalgası', icon: 'waves', colors: ['#536DFE', '#9D4EDD', '#FF2E93'], hasColorPicker: true },
    { id: 'theater', name: 'Tiyatro Modu', description: 'Sıralı takip ışıkları', icon: 'theaters', colors: ['#FFD600', '#2A2A2E'], hasColorPicker: true },
    { id: 'larson', name: 'Kara Şimşek', description: 'Klasik K.I.T.T. tarama efekti', icon: 'view-week', colors: ['#FF2A2A', '#3B0808'], hasColorPicker: true },
    { id: 'fireworks', name: 'Havai Fişek', description: 'Patlayan kıvılcım izleri', icon: 'auto-fix-high', colors: ['#FFD600', '#FF5252'], hasColorPicker: true },
    { id: 'converge', name: 'Kavuşma', description: 'İki uçtan merkeze akış', icon: 'compare-arrows', colors: ['#00E676', '#2979FF'] },
    { id: 'tetris', name: 'Tetris', description: 'Düşen ve yerleşen bloklar', icon: 'grid-view', colors: ['#FFD600', '#FF2A2A', '#00E676', '#2979FF'], hasColorPicker: true },
    { id: 'lightspeed', name: 'Işık Hızı', description: 'Yüksek hızlı şerit geçişi', icon: 'speed', colors: ['#F4F5F7', '#00E5FF', '#2979FF'], hasColorPicker: true },
    { id: 'party', name: 'Parti', description: 'Enerjik renk paleti akışı', icon: 'celebration', colors: ['#FF2E93', '#00E5FF', '#FFD600', '#FF2A2A'] },
    { id: 'dualscan', name: 'İkili Tarama', description: 'Çift yönlü tarama efekti', icon: 'settings-ethernet', colors: ['#00E676', '#2979FF'], hasColorPicker: true },
    { id: 'palette', name: 'Renk Paleti', description: 'Dinamik palet geçişleri', icon: 'color-lens', colors: ['#FF5252', '#FF9500', '#FFD600'], hasColorPicker: true },
    { id: 'color_waves', name: 'Renk Dalgaları', description: 'Yumuşak akan renk dalgası', icon: 'waves', colors: ['#00E5FF', '#2979FF', '#536DFE'], hasColorPicker: true },
    { id: 'horizon', name: 'Ufuk Çizgisi', description: 'Ufukta süzülen tonlar', icon: 'wb-twilight', colors: ['#FDBB2D', '#536DFE'], hasColorPicker: true },
    { id: 'breathing_spectrum', name: 'Nefes Spektrum', description: 'Her nefeste ton değiştiren yumuşak ışıltı', icon: 'grain', colors: ['#FF6B9E', '#7C5CFF', '#00E5FF', '#FFB86C'] },
];

export const ANIMATION_CATEGORIES = [
    {
        id: 'basic',
        title: 'Temel',
        items: ['solid', 'breathing', 'theater'],
    },
    {
        id: 'nature',
        title: 'Atmosfer',
        items: ['fire', 'aurora', 'breathing_spectrum', 'wave', 'meteor', 'comet', 'color_waves', 'horizon'],
    },
    {
        id: 'energy',
        title: 'Enerji',
        items: ['rainbow', 'party', 'fireworks', 'lightspeed', 'plasma', 'palette'],
    },
    {
        id: 'tech',
        title: 'Dijital',
        items: ['larson', 'tetris', 'dualscan', 'converge', 'duel'],
    },
];

export const QUICK_SCENES = [
    {
        id: 'focus',
        name: 'Odak',
        subtitle: '4500K Doğal',
        color: '#FFD5AA',
        payload: { power: true, mode: 'solid', color: { r: 255, g: 213, b: 170 }, brightness: 200 },
    },
    {
        id: 'cinema',
        name: 'Sinema',
        subtitle: 'Ambilight',
        color: '#00E5FF',
        payload: { power: true, mode: 'ambilight', brightness: 180 },
    },
    {
        id: 'race',
        name: 'Yarış',
        subtitle: 'F1 / ACC',
        color: '#E10600',
        payload: { power: true, mode: 'f1', brightness: 230 },
    },
    {
        id: 'night',
        name: 'Gece',
        subtitle: 'Nefes %25',
        color: '#FF9329',
        payload: { power: true, mode: 'animation', active_animation: 'breathing', color: { r: 255, g: 147, b: 41 }, brightness: 65, speed: 70 },
    },
];

export const MODE_LABELS = {
    solid: 'Sabit Renk',
    animation: 'Animasyon',
    gradient: 'Renk Geçişi',
    custom_gradient: 'Özel Geçiş',
    gyro: 'Eğim Sensörü',
    dj: 'DJ Soundboard',
    music: 'Müzik Ritmi',
    pomodoro: 'Pomodoro Odak',
    ambilight: 'Ambilight',
    f1: 'F1 / ACC Telemetri',
    ping_pong: 'LED Ping Pong',
};
