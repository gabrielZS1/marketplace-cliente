import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Animated,
  Easing,
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Download, Ellipsis, Share, SquarePlus, X } from "lucide-react-native";

/**
 * Convite para instalar o PWA (só na versão web do app).
 *
 *  - iPhone/iPad: o Safari não tem botão "Instalar", então mostramos o passo a passo
 *    de "Compartilhar → Adicionar à Tela de Início".
 *  - Android / computador (Chrome, Edge...): usamos o instalador do próprio navegador
 *    (evento `beforeinstallprompt`) atrás de um botão "Instalar".
 *  - Outros navegadores: instruções genéricas pelo menu do navegador.
 *
 * Aparece sozinho uma vez (depois de alguns segundos) e, se a pessoa fechar, só volta
 * depois de SNOOZE_DAYS. Também pode ser aberto a qualquer momento com
 * `openInstallGuide()` (ex.: item "Instalar o app" nas Configurações).
 * Não aparece quando o app já está instalado (aberto da tela de início).
 */

// ---------- identidade deste app ----------
const APP_NAME = "Glowly";
const APP_ICON = require("../../assets/icon.png");
const ACCENT = "#FFB800"; // colors.brand
const ON_ACCENT = "#1A1206"; // colors.onBrand
const TINT = "#FFF4D6"; // colors.brandTint
const ACCENT_TEXT = "#8A5A00"; // colors.brandDark
const BOLD = { fontFamily: "Poppins_700Bold" };
const SEMIBOLD = { fontFamily: "Poppins_600SemiBold" };
const REGULAR = { fontFamily: "Poppins_400Regular" };

// ---------- regras ----------
const IS_WEB = Platform.OS === "web" && typeof window !== "undefined";
const SNOOZE_KEY = "glowly:install-prompt-snoozed-at";
const SNOOZE_DAYS = 7;
const AUTO_OPEN_DELAY_MS = 2500;

// ---------- estado compartilhado ----------
let deferredPrompt = null; // evento beforeinstallprompt guardado para depois
let state = { visible: false, mode: "manual" };
const listeners = new Set();

function emit(patch) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

if (IS_WEB) {
  // Precisa ser registrado cedo: o Chrome dispara o evento logo após carregar a página.
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    emit({});
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    emit({ visible: false });
  });
}

function isStandalone() {
  if (!IS_WEB) return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.navigator.standalone === true
  );
}

function isIOS() {
  if (!IS_WEB) return false;
  const ua = window.navigator.userAgent || "";
  // iPadOS se identifica como Mac, mas tem tela de toque.
  return (
    /iphone|ipad|ipod/i.test(ua) ||
    (/macintosh/i.test(ua) && window.navigator.maxTouchPoints > 1)
  );
}

function isIOSOtherBrowser() {
  return isIOS() && /crios|fxios|edgios|opios/i.test(window.navigator.userAgent || "");
}

function detectMode() {
  if (isIOS()) return "ios";
  if (deferredPrompt) return "prompt";
  return "manual";
}

