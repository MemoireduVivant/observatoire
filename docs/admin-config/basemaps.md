# Les fonds de plan (`basemaps`) : stories `backlog-carte-credits-1`, `-2`, `backlog-fonds-libres-4`, `-5`, `-6` et `-10`

Les méta-patrons communs à toutes les clés sont écrits une fois dans [l'anatomie d'une clé `admin_config`](README.md). Cette page dit ce qui est propre aux fonds de plan et surtout à leurs crédits.

Clé `admin_config['basemaps']`, réglée par l'écran Général › Cartes (`/admin/carte`, cartes « Fonds de plan prédéfinis », « Fond par défaut », « Fonds personnalisés »). Portées : écriture, lecture et prévisualisation (`admin-config-portees.test.ts`). Origine des crédits : décision du 2026-10-05.

## Forme stockée

```jsonc
{
  "predefined": ["positron", "basic-v2"],    // fonds du catalogue retenus
  "dark_basemaps": ["satellite"],            // fonds traités comme sombres (contours blancs)
  "custom": [{
    "key": "custom-1712345678901", "name": "OpenTopoMap",
    "url": "https://tile.opentopomap.org/{z}/{x}/{y}.png", "dark": false,
    "credits": [                             // facultatif, 3 au plus
      { "label": "Kartendaten: © OpenStreetMap-Mitwirkende, SRTM", "href": "https://www.openstreetmap.org/copyright" },
      { "label": "Kartendarstellung: © OpenTopoMap (CC-BY-SA)" }
    ]
  }],
  "api_keys": { "basic-v2": "…" },
  "labels": { "basic-v2": "Clair" },
  "default": "positron"
}
```

Schéma d'écriture : `basemapsSchema` (`src/lib/adminSchemas.ts`). Un crédit est `{ label, href? }`, `.strict()` : libellé de 1 à 120 caractères après trim, lien `https:` sans identifiants, 2 048 caractères au plus. Au-delà de trois crédits, ou sur un lien `http:`, `javascript:`, `data:`, le lot répond 422.

## Résolveurs et noyaux

Tous purs, sans `pool`, importables par un Client Component :

