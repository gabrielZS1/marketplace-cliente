import logger from "./logger";

// URL base da API.
//   - Local:  defina EXPO_PUBLIC_API_URL no arquivo .env (veja .env.example).
//   - Builds: o valor vem do "env" de cada profile no eas.json.
// Os paths deste serviço já incluem o prefixo /api (ex.: "/api/auth/login"),
// então a base é normalizada para a origem — aceita "https://host" ou
// "https://host/api" na variável de ambiente.
const RAW_API_URL =
  process.env.EXPO_PUBLIC_API_URL || "https://glowly-backend-fkqe.onrender.com";

const API_URL = RAW_API_URL.replace(/\/+$/, "").replace(/\/api$/, "");

// Origem da API sem o prefixo /api — para links de páginas servidas fora da API
// REST (ex.: /legal/termos, /legal/privacidade).
export const API_BASE_URL = API_URL;

if (!__DEV__ && !API_URL.startsWith("https://")) {
  logger.error(
    "AVISO DE SEGURANÇA: a API não está usando HTTPS em produção — os dados do cliente trafegam sem criptografia.",
  );
}

const REQUEST_TIMEOUT_MS = 15000;

// preenchido pelo AuthContext, para permitir renovar o token
// e persistir o resultado sem criar dependência circular de import
let authHandlers = {
  getRefreshToken: async () => null,
  onTokensRefreshed: async () => {},
  onRefreshFailed: async () => {},
};

export function registerAuthHandlers(handlers) {
  authHandlers = handlers;
}

export function updatePushToken(token, expoPushToken) {
  return request(
    "/api/users/me/push-token",
    {
      method: "PATCH",
      body: JSON.stringify({ expoPushToken }),
    },
    token,
  );
}

// ---------------------------------------------------------------------------
// Renovação automática da sessão
//
// O token de acesso dura ~30 min; o de renovação, 30 dias (renovado a cada uso).
//  - Uma renovação por vez: a Home pede várias coisas juntas, e o backend invalida o
//    token de renovação já usado. Duas renovações paralelas faziam a segunda ser
//    recusada e DERRUBAVAM a sessão — por isso todas esperam a mesma.
//  - Só sai da conta se o SERVIDOR recusar a renovação. Sem internet ou servidor
//    acordando (Render) não desloga ninguém.
// ---------------------------------------------------------------------------
let refreshing = null;

function refreshSession() {
  if (!refreshing) {
    refreshing = (async () => {
      const refreshToken = await authHandlers.getRefreshToken();
      if (!refreshToken) {
        const error = new Error("Sessão expirada. Faça login novamente.");
        error.authFailed = true;
        throw error;
      }
      try {
        const refreshed = await refreshTokenRequest(refreshToken);
        await authHandlers.onTokensRefreshed(refreshed);
        return refreshed.token;
      } catch (err) {
        // err.status existe quando o servidor respondeu (token inválido/expirado/revogado).
        if (err?.status) err.authFailed = true;
        throw err;
      }
    })().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

async function request(path, options = {}, token = null, isRetry = false) {
  const { timeoutMs = REQUEST_TIMEOUT_MS, ...fetchOptions } = options;
  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(fetchOptions.headers || {}),
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...fetchOptions,
      headers,
      signal: controller.signal,
    });
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error("A conexão demorou demais. Tente novamente.");
    }
    throw new Error("Não foi possível conectar. Verifique sua internet.");
  } finally {
    clearTimeout(timeoutId);
  }

  if (response.status === 401 && !isRetry && token) {
    try {
      const newToken = await refreshSession();
      return request(path, options, newToken, true);
    } catch (refreshError) {
      if (refreshError?.authFailed) {
        await authHandlers.onRefreshFailed();
        throw new Error("Sessão expirada. Faça login novamente.");
      }
      // Sem conexão durante a renovação: mantém a pessoa logada.
      throw new Error("Não foi possível conectar. Verifique sua internet.");
    }
  }

  if (!response.ok) {
    const text = await response.text();
    let message = `Erro HTTP ${response.status}`;

    if (text) {
      try {
        const parsed = JSON.parse(text);
        message = parsed.message || parsed.error || text;
      } catch {
        message = text;
      }
    }

    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  if (response.status === 204) {
    return null;
  }

  return rewriteMediaUrls(await response.json());
}

