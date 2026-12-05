import { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  Image,
  ScrollView,
  Pressable,
  TextInput,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ArrowLeft,
  Star,
  Search,
  Info,
  ChevronUp,
  ChevronDown,
  Share2,
  Heart,
} from "lucide-react-native";
import {
  getBusinessById,
  getBusinessServices,
  listFavorites,
  addFavorite,
  removeFavorite,
} from "../services/api";
import { showAlert, showSuccess } from "../services/alert";
import { shareBusiness } from "../services/sharedLink";
import { useAuth } from "../contexts/AuthContext";
import { colors } from "../theme";
import SocialLinks from "../components/SocialLinks";

import { BusinessDetailSkeleton } from "../components/skeletons";
import logger from "../services/logger";

const TABS = [
  "SERVIÇOS",
  "AVALIAÇÕES",
  "PORTFÓLIO",
  "CARTÃO DE PRESENTE",
  "PACOTES",
  "DETALHES",
];

const HERO_HEIGHT = 260;
// Seção com mais que isso mostra os primeiros e um "Mostrar todos os serviços".
const SECTION_PREVIEW = 5;
const HEART_RED = "#E11D48";

function formatPrice(price) {
  return `R$ ${Number(price).toFixed(2).replace(".", ",")}`;
}

function formatDuration(minutes) {
  const m = Number(minutes) || 0;
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h}h ${rest}m` : `${h}h`;
}

/**
 * Monta as seções da lista, como nos apps de agendamento:
 *  1. "Serviços populares" (os mais agendados — o servidor marca), se houver;
 *  2. uma seção por categoria que o dono deu ao serviço ("Cortes", "Combos"...);
 *  3. o que não tem categoria fica em "Outros serviços" (ou "Serviços", se ninguém
 *     usa categoria). Um serviço popular aparece também na seção dele.
 */
function buildSections(services) {
  const sections = [];
  const popular = services.filter((s) => s.popular);
  if (popular.length) {
    sections.push({ key: "popular", title: "Serviços populares", items: popular });
  }

  const groups = new Map();
  const uncategorized = [];
  for (const service of services) {
    const category = (service.category || "").trim();
    if (!category) {
      uncategorized.push(service);
      continue;
    }
    const key = category.toLocaleLowerCase("pt-BR");
    if (!groups.has(key)) groups.set(key, { key: `cat:${key}`, title: category, items: [] });
    groups.get(key).items.push(service);
  }
  sections.push(...groups.values());

  if (uncategorized.length) {
    sections.push({
      key: "uncategorized",
      title: groups.size ? "Outros serviços" : popular.length ? "Todos os serviços" : "Serviços",
      items: uncategorized,
    });
  }
  return sections;
}

function ServiceRow({ service, onBook }) {
  const [expanded, setExpanded] = useState(false);
  const description = (service.description || "").trim();
  const canExpand = description.length > 20;

  return (
    <View className="flex-row items-center py-3.5 border-b border-neutral-200">
      <View className="flex-1 pr-3">
        <Text className="text-[13px] font-bold text-neutral-950">{service.name}</Text>
        {description ? (
          <Pressable
            disabled={!canExpand}
            onPress={() => setExpanded((v) => !v)}
            className="flex-row items-end mt-0.5"
          >
            <Text
              numberOfLines={expanded ? undefined : 1}
              className="flex-1 text-xs text-neutral-500"
            >
              {description}
            </Text>
            {canExpand ? (
              <Text className="ml-1 text-xs font-bold text-neutral-700">
                {expanded ? "menos" : "mais"}
              </Text>
            ) : null}
          </Pressable>
        ) : null}
      </View>

      <View className="items-end mr-3">
        <Text className="text-[13px] font-bold text-neutral-950">
          {formatPrice(service.price)}
        </Text>
        <Text className="text-[11px] text-neutral-500 mt-0.5">
          {formatDuration(service.durationMinutes)}
        </Text>
      </View>

      <Pressable
        onPress={() => onBook(service)}
        className="bg-brand rounded-lg px-4 py-2.5"
      >
        <Text className="text-on-brand text-xs font-bold">Reservar</Text>
      </Pressable>
    </View>
  );
}

function ServiceSection({ section, collapsed, onToggle, onBook }) {
  const [showAll, setShowAll] = useState(false);
  const hasMore = section.items.length > SECTION_PREVIEW + 1;
  const visible = hasMore && !showAll ? section.items.slice(0, SECTION_PREVIEW) : section.items;

  return (
    <View className="mb-2">
      <Pressable
        onPress={onToggle}
        className="flex-row items-center justify-between py-3"
        accessibilityRole="button"
        accessibilityState={{ expanded: !collapsed }}
      >
        <Text className="text-[15px] font-bold text-neutral-950 uppercase tracking-wide">
          {section.title}
        </Text>
        {collapsed ? (
          <ChevronDown size={18} color="#737373" />
        ) : (
          <ChevronUp size={18} color="#737373" />
        )}
      </Pressable>

      {collapsed ? null : (
        <>
          {visible.map((service) => (
            <ServiceRow key={`${section.key}-${service.id}`} service={service} onBook={onBook} />
          ))}
          {hasMore ? (
            <Pressable
              onPress={() => setShowAll((v) => !v)}
              className="flex-row items-center py-3"
            >
              <Text
                className="text-[11px] text-neutral-500 tracking-wide"
                style={{ fontFamily: "Poppins_600SemiBold" }}
              >
                {showAll
                  ? "MOSTRAR MENOS"
                  : `MOSTRAR TODOS OS SERVIÇOS (${section.items.length})`}
              </Text>
              {showAll ? (
                <ChevronUp size={13} color="#737373" style={{ marginLeft: 4 }} />
              ) : (
                <ChevronDown size={13} color="#737373" style={{ marginLeft: 4 }} />
              )}
            </Pressable>
          ) : null}
        </>
      )}
    </View>
  );
}

// Botão redondo usado por cima da foto e na barra fixa.
function RoundButton({ onPress, children, label, flat = false }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      className={`w-10 h-10 rounded-full items-center justify-center ${flat ? "" : "bg-white/90"}`}
    >
      {children}
    </Pressable>
  );
}

export default function BusinessDetailScreen({ navigation, route }) {
  const { businessId } = route.params;
  const { token } = useAuth();
  const insets = useSafeAreaInsets();

  const [business, setBusiness] = useState(null);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [activeTab, setActiveTab] = useState("SERVIÇOS");
  const [search, setSearch] = useState("");
  const [collapsed, setCollapsed] = useState(() => new Set());
  const [isFavorite, setIsFavorite] = useState(false);
  const [compactHeader, setCompactHeader] = useState(false);

  useEffect(() => {
    setLoading(true);
    setNotFound(false);
    loadData();
  }, [businessId]);

  async function loadData() {
    try {
      const [businessData, servicesData] = await Promise.all([
        getBusinessById(businessId),
        getBusinessServices(businessId),
      ]);
      setBusiness(businessData);
      setServices(Array.isArray(servicesData) ? servicesData : []);
    } catch (error) {
      logger.error("Erro ao carregar estabelecimento:", error?.message);
      setNotFound(true);
    } finally {
      setLoading(false);
    }

    // O coração não pode atrasar a página: carrega à parte.
    if (token) {
      listFavorites(token)
        .then((list) => setIsFavorite((list || []).some((b) => b.id === businessId)))
        .catch(() => {});
    }
  }

  const sections = useMemo(() => buildSections(services), [services]);

  const searchResults = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("pt-BR");
    if (!term) return null;
    return services.filter((s) =>
      [s.name, s.description, s.category]
        .filter(Boolean)
        .some((text) => text.toLocaleLowerCase("pt-BR").includes(term)),
    );
  }, [services, search]);

  function toggleSection(key) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function handleTabPress(tab) {
    if (tab === "SERVIÇOS") {
      setActiveTab(tab);
    } else if (tab === "AVALIAÇÕES") {
      navigation.navigate("Reviews", {
        businessId: business.id,
        businessName: business.name,
      });
    } else if (tab === "PORTFÓLIO") {
      navigation.navigate("Portfolio", {
        businessName: business.name,
        workspacePhotos: business.workspacePhotos ?? [],
        portfolioPhotos: business.portfolioPhotos ?? [],
      });
    } else if (tab === "PACOTES") {
      navigation.navigate("Packages", {
        businessName: business.name,
      });
    } else if (tab === "CARTÃO DE PRESENTE") {
      navigation.navigate("GiftCards", {
        businessId: business.id,
        businessName: business.name,
      });
    } else if (tab === "DETALHES") {
      navigation.navigate("Details", {
        businessId: business.id,
        businessName: business.name,
      });
    } else {
      showAlert("Em breve", "Essa seção ainda está em construção.");
    }
  }

  function handleBook(service) {
    navigation.navigate("Booking", {
      businessId,
      business,
      service,
    });
  }

  function handleBack() {
    // Aberto por um link compartilhado não há tela anterior: volta para o início.
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate("MainTabs");
  }

  async function handleShare() {
    try {
      const result = await shareBusiness(business);
      if (result === "copied") {
        showSuccess("Link copiado", "Cole o link numa conversa para compartilhar o estabelecimento.");
      } else if (result?.failed) {
        showSuccess("Compartilhe este link", result.url);
      }
    } catch (err) {
      logger.warn("Falha ao compartilhar:", err?.message);
    }
  }

  async function handleToggleFavorite() {
    if (!token) return;
    const next = !isFavorite;
    setIsFavorite(next); // muda na hora; desfaz se o servidor recusar
    try {
      if (next) await addFavorite(token, businessId);
      else await removeFavorite(token, businessId);
    } catch (err) {
      setIsFavorite(!next);
      showAlert("Não foi possível salvar", err?.message || "Tente novamente.");
    }
  }

  function handleScroll(event) {
    const y = event.nativeEvent.contentOffset.y;
    const shouldCompact = y > HERO_HEIGHT - insets.top - 40;
    if (shouldCompact !== compactHeader) setCompactHeader(shouldCompact);
  }

  if (loading) {
    return (
      <View className="flex-1 bg-white">
        <ScrollView showsVerticalScrollIndicator={false} scrollEnabled={false}>
          <BusinessDetailSkeleton />
        </ScrollView>
        <Pressable
          onPress={handleBack}
          className="absolute top-14 left-5 bg-white/90 rounded-full w-10 h-10 items-center justify-center"
        >
          <ArrowLeft color="#0a0a0a" size={20} />
        </Pressable>
      </View>
    );
  }

  if (notFound || !business) {
    return (
      <View className="flex-1 bg-white items-center justify-center px-8">
        <Text className="text-lg font-bold text-neutral-950 text-center">
          Estabelecimento não encontrado
        </Text>
        <Text className="text-sm text-neutral-500 text-center mt-2">
          Ele pode ter saído do ar ou o link está incompleto.
        </Text>
        <Pressable onPress={handleBack} className="mt-6 bg-brand rounded-xl px-6 py-3">
          <Text className="text-on-brand font-bold">Voltar</Text>
        </Pressable>
      </View>
    );
  }

  // A foto grande é a mesma do perfil (a que aparece nos cards da Home e da
  // busca). Sem foto de perfil, cai para a primeira foto da galeria.
  const gallery = business.photos ?? [];
  const mainPhoto = business.logoUrl || gallery[0];
  const rest = business.logoUrl ? gallery : gallery.slice(1);
  const thumbnails = rest.slice(0, 4);
  const extraCount = rest.length - thumbnails.length;

  const heart = (
    <Heart
      size={20}
      color={isFavorite ? HEART_RED : "#0a0a0a"}
      fill={isFavorite ? HEART_RED : "none"}
    />
  );

  return (
    <View className="flex-1 bg-white">
      <ScrollView
        className="flex-1 bg-white"
        showsVerticalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
      >
        <View className="relative">
          {mainPhoto ? (
            <Image
              source={{ uri: mainPhoto }}
              className="w-full"
              style={{ height: HERO_HEIGHT }}
              resizeMode="cover"
            />
          ) : (
            <View
              className="w-full bg-neutral-200 items-center justify-center"
              style={{ height: HERO_HEIGHT }}
            />
          )}

          <View
            className="absolute left-5 right-5 flex-row items-center justify-between"
            style={{ top: Math.max(insets.top + 12, 16) }}
          >
            <RoundButton onPress={handleBack} label="Voltar">
              <ArrowLeft color="#0a0a0a" size={20} />
            </RoundButton>
            <View className="flex-row" style={{ gap: 10 }}>
              <RoundButton onPress={handleShare} label="Compartilhar estabelecimento">
                <Share2 color="#0a0a0a" size={19} />
              </RoundButton>
              <RoundButton
                onPress={handleToggleFavorite}
                label={isFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
              >
                {heart}
              </RoundButton>
            </View>
          </View>
        </View>

        {thumbnails.length > 0 && (
          <View className="flex-row px-5 mt-3 gap-2">
            {thumbnails.map((photo, index) => {
              const isLast = index === thumbnails.length - 1 && extraCount > 0;
              return (
                <View
                  key={photo}
                  className="relative flex-1"
                  style={{ height: 56 }}
                >
                  <Image
                    source={{ uri: photo }}
                    className="w-full h-full rounded-xl"
                    resizeMode="cover"
                  />
                  {isLast && (
                    <View className="absolute inset-0 bg-black/55 rounded-xl items-center justify-center">
                      <Text className="text-white text-xs font-bold">
                        +{extraCount}
                      </Text>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}

        <View className="px-5 mt-4">
          {business.featured && (
            <View className="flex-row items-center mb-2">
              <Star color={colors.brand} fill={colors.brand} size={12} />
              <Text className="ml-1.5 text-xs font-semibold text-brand-dark">
                Recomendado pela Glowly
              </Text>
            </View>
          )}

          <Text className="text-2xl font-bold text-neutral-950">
            {business.name}
          </Text>

          {business.rating != null && (
            <View className="flex-row items-center mt-1.5">
              <View className="flex-row">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    size={16}
                    color={colors.brand}
                    fill={n <= Math.round(business.rating) ? colors.brand : "none"}
                  />
                ))}
              </View>
              <Text className="ml-2 text-sm font-bold text-neutral-800">
                {business.rating.toFixed(1).replace(".", ",")}
              </Text>
              {business.reviewCount != null && business.reviewCount > 0 && (
                <Text className="ml-1 text-sm text-brand-dark font-semibold">
                  {business.reviewCount} avaliações
                </Text>
              )}
            </View>
          )}

          <Text className="text-sm text-neutral-500 mt-2">
            {business.address}, {business.city}-{business.state}
          </Text>

          <View className="flex-row items-center mt-1.5">
            <View className="flex-1 flex-row items-center">
            {business.featured && (
              <Pressable
                onPress={() =>
                  navigation.navigate("Reviews", {
                    businessId: business.id,
                    businessName: business.name,
                  })
                }
                className="flex-row items-center mr-3"
              >
                <Text className="text-xs text-neutral-400">Destaque</Text>
                <Info size={11} color="#a3a3a3" className="ml-1" />
              </Pressable>
            )}
            <Text className="text-xs text-neutral-400">Empreendedor</Text>
            </View>

            {/* Redes sociais discretas, no canto direito da linha. */}
            <SocialLinks business={business} subtle />
          </View>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="mt-5 border-b border-neutral-100"
          contentContainerStyle={{ paddingHorizontal: 20 }}
        >
          {TABS.map((tab) => {
            const isActive = activeTab === tab;
            return (
              <Pressable
                key={tab}
                onPress={() => handleTabPress(tab)}
                className="mr-6 pb-3"
              >
                <Text
                  className={`text-[12px] ${isActive ? "font-extrabold text-neutral-950" : "font-semibold text-neutral-400"}`}
                >
                  {tab}
                </Text>
                {isActive && <View className="mt-2 h-[2px] bg-neutral-950" />}
              </Pressable>
            );
          })}
        </ScrollView>

        {activeTab === "SERVIÇOS" && (
          <View className="px-5 mt-4" style={{ paddingBottom: insets.bottom + 32 }}>
            <View className="flex-row items-center bg-[#f3f3f3] rounded-xl px-3 py-3 mb-3">
              <Search size={18} color="#737373" />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Buscar serviços"
                placeholderTextColor="#a3a3a3"
                className="ml-2 flex-1 text-sm text-neutral-800"
              />
            </View>

            {services.length === 0 ? (
              <Text className="text-sm text-neutral-400 mt-3">
                Este estabelecimento ainda não cadastrou serviços.
              </Text>
            ) : searchResults ? (
              searchResults.length === 0 ? (
                <Text className="text-sm text-neutral-400 mt-3">
                  Nenhum serviço encontrado para "{search.trim()}".
                </Text>
              ) : (
                <ServiceSection
                  section={{ key: "search", title: "Resultados", items: searchResults }}
                  collapsed={false}
                  onToggle={() => {}}
                  onBook={handleBook}
                />
              )
            ) : (
              sections.map((section) => (
                <ServiceSection
                  key={section.key}
                  section={section}
                  collapsed={collapsed.has(section.key)}
                  onToggle={() => toggleSection(section.key)}
                  onBook={handleBook}
                />
              ))
            )}
          </View>
        )}
      </ScrollView>

      {/* Barra fixa: aparece quando a foto sai da tela, com o nome e as mesmas ações. */}
      {compactHeader ? (
        <View
          className="absolute left-0 right-0 top-0 bg-white border-b border-neutral-100 flex-row items-center px-3"
          style={{ paddingTop: insets.top + 6, paddingBottom: 6 }}
        >
          <RoundButton onPress={handleBack} label="Voltar" flat>
            <ArrowLeft color="#0a0a0a" size={20} />
          </RoundButton>
          <Text numberOfLines={1} className="flex-1 ml-1 text-base font-bold text-neutral-950">
            {business.name}
          </Text>
          <RoundButton onPress={handleShare} label="Compartilhar estabelecimento" flat>
            <Share2 color="#0a0a0a" size={19} />
          </RoundButton>
          <RoundButton
            onPress={handleToggleFavorite}
            label={isFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
            flat
          >
            {heart}
          </RoundButton>
        </View>
      ) : null}
    </View>
  );
}
