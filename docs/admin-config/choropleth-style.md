# Style de la carte choroplèthe (`choropleth_style`)

> Story `backlog-admin-05-bas-choropleth-style-cle`. Les méta-patrons communs à toutes les clés sont écrits une fois dans [l'anatomie d'une clé `admin_config`](README.md). Cette page ne garde que ce qui est propre à celle-ci.

Le **style** de la carte choroplèthe d'accueil, analyse par analyse : la rampe de couleurs, l'opacité du remplissage et les deux contours (fond clair, fond sombre). Réglé depuis Territoires › Carte d’accueil (`/admin/territoires/carte-accueil`), carte « Style de la carte ». Ce n'est ni *quelle* analyse s'ouvre (`choropleth_default`), ni *quelles* rampes le visiteur peut choisir (`layers_config.ramps`), ni la policy de filtre (`choropleth_ui`).

```jsonc
{
  "obs":     { "ramp_id": "viridis", "fill_opacity": 0.8, "outline_color_light": null, "outline_color_dark": "#ffffff" },
  "species": { "ramp": ["#111111", "#222222", "#333333"], "fill_opacity": 1, "outline_color_light": "#123456", "outline_color_dark": null },
  "outline_width_factor": 0.5
}
```

## Ce qui la distingue des autres clés

- **Elle remplace une table.** Le style vivait dans `${DB_SCHEMA}.choropleth_config`, lue et écrite par `/api/admin/choropleth-config`. L'accueil public la lisait sur cette route admin : **un visiteur anonyme recevait un 401 muet et la carte peignait les rampes par défaut**, jamais celles du tenant. Seul l'admin connecté voyait ses couleurs. Constaté en base le 2026-10-02 sur une instance en service : sa table portait pour « Espèces » la rampe Sable (`ylorbr`) et un contour `#cd853f`, que ses visiteurs ne voyaient pas.
- **Un shim de lecture** (patron `share_menu` → `share_config`), côté serveur, derrière le résolveur : `lireStyleStocke` (`src/lib/choroplethStyleServer.ts`).
  1. clé présente (en base, ou portée par un `?preview=`) ⇒ elle fait foi ;
  2. clé absente ⇒ la table est lue et traduite dans la forme de la clé (`styleStockeDepuisLignes`, qui réutilise `styleFromRow`) ;
  3. table absente (`42P01`) ⇒ défauts. Toute autre erreur (table non migrée `42703`, droit refusé, délai, base coupée) est journalisée et retombe aussi sur les défauts : le shim ne throw jamais, sinon `/api/choropleth-ui` tomberait en 500 avec la policy et le panneau « Couches ».
  ⚠️ Mais cette erreur-là n'est pas une instance vierge : la route sert alors `choropleth_style_illisible: true` en `no-store` et la page « Territoires › Carte d'accueil » bloque la barre d'enregistrement dès que le style est modifié (hors bac à sable ; un autre réglage de la page s'enregistre normalement, story backlog-admin-13c). Sans ce drapeau, l'écran affichait les défauts et son premier enregistrement les gravait dans la clé, qui masque la table pour de bon (revue du 2026-10-03).
  ⛔ Jamais d'écriture dans la table. ⚠️ C'est pourquoi la clé est **`delete` au merge** de `getAdminConfig` (comme `choropleth_default`) : la pré-remplir rendrait le shim mort.
- **Forme compacte** (budget de 6 000 caractères du lien du bac à sable) : une rampe du catalogue (`RAMP_LIBRARY`) est stockée par son identifiant `ramp_id` ; les couleurs (`ramp`, 2 à 9) ne sont stockées que pour une rampe personnalisée ou retouchée. Le schéma refuse un identifiant inconnu et « identifiant ET couleurs » comme « ni l'un ni l'autre ». La compaction (`compacterStyle`) est une égalité exacte avec la rampe du catalogue rééchantillonnée à `N_CLASSES_STYLE` (5), le grain que l'éditeur émet : changer ce nombre change les couleurs de toutes les rampes stockées par identifiant.
- **Charge maximale mesurée** : deux rampes personnalisées de 9 couleurs, plus `app_mode`, `default_world`, `features`, `theme` et `layers_config` (curation de toutes les rampes) : **1 082 / 6 000 caractères** (2026-10-02, `previewChargeChoroplethStyle.bas05.test.ts`).

## Épaisseur des contours (`outline_width_factor`)

