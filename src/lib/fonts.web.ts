import { useFonts } from 'expo-font';

/** The browser preview has no build step for fonts, so it loads them. */
export const useAppFonts = () =>
  useFonts([
    {
      fontFamily: 'Inter',
      fontDefinitions: [
        { path: require('@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf'), weight: 400 },
        { path: require('@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf'), weight: 500 },
        { path: require('@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf'), weight: 600 },
      ],
    },
  ])[0];
