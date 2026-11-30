/**
 * Armazenamento seguro para dados sensíveis do cliente (tokens de sessão e
 * dados pessoais em cache).
 *
 * Usa `expo-secure-store` (Keychain no iOS / Keystore+EncryptedSharedPreferences
 * no Android) em vez do AsyncStorage, que grava em texto puro.
 *
 * A API imita a do AsyncStorage (`getItem` / `setItem` / `removeItem`) para
 * facilitar a migração. Chaves só aceitam alfanuméricos, ".", "-" e "_", então
 * as chaves "@glowly:token" são normalizadas aqui.
 *
 * Na web (PWA) não existe Keychain/Keystore: o `expo-secure-store` não funciona
 * no navegador, então lá usamos o AsyncStorage (localStorage do site), que é o
 * que os sites usam para manter o login.
 */
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";

const isWeb = Platform.OS === "web";

function normalizeKey(key) {
  return key.replace(/[^A-Za-z0-9._-]/g, "_");
}

export async function getItem(key) {
  try {
    if (isWeb) return await AsyncStorage.getItem(normalizeKey(key));
    return await SecureStore.getItemAsync(normalizeKey(key));
  } catch {
    return null;
  }
}

export async function setItem(key, value) {
  try {
    if (value == null) {
      await removeItem(key);
      return;
    }
    if (isWeb) {
      await AsyncStorage.setItem(normalizeKey(key), String(value));
      return;
    }
    await SecureStore.setItemAsync(normalizeKey(key), String(value));
  } catch {
    // silencioso: sem persistência segura, o usuário só precisa logar de novo
  }
}

export async function removeItem(key) {
  try {
    if (isWeb) {
      await AsyncStorage.removeItem(normalizeKey(key));
      return;
    }
    await SecureStore.deleteItemAsync(normalizeKey(key));
  } catch {
    // ignore
  }
}

export default { getItem, setItem, removeItem };