// O backend monta as URLs de foto (/uploads/...) com o host que está no APP_BASE_URL
// dele, que pode não ser o host real da API (ex.: "glowly-backend.onrender.com" em vez
// do serviço de verdade). Aqui toda URL /uploads que vier nas respostas é reescrita
// para a mesma origem da API — assim as fotos abrem mesmo com o host gravado errado.
const UPLOADS_URL_RE = /^https?:\/\/[^/\s]+(\/uploads\/\S*)$/i;

export function mediaUrl(url) {
  if (typeof url !== "string") return url;
  const match = UPLOADS_URL_RE.exec(url);
  return match ? `${API_URL}${match[1]}` : url;
}

function rewriteMediaUrls(value) {
  if (typeof value === "string") return mediaUrl(value);
  if (Array.isArray(value)) return value.map(rewriteMediaUrls);
  if (value && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value)) out[key] = rewriteMediaUrls(value[key]);
    return out;
  }
  return value;
}

function refreshTokenRequest(refreshToken) {
  return request("/api/auth/refresh", {
    method: "POST",
    body: JSON.stringify({ refreshToken }),
    // O servidor pode estar "acordando" (Render): dá mais tempo que o normal.
    timeoutMs: 60000,
  });
}

export function logoutRequest(refreshToken) {
  return request("/api/auth/logout", {
    method: "POST",
    body: JSON.stringify({ refreshToken }),
  });
}

export function getNearbyBusinesses(
  lat,
  lng,
  radiusMeters = 10000,
  token = null,
) {
  return request(
    `/api/businesses/nearby?lat=${lat}&lng=${lng}&radiusMeters=${radiusMeters}`,
    {},
    token,
  );
}

export function getAllBusinesses(token = null) {
  return request("/api/businesses", {}, token);
}

export function getBusinessesByCategory(category, token = null) {
  return request(
    `/api/businesses${category ? `?category=${category}` : ""}`,
    {},
    token,
  );
}

export function getBusinessById(businessId, token = null) {
  return request(`/api/businesses/${businessId}`, {}, token);
}

export function getMe(token) {
  return request("/api/auth/me", {}, token);
}

export function login(email, password) {
  return request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email,
      password,
    }),
  });
}

// "Entrar com Google": troca o ID token do Google pela sessão do Glowly.
// Sem "role", uma conta nova é criada como cliente.
export function loginWithGoogle(idToken) {
  return request("/api/auth/google", {
    method: "POST",
    body: JSON.stringify({ idToken }),
  });
}

// Rotas de notificação da versão web (PWA) — usadas por src/services/webPush.js.
export function webPushApi(token) {
  return {
    getConfig: () => request("/api/push/web/config", {}, token),
    save: (subscription) =>
      request(
        "/api/push/web/subscriptions",
        { method: "POST", body: JSON.stringify(subscription) },
        token,
      ),
    remove: (endpoint) =>
      request(
        "/api/push/web/subscriptions/remove",
        { method: "POST", body: JSON.stringify({ endpoint }) },
        token,
      ),
  };
}

export function register(name, email, phone, password, acceptedTerms) {
  return request("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      name,
      email,
      phone,
      password,
      acceptedTerms,
    }),
  });
}

// Envia o código de redefinição de senha por e-mail. Resposta é sempre 204,
// exista a conta ou não (o backend não revela quem tem cadastro).
export function forgotPassword(email) {
  return request("/api/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export function resetPassword(email, code, newPassword) {
  return request("/api/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ email, code, newPassword }),
  });
}

export function updateUserAddress(token, address) {
  return request(
    "/api/users/me/address",
    {
      method: "PATCH",
      body: JSON.stringify({
        address,
      }),
    },
    token,
  );
}

export function listMyAppointments(token) {
  return request("/api/appointments/me", {}, token);
}

// Exclui a conta (LGPD). O backend anonimiza os dados e encerra o acesso.
export function deleteAccountRequest(token, password) {
  return request(
    "/api/auth/delete-account",
    { method: "POST", body: JSON.stringify({ password }) },
    token,
  );
}

// Denúncia de conteúdo. targetType: "REVIEW" | "BUSINESS".
// reason: "SPAM" | "OFFENSIVE" | "FAKE" | "INAPPROPRIATE" | "OTHER".
export function reportContent(token, { targetType, targetId, reason, details }) {
  return request(
    "/api/reports",
    {
      method: "POST",
      body: JSON.stringify({ targetType, targetId, reason, details: details || null }),
    },
    token,
  );
}

