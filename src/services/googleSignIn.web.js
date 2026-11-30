// Login com Google na versão web (PWA).
//
// A biblioteca @react-native-google-signin só funciona no celular. No navegador usamos o
// fluxo OpenID Connect por redirecionamento (sem popup — popups não funcionam direito no
// app instalado no iPhone):
//
//   1) signInWithGoogle() guarda um "state" e um "nonce" aleatórios e manda a página
//      para a tela de login do Google;
//   2) o Google volta para a raiz do app com #id_token=...&state=...;
//   3) consumeGoogleRedirect(), chamado na abertura do app, confere state e nonce,
//      limpa a URL e devolve o ID token — que vai para o mesmo POST /auth/google do celular.
//
// Pré-requisito no Google Cloud (cliente OAuth "Web" usado em googleWebClientId):
//   - Origens JavaScript autorizadas:  https://SEU-DOMINIO
//   - URIs de redirecionamento:        https://SEU-DOMINIO/

import Constants from "expo-constants";

const CLIENT_ID = Constants.expoConfig?.extra?.googleWebClientId ?? "";
const STORAGE_KEY = "glowly:google-oauth";
const MAX_AGE_MS = 10 * 60 * 1000;

export function configureGoogleSignIn() {}

export function isGoogleSignInAvailable() {
  return !!CLIENT_ID;
}

function randomToken() {
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function decodeJwtPayload(jwt) {
  try {
    const part = jwt.split(".")[1];
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(
      Array.from(window.atob(base64), (c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0")).join(""),
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/**
 * Vai para a tela de login do Google. A página sai daqui, então a Promise nunca resolve;
 * o resultado chega pelo consumeGoogleRedirect() quando o app abrir de novo.
 */
export async function signInWithGoogle() {
  if (!CLIENT_ID) {
    throw new Error("Login com Google não está configurado.");
  }

  const state = randomToken();
  const nonce = randomToken();
  try {
    // localStorage (e não sessionStorage): no app instalado do iPhone a volta do Google
    // pode cair numa sessão nova da mesma origem.
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ state, nonce, at: Date.now() }));
  } catch {
    throw new Error("Ative os cookies e o armazenamento do site para entrar com o Google.");
  }

  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: `${window.location.origin}/`,
    response_type: "id_token",
    scope: "openid email profile",
    nonce,
    state,
    prompt: "select_account",
  });
  window.location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
  return new Promise(() => {});
}

/**
 * Chame uma vez na abertura do app. Devolve:
 *   null                     → não é uma volta do Google
 *   { idToken }              → login confirmado pelo Google
 *   { cancelled: true }      → a pessoa desistiu na tela do Google
 *   { error: "mensagem" }    → algo não bateu (state/nonce/expirado)
 */
export function consumeGoogleRedirect() {
  if (typeof window === "undefined") return null;
  const hash = window.location.hash || "";
  if (hash.length < 2) return null;

  const params = new URLSearchParams(hash.slice(1));
  if (!params.has("id_token") && !params.has("error")) return null;

  // Tira o token da barra de endereço/histórico antes de qualquer outra coisa.
  window.history.replaceState(null, "", window.location.pathname + window.location.search);

  let saved = null;
  try {
    saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "null");
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    saved = null;
  }

  if (params.get("error")) {
    return params.get("error") === "access_denied"
      ? { cancelled: true }
      : { error: "O Google não concluiu o login. Tente de novo." };
  }

  const idToken = params.get("id_token");
  const expired = !saved || Date.now() - saved.at > MAX_AGE_MS;
  if (expired || saved.state !== params.get("state")) {
    return { error: "Não foi possível confirmar o login com Google. Tente de novo." };
  }

  const payload = decodeJwtPayload(idToken);
  if (!payload || payload.nonce !== saved.nonce) {
    return { error: "Não foi possível confirmar o login com Google. Tente de novo." };
  }

  return { idToken };
}
