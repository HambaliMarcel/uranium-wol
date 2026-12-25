import { Easing, Platform, StyleSheet, useColorScheme, type TextStyle, type ViewStyle } from 'react-native';

/**
 * The Clean style of affectUI, scaled up for a phone: white surfaces on a near white ground, held by a hairline and a
 * short shadow. Text is one colour in two strengths, the main button is dark, and colour only ever means a state.
 */
const light = {
  ground: '#FAFAFA',
  surface: '#FFFFFF',
  ink: '#1F1F1F',
  muted: '#646464',
  icon: '#7A7A7A',
  faint: '#B4B4B4',
  line: 'rgba(0, 0, 0, 0.09)',
  edge: 'rgba(0, 0, 0, 0.18)',
  wash: 'rgba(0, 0, 0, 0.045)',
  primary: '#1F1F1F',
  onPrimary: '#FCFCFC',
  accent: '#2F7BE6',
  accentSoft: 'rgba(0, 96, 226, 0.10)',
  ok: '#0F7A3D',
  okSoft: 'rgba(0, 164, 51, 0.10)',
  warn: '#9A5200',
  warnSoft: 'rgba(255, 156, 0, 0.12)',
  danger: '#C4320A',
  dangerSoft: 'rgba(240, 68, 56, 0.09)',
  scrim: 'rgba(0, 0, 0, 0.32)',
  /** The drawn computer. */
  stand: '#EFEFEF',
  dark: '#1A1A1C',
  lit: '#EAF2FD',
  litInk: '#17324F',
};

const dark: typeof light = {
  ground: '#111112',
  surface: '#1C1C1E',
  ink: '#EDEDED',
  muted: '#A3A3A5',
  icon: '#8E8E91',
  faint: '#5C5C60',
  line: 'rgba(255, 255, 255, 0.10)',
  edge: 'rgba(255, 255, 255, 0.20)',
  wash: 'rgba(255, 255, 255, 0.06)',
  primary: '#EAEAEB',
  onPrimary: '#161618',
  accent: '#4FB0FE',
  accentSoft: 'rgba(79, 176, 254, 0.14)',
  ok: '#7DCF9F',
  okSoft: 'rgba(125, 207, 159, 0.14)',
  warn: '#FFB35C',
  warnSoft: 'rgba(242, 161, 92, 0.14)',
  danger: '#FF8A7A',
  dangerSoft: 'rgba(255, 107, 95, 0.14)',
  scrim: 'rgba(0, 0, 0, 0.56)',
  stand: '#29292C',
  dark: '#0A0A0B',
  lit: '#1B3350',
  litInk: '#D6E8FB',
};

export type Theme = typeof light;
export type Tone = 'neutral' | 'info' | 'ok' | 'warn' | 'danger';

export const useTheme = (): Theme => (useColorScheme() === 'dark' ? dark : light);

/** What a state looks like, wherever it shows up. */
export const toneOf = (theme: Theme, tone: Tone) =>
  ({
    neutral: { ink: theme.muted, soft: theme.wash },
    info: { ink: theme.accent, soft: theme.accentSoft },
    ok: { ink: theme.ok, soft: theme.okSoft },
    warn: { ink: theme.warn, soft: theme.warnSoft },
    danger: { ink: theme.danger, soft: theme.dangerSoft },
  })[tone];

/** Android 8 only tells regular from bold. Asked for bold, it takes the semi-bold file. */
export const STRONG = Platform.OS === 'android' && Platform.Version < 28 ? '700' : '600';

const inter = (weight: '400' | '500' | typeof STRONG, fontSize: number, lineHeight: number, letterSpacing = 0) =>
  ({ fontFamily: 'Inter', fontWeight: weight, fontSize, lineHeight, letterSpacing }) satisfies TextStyle;

/** Sizes are in sp and follow the font size of the phone. */
export const type = {
  display: inter(STRONG, 30, 38, -0.7),
  title: inter(STRONG, 17, 24, -0.2),
  body: inter('400', 16, 24, -0.1),
  label: inter('500', 16, 22, -0.1),
  small: inter('400', 14, 20),
  badge: inter('500', 13, 18),
  /** Addresses and codes: digits of one width, a slashed zero, and an I that is not an l. */
  code: { ...inter('500', 15, 22), fontVariant: ['tabular-nums', 'stylistic-two'] },
} satisfies Record<string, TextStyle>;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24 } as const;
export const PAGE = 20;
export const radius = { small: 8, control: 12, card: 14, dialog: 18 } as const;

/** The edge of everything that sits on the ground. */
export const raised = (theme: Theme): ViewStyle => ({
  backgroundColor: theme.surface,
  borderWidth: StyleSheet.hairlineWidth,
  borderColor: theme.line,
  boxShadow: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
});

/** Fast start, long settle. */
export const EASE = Easing.bezier(0.22, 1, 0.36, 1);
export const ms = { quick: 160, standard: 220, calm: 320, slow: 480 } as const;