> Stories `backlog-admin-26-epaisseur-contours-accueil` (carte d'accueil) et `backlog-admin-27-epaisseur-contours-partout` (toutes les autres cartes).

- **Un champ racine, commun à toutes les cartes**, à côté des analyses : pas un réglage par analyse. Il couvre tous les types de territoire de l'accueil, qui passent par la même couche `communes-line` (`Map.tsx`), que le choroplèthe soit actif ou non.
- **Les surfaces couvertes** (backlog-admin-27) :

  | Surface | Couche | Au cran « Normal » | Lecture du facteur |
  |---|---|---|---|
  | Carte d'accueil | `communes-line` (`Map.tsx`) | 1 px (zoom 5) à 2 px (zoom 15) | store (`choroplethOutlineWidthFactor`), par `/api/choropleth-ui` |
  | Page territoire, vue répartition | `territoire-mailles-line` (`ObsMap.tsx`) | 0,5 px | contexte `EpaisseurContoursContext` |
  | Image exportée d'une page territoire ou d'une comparaison | `territoires-line`, les voisins (`mapCapture.ts`) | 0,8 px | contexte, lu par `ShareExportModal` et passé à `captureMapImage({ facteurContour })` |
  | Fiches espèce et taxon, vue répartition | `especes-mailles-line` (`EspeceMap.tsx`) | 0,5 px | contexte, posé par `FicheTaxon` |

  Hors accueil, la page serveur résout `resolveOutlineWidthFactor(adminConfig.choropleth_style)` (`getAdminConfigForRequest`, donc preview compris) et la passe en prop `facteurContour` : à `FicheTaxon` pour les fiches, aux wrappers `TerritoirePageClientLoader` et `TerritoireComparisonClientLoader` pour le territoire. Ils posent `EpaisseurContoursProvider`. Hors fournisseur, le facteur vaut 1. Garde de câblage : `epaisseurContoursCablage.test.ts`. La carte du monde (`RepartitionMondeMap.tsx`) reste hors réglage.
- **Deux contours fixes, hors réglage** (backlog-admin-27), en plus de la sélection de l'accueil :
  - `zone-line`, le contour du territoire de la page territoire (`LARGEUR_CONTOUR_TERRITOIRE_PAGE`, 2 px). Son remplissage est à 0,05 d'opacité : ce contour est le seul repère du territoire, il disparaîtrait au cran 0.
  - `territoire-selected-line`, le territoire exporté dans l'image (`LARGEUR_SELECTION_EXPORT`, 3 px, `#cd853f`) : c'est la sélection de l'image.

  `polygonOutline.test.ts` vérifie à chaque cran que les voisins exportés restent plus fins que le territoire exporté et les mailles de la page plus fines que le contour du territoire.
- **Des crans, stockés comme un multiplicateur** de l'épaisseur d'avant la story : `0` (« Trait invisible »), `0.5` (« Fin »), `1` (« Normal », l'existant à l'identique), `1.5` (« Épais »). Le schéma **rejette** toute autre valeur (0,75, 2, `"1"`, `null`), il ne la ramène jamais au cran voisin. `0` n'a ni case ni bouton « supprimer » : c'est le cran le plus bas du même curseur, avec un avertissement non bloquant.
- **Absent = 1 et omis à 1** : `compacterStyle(styles, facteur)` ne l'écrit pas quand il vaut 1. Une instance qui n'y touche pas garde une ligne identique et la charge du bac à sable ne grossit pas. Le shim ne porte aucune épaisseur (la table legacy n'en a pas) : clé absente ⇒ 1.
- **Second résolveur** : `resolveOutlineWidthFactor(raw)`, à côté de `resolveChoroplethStyle`, qui ignore le champ (il ne parcourt que les analyses). Fail-open : toute valeur hors crans (`NaN`, chaîne, 0,75) rend 1. `/api/choropleth-ui` le sert toujours (1 par défaut, preview compris) ; `useChoroplethData` le repasse par le résolveur avant de le poser au store (`choroplethOutlineWidthFactor`), si bien qu'un serveur antérieur qui ne le sert pas donne 1.
- **La sélection reste hors réglage.** `communes-line-selected` (`#cd853f`) porte le contraste non textuel (WCAG 1.4.11) et garde son épaisseur fixe. C'est pourquoi « Épais » vaut 1,5 et pas 2 : à ×2, le contour ordinaire atteindrait 4 px au zoom 15, l'épaisseur de la sélection et la zone choisie se confondrait avec ses voisines. `polygonOutline.test.ts` vérifie, cran par cran (énumérés depuis la constante) et zoom par zoom, que le contour ordinaire reste strictement plus fin que la sélection.
- **Le module unique des contours** : `src/lib/polygonOutline.ts` (pur) porte les crans, les paliers (`PALIERS_CONTOUR_ZONES` 5→1 px, 15→2 px ; `PALIERS_CONTOUR_SELECTION` 5→2 px, 15→4 px ; `PALIERS_CONTOUR_MAILLES` 0,5 px ; `PALIERS_CONTOUR_VOISINS_EXPORT` 0,8 px), les deux largeurs fixes (`LARGEUR_CONTOUR_TERRITOIRE_PAGE`, `LARGEUR_SELECTION_EXPORT`), `largeurContour`, `largeurSelection` et `largeurAuZoom`. Sa garde, `contourEpaisseurCablage.test.ts`, refuse toute propriété `'line-width'` qui n'est ni un appel au module ni l'une des deux largeurs fixes, sauf valve `line-width-exempt: <raison>`. Une seule valve en place : la répartition mondiale (définitive : frontières de pays, pas un polygone du tenant). Pas d'`INV-xxx` : une épaisseur figée ne casse aucun tenant en silence.
- **L'aperçu dit la vérité** : l'éditeur trace ses traits en `non-scaling-stroke`, à la largeur que la carte trace (`largeurAuZoom`) et à son opacité de contour (0,8), sur deux vignettes : « De loin » (zoom 5, pavage dense de `src/lib/apercuPavage.ts`) et « De près » (zoom 15). Avant la story, `strokeWidth={1.5}` en unités du `viewBox` grossissait avec le conteneur : environ 3 px à l'écran contre 1 à 2 px sur la carte.

## Qui lit, qui écrit

| Rôle | Où |
|---|---|
| Noyau pur (types, défaut, résolveur, compaction, traduction de la table) | `src/lib/choroplethStyle.ts` |
| Lecture serveur + shim | `src/lib/choroplethStyleServer.ts` (`lireStyleStocke`) |
| Lecture publique, RÉSOLUE, preview compris | `/api/choropleth-ui` (champ `choropleth_style`), puis `useChoroplethData` |
| Écran admin, lecture | `loadAdminConfig`. Clé absente ⇒ `loadStyleCartePublie` (route publique lue **non décorée**, rideau R4 : elle varie sous preview) |
| Écran admin, écriture | le brouillon de la page « Carte d'accueil » (`useAdminDraft`), dont l'adaptateur poste `compacterStyle(lignes, facteur)` dans le lot de la barre, avec la version lue. Seulement si le style a été modifié (story backlog-admin-13c). Le brouillon porte les lignes par analyse ET l'épaisseur : changer la seule épaisseur est une modification du style |

**Repli** : statu quo, le défaut de chaque analyse (`DEFAULT_CHOROPLETH_CONFIG`), champ par champ. Une analyse absente de la clé garde son défaut.

## Migration en trois temps

1. **Copie** : un script de migration du mainteneur, qui n'est pas livré avec le dépôt public, idempotent (`ON CONFLICT (key) DO NOTHING`), sans effet sans table, qui recopie la table dans la clé sous la forme « couleurs » ; le premier enregistrement depuis `/admin/carte` compacte. Une installation neuve n'a rien à copier : sa table `choropleth_config` est vide et le shim (point 2) la lit sans effet.
2. **Shim** : tant que la clé est absente, la table est lue (aucune action requise). Le premier enregistrement d'un style MODIFIÉ sur « Carte d'accueil » pose la clé et éteint le shim pour l'instance ; enregistrer un autre réglage de la page ne la crée pas (story backlog-admin-13c).
3. **DROP, plus tard, instance par instance**. ⛔ Condition : la clé `choropleth_style` est **présente et vérifiée** sur l'instance (`SELECT value FROM <schema>.admin_config WHERE key = 'choropleth_style'`) et le style affiché en navigation privée est celui du tenant. Alors seulement : DROP de la table, retrait de `/api/admin/choropleth-config` (aujourd'hui sans appelant, gardée pour mourir avec sa table), de son classement `CLASSEMENT_ROUTES` et du shim. Story future.

État de la copie par base en service (2026-10-02) :

| Base | Applications | Copie |
|---|---|---|
| une base régionale | une instance de démonstration et son bac à sable | essai `BEGIN … ROLLBACK` fait le 2026-10-02. Non exécutée |
| une base de projets | une instance transfrontalière | non exécutée |
| la base d'un parc naturel régional | une instance | non exécutée |
| la base d'un atlas national | une instance | non exécutée |

## Preuves

- AC1 (le bug, rouge d'abord) et AC5 : `src/hooks/__tests__/useChoroplethData.styleTenant.bas05.test.tsx` (vrai hook, vrais loaders, vraie route, visiteur anonyme).
- Noyau, schéma, shim : `choroplethStyle.test.ts`, `choroplethStyleSchema.test.ts`, `choroplethStyleServer.test.ts`.
- Route publique : `src/app/api/__tests__/choropleth-ui.style.bas05.test.ts`.
- Épaisseur des contours (backlog-admin-26) : `polygonOutline.test.ts` (statu quo au cran « Normal », sélection toujours plus épaisse), `choroplethStyle.test.ts` et `choroplethStyleSchema.test.ts` (résolveur, compaction, crans), `choropleth-ui.style.bas05.test.ts`, `useChoroplethData.styleTenant.bas05.test.tsx`, `Map.contourEpaisseur.test.tsx`, `EpaisseurContourControl.test.tsx`, `ChoroplethStyleEditor.test.tsx` (aperçu), `carte-style-cle.bas05.test.tsx` (brouillon) et la garde `contourEpaisseurCablage.test.ts`. Autres cartes (backlog-admin-27) : `ObsMap.contours.test.tsx`, `mapCapture.contours.test.ts`, `EspeceMap.test.tsx` (AC6) et la garde de câblage `epaisseurContoursCablage.test.ts`.
- Écran admin : `src/app/admin/carte/__tests__/carte-style-cle.bas05.test.tsx`.
- Bac à sable de bout en bout : scénario S7 de `e2e/bas/smoke.spec.ts`. ⚠️ Comme toute clé (méta-patron 9), l'E2E tourne sans base : il ne prouve ni le shim ni une clé stockée, seulement la charge `?preview=`.
