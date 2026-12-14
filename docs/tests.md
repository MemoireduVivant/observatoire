# Infrastructure de tests : compléments

## E2E sans DB et CI

**E2E sans DB + CI** : la suite Playwright tourne **sans base de données** et s'exécute **en CI** sur chaque push/PR du dépôt de travail (son flux E2E n'est pas publié). Les fiches valides (`/espece`, `/taxon`) sont rendues sans DB via le **bypass serveur signé** `obs_e2e_bypass` (`withFicheBypass(page)` AVANT le `goto` + mock `/identite` côté espèce). Procédure « ajouter un E2E avec bypass » : [e2e/README.md](../e2e/README.md). ⚠️ **`OBS_E2E_BYPASS_SECRET` est CI-only** — secrets GitHub Actions + `.env.local` dev optionnel, **JAMAIS** en prod Netlify/Coolify (le poser activerait `resolveFicheBypass` sur le site public. Pattern `OPERATOR_PASSWORD_HASH` : inerte sans le secret).

## Ce que vitest collecte

> ⚠️ **Seules les SPECS de `e2e/` sont exclues de vitest**, pas le répertoire : `vitest.config.ts` écrit `exclude: ['e2e/**/*.spec.ts', …]`. Les fichiers `e2e/__meta__/*.test.ts` sont donc bien **collectés par `npm run test`** — c'est ce qui rend possibles les gardes statiques qui y vivent (sentinelle `@depends-on`, garde des deux projets Playwright de 28-0.1). Ne pas importer `@playwright/test` dans les tests unitaires.

## Écrire un test sous vitest 5 et jsdom 31

Depuis le 2026-11-26 (vitest 3.2 → 5.1, jsdom 27 → 31, jest-dom 6 → 8), ce que l'outil applique désormais. Les règles marquées « vu ici » ont fait rougir ou affaibli un test de ce dépôt lors de la montée. Les autres sont des changements de l'outil sans cas relevé.

**Simulations**
- **Une simulation appelée avec `new` est une `function` ou une `class`**, jamais une fonction fléchée : `vi.fn(function () { return instance })` (vu ici, 6 fichiers). Une fléchée lève « is not a constructor » ; un raccourci (`vi.fn().mockReturnValue(x)`, `mockResolvedValue`…) appelé avec `new` lève aussi, avec un autre message. Si le code appelant attrape l'erreur, le test peut rester vert en passant par la branche d'erreur (vu ici : `badge.test.ts`). Vérifier aussi le statut ou le résultat nominal, pas seulement l'appel fait en amont.
- **L'historique des appels est vidé avant chaque test** (`clearMocks` vaut `true` par défaut) ; les implémentations restent, `mockResolvedValueOnce` compris. Un appel fait au chargement du fichier ou dans un `beforeAll` ne se lit plus dans le test : une assertion négative (`not.toHaveBeenCalled()`) qui viserait cet appel passerait toujours.
- **`vi.restoreAllMocks()` ne restaure plus que les espions `vi.spyOn`** : il ne remet plus un `vi.fn(impl)` à son implémentation d'origine. Pour défaire un `mockImplementation` posé dans un test, `mockReset()` (qui rend `impl`) dans le `beforeEach` (vu ici : `Map.tuiles.legende.test.tsx`).
- **`vi.mock`, `vi.unmock`, `vi.hoisted` au premier niveau du fichier**, sinon vitest lève une erreur.
- **Types** : `vi.fn<(a: A) => R>()` (le type de la fonction) ; l'ancienne forme `vi.fn<[A], R>()` n'existe plus et `ReturnType<typeof vi.spyOn>` ne type plus `mock.calls` : écrire `MockInstance<typeof objet.methode>` (vu ici, 5 fichiers).

**jsdom calcule les styles comme un navigateur** (vu ici, 5 fichiers)
- `toHaveStyle` lit le style calculé, qui résout les variables CSS ; une variable non définie retombe sur la valeur héritée. Pour vérifier qu'un élément est peint par un jeton, définir le jeton sur `document.documentElement` avec une valeur témoin (en restaurant la valeur d'avant), puis comparer à cette valeur.
- Les nombres CSS se relisent sur 6 chiffres significatifs (`42.8571%`).
- Un raccourci (`background`, `overflow`, `textDecoration`…) se relit vide dès qu'il n'a pas été posé comme raccourci : composante posée seule (`backgroundColor`), ou composante qui porte un `var()`. Lire la composante et pour prouver une absence, lire l'attribut `style` entier.

**Titres et console**
- `%p` (format de Jest) n'est pas un format de vitest : vitest 3 ajoutait la valeur en fin de titre, vitest 5 non et les cas d'un `it.each` portent alors le même titre. Écrire `%o` (vu ici, 4 fichiers). Dans un `it.each` qui mêle tableaux et valeurs, une ligne `[]` s'affiche « undefined » (le test reçoit bien `[]`) : ajouter `%#` pour distinguer les cas.
- Quand `std-env` reconnaît une session pilotée par un outil (`isAgent`), vitest 5 choisit le rapporteur `minimal`, qui cache la console des tests verts : les avertissements de vitest (« did not use 'function' or 'class' ») et les messages de jsdom n'y apparaissent pas. Pour les lire, `npx vitest run --reporter=default`.

**jest-dom** s'importe par `@testing-library/jest-dom/vitest` (déjà fait dans `src/test/setup.ts`) : l'entrée nue n'apporte plus les types sous vitest 5.

**Couverture** : vitest 4 a changé l'unité de mesure (lignes sans code non comptées, chaque fonction fléchée comptée, branches remappées par l'arbre syntaxique). Les seuils de `vitest.config.ts` ont été recalculés le 2026-11-26 sur la nouvelle mesure.

## Typage

**Typage** : `npm run typecheck` type le produit seul (`tsconfig.app.json`, 0 erreur attendue). `npm run typecheck:tests` type aussi les tests, dont les erreurs préexistantes (typage de `mockResolvedValue` sur le `QueryResult` de pg, entre autres) sont comptées par la CI sans bloquer (story `backlog-typage-tests-cliquet`).

Depuis TypeScript 6.0, `tsconfig.json` nomme les paquets de types chargés d'office (`"types": ["node", "geojson"]`) : un paquet de types qui pose des globales (un espace de noms, une fonction sans `import`) s'ajoute à cette liste, sinon ses globales restent introuvables. Un paquet qu'on importe (`import type … from 'geojson'`) n'en a pas besoin.