function isSnoozed() {
  try {
    const at = Number(window.localStorage.getItem(SNOOZE_KEY));
    return !!at && Date.now() - at < SNOOZE_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

function snooze() {
  try {
    window.localStorage.setItem(SNOOZE_KEY, String(Date.now()));
  } catch {
    // sem localStorage (aba anônima): só não lembra
  }
}

/** Dá para instalar daqui? (web e ainda não instalado) */
export function canInstallApp() {
  return IS_WEB && !isStandalone();
}

/** Versão em hook, para mostrar/esconder o item "Instalar o app" num menu. */
export function useCanInstallApp() {
  useSyncExternalStore(subscribe, () => state);
  return canInstallApp();
}

/** Abre o guia de instalação na hora (ignora o "agora não"). */
export function openInstallGuide() {
  if (!canInstallApp()) return;
  emit({ visible: true, mode: detectMode() });
}

function closeGuide() {
  emit({ visible: false });
}

// ---------- componente ----------
export default function InstallAppPrompt() {
  const snapshot = useSyncExternalStore(subscribe, () => state);
  const autoArmed = useRef(false);
  const [mounted, setMounted] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;

  // Abertura automática: uma vez, alguns segundos depois do app aparecer.
  useEffect(() => {
    if (!canInstallApp() || isSnoozed()) return undefined;
    const timer = setTimeout(() => {
      autoArmed.current = true;
      if (isIOS() || deferredPrompt) openInstallGuide();
    }, AUTO_OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  // No Chrome o instalador pode ficar disponível só depois; aí abrimos nessa hora.
  useEffect(() => {
    if (autoArmed.current && deferredPrompt && !snapshot.visible && !isSnoozed()) {
      autoArmed.current = false;
      openInstallGuide();
    }
  }, [snapshot]);

  // Entrada e saída do painel.
  useEffect(() => {
    if (snapshot.visible) {
      autoArmed.current = false;
      setMounted(true);
      Animated.timing(progress, {
        toValue: 1,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
    } else if (mounted) {
      Animated.timing(progress, {
        toValue: 0,
        duration: 220,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: false,
      }).start(() => setMounted(false));
    }
  }, [snapshot.visible]);

  if (!IS_WEB || !mounted) return null;

  function dismiss() {
    snooze();
    closeGuide();
  }

  async function install() {
    const promptEvent = deferredPrompt;
    if (!promptEvent) {
      emit({ mode: "manual" });
      return;
    }
    deferredPrompt = null;
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice?.outcome !== "accepted") snooze();
    } catch {
      // o navegador recusou abrir de novo: segue a vida
    }
    closeGuide();
  }

  const mode = snapshot.mode;

  return (
    <Modal visible transparent animationType="none" onRequestClose={dismiss}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: progress }]}>
        <Pressable style={{ flex: 1 }} onPress={dismiss} accessibilityLabel="Fechar" />
      </Animated.View>

      <Animated.View
        style={[
          styles.sheetWrap,
          {
            transform: [
              {
                translateY: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [520, 0],
                }),
              },
            ],
          },
        ]}
      >
        <View style={styles.sheet} accessibilityViewIsModal>
          <View style={styles.handle} />

          <Pressable onPress={dismiss} style={styles.close} accessibilityLabel="Fechar" hitSlop={10}>
            <X size={18} color="#525252" />
          </Pressable>

          <View style={styles.header}>
            <Image source={APP_ICON} style={styles.icon} />
            <View style={{ flex: 1, marginLeft: 14 }}>
              <Text style={styles.title}>
                {mode === "ios" ? `Instale a ${APP_NAME} no iPhone` : `Instale o app ${APP_NAME}`}
              </Text>
              <Text style={styles.subtitle}>
                Fica na tela de início, abre em tela cheia e não ocupa espaço como um app de loja.
              </Text>
            </View>
          </View>

          {mode === "ios" ? (
            <View style={styles.steps}>
              <Step number={1} title="Toque em Compartilhar">
                <Chip icon={<Share size={15} color="#0A84FF" />} label="Compartilhar" />
                <Text style={styles.hint}>
                  Fica na barra do Safari. Se não aparecer, toque antes em “•••”.
                </Text>
              </Step>
              <Step number={2} title={'Escolha "Adicionar à Tela de Início"'}>
                <Chip
                  icon={<SquarePlus size={15} color="#0A0A0A" />}
                  label="Adicionar à Tela de Início"
                />
                <Text style={styles.hint}>Role a lista para baixo se precisar.</Text>
              </Step>
              <Step number={3} title={'Toque em "Adicionar"'} last>
                <Text style={styles.hint}>
                  Pronto! O ícone da {APP_NAME} aparece junto com os seus outros apps.
                </Text>
              </Step>

              {isIOSOtherBrowser() ? (
                <Text style={styles.note}>
                  Não encontrou a opção? Abra este endereço no Safari e repita os passos.
                </Text>
              ) : null}
            </View>
          ) : mode === "prompt" ? (
            <View style={styles.steps}>
              <Benefit text="Abre direto da tela inicial, como qualquer app" />
              <Benefit text="Tela cheia, sem a barra do navegador" />
              <Benefit text="Leve: não precisa baixar da loja" last />
            </View>
          ) : (
            <View style={styles.steps}>
              <Step number={1} title="Abra o menu do navegador">
                <Chip icon={<Ellipsis size={15} color="#0A0A0A" />} label="Menu ( ⋮ ou ⋯ )" />
              </Step>
              <Step number={2} title={'Toque em "Instalar app" ou "Adicionar à tela inicial"'} last>
                <Text style={styles.hint}>
                  O nome muda um pouco de navegador para navegador.
                </Text>
              </Step>
            </View>
          )}

          {mode === "prompt" ? (
            <>
              <Pressable onPress={install} style={styles.primary} accessibilityRole="button">
                <Download size={18} color={ON_ACCENT} strokeWidth={2.4} style={{ marginRight: 8 }} />
                <Text style={styles.primaryText}>Instalar</Text>
              </Pressable>
              <Pressable onPress={dismiss} style={styles.secondary} accessibilityRole="button">
                <Text style={styles.secondaryText}>Agora não</Text>
              </Pressable>
            </>
          ) : (
            <Pressable onPress={dismiss} style={styles.primary} accessibilityRole="button">
              <Text style={styles.primaryText}>Entendi</Text>
            </Pressable>
          )}
        </View>
      </Animated.View>
    </Modal>
  );
}

