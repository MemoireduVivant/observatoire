// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Pose l'adresse du worker de MapLibre au chargement du module : compilé par Next (Turbopack comme
 * webpack), MapLibre ne trouve pas seul son worker, et la carte reste vide sans autre signe que des
 * erreurs de la console. Chaque constructeur de carte importe ce module juste après `maplibre-gl`.
 * Garde : workerMaplibre.garde.test.ts ; sonde : e2e/carte-worker-maplibre.spec.ts. Piège : garder
 * l'appel tel quel, seule forme que le compilateur reconnaît pour émettre le fichier du worker.
 * Détail : docs/data-loading.md.
 */
import { setWorkerUrl } from 'maplibre-gl'

setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString())
