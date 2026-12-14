// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// Imports de feuilles de style pour leur effet (`import './globals.css'`). Depuis TypeScript 6.0,
// `noUncheckedSideEffectImports` vaut `true` par défaut : un import pour effet dont le module ne se
// résout pas est une erreur (TS2882, notes de version de TypeScript 6.0). Cette déclaration est
// celle que donnent les notes de version de TypeScript 5.6 pour les fichiers d'assets. Accolades
// vides : un `.css` ne s'importe que pour son effet, jamais par un nom. Le joker accepte tout chemin
// en `.css`, feuille introuvable comprise : comme avant la 6.0, c'est la construction qui l'arrête.
declare module '*.css' {}
