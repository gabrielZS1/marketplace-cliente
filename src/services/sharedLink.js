import { Platform, Share } from "react-native";

/**
 * Link direto para um estabelecimento: https://glowly-client.vercel.app/estabelecimento/<id>
 *
 * Quem abre o link cai no app (a Vercel manda qualquer caminho para o index.html).
 * O app guarda o estabelecimento pedido e:
 *  - se a pessoa já está logada, abre a página dele;
 *  - se não está, mostra o login com um aviso e abre o estabelecimento logo depois de
 *    entrar (também pelo Google, que sai e volta para a página — por isso fica guardado
 *    no navegador e não só na memória).
 */

// No celular (APK) não existe "origem" da página: os links apontam para o PWA.
const PUBLIC_URL = "https://glowly-client.vercel.app";
const STORAGE_KEY = "glowly:shared-business";
const MAX_AGE_MS = 60 * 60 * 1000; // link "pendente" vale por 1h
const ID_PATTERN = /^\/estabelecimento\/([0-9a-f-]{36})\/?$/i;

const isWeb = Platform.OS === "web" && typeof window !== "undefined";

export function businessShareUrl(businessId) {
  const origin = isWeb ? window.location.origin : PUBLIC_URL;
  return `${origin}/estabelecimento/${businessId}`;
}

/**
 * Lê o link com que o app foi aberto (chamar uma vez, ao iniciar). Guarda o
 * estabelecimento e limpa o endereço, para um "atualizar" não abrir de novo.
 */
export function captureSharedLink() {
  if (!isWeb) return;
  const match = window.location.pathname.match(ID_PATTERN);
  if (!match) return;
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ businessId: match[1].toLowerCase(), at: Date.now() })
    );
  } catch {
    // sem localStorage (aba anônima restrita): o link só não é lembrado
  }
  window.history.replaceState(null, "", "/");
}

function readPending() {
  if (!isWeb) return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data?.businessId || Date.now() - data.at > MAX_AGE_MS) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return data.businessId;
  } catch {
    return null;
  }
}

/** Tem estabelecimento esperando o login? (para o aviso na tela de login) */
export function hasPendingBusiness() {
  return !!readPending();
}

/** Devolve o estabelecimento pendente (se houver) e esquece. */
export function takePendingBusiness() {
  const businessId = readPending();
  if (businessId) {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignora
    }
  }
  return businessId;
}

/**
 * Compartilha o estabelecimento: menu de compartilhar do celular quando existe,
 * senão copia o link. Devolve "shared" | "copied" | "cancelled" | { failed: true, url }.
 */
export async function shareBusiness(business) {
  const url = businessShareUrl(business.id);
  const text = `Conheça ${business.name} no Glowly`;

  if (isWeb) {
    if (navigator.share) {
      try {
        await navigator.share({ title: business.name, text, url });
        return "shared";
      } catch (err) {
        if (err?.name === "AbortError") return "cancelled";
        // outro erro: tenta copiar
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      return "copied";
    } catch {
      return { failed: true, url };
    }
  }

  const result = await Share.share({ message: `${text}: ${url}`, url, title: business.name });
  return result.action === Share.dismissedAction ? "cancelled" : "shared";
}
