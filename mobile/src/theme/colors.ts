export const Colors = {
    // Mattermost brand palette
    navy: '#1E325C',
    navyDark: '#162547',
    primary: '#1C58D9',
    primaryPressed: '#1646B0',
    primarySoft: '#EBF1FC',

    // Neutrals
    background: '#F4F5F7',
    surface: '#FFFFFF',
    border: '#D5DAE4',
    borderFocused: '#1C58D9',
    divider: '#E8EBF0',

    // Typography
    textPrimary: '#1E2538',
    textSecondary: '#5D667B',
    textMuted: '#8B93A7',
    textOnDark: '#FFFFFF',
    textOnDarkMuted: '#B8C4DC',

    // Semantic
    error: '#D24B4E',
    errorBg: '#FDF2F2',
    errorBorder: '#F5C6C7',
    success: '#3DB887',
    warning: '#FFBC1F',
} as const;

export const Spacing = {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    xxl: 32,
} as const;

export const Radii = {
    sm: 6,
    md: 10,
    lg: 14,
    pill: 999,
} as const;
