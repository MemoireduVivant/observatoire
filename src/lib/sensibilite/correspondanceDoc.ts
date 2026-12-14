// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Rendu de `docs/diffusion/correspondance-sinp.md` depuis la table de correspondance (story
 * `backlog-sensibilite-2`, AC7). La doc ne s'édite pas à la main :
 *
 *   npx tsx scripts/sensibilite/generer_doc_correspondance.ts            # réécrit la doc
 *   npx tsx scripts/sensibilite/generer_doc_correspondance.ts --verifier # échoue si elle diffère
 *
 * Le test `correspondanceDoc.test.ts` tient « doc = table ».
 */
import {
  CORRESPONDANCE_SINP,
  GRAINS,
  HISTORIQUE_CORRESPONDANCE,
  MODE_PAR_GRAIN,
  VERSION_CORRESPONDANCE,
  type Grain,
} from './correspondance'
import { empreinteCorrespondance } from './correspondanceEmpreinte'

export const CHEMIN_DOC_CORRESPONDANCE = 'docs/diffusion/correspondance-sinp.md'

/**
 * Libellés SINP lus en base le 2026-10-07, repris du commentaire de tête de `correspondance.ts`
 * (un test vérifie qu'ils y figurent mot pour mot).
 */
export const LIBELLES_SINP: Readonly<Record<string, { libelle: string; statut: string }>> = {
  '0': { libelle: 'Non sensible - Diffusion précise', statut: 'Validé' },
  '1': { libelle: 'Sensible - Diffusion à la Commune ou Znieff', statut: 'Validé' },
  '1b': { libelle: 'Sensible - Diffusion à la maille 5km', statut: 'Non validé' },
  '2': { libelle: 'Sensible - Diffusion à la maille 10km', statut: 'Validé' },
  '3': { libelle: 'Sensible - Diffusion au département', statut: 'Validé' },
  '4': { libelle: 'Sensible - Aucune diffusion', statut: 'Validé' },
}

const NOM_DU_GRAIN: Readonly<Record<Grain, string>> = {
  precis: 'la géométrie de l’observation',
  commune: 'la commune',
  maille5: 'la maille 5 km',
  maille10: 'la maille 10 km',
  departement: 'le département',
  non_diffuse: 'aucune',
}

