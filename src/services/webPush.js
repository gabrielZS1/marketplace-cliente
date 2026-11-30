// Notificações na versão web (PWA), pelo padrão Web Push.
//
// O app nativo continua usando o push do Expo (pushNotifications.js). Aqui, só no navegador:
//   1) pega a chave pública VAPID no backend (/push/web/config);
//   2) pede permissão de notificação ao navegador;
//   3) inscreve o service worker (public/sw.js) no serviço de push do navegador;
//   4) manda a inscrição para o backend, que passa a enviar os avisos.
//
// No iPhone/iPad isso só existe com o app instalado na tela de início (iOS 16.4+).
//
// `api` é passado por quem chama, para este arquivo não depender do cliente HTTP do app:
//   { getConfig(): Promise<{enabled, publicKey}>, save(subscriptionJson), remove(endpoint) }

import { Platform } from "react-native";

const IS_WEB = Platform.OS === "web" && typeof window !== "undefined";

function isIOS() {
  const ua = window.navigator.userAgent || "";
  return /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && window.navigator.maxTouchPoints > 1);
}

function isStandalone() {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true
  );
}

/**
 * "supported"     → dá para ativar
 * "needs-install" → iPhone/iPad fora do app instalado (precisa adicionar à tela de início)
 * "unsupported"   → navegador sem Web Push (ou app nativo)
 */
export function webPushSupport() {
  if (!IS_WEB) return "unsupported";
  const hasApis =
    "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (hasApis) return "supported";
  return isIOS() && !isStandalone() ? "needs-install" : "unsupported";
}

/** "granted" | "denied" | "default" */
export function webPushPermission() {
  if (!IS_WEB || !("Notification" in window)) return "default";
  return window.Notification.permission;
}

function base64UrlToBytes(value) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function sameKey(a, b) {
  if (!a || !b) return false;
  const left = new Uint8Array(a);
  if (left.length !== b.length) return false;
  return left.every((byte, i) => byte === b[i]);
}

async function getRegistration(timeoutMs = 10000) {
  if (!("serviceWorker" in navigator)) return null;
  // `ready` só resolve quando o service worker está ativo (ele é registrado no index.html).
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise((resolve) => setTimeout(() => resolve(null), timeoutMs)),
  ]);
}

/** Este navegador já está recebendo avisos? */
export async function isWebPushActive() {
  if (webPushSupport() !== "supported" || webPushPermission() !== "granted") return false;
  const registration = await getRegistration(3000);
  if (!registration) return false;
  return !!(await registration.pushManager.getSubscription());
}

/**
 * Liga os avisos neste navegador. Chame a partir de um toque do usuário (o iPhone exige).
 * Lança Error com mensagem pronta para mostrar em caso de problema.
 */
export async function enableWebPush(api, { askPermission = true } = {}) {
  const support = webPushSupport();
  if (support === "needs-install") {
    throw new Error(
      "No iPhone, os avisos só funcionam com o app instalado: toque em Compartilhar → \"Adicionar à Tela de Início\" e abra por lá.",
    );
  }
  if (support !== "supported") {
    throw new Error("Este navegador não recebe notificações. Tente pelo Chrome, Edge, Firefox ou Safari.");
  }

  const config = await api.getConfig();
  if (!config?.enabled || !config?.publicKey) {
    throw new Error("Os avisos pelo navegador ainda não estão disponíveis. Tente mais tarde.");
  }

  let permission = webPushPermission();
  if (permission !== "granted") {
    if (!askPermission) return false;
    permission = await window.Notification.requestPermission();
  }
  if (permission !== "granted") {
    throw new Error(
      "As notificações estão bloqueadas para este site. Libere nas configurações do navegador e tente de novo.",
    );
  }

  const registration = await getRegistration();
  if (!registration) {
    throw new Error("Não foi possível preparar as notificações. Recarregue a página e tente de novo.");
  }

  const serverKey = base64UrlToBytes(config.publicKey);
  let subscription = await registration.pushManager.getSubscription();
  // Se a chave do servidor mudou, a inscrição antiga não serve mais.
  if (subscription && !sameKey(subscription.options?.applicationServerKey, serverKey)) {
    await subscription.unsubscribe().catch(() => {});
    subscription = null;
  }
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: serverKey,
    });
  }

  await api.save(subscription.toJSON());
  return true;
}

/** Desliga os avisos neste navegador (ex.: ao desativar ou ao sair da conta). */
export async function disableWebPush(api) {
  if (!IS_WEB || !("serviceWorker" in navigator)) return;
  const registration = await getRegistration(3000);
  const subscription = registration ? await registration.pushManager.getSubscription() : null;
  if (!subscription) return;
  try {
    await api.remove(subscription.endpoint);
  } catch {
    // sem rede / sessão expirada: o backend limpa sozinho quando o navegador recusar
  }
  await subscription.unsubscribe().catch(() => {});
}

/**
 * Depois do login: se a pessoa já tinha permitido os avisos neste navegador, reinscreve
 * em nome da conta atual — sem perguntar nada.
 */
export async function syncWebPush(api) {
  if (webPushSupport() !== "supported" || webPushPermission() !== "granted") return;
  try {
    await enableWebPush(api, { askPermission: false });
  } catch {
    // silencioso: a pessoa pode ativar de novo em Configurações
  }
}
