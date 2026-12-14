# syntax=docker/dockerfile:1
# SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
# SPDX-License-Identifier: AGPL-3.0-only

#
# Image des instances Coolify (story backlog-coolify-image-standalone) : sortie standalone de
# Next, quelques centaines de Mo, sans aucun secret dans ses couches.
#
# ⛔ Aucun secret en ARG ni en ENV, dans AUCUNE étape : `docker history` et `docker inspect` les
# liraient. Tout ce que le serveur lit (DB_*, AUTH_SECRET, ADMIN_INITIAL_PASSWORD…) arrive à
# l'exécution, par les variables de Coolify cochées « exécution » seulement. Seules les deux
# NEXT_PUBLIC_* sont lues au build : elles sont inlinées dans le bundle, et publiques.
# Garde : src/lib/__tests__/deploiementDockerfile.test.ts. Bascule et retour arrière :
# docs/runbooks/11-provisionner-une-instance-depuis-une-source-externe.md §16.a.

# --- Dépendances : node_modules complet, dépendances de dev comprises (le build en a besoin) ---
FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
# Avant `npm ci` : son postinstall applique le correctif de `@nivo/tooltip` (`patch-package --error-on-fail`).
# ⛔ Jamais `--ignore-scripts`, le patch serait perdu. Le `git config` du postinstall échoue sans
# git ni .git : c'est prévu (`|| true`).
COPY patches ./patches
RUN npm ci --no-audit --no-fund

# --- Build : `build:prod`, jamais `build` en production, pour toutes les instances ---
FROM node:24-bookworm-slim AS build
# git : `write-build-info.mjs` lit le SHA quand Coolify fournit .git, sinon il n'écrit rien.
RUN apt-get update && apt-get install -y --no-install-recommends git \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# Publiques et inlinées dans le bundle : Coolify les passe en argument de build.
ARG NEXT_PUBLIC_BASE_URL
ARG NEXT_PUBLIC_MAPTILER_KEY
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# AUTH_SECRET factice, passé EN LIGNE : `src/auth.config.ts` lève sans lui au chargement du module
# en production, mais sa valeur n'est pas inlinée, la vraie est lue à l'exécution.
# build-info.json est recopié dans la sortie standalone s'il existe : un COPY à joker qui ne trouve
# rien ferait échouer le build.
RUN AUTH_SECRET=build-placeholder-non-secret NEXT_OUTPUT=standalone NEXT_TELEMETRY_DISABLED=1 \
    NODE_OPTIONS=--max-old-space-size=3072 npm run build:prod \
    && if [ -f build-info.json ]; then cp build-info.json .next/standalone/; fi

# --- Exécution : server.js de la sortie standalone, sans npm ni sources ---
FROM node:24-bookworm-slim AS run
# curl : pour le health check de Coolify s'il est réactivé. printenv est déjà là, et
# scripts/warmup.sh en dépend (`docker exec <ctr> printenv SITE_ACCESS_SERVICE_TOKEN`).
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# HOSTNAME=0.0.0.0 : sinon Docker y met l'ID du conteneur, et server.js n'écoute que sur lui.
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 NEXT_TELEMETRY_DISABLED=1
# La sortie standalone ne copie ni .next/static ni public : public/fonts sert au badge.
# .next appartient à node : `unstable_cache` et `revalidateTag` écrivent dans .next/cache.
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