function Step({ number, title, children, last = false }) {
  return (
    <View style={[styles.step, last ? null : { marginBottom: 16 }]}>
      <View style={styles.stepNumber}>
        <Text style={styles.stepNumberText}>{number}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.stepTitle}>{title}</Text>
        {children}
      </View>
    </View>
  );
}

function Chip({ icon, label }) {
  return (
    <View style={styles.chip}>
      {icon}
      <Text style={styles.chipText}>{label}</Text>
    </View>
  );
}

function Benefit({ text, last = false }) {
  return (
    <View style={[styles.benefit, last ? null : { marginBottom: 12 }]}>
      <View style={styles.benefitDot} />
      <Text style={styles.benefitText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: "rgba(0,0,0,0.45)" },
  sheetWrap: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center" },
  sheet: {
    width: "100%",
    maxWidth: 480,
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 34,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#E5E5E5",
    marginBottom: 14,
  },
  close: {
    position: "absolute",
    top: 14,
    right: 14,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#F5F5F5",
    alignItems: "center",
    justifyContent: "center",
    // Fica por cima do cabeçalho (que vem depois no JSX e cobriria o toque).
    zIndex: 2,
  },
  header: { flexDirection: "row", alignItems: "center", paddingRight: 28 },
  icon: { width: 56, height: 56, borderRadius: 14 },
  title: { ...BOLD, fontSize: 17, color: "#0A0A0A" },
  subtitle: { ...REGULAR, fontSize: 12, lineHeight: 17, color: "#525252", marginTop: 3 },
  steps: { marginTop: 22, marginBottom: 22 },
  step: { flexDirection: "row" },
  stepNumber: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: TINT,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
    marginTop: 1,
  },
  stepNumberText: { ...BOLD, fontSize: 13, color: ACCENT_TEXT },
  stepTitle: { ...SEMIBOLD, fontSize: 14, color: "#0A0A0A" },
  hint: { ...REGULAR, fontSize: 12, lineHeight: 17, color: "#737373", marginTop: 6 },
  note: {
    ...REGULAR,
    fontSize: 12,
    lineHeight: 17,
    color: ACCENT_TEXT,
    backgroundColor: TINT,
    borderRadius: 12,
    padding: 12,
    marginTop: 16,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: "#F5F5F5",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 8,
  },
  chipText: { ...SEMIBOLD, fontSize: 12, color: "#0A0A0A", marginLeft: 7 },
  benefit: { flexDirection: "row", alignItems: "flex-start" },
  benefitDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: ACCENT, marginRight: 12, marginTop: 7 },
  benefitText: { ...REGULAR, fontSize: 14, lineHeight: 21, color: "#262626", flex: 1 },
  primary: {
    height: 52,
    borderRadius: 16,
    backgroundColor: ACCENT,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { ...BOLD, fontSize: 15, color: ON_ACCENT },
  secondary: { height: 46, alignItems: "center", justifyContent: "center", marginTop: 4 },
  secondaryText: { ...SEMIBOLD, fontSize: 14, color: "#525252" },
});
