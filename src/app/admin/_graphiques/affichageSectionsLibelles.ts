// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les libellés de la carte « Affichage des sections » (story
 * `backlog-sommaire-15-reglages-affichage-admin`, table unique R15-3), collés verbatim.
 *
 * ⛔ Cette table vit dans `src/app/admin/**`, sous la garde de rédaction
 * (`redactionLibellesAdmin.test.ts`, qui lit les valeurs de propriété d'objet), jamais dans
 * `src/lib/**`, hors de sa portée. Vocabulaire admin : « graphique », jamais « dashboard », ni
 * « statistique » hors citation du site entre guillemets.
 *
 * Les options sont indexées par les constantes du noyau (`TITRES`, `ORDRES`, `POSITIONS_BOUTON`) :
 * une valeur ajoutée au noyau sans libellé ne compile pas.
 *
 * ⚠️ `position.aide` est PORTEUSE : elle satisfait la condition 1 amendée de D6-bis (l'aide de
 * l'écran qui règle la clé nomme la variation par gabarit, `docs/conventions/variation-par-gabarit.md`).
 * Un test la vérifie mot pour mot ; une reformulation qui ne nommerait plus la largeur ferait sortir
 * le bouton de la liste fermée sans que personne le voie. Même règle pour `disposition.aide`, qui
 * porte la ligne « Bandeau latéral » de D6-bis (story `backlog-bandeau-6`, D6-7).
 */
import type { Disposition, Ordre, PositionBouton, SectionsOuvertes, Titres } from '@/lib/layoutConfig'

export const LIBELLES_AFFICHAGE_SECTIONS = {
  titre: 'Affichage des sections',
  vide: 'Les réglages des sections apparaissent dès que la liste ci-dessous compte une section.',
  /** Story `backlog-bandeau-6` : la disposition de la page, rendue avec ou sans section. */
  disposition: {
    legende: 'Disposition de la page',
    aide: 'Sur les écrans de moins de 1024 px de large, les deux dispositions se présentent de la même façon : le menu de la page porte les filtres et le sommaire.',
    options: {
      classique: {
        libelle: 'Tableau de bord',
        aide: 'Les filtres au-dessus des graphiques, rangés sur deux colonnes ; le bouton Sommaire mène aux sections.',
      },
      lateral: {
        libelle: 'Bandeau latéral',
        aide: 'Une colonne à gauche porte le titre de la page, les filtres et le sommaire ; à sa droite, les graphiques en demi-largeur se placent côte à côte sur les écrans larges, l’un sous l’autre sinon.',
      },
    } satisfies Record<Disposition, { libelle: string; aide: string }>,
    /** Ce que la disposition affichée laisse de côté, sans l'effacer (D6-3). */
    conserves: {
      classique: 'Les réglages du bandeau latéral sont conservés : ils s’appliquent si vous choisissez cette disposition.',
      lateral: 'Les titres des sections sont toujours dans la page, et le sommaire permet toujours d’afficher ou de masquer les graphiques. Les réglages du tableau de bord sont conservés.',
    } satisfies Record<Disposition, string>,
  },
  ouverture: {
    legende: 'Ouverture des sections',
    aide: 'Avec le bandeau latéral, la page peut n’afficher qu’une section à la fois, choisie dans le sommaire.',
    options: {
      visiteur: {
        libelle: 'Au choix du visiteur',
        aide: 'La page s’ouvre sur une seule section ; l’interrupteur « Une à la fois » du sommaire permet au visiteur de les afficher toutes.',
      },
      une: {
        libelle: 'Toujours une à la fois',
        aide: 'Pas d’interrupteur : une seule section est affichée.',
      },
      toutes: {
        libelle: 'Toujours toutes',
        aide: 'Les sections se suivent dans la page, sans interrupteur.',
      },
    } satisfies Record<SectionsOuvertes, { libelle: string; aide: string }>,
  },
  sectionInitiale: {
    libelle: 'Section ouverte à l’arrivée',
    aide: 'Si cette section n’a rien à afficher sur une page, la première section qui a des données s’ouvre à sa place. Un lien partagé ouvre la section qu’il désigne.',
    premiere: 'Première section qui a des données',
    sansTitre: 'Section sans titre',
  },
  uneSeuleSection: 'Une seule section : la page l’affiche en entier. Ces réglages s’appliquent dès la deuxième section.',
  titres: {
    legende: 'Titres des sections',
    aide: 'Dans la page : chaque section a ses propres boutons pour afficher ou masquer ses graphiques, et l’encart « Statistiques » disparaît. Dans le sommaire uniquement : la page garde l’encart « Statistiques », rangé par section.',
    options: {
      page: 'Dans la page, au-dessus de leurs graphiques',
      sommaire: 'Dans le sommaire uniquement',
    } satisfies Record<Titres, string>,
  },
  ordre: {
    legende: 'Ordre des graphiques dans une section',
    aide: 'Dans les deux cas, deux graphiques en demi-largeur se placent côte à côte.',
    options: {
      admin: {
        libelle: 'Toujours l’ordre de la liste ci-dessous',
        aide: 'Chaque section garde l’ordre de la liste, quel que soit l’ordre dans lequel le visiteur affiche ses graphiques.',
      },
      visiteur: {
        libelle: 'L’ordre dans lequel le visiteur les affiche',
        aide: 'Le graphique que le visiteur vient d’afficher se place à la fin de sa section.',
      },
    } satisfies Record<Ordre, { libelle: string; aide: string }>,
  },
  ordreFiches: 'Sur les fiches, les graphiques suivent toujours l’ordre de la liste ci-dessous.',
  contenu: {
    legende: 'Contenu du sommaire',
    aide: 'Le titre de chaque section et le nombre de graphiques affichés y figurent toujours.',
    description: 'Montrer la description de chaque section',
    sansDescription: 'Aucune de vos sections n’a de description pour l’instant.',
    pilules: 'Permettre d’afficher ou de masquer les graphiques depuis le sommaire',
  },
  position: {
    legende: 'Position du bouton Sommaire',
    aide: 'Sur les écrans de moins de 1024 px de large, le menu de la page remplace le bouton.',
    options: {
      gauche: 'À gauche',
      centre: 'Au centre',
      droite: 'À droite',
    } satisfies Record<PositionBouton, string>,
  },
  liens: {
    territoire: 'Voir l’effet sur une page territoire',
    espece: 'Voir l’effet sur une fiche espèce',
    taxon: 'Voir l’effet sur une fiche taxon',
  },
  aideLiens: {
    enregistres: 'La page s’ouvre avec les réglages enregistrés.',
    enAttente: 'La page s’ouvre avec les réglages enregistrés : enregistrez pour y voir vos modifications.',
    bloque: 'Le navigateur a bloqué l’ouverture de la page : autorisez les fenêtres pour ce site, puis réessayez.',
    /** Bac à sable, le lien n'emporte pas le brouillon : suivi de sa raison (revue 15). */
    sansModifications: 'La page s’ouvre avec les réglages enregistrés, sans vos modifications.',
    /** La raison d'un monde illisible, que le lien n'enregistre jamais (AC15). */
    illisible: 'Ces sections contiennent des réglages que cette version de l’observatoire ne connaît pas.',
  },
} as const

/** Les pages qu'un lien « Voir l’effet… » peut viser : une côté Territoires, deux côté Espèces. */
export type CibleApercu = keyof typeof LIBELLES_AFFICHAGE_SECTIONS.liens
