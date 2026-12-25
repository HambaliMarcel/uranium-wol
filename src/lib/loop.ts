import { Animated, Easing, Platform, type EasingFunction } from 'react-native';

/** Runs a value from where it is to `toValue`, over and over, until the returned function is called. */
export function loop(value: Animated.Value, toValue: number, duration: number, easing: EasingFunction = Easing.linear) {
  // Without a native driver, as in the browser preview, a loop that asks for one stops after its first round
  const animation = Animated.loop(Animated.timing(value, { toValue, duration, easing, useNativeDriver: Platform.OS !== 'web' }));
  animation.start();
  return () => animation.stop();
}
