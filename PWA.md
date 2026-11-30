# Glowly como PWA (versão web instalável)

O mesmo código do app (Expo / React Native) gera também uma versão web que pode ser
instalada na tela de início do celular. Os builds para Google Play e App Store continuam
funcionando normalmente: nada aqui muda o app nativo.

## O que foi adicionado

| Arquivo | Para quê |
|---|---|
| `public/index.html` | HTML base da versão web: link do manifest, tags do iPhone, registro do service worker |
| `public/manifest.json` | Nome, ícones, cores e modo "tela cheia" do app instalado |
| `public/sw.js` | Service worker: abre rápido e não fica em branco com internet ruim |
| `public/icon-*.png`, `apple-touch-icon.png`, `favicon.ico` | Ícones (gerados de `assets/icon.png`) |
| `src/components/InstallAppPrompt.js` | Convite para instalar: passo a passo no iPhone e botão "Instalar" no Android |
| `src/components/GoogleSignInButton.js` | "Continuar com Google" no login e no cadastro (Android e web) |
| `src/services/googleSignIn.js` / `.web.js` | Login com Google: SDK nativo no Android, redirecionamento na web |
| `src/services/webPush.js` | Notificações na web (Web Push) |
| `vercel.json` | Configuração pronta para publicar na Vercel |

## Testar no computador

```bash
npx expo export -p web
npx serve dist
```

## Publicar (Vercel, plano gratuito)

1. Em vercel.com, **Add New → Project** e importe o repositório `marketplace-cliente`.
2. O `vercel.json` já define o build (`npx expo export -p web`) e a pasta `dist`.
3. Em **Settings → Environment Variables**, crie `EXPO_PUBLIC_API_URL` com a URL da API
   (a mesma do `.env`). Sem ela, o app não acha o backend.
4. (Opcional) Ligue um domínio próprio, ex.: `app.glowly.app`.

## Configurações fora do código

- **CORS no backend:** a API precisa aceitar requisições vindas do domínio do PWA
  (ex.: `https://app.glowly.app`). Sem isso, o login falha com erro de rede no navegador.
- **HTTPS:** obrigatório para instalar e para o service worker (a Vercel já dá HTTPS).
- **Login com Google na web:** no Google Cloud Console → APIs e serviços → Credenciais →
  cliente OAuth do tipo **Web** (o mesmo de `googleWebClientId` no `app.json`), adicione:
  - Origens JavaScript autorizadas: `https://SEU-DOMINIO`
  - URIs de redirecionamento autorizados: `https://SEU-DOMINIO/` (com a barra no final)

  Sem isso o Google mostra "Erro 400: redirect_uri_mismatch".
- **Login com Google no Android (app nativo):** crie no mesmo projeto do Google Cloud um
  cliente OAuth do tipo **Android** com o pacote `com.gabrielzs1.client` e o SHA-1 da chave
  de assinatura (EAS: `eas credentials`). Precisa de um build novo do app
  (a biblioteca `@react-native-google-signin/google-signin` é nativa).
- **Notificações na web:** cadastre as chaves VAPID no backend (ver
  `marketplace-backend/docs/web-push.md`). Depois, cada pessoa ativa em
  Perfil → Configurações → Notificações.

## Como funciona na web

- **Login com Google:** o botão leva para a tela do Google, que volta para o app com o
  login confirmado (sem popup — popups não funcionam bem no app instalado no iPhone).
  No cadastro, o botão só libera depois de aceitar os termos.
- **Notificações:** ligadas em Configurações → Notificações push. Avisa quando o
  estabelecimento confirma ou recusa um agendamento, mesmo com o app fechado.
- **iPhone:** instalação manual (Safari → Compartilhar → "Adicionar à Tela de Início"); o
  convite dentro do app mostra o passo a passo. Notificações só com o app instalado.
- **No app nativo do iPhone** o botão do Google não aparece: a Apple exige "Entrar com
  Apple" junto de qualquer login social.

## Atualizações

Cada `expo export` gera arquivos com nomes novos, então quem abrir o app recebe a versão
nova sozinho. Se mudar a estratégia de cache do `public/sw.js`, troque `VERSION` lá dentro.
