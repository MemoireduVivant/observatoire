# Correspondance des niveaux SINP vers les grains de diffusion

**Tout niveau inconnu, absent ou mal formé donne `non_diffuse`.**

<!-- Fichier généré depuis src/lib/sensibilite/correspondance.ts : ne pas éditer à la main.
     npx tsx scripts/sensibilite/generer_doc_correspondance.ts -->

- Version de la table : **1**
- Empreinte (sha256 de la forme canonique, une ligne `code<TAB>grain<TAB>mode` par code, triées) :
  `d0289972bf556151b3d4325e6dbe09a606bd2a7beb800e36d727fb42f960276a`
- Source : `src/lib/sensibilite/correspondance.ts` ; empreinte : `correspondanceEmpreinte.ts`.

## Glossaire

- **Niveau** : ce que l'observatoire **reçoit**. Un code de la nomenclature SINP `SENSIBILITE`
  (`cd_nomenclature`), posé par le producteur ou par son moteur de sensibilité, observation par
  observation. Il se lit toujours en texte, par son code, jamais par son `id_nomenclature`, qui
  change d'une base à l'autre.
- **Grain** : ce que l'observatoire **produit**. L'échelle à laquelle il diffuse l'observation.
  Les grains vont du plus fin au plus large : `precis` < `commune` < `maille5` < `maille10` < `departement` < `non_diffuse`.
- **Unité** : la cellule du grain qui contient l'observation (une commune, une maille, un
  département). Une seule, jamais une union de cellules.

## La table

| Niveau SINP | Libellé SINP | Statut SINP | Grain | Unité | Mode |
|---|---|---|---|---|---|
| `0` | Non sensible - Diffusion précise | Validé | `precis` | la géométrie de l’observation | `precis` |
| `1` | Sensible - Diffusion à la Commune ou Znieff | Validé | `commune` | la commune | `dilution` |
| `1b` | Sensible - Diffusion à la maille 5km | Non validé | `maille5` | la maille 5 km | `dilution` |
| `2` | Sensible - Diffusion à la maille 10km | Validé | `maille10` | la maille 10 km | `dilution` |
| `3` | Sensible - Diffusion au département | Validé | `departement` | le département | `contenance` |
| `4` | Sensible - Aucune diffusion | Validé | `non_diffuse` | aucune | `exclusion` |

- Un code absent (`NULL`) donne `non_diffuse`, motif `defaut`.
- Un code hors table ou mal formé (`'1B'`, `' 1b'`, `'01'`, un nombre) donne `non_diffuse`,
  motif `inconnu`. Aucune conversion numérique : `1b` n'est pas un nombre.
- **`1b` n'est pas validé par le SINP** (créé en 2025-07, « remplace le niveau commune dans le
  référentiel de sensibilité V2 »). GeoNature 2.17.5 ne le connaît pas non plus : sa table
  `gn_sensitivity.cor_sensitivity_area_type` associe `1` à la commune, `2` à la maille 10 km,
  `3` au département, et rien d'autre. Nous le traduisons en maille 5 km.
- La sensibilité vide d'une source entière se traite par une déclaration du gestionnaire, pas par
  cette table (cadrage, décision D-R5).

## Les trois mécanismes

Modes de la table : `precis`, `dilution`, `contenance`, `exclusion`. Hors `precis`, trois mécanismes rattachent une observation aux
zones publiques (communes, intercommunalités, ZNIEFF, mailles…).

**Dilution** (`commune`, `maille5`, `maille10`) : l'observation apparaît dans toutes les zones
qui partagent une surface avec son unité, et compte dans chacune.

```
  unité (maille 10 km)          zones où elle apparaît
  ┌───────────────┐             ┌──────┬────────┐
  │   ·  obs      │     ──►     │  A ✓ │  B ✓   │   A et B recoupent la maille : diluée aux deux
  │               │             ├──────┴────────┤
  └───────────────┘             │      C ✗      │   C ne la touche que par un bord : absente
                                └───────────────┘
```

**Contenance** (`departement`) : l'observation n'apparaît que dans les zones qui contiennent
entièrement son unité ; elle n'entre dans aucune commune, ZNIEFF ou maille, mais compte dans les
totaux du département et de l'accueil.

```
  unité (département)           ┌─ département ───────────┐
  ┌─────────────────────┐       │  commune ✗   maille ✗   │   aucune zone plus petite
  │        · obs        │  ──►  │  ZNIEFF ✗               │   ne la reçoit
  └─────────────────────┘       └─────────────────────────┘   compte ✓ dans les totaux
```

**Exclusion** (`non_diffuse`) : l'observation n'apparaît nulle part et ne compte nulle part,
totaux compris.

```
  · obs   ──►   ∅   (ni point, ni zone, ni compte)
```

## Escalade

Une observation qui ne tient dans aucune cellule de son grain monte au grain suivant, jamais au
précédent : un polygone à cheval sur deux mailles 10 km passe au département ; un point posé sur
la limite de deux communes passe à la maille 5 km ; une observation hors de toute commune, ou là
où la grille 5 km n'existe pas, passe à la maille 10 km. Au-delà du département : `non_diffuse`.
Le grain retenu est le plus large du niveau, du floutage déjà fait par la source et de cette
escalade. Cas rejoués par la fixture F-diff : `scripts/sensibilite/fixture/catalogue-des-cas.md` ;
la jouer : `docs/diffusion/harnais-fixture.md`.

## Historique

| Version | Date | Changement |
|---|---|---|
| 1 | 2026-10-07 | création : six codes SINP, `1b` à la maille 5 km (story backlog-sensibilite-2) |
