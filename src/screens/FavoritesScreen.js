import { useCallback, useState } from "react";
import { View, Text, Pressable, ScrollView } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft, Heart } from "lucide-react-native";
import { listFavorites } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import ResultCard from "../components/ResultCard";
import Skeleton from "../components/Skeleton";

/** Estabelecimentos que o cliente marcou com o coração. */
export default function FavoritesScreen({ navigation }) {
  const { token } = useAuth();
  const insets = useSafeAreaInsets();
  const [favorites, setFavorites] = useState(null); // null = carregando
  const [error, setError] = useState(null);

  // Recarrega ao voltar pra tela (ex.: desmarcou o coração no estabelecimento).
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setError(null);
      listFavorites(token)
        .then((list) => active && setFavorites(Array.isArray(list) ? list : []))
        .catch((err) => {
          if (!active) return;
          setError(err?.message || "Não foi possível carregar os favoritos.");
          setFavorites((prev) => prev ?? []);
        });
      return () => {
        active = false;
      };
    }, [token]),
  );

  return (
    <View className="flex-1 bg-white">
      <View
        className="flex-row items-center px-3 border-b border-neutral-100"
        style={{ paddingTop: insets.top + 8, paddingBottom: 10 }}
      >
        <Pressable
          onPress={() => navigation.goBack()}
          hitSlop={8}
          className="w-10 h-10 items-center justify-center"
          accessibilityLabel="Voltar"
        >
          <ArrowLeft color="#0a0a0a" size={22} />
        </Pressable>
        <Text className="ml-1 text-xl font-bold text-neutral-950">Favoritos</Text>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 24, flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
      >
        {favorites === null ? (
          [0, 1].map((i) => (
            <View key={i} className="mb-5">
              <Skeleton width="100%" height={150} radius={16} />
              <Skeleton width="60%" height={14} style={{ marginTop: 12 }} />
              <Skeleton width="40%" height={12} style={{ marginTop: 8 }} />
            </View>
          ))
        ) : favorites.length === 0 ? (
          <View className="flex-1 items-center justify-center px-6">
            <View className="w-16 h-16 rounded-full bg-neutral-100 items-center justify-center">
              <Heart size={26} color="#a3a3a3" />
            </View>
            <Text className="mt-4 text-base font-bold text-neutral-950 text-center">
              Nenhum favorito ainda
            </Text>
            <Text className="mt-1 text-sm text-neutral-500 text-center">
              Toque no coração na página de um estabelecimento para guardar ele aqui.
            </Text>
            {error ? (
              <Text className="mt-3 text-xs text-red-600 text-center">{error}</Text>
            ) : null}
          </View>
        ) : (
          favorites.map((business) => (
            <ResultCard
              key={business.id}
              business={business}
              onPress={() =>
                navigation.navigate("BusinessDetail", { businessId: business.id })
              }
            />
          ))
        )}
      </ScrollView>
    </View>
  );
}
