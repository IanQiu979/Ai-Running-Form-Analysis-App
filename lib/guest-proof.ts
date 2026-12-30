import { getRandomBytesAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// Separate from the refresh token and session JSON. Only the original device can re-present
// this proof to delete guest data after the server's sign-in freshness window has elapsed.
const key = (userId: string) => 'pace.guest.' + userId;

export async function createGuestProof(): Promise<string> {
  if (Platform.OS === 'web') throw new Error('Guest access requires device storage.');
  const bytes = await getRandomBytesAsync(32);
  const proof = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
  // Verify the actual device-only storage policy before the server allocates an identity.
  // Native module availability alone cannot detect missing Keychain entitlements.
  try {
    await storeGuestProof('preflight', proof);
    if (await readGuestProof('preflight') !== proof) throw new Error('Secure storage check failed.');
  } finally {
    await clearGuestProof('preflight');
  }
  return proof;
}

export function storeGuestProof(userId: string, proof: string) {
  return SecureStore.setItemAsync(key(userId), proof, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export function readGuestProof(userId: string) {
  return SecureStore.getItemAsync(key(userId));
}

export function clearGuestProof(userId: string) {
  return SecureStore.deleteItemAsync(key(userId));
}
