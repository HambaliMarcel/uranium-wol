import { PermissionsAndroid, Platform } from 'react-native';
import { uranium } from 'uranium-native';

/** Android only shows its question once or twice. After that the settings screen is the only way. */
export async function askForNotifications() {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return uranium.open('app');
  const answer = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  if (answer === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) uranium.open('app');
}
