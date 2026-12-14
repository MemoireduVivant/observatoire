# Licences des dépendances tierces : les cas à part

Les dépendances de production de l'observatoire sont presque toutes sous licence permissive (MIT, ISC, BSD, Apache 2.0), compatible avec l'AGPLv3. Cette page ne les liste pas : `package-lock.json` porte la licence de chacune. Elle consigne seulement ce que le verrou ne dit pas, ou dit mal.

## Paquets sans licence déclarée : aucun

Aucune dépendance de production n'arrive sans licence déclarée. La dernière, `buffers` 0.1.1, venait d'`exceljs` (export Excel) par `unzipper` 0.10. Elle est partie quand `unzipper` a été forcé en 0.12.4 ou plus pour fermer une faille (champ `overrides` de `package.json`) : ces versions ne l'amènent plus.

**Recherche des paquets sans licence**, sur le verrou (ne doit rien rendre) :

```bash
node -e 'const l=require("./package-lock.json").packages;
for (const [k,v] of Object.entries(l)) if (k && !v.dev && !v.license) console.log(k+"@"+v.version)'
```

## Fichiers servis qui ne sont pas sous la licence du dépôt

Le dépôt est sous AGPLv3 (`LICENSE`). Ces fichiers ont leur propre régime et ne portent pas l'en-tête de licence du dépôt quand ils en accepteraient un :

| Fichiers | Ce que c'est | Régime |
|---|---|---|
| [`public/assets/logo/logo_nel.png`](../public/assets/logo/logo_nel.png) | logo de NatureEnLigne, logo par défaut d'une installation tant que son admin n'en a pas réglé un autre | non couvert par la licence du dépôt, tous droits réservés : chaque installation le remplace par le sien depuis l'admin |
| `public/fonts/Inter-Regular.ttf`, `Inter-Regular.woff2` | police Inter, version 4.001, « Copyright 2016 The Inter Project Authors » | SIL Open Font License 1.1. Son texte est livré à côté des fichiers de police, [`public/fonts/LICENSE-Inter.txt`](../public/fonts/LICENSE-Inter.txt), recopié tel quel du dépôt officiel de la police (`github.com/rsms/inter`) |
| `public/assets/basemaps/*.webp` | vignettes des fonds de carte proposés dans l'admin | sources et crédits de chacune : [`public/assets/basemaps/CREDITS.md`](../public/assets/basemaps/CREDITS.md) |
| `public/assets/geo/world-countries.geojson` | planisphère des pays, servi aux cartes de répartition | Natural Earth, domaine public. Source et traitement : [`public/assets/geo/world-countries.source.md`](../public/assets/geo/world-countries.source.md) |
| [`scripts/sensibilite/moteur/gn_sensitivity.sql`](../scripts/sensibilite/moteur/gn_sensitivity.sql) | moteur de sensibilité de GeoNature, repris tel quel pour calculer la couche de diffusion | code de GeoNature (PnX-SI), sous GNU GPLv3, adapté par Picardie Nature : il garde sa licence et ses auteurs, que son en-tête de commentaire nomme |

## Une limite connue : la mention de licence retirée à la construction

La construction de production minifie les dépendances et retire leurs commentaires d'en-tête, dont les mentions `@license`. Exemple relevé : le worker de MapLibre GL, sous licence BSD à 3 clauses, est servi sans la ligne « MapLibre GL JS, @license 3-Clause BSD » que porte le fichier du paquet. Cette licence demande de reproduire la mention de copyright dans ce qui est distribué. Aucun effet pour le visiteur.

Correction prévue dans une version 0.2.x : un fichier des mentions de licences tierces servi avec l'application, ou les commentaires `@license` gardés à la minification.
