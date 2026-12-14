// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La visite 1, « Le Sonneur d'Omar », sur l'observatoire du PNR Livradois-Forez. Story
 * `backlog-visites-5-v1-pnr`.
 *
 * ⛔ Les textes sont ceux du scénario validé le 2026-10-16
 * (scénario des visites guidées, § « Visite 1 »),
 * mot pour mot (D5-2) : une retouche se fait d'abord dans le scénario, puis ici. Séquence et
 * textes repris par la story `backlog-visites-12-contenu-v1` (retours du 2026-10-18) : on lit un
 * graphique avant d'agir dessus, et tout geste qui change la page est suivi d'une étape résultat. Aucun chiffre :
 * un import ou un réglage le rendrait faux devant le public (garde `../__tests__/contenu.test.ts`).
 *
 * ⛔ Aucune donnée d'instance dans une étape (D5-1) : le code du parc et le `cd_ref` du Sonneur
 * sont des liaisons, lues sur l'instance le 2026-10-16, jamais devinées. Ailleurs que sur cette
 * base, la route `/visite/sonneur-omar/` répond 404. Story `backlog-visites-13-retours-2026-10-29` :
 * Omar Motte remplace Élise ; l'ancienne adresse `/visite/sonneur-elise/` redirige (D13-1).
 */
import type { VisitesInstance } from '@/lib/visites/types'

/** La page du parc : où mène l'étape 1.2, et où mène « Passer » sur 1.1, 1.1b ou 1.2 (D5-4). */
const PAGE_DU_PARC = '/territoire/pnr/{{territoireVitrine}}/'
const FICHE_DU_SONNEUR = '/espece/{{especeFilRouge}}/'

/** Les lieux de la visite, pour le fil d'Ariane de la bulle (D8-6). */
const ACCUEIL = 'Accueil'
const LE_PARC = 'Le parc'
const LE_SONNEUR = 'Le Sonneur'

