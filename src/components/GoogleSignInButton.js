import { useEffect, useState } from "react";
import { ActivityIndicator, Image, Platform, Pressable, Text, View } from "react-native";
import { useAuth } from "../contexts/AuthContext";
import { showAlert } from "../services/alert";
import { isGoogleSignInAvailable } from "../services/googleSignIn";
import { colors } from "../theme";

/**
 * "Continuar com Google" (separador "OU" + botão).
 *
 * Aparece no Android e na versão web (PWA). No app nativo do iPhone fica de fora: a Apple
 * exige "Entrar com Apple" junto de qualquer login social. Na web, o toque leva para a tela
 * do Google e a sessão é concluída quando a página volta (AuthContext.loadStoredAuth).
 */
export default function GoogleSignInButton({ label = "Continuar com Google", disabled = false, style }) {
  const { signInWithGoogle, authError, clearAuthError } = useAuth();
  const [loading, setLoading] = useState(false);

  // Erro na volta do Google (web): mostra uma vez.
  useEffect(() => {
    if (authError) {
      showAlert("Login com Google", authError);
      clearAuthError();
    }
  }, [authError]);

  if (Platform.OS === "ios" || !isGoogleSignInAvailable()) return null;

  async function handlePress() {
    if (loading || disabled) return;
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      showAlert("Erro", error?.message || "Não foi possível entrar com o Google.");
    } finally {
      // Na web a página já saiu para o Google; no celular volta ao normal.
      setLoading(false);
    }
  }

  return (
    <View style={style}>
      <View className="flex-row items-center" style={{ marginBottom: 16 }}>
        <View className="h-px flex-1 bg-neutral-200" />
        <Text className="mx-3 text-xs text-neutral-400">OU</Text>
        <View className="h-px flex-1 bg-neutral-200" />
      </View>

      <Pressable
        onPress={handlePress}
        disabled={loading || disabled}
        accessibilityRole="button"
        style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
        className="h-14 flex-row items-center justify-center rounded-2xl border border-neutral-200 bg-white"
      >
        {loading ? (
          <ActivityIndicator color={colors.ink} />
        ) : (
          <>
            <Image
              source={require("../assets/login/google.png")}
              style={{ width: 22, height: 22 }}
              resizeMode="contain"
            />
            <Text className="ml-3 text-base font-semibold text-neutral-800">{label}</Text>
          </>
        )}
      </Pressable>
    </View>
  );
}
