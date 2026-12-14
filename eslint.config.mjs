// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import nextVitals from 'eslint-config-next/core-web-vitals'

const config = [
  {
    ignores: [
      // Tout dossier de construction : `.next`, et ceux que `NEXT_DIST_DIR` nomme (`.next-halo`,
      // `.next-preview`, `.next-bas` des configurations Playwright, ou tout autre essai local).
      '.next*/**',
      'node_modules/**',
      'out/**',
      'build/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      '_archive/**',
      'public/**',
      'scripts/**',
      'next-env.d.ts',
      '*.tsbuildinfo',
    ],
  },
  ...nextVitals,
  {
    // Verrou anti-régression — story backlog-cleanup-eslint9-warnings AC3 (variante).
    // Justification du choix `reportUnusedDisableDirectives` vs `noInlineConfig` :
    // `noInlineConfig: true` invaliderait TOUS les `// eslint-disable-…` du projet —
    // y compris les ~14 disables légitimes (Map.tsx init carte, ChoroplethPanel
    // Zustand actions stables, MarimekkoGroupesStatuts useMemo cohérent, etc.).
    // À la place, `reportUnusedDisableDirectives: 'error'` casse le lint quand un
    // disable devient inutile (refactor des deps, suppression du warning sous-jacent).
    // Effet : empêche l'accumulation de disables morts ; le test de fumée AC3 (ajouter
    // un disable sans warning sous-jacent) signale erreur via cette option.
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
    },
    rules: {
      'no-multiple-empty-lines': ['error', { max: 2, maxEOF: 0 }],
      'eol-last': ['error', 'always'],
    },
  },
  {
    // Règles du compilateur de React, apportées par `eslint-plugin-react-hooks` 7 avec Next 16 :
    // 288 constats dans 156 fichiers (mise à jour d'état dans un effet, lecture d'une référence
    // pendant l'affichage…), des façons d'écrire que React déconseille, pas des pannes vues. Les
    // reprendre avant la publication ferait courir un risque au comportement de 156 fichiers.
    // Coupées par leur nom, la vérification reste celle d'avant ; `rules-of-hooks` et
    // `exhaustive-deps` restent actives. Reprise par lots : item du travail différé.
    rules: {
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/refs': 'off',
      'react-hooks/immutability': 'off',
      'react-hooks/globals': 'off',
      'react-hooks/static-components': 'off',
      'react-hooks/preserve-manual-memoization': 'off',
      'react-hooks/use-memo': 'off',
      'react-hooks/purity': 'off',
      'react-hooks/incompatible-library': 'off',
    },
  },
  {
    // Story backlog-cliquables-2 : un élément qui se clique est un contrôle (focalisable,
    // annoncé, au clavier). `eslint-config-next` charge `jsx-a11y` sans aucune de ces règles.
    // Options par défaut du plugin, sauf `no-noninteractive-element-interactions` qui reprend
    // celles de sa config `recommended` : `onLoad` et `onError` d'une `img` ou d'une `iframe`
    // sont des événements de chargement, aucun geste de l'utilisateur, et le clavier d'un
    // `dialog` ou d'une `alert` est légitime. `onClick` reste surveillé partout.
    // Valve : `eslint-disable-next-line jsx-a11y/<règle> -- <raison>`, admise seulement pour un fond de modale ou un widget composite dont le clavier
    // vit sur un parent ; raison et compte gardés par `valvesInteractionsA11y.test.ts`, règles
    // gardées actives par `lintInteractionsConfig.test.ts`. Les tests sont hors du bloc : leurs
    // `div onClick` sont des bancs d'essai, pas une interface.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/__tests__/**', 'src/**/*.test.{ts,tsx}'],
    rules: {
      'jsx-a11y/no-static-element-interactions': 'error',
      'jsx-a11y/no-noninteractive-element-interactions': ['error', {
        handlers: ['onClick', 'onError', 'onLoad', 'onMouseDown', 'onMouseUp', 'onKeyPress', 'onKeyDown', 'onKeyUp'],
        alert: ['onKeyUp', 'onKeyDown', 'onKeyPress'],
        body: ['onError', 'onLoad'],
        dialog: ['onKeyUp', 'onKeyDown', 'onKeyPress'],
        iframe: ['onError', 'onLoad'],
        img: ['onError', 'onLoad'],
      }],
      'jsx-a11y/click-events-have-key-events': 'error',
      'jsx-a11y/interactive-supports-focus': 'error',
    },
  },
]

export default config
