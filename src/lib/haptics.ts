import { AndroidHaptics, performAndroidHapticsAsync } from 'expo-haptics';

export const confirmed = () => performAndroidHapticsAsync(AndroidHaptics.Confirm);
export const rejected = () => performAndroidHapticsAsync(AndroidHaptics.Reject);
