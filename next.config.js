// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Anciennes URL de l'admin, vers leur page dans la navigation par monde (story backlog-admin-14a,
 * AC12). 308 (`permanent: true`) : un favori suit la page.
 *
 * ⚠️ Une règle `has` (`?monde=especes`) passe AVANT la règle générique du même chemin : Next
 * applique la première qui correspond, et la générique avalerait tout. Le `?monde=` est recopié
 * dans la cible (Next conserve la requête) ; aucune page ne le lit plus, il est inerte.
 * ⚠️ Cibles écrites avec leur barre finale (`trailingSlash: true`) : sans elle, la 308 vers la
 * page serait suivie d'une seconde 308 vers sa forme à barre.
 * ⛔ Une 308 se met en cache dans le navigateur : ne jamais réutiliser une de ces anciennes URL
 * pour une autre page. Garde : `src/lib/__tests__/adminRedirections.test.ts`.
 */
const REDIRECTIONS_ADMIN = [
  {
    source: '/admin/statistiques',
    has: [{ type: 'query', key: 'monde', value: 'especes' }],
    destination: '/admin/especes/graphiques/',
    permanent: true,
  },
  { source: '/admin/statistiques', destination: '/admin/territoires/graphiques/', permanent: true },
  {
    source: '/admin/fonctionnalites',
    has: [{ type: 'query', key: 'monde', value: 'especes' }],
    destination: '/admin/especes/',
    permanent: true,
  },
  { source: '/admin/fonctionnalites', destination: '/admin/territoires/boutons-et-filtres/', permanent: true },
  { source: '/admin/arbre-vivant', destination: '/admin/especes/', permanent: true },
  { source: '/admin/editorial', destination: '/admin/textes/', permanent: true },
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Dossier de build SURCHARGEABLE, pour le seul harnais halo (`playwright.halo.config.ts`) : son
  // serveur tourne SANS base, et partager `.next/` avec le serveur de dev habituel lui ferait lire
  // la config admin de la vraie base, mise en cache sans échéance par `unstable_cache`
  // (`getAdminConfigCached`), porte `/acces` comprise, et, dans l'autre sens, y écrirait la
  // config de repli. Sans la variable : `.next`, comportement inchangé partout (Netlify, Coolify).
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // Sortie standalone pour l'image Docker des instances Coolify, et pour elle SEULE : la variable
  // n'est posée que dans le `RUN` du `Dockerfile` (story backlog-coolify-image-standalone, D1).
  // Sans elle, rien ne change : dev, CI, `next start` et Netlify (son plugin a sa propre sortie).
  // ⛔ Jamais sans condition, et jamais `output: 'export'` (les routes API en dépendent).
  // Garde : `src/lib/__tests__/deploiementDockerfile.test.ts`.
  ...(process.env.NEXT_OUTPUT === 'standalone' ? { output: 'standalone' } : {}),
  // Story backlog-sommaire-12 (AC10) : l'indicateur de développement de Next (en bas à gauche par
  // défaut) recouvrait le bouton Sommaire réglé à gauche. En haut à GAUCHE : en haut à droite, il
  // recouvrait la croix de fermeture des feuilles plein écran (Sommaire, Filtres, Statistiques),
  // trouvé par l'E2E le 2026-10-20 ; en haut à gauche ne se tient que leur titre, sans action.
  // Sans effet en production, où l'indicateur n'existe pas.
  devIndicators: { position: 'top-left' },
  // Le typage de `next build` porte sur le produit seul, comme `npm run typecheck`. Depuis Next 16,
  // il passe par le `tsc` du dépôt sur tout `tsconfig.json`, tests compris : sans ce réglage, les
  // erreurs des tests (régime de cliquet, `npm run typecheck:tests`) arrêteraient la construction.
  typescript: { tsconfigPath: 'tsconfig.app.json' },
  // Next 16 écrit un `AGENTS.md` à la racine à chaque `next dev`, et le recrée s'il est supprimé.
  // Coupé : un fichier non suivi apparu pendant une mesure E2E la rend invalide, et ce texte
  // n'a pas sa place dans le dépôt publié. Garde : `nextConfigFichiersAgents.test.ts`.
  agentRules: false,
  trailingSlash: true,
  transpilePackages: ['@react-pdf/renderer'],
  serverExternalPackages: ['@resvg/resvg-js', 'better-sqlite3'],
  // Optimiseur d'images fermé : le produit n'emploie pas `next/image`. Ouvert, `/_next/image`
  // recalcule toute adresse du site et en écrit une copie sur disque par variante de requête.
  images: {
    unoptimized: true
  },
  experimental: {
    // Second bloc du même `AGENTS.md` (consignes de montée de version), écrit par défaut.
    agentUpgrade: false,
  },
  // Redirections — anciennes URLs communes vers le système territoire unifié
  async redirects() {
    return [
      // NOTE (Story 12-1, D-s2) : le redirect statique 308 `/` → `/territoires`
      // (ex-AD1 story 10-3) a été RETIRÉ. La racine est désormais un Server
      // Component (`src/app/page.tsx`) qui redirige en 307 vers la home du monde
      // actif (`/territoires` ou `/especes`) selon `getAppMode()`. Mitigation cache :
      // un 308 résiduel en cache navigateur envoie vers `/territoires`, dont la
      // garde renvoie 307 vers `/especes` en mode `espece` (dégradation acceptable).
      {
        source: '/commune/:code',
        destination: '/territoire/com/:code',
        permanent: true,
      },
      // Sous-routes communes (comparaison, dashboard, etc.)
      {
        source: '/commune/:code/:path*',
        destination: '/territoire/com/:code/:path*',
        permanent: true,
      },
      ...REDIRECTIONS_ADMIN,
    ]
  },
  // En-têtes de sécurité
  async headers() {
    return [
      {
        // Embed : framing contrôlé par CSP frame-ancestors (PAS de X-Frame-Options, qui
        // ne sait pas exprimer une liste de sites). L'en-tête est posé par le PROXY
        // (`src/proxy.ts`, runtime Node), qui lit `admin_config['embed_config']` :
        // `frame-ancestors 'self'` plus les sites autorisés par l'admin, `'self'` seul en repli
        // (story backlog-embed-sites-autorises, amendement de l'ADR-19-10).
        // ⛔ Ne JAMAIS remettre de Content-Security-Policy ici : un navigateur applique toutes
        // les CSP reçues, et un `'self'` statique annulerait la liste sans aucune erreur (sur
        // Netlify, ces en-têtes s'appliquent même APRÈS le middleware).
        source: '/embed/:path*',
        headers: [
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff'
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin'
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()'
          }
        ]
      },
      {
        source: '/((?!embed).*)',
        headers: [
          {
            key: 'X-Frame-Options',
            value: 'DENY'
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff'
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin'
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()'
          }
        ]
      }
    ];
  },
}

module.exports = nextConfig 