export function rendreDocCorrespondance(): string {
  const lignesTable = [...CORRESPONDANCE_SINP.entries()]
    .map(([code, { grain, mode }]) => {
      const sinp = LIBELLES_SINP[code]
      return `| \`${code}\` | ${sinp.libelle} | ${sinp.statut} | \`${grain}\` | ${NOM_DU_GRAIN[grain]} | \`${mode}\` |`
    })
    .join('\n')

  const ordre = GRAINS.map((g) => `\`${g}\``).join(' < ')
  const historique = HISTORIQUE_CORRESPONDANCE.map((h) => `| ${h.version} | ${h.date} | ${h.changement} |`).join('\n')
  const modes = [...new Set(Object.values(MODE_PAR_GRAIN))].map((m) => `\`${m}\``).join(', ')

  return `# Correspondance des niveaux SINP vers les grains de diffusion

**Tout niveau inconnu, absent ou mal formé donne \`non_diffuse\`.**

<!-- Fichier généré depuis src/lib/sensibilite/correspondance.ts : ne pas éditer à la main.
     npx tsx scripts/sensibilite/generer_doc_correspondance.ts -->

- Version de la table : **${VERSION_CORRESPONDANCE}**
- Empreinte (sha256 de la forme canonique, une ligne \`code<TAB>grain<TAB>mode\` par code, triées) :
  \`${empreinteCorrespondance()}\`
- Source : \`src/lib/sensibilite/correspondance.ts\` ; empreinte : \`correspondanceEmpreinte.ts\`.

## Glossaire

- **Niveau** : ce que l'observatoire **reçoit**. Un code de la nomenclature SINP \`SENSIBILITE\`
  (\`cd_nomenclature\`), posé par le producteur ou par son moteur de sensibilité, observation par
  observation. Il se lit toujours en texte, par son code, jamais par son \`id_nomenclature\`, qui
  change d'une base à l'autre.
- **Grain** : ce que l'observatoire **produit**. L'échelle à laquelle il diffuse l'observation.
  Les grains vont du plus fin au plus large : ${ordre}.
- **Unité** : la cellule du grain qui contient l'observation (une commune, une maille, un
  département). Une seule, jamais une union de cellules.

## La table

| Niveau SINP | Libellé SINP | Statut SINP | Grain | Unité | Mode |
|---|---|---|---|---|---|
${lignesTable}

- Un code absent (\`NULL\`) donne \`non_diffuse\`, motif \`defaut\`.
- Un code hors table ou mal formé (\`'1B'\`, \`' 1b'\`, \`'01'\`, un nombre) donne \`non_diffuse\`,
  motif \`inconnu\`. Aucune conversion numérique : \`1b\` n'est pas un nombre.
- **\`1b\` n'est pas validé par le SINP** (créé en 2025-07, « remplace le niveau commune dans le
  référentiel de sensibilité V2 »). GeoNature 2.17.5 ne le connaît pas non plus : sa table
  \`gn_sensitivity.cor_sensitivity_area_type\` associe \`1\` à la commune, \`2\` à la maille 10 km,
  \`3\` au département, et rien d'autre. Nous le traduisons en maille 5 km.
- La sensibilité vide d'une source entière se traite par une déclaration du gestionnaire, pas par
  cette table (cadrage, décision D-R5).

## Les trois mécanismes

Modes de la table : ${modes}. Hors \`precis\`, trois mécanismes rattachent une observation aux
zones publiques (communes, intercommunalités, ZNIEFF, mailles…).

**Dilution** (\`commune\`, \`maille5\`, \`maille10\`) : l'observation apparaît dans toutes les zones
qui partagent une surface avec son unité, et compte dans chacune.

\`\`\`
  unité (maille 10 km)          zones où elle apparaît
  ┌───────────────┐             ┌──────┬────────┐
  │   ·  obs      │     ──►     │  A ✓ │  B ✓   │   A et B recoupent la maille : diluée aux deux
  │               │             ├──────┴────────┤
  └───────────────┘             │      C ✗      │   C ne la touche que par un bord : absente
                                └───────────────┘
\`\`\`

**Contenance** (\`departement\`) : l'observation n'apparaît que dans les zones qui contiennent
entièrement son unité ; elle n'entre dans aucune commune, ZNIEFF ou maille, mais compte dans les
totaux du département et de l'accueil.

\`\`\`
  unité (département)           ┌─ département ───────────┐
  ┌─────────────────────┐       │  commune ✗   maille ✗   │   aucune zone plus petite
  │        · obs        │  ──►  │  ZNIEFF ✗               │   ne la reçoit
  └─────────────────────┘       └─────────────────────────┘   compte ✓ dans les totaux
\`\`\`

**Exclusion** (\`non_diffuse\`) : l'observation n'apparaît nulle part et ne compte nulle part,
totaux compris.

\`\`\`
  · obs   ──►   ∅   (ni point, ni zone, ni compte)
\`\`\`

## Escalade

Une observation qui ne tient dans aucune cellule de son grain monte au grain suivant, jamais au
précédent : un polygone à cheval sur deux mailles 10 km passe au département ; un point posé sur
la limite de deux communes passe à la maille 5 km ; une observation hors de toute commune, ou là
où la grille 5 km n'existe pas, passe à la maille 10 km. Au-delà du département : \`non_diffuse\`.
Le grain retenu est le plus large du niveau, du floutage déjà fait par la source et de cette
escalade. Cas rejoués par la fixture F-diff : \`scripts/sensibilite/fixture/catalogue-des-cas.md\` ;
la jouer : \`docs/diffusion/harnais-fixture.md\`.

## Historique

| Version | Date | Changement |
|---|---|---|
${historique}
`
}