- `src/lib/basemapConfig.ts` : catalogue `PREDEFINED_BASEMAPS`, type `CustomBasemap`, `resolveBasemapStyle` (le style MapLibre d'un fond), `normaliserBasemapsConfig` (ce que le store reçoit), `normaliserCleFond`, `fondsDisponibles`, `fondRepliable`, `clesFondRetirees` et l'assainisseur `sanitizeStoredBasemaps`. Pour l'écran Cartes et le panneau visiteur (story `backlog-fonds-libres-10`) : `groupesFondsCatalogue`, `fondPorteBatiments3d`, `cleMaptilerSaisie`, `clesMaptilerDivergentes`, `poserCleMaptiler`.
  Chaque fond du catalogue déclare dans le code, jamais dans la clé stockée : sa forme `source` (`{ kind: 'vecteur', url(cle) }` ou `{ kind: 'raster', tiles, tileSize, maxzoom }`), son `acces` (`libre` ou `cle-maptiler`, qui fait paraître le champ de clé à l'écran et garde la clé à l'assainissement), sa `classe` (`recommande`, `option`, `commercial`), son `usage` (`plan`, `aerien`, `topo`), sa `couverture` (`monde`, `france`) et `batiments3d` (vrai seulement pour un style au schéma OpenMapTiles). Un fond `libre` n'appelle jamais `api.maptiler.com`, un fond `cle-maptiler` est toujours `commercial` : garde `fondsLibres.modeleCatalogue.test.ts`.
- `src/lib/carte/creditsCarte.ts` : les crédits. `CREDITS_CATALOGUE` (obligations de licence des fonds prédéfinis), `creditsDuFond(cle, config)` (la liste structurée d'un fond) et le **seul** formateur : `formaterCreditsHtml` pour l'écran, `formaterCreditsTexte` pour les exports, `formaterAttributionGeoHtml` pour la mention des contours (`seo.geo_attribution`).
- `src/lib/carte/creditsSaisie.ts` : ce que l'écran exige d'une saisie (`creditsAjoutables`, `blocageCreditsFonds`, `fondSansCredit`).
- `src/lib/carte/chargerStyleFond.ts` : le **seul** chargement d'un fond sur une carte affichée (`Map.tsx`, `ObsMap.tsx`, `EspeceMap.tsx`, `ApercuFondCarte.tsx`), garde de câblage dans `fondsLibres.defautLibre.test.ts`. Pas pur : il prend la carte MapLibre.

## Le catalogue (stories `backlog-fonds-libres-5` et `-6`)

Ordre du sélecteur : les fonds libres recommandés, puis les fonds en option, puis les fonds à clé. Conditions d'utilisation relues le 2026-10-12.

| Clé | Nom | Forme | Accès, classe | Usage | Couverture | Bâtiments 3D | Crédits (`CREDITS_CATALOGUE`) |
|---|---|---|---|---|---|---|---|
| `positron` | OpenFreeMap Positron | vecteur, `tiles.openfreemap.org/styles/positron` | libre, recommandé | plan | monde | oui | OpenFreeMap, © OpenMapTiles, © OpenStreetMap contributors |
| `liberty` | OpenFreeMap Liberty | vecteur, `…/styles/liberty` | libre, recommandé | plan | monde | oui | idem Positron |
| `bright` | OpenFreeMap Bright | vecteur, `…/styles/bright` | libre, recommandé | plan | monde | oui | idem Positron |
| `ign-gris` | Plan IGN gris | vecteur, `data.geopf.fr/…/PLAN.IGN/gris.json` | libre, recommandé | plan | France | non | © IGN, Plan IGN `MILLESIME_IGN`, Licence Ouverte 2.0 |
| `ign-vecteur` | Plan IGN vecteur | vecteur, `…/PLAN.IGN/standard.json` | libre, recommandé | plan | France | non | idem |
| `ign` | Plan IGN | raster WMTS `PLANIGNV2`, PNG, zoom 22 | libre, recommandé | plan | France | non | idem |
| `ign-ortho` | Photographies aériennes IGN | raster WMTS `ORTHOIMAGERY.ORTHOPHOTOS`, JPEG, zoom 19, sombre | libre, recommandé | aérien | France | non | © IGN, BD ORTHO `MILLESIME_IGN`, Licence Ouverte 2.0 |
| `versatiles-gray`, `versatiles-muted`, `versatiles-colorful` | VersaTiles Gray, Muted, Colorful | vecteur, `tiles.versatiles.org/assets/styles/{gray,muted,colorful}/style.json` | libre, option | plan | monde | non | © OpenStreetMap contributors, CC BY 4.0 ESA WorldCover 2021 |
| `versatiles-satellite` | VersaTiles Satellite | raster webp `tiles.versatiles.org/tiles/satellite/{z}/{x}/{y}`, zoom 19, sombre | libre, option | aérien | monde | non | VersaTiles (lien vers `versatiles.org/sources/`) |
| `opentopomap` | OpenTopoMap | raster `tile.opentopomap.org/{z}/{x}/{y}.png`, zoom 17 | libre, option | topo | monde | non | Kartendaten: © OpenStreetMap-Mitwirkende, SRTM. Kartendarstellung: © OpenTopoMap (CC-BY-SA) |
| `basic-v2`, `streets-v2` | MapTiler Clair, Rues | vecteur `api.maptiler.com` | clé MapTiler, commercial | plan | monde | oui | © MapTiler, © OpenStreetMap contributors |
| `satellite` | MapTiler Satellite | idem, sombre | clé MapTiler, commercial | aérien | monde | non (style d'imagerie sans couche `building`, mesuré le 2026-10-14) | idem |
| `outdoor-v2` | MapTiler Terrain | idem | clé MapTiler, commercial | topo | monde | oui | idem |

- **Millésime IGN** : une seule constante, `MILLESIME_IGN` (`creditsCarte.ts`), partagée par les quatre fonds IGN, à revoir chaque année (D-F8). Les styles Plan IGN vecteur ne portent aucune attribution : leur mention vient du catalogue seul.
- **« France » n'est pas un filtre** : un fond IGN reste proposable partout ; hors de France, ses tuiles sont vides ou partielles. L'écran admin le dit par un badge et une phrase, sans détection (D-F3, story `backlog-fonds-libres-10`).
- **Bâtiments 3D : la case seule.** Liberty porte sa propre couche `fill-extrusion`, d'id `building-3d`, celui de la couche que la case ajoute (`Map.tsx`). Le `transformStyle` de `chargerStyleFond` retire les couches `fill-extrusion` des fonds **libres** du catalogue (`retirerExtrusions`). MapTiler Rues garde la sienne (statu quo MapTiler, story `backlog-fonds-libres-1`).
- **Zoom maximal d'un fond raster** : le `maxzoom` du fond est posé sur la **source** du style (`buildRasterStyle`, story `backlog-fonds-libres-6`, AC2). Au-delà, MapLibre surzoome la dernière tuile au lieu de demander des tuiles absentes ; sur la couche, il l'éteindrait (`maxzoom` de couche exclusif). Vu en navigateur le 2026-10-13 : OpenTopoMap au zoom 18 ne demande que des tuiles 17.
- ⚠️ **Plan IGN vecteur et texte des grappes** : les glyphes de la Géoplateforme ne servent que « Source Sans Pro » ; « Noto Sans Regular », la police du compte des grappes de la carte des fiches, y est en 404 (mesuré le 2026-10-13). Sur `ign-gris` ou `ign-vecteur` en fond de la fiche, le compte des grappes ne devrait donc pas s'afficher (non vu en navigateur : ce fond ne s'y règle qu'en base). Reporté.

## Les fonds en option et leurs réserves (story `backlog-fonds-libres-6`)

Décisions D-F4 et D-F6 du 2026-10-12. Ces fonds sont libres, mais leurs services ne garantissent rien. Ils couvrent ce que l'IGN ne couvre pas (hors France, topographie mondiale).

- **VersaTiles** (styles et satellite) : le serveur public `tiles.versatiles.org` se présente comme une démonstration, limite par IP (429), n'aborde pas l'usage commercial et prévient que ses styles peuvent changer. Les anciens noms de style (`neutrino`, `graybeard`, `eclipse`, `shadow`) redirigent en 301 : seuls `gray`, `muted`, `colorful` sont au catalogue. Le satellite fusionne des orthophotos nationales sans source NC (IGN-F Licence Ouverte 2.0, NGI CC BY 4.0, Sentinel-2) : seule vue aérienne libre hors France. Ses styles vecteur sont au schéma Shortbread : la case « Bâtiments 3D » n'y fait rien.
- **OpenTopoMap** : rendu CC-BY-SA (usage commercial permis), projet de loisir sans disponibilité garantie, intégration tolérée sans surcharge. Une image exportée hérite de la CC-BY-SA : le libellé du crédit porte la licence, que le texte d'un export reprend (`formaterCreditsTexte`).
- ⛔ **Un fond en option n'est jamais un repli** : ni `FOND_PAR_DEFAUT`, ni dans `fondsParDefaut`, ni choisi par `normaliserCleFond` pour une clé inconnue, même retenu par l'admin (le repli prend le premier fond disponible qui n'est pas en option, sinon Positron). Retenu et choisi par l'admin, il est servi tel quel. Garde : `fondsLibres.catalogueOption.test.ts`.
- **Attribution** : repliée derrière le (i) comme celle de tout fond, sur toute carte visiteur ([Repli des crédits à l'écran](#repli-des-crédits-à-lécran)). Le drapeau `attributionRepliable` du catalogue et le prédicat `fondRepliable` de `src/lib/basemapConfig.ts` ne commandent plus aucun repli : aucune carte ne les lit.
- L'écran admin avertit de leur fragilité (D-F6, story `backlog-fonds-libres-10`) : « Service bénévole, sans garantie de disponibilité. » Pas de proxy, pas de cache serveur (décision du 2026-10-05).

## Repli des crédits à l'écran

Sur une carte visiteur (accueil, territoire, fiches espèce et taxon), les crédits naissent **repliés derrière le bouton (i)**, quel que soit le fond : libre, MapTiler ou déclaré par l'admin. La mention des contours de l'instance (`seo.geo_attribution`) vit dans le même contrôle et se replie avec le reste. Le (i) reste toujours affiché. Seul un geste du visiteur déplie la mention et une arrivée de données ultérieure ne la referme jamais.

C'est un **écart daté** (décision du 2026-10-07) aux conditions de deux fonds :

- la fondation OpenStreetMap (*Attribution Guidelines*) permet de replier l'attribution au geste sur la carte (« on map interaction ») ou après cinq secondes (« after five seconds »), pourvu qu'elle se soit montrée ;
- MapTiler (conditions générales, § 6.7) demande une mention visible « on any screen or medium ».

Le produit replie tout dès l'ouverture, pour qu'aucune carte ne s'ouvre sous trois ou quatre lignes de crédits (une mention de contours les atteint vite sur un téléphone). Cette décision amende celle du 2026-10-05, qui gardait la mention MapTiler toujours dépliée. Sa seconde moitié, aucun logo MapTiler, est inchangée. Une instance qui pose une clé MapTiler, ou qui déclare un fond custom, porte les conditions de ce fond. Garder MapTiler au catalogue reste une question ouverte : s'il en sort, l'écart perd son objet de ce côté.

Exception : l'**aperçu des fonds de l'écran Cartes** garde sa mention dépliée (option `tenirOuverte`, au site d'appel de `src/components/admin/ApercuFondCarte.tsx`), parce que son rôle est de montrer à l'administrateur les crédits qu'il saisit. Ce n'est pas une carte visiteur.

La mécanique vit dans `src/lib/carte/replierAttribution.ts`, seul endroit du dépôt qui connaît les classes internes de MapLibre : le repli se fait dans l'événement même où MapLibre déplie la mention, sans minuterie et l'utilitaire publie `data-attribution` et `--hauteur-attribution` sur le cadre de la carte, que les surcouches de bas de carte lisent par `src/lib/carte/positionBasDeCarte.ts`. ⛔ Ne pas « réparer » ce repli sans nouvelle décision.

## L'écran Cartes (story `backlog-fonds-libres-10`)

Décisions D-F1, D-F3, D-F6 du 2026-10-12 et D10-1 à D10-4 de la story. La carte « Fonds de plan prédéfinis » est rendue par `src/app/admin/carte/FondsPredefinis.tsx`.

- **Groupes** : les fonds libres rangés par usage (Plan, Vue aérienne, Topographie), les fonds `recommande` avant les fonds `option`, chacun dans l'ordre du catalogue ; les fonds `commercial` (MapTiler) dans un bloc **replié** « Avec une clé d'API », dont le titre ne nomme pas le fournisseur. Tout est dérivé des métadonnées par `groupesFondsCatalogue` : un fond ajouté au catalogue trouve sa place seul.
- **Badges** : « Libre, sans compte » ou « Service commercial, clé requise » (`acces`), « France seule » (`couverture`) et sur un fond `option` : « Service bénévole, sans garantie de disponibilité. » Sous le groupe Plan, une phrase dit que les fonds IGN ne couvrent que la France.
- **Une seule clé MapTiler** (D10-2) : le champ « Clé MapTiler » en tête du bloc écrit la même clé dans `api_keys` pour les quatre fonds MapTiler (`poserCleMaptiler`) et les retire toutes quand on le vide : aucune `''` stockée, un aller-retour ne compte aucune modification. Le champ affiche la première clé non vide ; des clés différentes (config saisie fond par fond) sont signalées. Sans clé, ni saisie ni d'environnement (même règle que `fondServable`), un fond MapTiler inactif ne s'active pas ; un fond déjà actif reste désactivable. La clé saisie passe avant celle de l'environnement (`styleDuFond`).
- **« Fond par défaut »** ne propose que les fonds servables (`fondServable`). Si le défaut enregistré ne l'est pas, un avertissement le dit **sans le nommer** et nomme le fond sur lequel la carte s'ouvre (`normaliserCleFond`).
- ⛔ **Sans clé MapTiler, le mot « MapTiler » n'est visible nulle part hors du bloc replié** (D10-4) : ni dans l'aide « Bâtiments 3D », ni dans « Fond par défaut », ni dans « Source du relief » (la radio MapTiler y est absente sans clé d'environnement, sauf si MapTiler est le choix stocké). Test inverse : `carte-fonds-familles.test.tsx`, qui vérifie la **visibilité** (le contenu d'un `<details>` fermé reste dans le DOM).
- **Vignettes** (D10-3) : une image statique par fond libre, `public/assets/basemaps/<cle>.webp`, 320 × 200, affichée à 160 × 100. Jamais une tuile chargée d'un serveur. Produites par `npx tsx scripts/vignettes-fonds.ts` (MapLibre du dépôt dans Chromium sans tête, Amiens au zoom 13 pour Plan et Vue aérienne, Écrins au zoom 11,5 pour Topographie, conversion par `cwebp`), qui régénère `CREDITS.md` dans le même dossier. **À relancer quand un fond libre entre au catalogue** : la garde `fondsLibres.ecranFamilles.test.ts` exige un fichier par fond libre. Les fonds MapTiler n'ont pas de vignette (il faut une clé pour les dessiner et leurs conditions ne permettent pas de redistribuer une capture) : une icône à la place.

## Défaut d'usine : OpenFreeMap Positron (story `backlog-fonds-libres-4`)

Décisions D-F1 et D-F2 du 2026-10-12 : le défaut est un fond libre, mondial, sans clé ni compte.

- `FOND_PAR_DEFAUT = 'positron'` et `DEFAULT_ADMIN_CONFIG.basemaps` vaut `predefined: ['positron'], default: 'positron'` : une instance sans ligne `basemaps` part sur Positron, avec ou sans clé MapTiler.
- Sans config admin, `fondsParDefaut` propose Positron seul sans clé, Positron puis les quatre fonds MapTiler avec la clé d'environnement.
- ⚠️ **Un fond MapTiler sans clé n'est ni proposé ni dessiné** (`fondServable`) : ni clé admin pour ce fond (`api_keys`), ni `NEXT_PUBLIC_MAPTILER_KEY`. Une config stockée `default: 'basic-v2'` se lit alors au premier fond disponible, ou Positron. C'est une normalisation **à la lecture** (`normaliserBasemapsConfig`, `fondCarteTenant`, `fondsDisponibles` prennent la clé d'environnement en argument) : la base n'est pas réécrite et `sanitizeStoredBasemaps` garde le choix de l'admin, qui peut retenir MapTiler avant de poser sa clé. Une instance qui pose sa clé garde son choix : garde `fondsLibres.statuQuoMaptiler.test.ts`.

Repli : une clé de fond inconnue se résout au premier fond disponible qui n'est pas en option (`normaliserCleFond`) et `resolveBasemapStyle` sert Positron en dernier recours.

### Le style embarqué

Les cartes sont créées sur `styleEmbarque()` (un fond uni de la surface du thème, `SURFACE_PAR_DEFAUT`, aucune source) puis `chargerStyleFond` charge le fond par `setStyle`, parce que `transformStyle` n'existe pas dans les options du constructeur (maplibre-gl 5.24). Si le style distant ne se charge pas (erreur MapLibre qui n'est pas celle d'une tuile, avant réception du style), la carte bascule sur le style embarqué au lieu de rester blanche. La carte des fiches ne dit alors pas « Carte indisponible » (`erreurDeFondReprise`).

Le style embarqué déclare les glyphes d'OpenFreeMap, demandés seulement si une couche texte s'affiche : le compte des grappes de la carte des fiches, en « Noto Sans Regular », police servie par OpenFreeMap et par MapTiler (« Open Sans », la police par défaut de MapLibre, est en 404 chez OpenFreeMap).

## Les écarts à l'anatomie

- ⛔ **Aucun défaut de crédit, jamais le nom du fond.** Un fond custom sans `credits` ne crédite personne : son attribution est vide. Il était crédité par son nom jusqu'à la story 2 ; ce repli est interdit (doctrine d'`attributionGeo.ts` : une attribution fausse est crue, une absente est seulement absente). Test inverse dans `basemapConfig.test.ts`.
- ⚠️ **Le formulaire exige, le serveur tolère.** L'écran refuse d'ajouter un fond sans mention et bloque l'enregistrement d'un fond dont l'URL a changé sans mention. Le schéma accepte un fond sans `credits` : un re-post d'une config existante ne doit pas échouer. Un fond existant sans crédit porte un avertissement, non bloquant.
- ⛔ **Jamais de HTML stocké.** Le libellé est du texte, échappé à l'affichage ; l'ancre est construite par le formateur (`target="_blank" rel="noopener noreferrer"`), sur un lien https seulement. MapLibre n'assainit l'attribution qu'en partie : depuis la 6, par une liste blanche de balises et d'attributs, qui laisse encore passer un lien tiers et une image distante. Garde : rideau R10 d'`attributionGeoCablage.test.ts`, aucune `attribution:` ni `customAttribution:` construite hors du formateur dans un fichier MapLibre.
- **Les crédits des fonds prédéfinis ne sont pas réglables** : ce sont des obligations de licence (`CREDITS_CATALOGUE`), affichées en lecture seule sous chaque fond, coché ou non (sa vignette est une image dérivée de ses tuiles) et la seule source à l'écran comme à l'export (D-F7).
- ⛔ **Crédits centralisés : les attributions distantes sont neutralisées.** Un style vecteur porte ses attributions dans ses sources ou, comme Positron, dans le TileJSON de ses sources (`url`), que MapLibre lit après le style. Le `transformStyle` de `chargerStyleFond` (`neutraliserAttributions`) **pose** sur chaque source l'attribution du formateur, `formaterCreditsHtml(creditsDuFond(cle, config))` : une option de source explicite prime sur le TileJSON, alors que retirer le champ le laisserait revenir. La même mention sur chaque source ; MapLibre dédoublonne. Vaut pour MapTiler (même contenu qu'avant) et pour tout fond vecteur à venir.
- **Assainisseur** : `sanitizeStoredBasemaps` écarte une entrée de crédit invalide, garde trois crédits au plus, retire un `credits` qui n'est pas une liste et préserve l'absence. L'écran l'applique au brouillon quand la config porte un fond retiré du catalogue ou des crédits abîmés.

## Clés retirées (story 1, puis `backlog-fonds-libres-4`)

`osm-hot`, `carto-light`, `carto-dark` et `mapbox` ont quitté le catalogue le 2026-10-05, `osm-standard` le 2026-10-12 (`FONDS_RETIRES`) : la politique d'usage des tuiles de l'OSMF réserve leur accès à un service commercial et exige une attribution visible sans clic. Aucune URL `tile.openstreetmap.org` ne reste dans `src/` (test inverse). Une clé retirée encore stockée reste légale en base : elle se résout à la lecture (`normaliserBasemapsConfig`), l'écran la signale (`clesFondRetirees`) et le prochain enregistrement l'écarte (`sanitizeStoredBasemaps`). Raisons de chaque retrait : en-tête de `PREDEFINED_BASEMAPS`.