const visites = {
  slug: 'pnr-livradois-forez',
  liaisons: {
    territoireVitrine: 'PNR_LIVRADOIS_FOREZ',
    // *Bombina variegata*, le Sonneur à ventre jaune.
    especeFilRouge: '212',
    // La V2, sur l'observatoire herpéto (story `backlog-visites-6-v2-herpeto`) : même onglet (D5-6).
    suite: 'https://herpetologie.memoireduvivant.com/visite/sonneur-france/',
    // Story `backlog-visites-4-etat-visiteur` (D4-5) : le stand repart du début de l'histoire.
    recommencer: '/visite/sonneur-omar/?src=stand',
  },
  parcours: [
    {
      id: 'sonneur-omar',
      anciensIds: ['sonneur-elise'],
      titre: 'Le Sonneur d’Omar',
      dureeMin: 5,
      depart: '/territoires/',
      // Le fil d'Ariane de la bulle (story `backlog-visites-8-habillage`, D8-6).
      lieux: [ACCUEIL, LE_PARC, LE_SONNEUR],
      etapes: [
        {
          id: '1.0',
          forme: 'carte',
          variante: 'chapitre',
          titre: 'Omar Motte, naturaliste du Livradois',
          corps: 'Une ornière à Sonneurs va être comblée. Que sait-on de lui ici ?',
          avertissement: 'Personnage imaginaire, données réelles (GBIF).',
          // Durée acceptée le 2026-10-18 : cinq à six minutes (D12-6).
          duree: 'Environ 5 min',
          // Reformulée le 2026-10-30 (story `backlog-visites-13`) : l'ancienne n'était pas claire.
          pourVotreStructure: 'Pour votre structure : cette question, vos bénévoles vous l’envoient par mail. Ici, ils trouvent la réponse seuls.',
          boutons: [
            { libelle: 'Quitter', action: 'quitter' },
            { libelle: 'Commencer', action: 'commencer' },
          ],
        },
        {
          id: '1.0b',
          forme: 'bulle',
          lieu: ACCUEIL,
          // Story `backlog-visites-12-contenu-v1` (D12-2) : l'« avant » du choix du type de zone.
          ancre: 'accueil.carte',
          question: 'Je ne cherche pas une commune, mais le parc entier.',
          action: 'Observez la carte : ici, tout est découpé en communes.',
          attente: { type: 'jaiVu' },
          // Story `backlog-visites-13` (retours du 2026-10-30) : les données du parc sont demandées
          // dès ici ; cinq étapes plus loin, la page du parc arrive déjà chargée.
          precharger: { type: 'territoire', typeZone: 'pnr', code: '{{territoireVitrine}}' },
          // La bulle en marge de la carte, jamais en son centre (retours du 2026-10-18, point 2).
          cote: 'right',
        },
        {
          id: '1.1',
          forme: 'bulle',
          lieu: ACCUEIL,
          ancre: 'accueil.type-territoire',
          question: 'Comment passer des communes au parc ?',
          action: 'Ouvrez ce menu : chaque type de zone de la base y est une porte d’entrée.',
          // Le menu ouvert, c'est son option à l'écran. ⛔ Pas un clic sur l'ancre de l'étape : sous
          // 1024 px, `etapeSelonGabarit` le reporterait sur « Menu », et l'étape passerait tiroir ouvert,
          // menu fermé.
          attente: { type: 'visible', ancre: 'accueil.type-option', cle: 'pnr' },
          // Téléphone : le sélecteur est dans le tiroir. La bulle désigne « Menu » tant qu'il est fermé.
          ancrePetit: { ancre: 'accueil.tiroir', action: 'Ouvrez le menu : le choix du type de zone y est.' },
          // Le menu s'ouvre sous le sélecteur : une bulle dessous le recouvrait (répétition du 2026-10-17).
          cote: 'left',
          // Sans le type choisi, l'étape 1.2 n'aurait pas sa cible : on va au parc, on reprend à 1.3.
          siPasse: { aller: PAGE_DU_PARC, reprendreA: '1.3' },
        },
        {
          id: '1.1b',
          forme: 'bulle',
          lieu: ACCUEIL,
          // L'option du menu (retours du 2026-10-18, point 1) ; son libellé vient de la base.
          ancre: 'accueil.type-option',
          cle: 'pnr',
          question: 'Lequel choisir ?',
          action: 'Cliquez sur « Parcs naturels régionaux » : Omar cherche un parc.',
          attente: { type: 'clic', ancre: 'accueil.type-option', cle: 'pnr' },
          // Téléphone : la même option, seule la consigne change. ⛔ Jamais « Menu » ici : l'étape
          // attend le clic sur l'option, que le gabarit étroit reporterait sur l'ouvreur.
          ancrePetit: { ancre: 'accueil.type-option', cle: 'pnr', action: 'Touchez « Parcs naturels régionaux » : Omar cherche un parc.' },
          // La liste s'ouvre dans la barre latérale : la bulle à côté, sur la carte, ne la recouvre pas.
          cote: 'left',
          siPasse: { aller: PAGE_DU_PARC, reprendreA: '1.3' },
        },
        {
          id: '1.1c',
          forme: 'bulle',
          lieu: ACCUEIL,
          // L'« après » : ne paraît qu'une fois le contour du parc peint (story `backlog-visites-10`).
          ancre: 'accueil.carte',
          question: 'Où sont passées les communes ?',
          action: 'Regardez la carte : un seul contour, celui du parc, a pris leur place.',
          attente: { type: 'jaiVu' },
          pret: { type: 'carte-peinte', typeZone: 'pnr' },
          cote: 'right',
        },
        {
          id: '1.2',
          forme: 'bulle',
          lieu: ACCUEIL,
          ancre: 'accueil.zone-fiche',
          cle: '{{territoireVitrine}}',
          question: 'Qu’est-ce qui vit dans ce parc ?',
          action: 'Ouvrez sa page : les mêmes statistiques pour chaque territoire.',
          attente: { type: 'route', chemin: PAGE_DU_PARC },
          // Téléphone : le parc est dans le tiroir, si le visiteur l'a refermé.
          ancrePetit: { ancre: 'accueil.tiroir', action: 'Ouvrez le menu : la page du parc y est.' },
          siPasse: { aller: PAGE_DU_PARC, reprendreA: '1.3' },
        },
        {
          id: '1.3',
          forme: 'bulle',
          lieu: LE_PARC,
          ancre: 'territoire.pheno',
          // D12-2 : la lecture et le geste fusionnés. La seule étape qui invite à lire un mois.
          question: 'Quand les espèces du parc sont-elles observées dans l’année ?',
          // La phénologie est une courbe : la cible du clic est le point du mois.
          action: 'Lisez la courbe, puis cliquez sur mai pour voir ce qui change.',
          attente: { type: 'store', id: 'mois-mai-pose' },
          // Story `backlog-visites-13-retours-2026-10-29` (D13-4) : l'arrivée sur le parc montre les
          // quatre graphiques du haut, pas la courbe seule avec les deux du bas coupés.
          cadrer: ['territoire.groupes', 'territoire.listes-rouges', 'territoire.statuts-reglementaires'],
          // Au doigt, le toucher ouvre le bandeau de l'étiquette ; son bouton filtre (story
          // `backlog-visites-11-telephone-bandeau`, D11-3). Le même graphique : seule la consigne change.
          ancrePetit: { ancre: 'territoire.pheno', action: 'Lisez la courbe. Touchez mai, puis « Filtrer sur Mai » : la page change.' },
        },
        {
          id: '1.3b',
          forme: 'bulle',
          lieu: LE_PARC,
          // L'étape résultat de mai (retours du 2026-10-18, point 3) : elle nomme, le visiteur compare.
          ancre: 'territoire.pheno',
          question: 'Qu’est-ce qui a changé ?',
          action: 'Mai est retenu : compteurs, graphiques et listes ne parlent plus que de ce mois. Faites défiler.',
          attente: { type: 'jaiVu' },
          pret: { type: 'territoire-charge' },
        },
        {
          id: '1.3c',
          forme: 'bulle',
          lieu: LE_PARC,
          // Une lecture (D12-3) : la carte entière du graphique, « J'ai vu ».
          ancre: 'territoire.listes-rouges',
          question: 'Quelles espèces du parc sont menacées ?',
          action: 'Lisez les barres des Listes rouges : plus la catégorie est grave, plus l’enjeu est fort.',
          attente: { type: 'jaiVu' },
        },
        {
          id: '1.4',
          forme: 'bulle',
          lieu: LE_PARC,
          ancre: 'territoire.filtre-groupes',
          question: 'Et les amphibiens ?',
          action: 'Cochez-les : les filtres se cumulent.',
          // Un état du store : l'option vit dans un portail, hors de l'ancre (story 3).
          attente: { type: 'store', id: 'groupe-amphibiens-pose' },
          // Téléphone : le filtre des groupes est dans le menu de la page, écran « Filtres »
          // (story backlog-bandeau-3). L'attente reste l'état du store, quel que soit le chemin.
          ancrePetit: {
            ancre: 'territoire.filtres-feuille',
            action: 'Ouvrez le menu, puis « Modifier les filtres » : ils se cumulent.',
          },
          // La liste des groupes s'ouvre sous le bouton : la bulle à sa droite ne la recouvre pas.
          cote: 'right',
        },
        {
          id: '1.4b',
          forme: 'bulle',
          lieu: LE_PARC,
          // L'étape résultat du cumul, sur la liste que 1.5 ouvre ensuite. ⚠️ « les amphibiens », jamais
          // « les espèces » : la liste filtrée peut porter des genres.
          ancre: 'territoire.patrimoniales',
          question: 'Que reste-t-il ?',
          action: 'Mai et amphibiens se cumulent : cette liste ne garde que les amphibiens à enjeu vus en mai.',
          attente: { type: 'jaiVu' },
          pret: { type: 'territoire-charge' },
        },
        {
          id: '1.5',
          forme: 'bulle',
          lieu: LE_PARC,
          // ⚠️ Sans le filtre Amphibiens (1.4 passée), le Sonneur n'est pas en première page :
          // la bulle s'affiche centrée, et « Passer » mène à sa fiche. Voulu.
          ancre: 'territoire.patrimoniale-fiche',
          cle: '{{especeFilRouge}}',
          question: 'Le voilà, en tête des menacés.',
          action: 'Ouvrez la fiche du Sonneur à ventre jaune.',
          attente: { type: 'route', chemin: FICHE_DU_SONNEUR },
          siPasse: { aller: FICHE_DU_SONNEUR },
        },
        {
          id: '1.5b',
          forme: 'bulle',
          lieu: LE_SONNEUR,
          // D12-4 : de quoi la fiche est faite, avant d'y lire quoi que ce soit.
          ancre: 'fiche.entete',
          question: 'De quoi est faite cette fiche ?',
          action: 'En tête, son nom et ses actions ; dessous, une section par question : chiffres, statuts, carte, saisons.',
          attente: { type: 'jaiVu' },
        },
        {
          id: '1.6',
          forme: 'bulle',
          lieu: LE_SONNEUR,
          ancre: 'fiche.kpi',
          question: 'Seulement ça ?',
          // C'est ce texte qui nomme GBIF : la provenance reste non affichée (décision du 2026-09-24).
          action: 'Ces chiffres sont ce que GBIF sait. Branchez votre GeoNature : ils changent.',
          attente: { type: 'jaiVu' },
        },
        {
          id: '1.7',
          forme: 'bulle',
          lieu: LE_SONNEUR,
          ancre: 'fiche.statuts',
          question: 'Est-il menacé chez nous ?',
          // D12-5 : court, il renvoie aux barres du parc (1.3c) sans réexpliquer.
          action: 'Les Listes rouges du parc, pour lui seul : vulnérable en Auvergne-Rhône-Alpes comme en France.',
          // ⛔ Pas `visible` : la bulle fait défiler sa cible à l'écran, l'étape passerait seule avant
          // la lecture (écart à D5-3, tranché le 2026-10-17).
          attente: { type: 'jaiVu' },
        },
        {
          id: '1.8',
          forme: 'bulle',
          lieu: LE_SONNEUR,
          ancre: 'fiche.pheno',
          question: 'Et pour le Sonneur seul ?',
          // D12-5 : court, il renvoie à la courbe du parc (1.3). ⚠️ Le filtre de mois ne suit pas
          // jusqu'à la fiche : l'étiquette ne nomme aucun mois.
          action: 'Comparez avec la courbe du parc : voici ses mois d’activité.',
          attente: { type: 'jaiVu' },
        },
        {
          id: '1.9',
          forme: 'bulle',
          lieu: LE_SONNEUR,
          ancre: 'fiche.lien',
          question: 'Je l’envoie à la commune.',
          action: 'Copiez le lien : il rouvre exactement cette vue.',
          attente: { type: 'clic', ancre: 'fiche.lien' },
        },
        {
          id: '1.F',
          forme: 'carte',
          variante: 'recompense',
          titre: 'Vulnérable ici. Et en France ?',
          corps: 'Suivez Omar sur l’observatoire national des amphibiens et reptiles.',
          pourVotreStructure: 'Cette question, Omar ne vous l’a pas envoyée par mail.',
          // Le moteur pose lui-même « Explorer librement l’observatoire » en tête et « Recommencer » en fin (story 4).
          boutons: [{ libelle: 'Continuer', href: '{{suite}}' }],
        },
      ],
    },
  ],
} satisfies VisitesInstance

export default visites