export function blockUser(token, userId) {
  return request(`/api/users/me/blocks/${userId}`, { method: "POST" }, token);
}

export function unblockUser(token, userId) {
  return request(`/api/users/me/blocks/${userId}`, { method: "DELETE" }, token);
}

export function listBlockedUsers(token) {
  return request("/api/users/me/blocks", {}, token);
}

// Favoritos (coração na página do estabelecimento).
export function listFavorites(token) {
  return request("/api/users/me/favorites", {}, token);
}

export function addFavorite(token, businessId) {
  return request(`/api/users/me/favorites/${businessId}`, { method: "PUT" }, token);
}

export function removeFavorite(token, businessId) {
  return request(`/api/users/me/favorites/${businessId}`, { method: "DELETE" }, token);
}

export function cancelAppointment(appointmentId, token) {
  return request(
    `/api/appointments/${appointmentId}/cancel`,
    { method: "PATCH" },
    token,
  );
}

export async function createAppointment(data, token) {
  return request(
    "/api/appointments",
    {
      method: "POST",
      body: JSON.stringify(data),
    },
    token,
  );
}

export async function createReview(token, appointmentId, rating, comment, photoUri) {
  const formData = new FormData();

  formData.append("rating", String(rating));

  if (comment) {
    formData.append("comment", comment);
  }

  if (photoUri) {
    formData.append("photo", {
      uri: photoUri,
      name: "review.jpg",
      type: "image/jpeg",
    });
  }

  const response = await fetch(`${API_URL}/api/appointments/${appointmentId}/review`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });

  if (!response.ok) {
    const text = await response.text();
    let message = `Erro HTTP ${response.status}`;

    if (text) {
      try {
        const parsed = JSON.parse(text);
        message = parsed.message || parsed.error || text;
      } catch {
        message = text;
      }
    }

    throw new Error(message);
  }

  return response.json();
}

export function getBusinessServices(businessId, token = null) {
  return request(`/api/businesses/${businessId}/services`, {}, token);
}

export function getBusinessEmployees(businessId, token = null) {
  return request(`/api/businesses/${businessId}/employees`, {}, token);
}

export function getBusinessWorkingHours(businessId, token = null) {
  return request(`/api/businesses/${businessId}/working-hours`, {}, token);
}

export function getAvailability(
  businessId,
  date,
  serviceId,
  employeeId,
  token = null,
) {
  const params = new URLSearchParams({
    date,
    serviceId,
  });

  if (employeeId) {
    params.append("employeeId", employeeId);
  }

  return request(
    `/api/businesses/${businessId}/availability?${params.toString()}`,
    {},
    token,
  );
}

export function getBusinessReviews(businessId, token = null) {
  return request(`/api/businesses/${businessId}/reviews`, {}, token);
}

export function getBusinessGiftCards(businessId, token = null) {
  return request(`/api/businesses/${businessId}/gift-cards`, {}, token);
}

export async function uploadBusinessLogo(businessId, imageUri, token) {
  const formData = new FormData();

  formData.append("file", {
    uri: imageUri,
    name: "logo.jpg",
    type: "image/jpeg",
  });

  const response = await fetch(`${API_URL}/api/businesses/${businessId}/logo`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });

  if (!response.ok) {
    const text = await response.text();
    let message = `Erro HTTP ${response.status}`;

    if (text) {
      try {
        const parsed = JSON.parse(text);
        message = parsed.message || parsed.error || text;
      } catch {
        message = text;
      }
    }

    throw new Error(message);
  }

  return response.text();
}

export async function uploadBusinessPhoto(businessId, imageUri, category, token) {
  const formData = new FormData();

  formData.append("file", {
    uri: imageUri,
    name: "photo.jpg",
    type: "image/jpeg",
  });

  const response = await fetch(
    `${API_URL}/api/businesses/${businessId}/photos?category=${category}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    }
  );

  if (!response.ok) {
    const text = await response.text();
    let message = `Erro HTTP ${response.status}`;

    if (text) {
      try {
        const parsed = JSON.parse(text);
        message = parsed.message || parsed.error || text;
      } catch {
        message = text;
      }
    }

    throw new Error(message);
  }

  return response.text();
}