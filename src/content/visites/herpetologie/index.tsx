// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La visite 2, « Le Sonneur à l'échelle de la France », sur l'observatoire herpétologique. Story
 * `backlog-visites-6-v2-herpeto`.
 *
 * ⛔ Les textes sont ceux du scénario validé le 2026-10-16
 * (scénario des visites guidées, § « Visite 2 »),
 * mot pour mot (D6-2) : une retouche se fait d'abord dans le scénario, puis ici. Aucun chiffre :
 * un import ou un réglage le rendrait faux devant le public (garde `../__tests__/contenu.test.ts`).
 *
 * ⛔ Aucune donnée d'instance dans une étape (D6-1) : les `cd_ref` sont des liaisons, lues sur
 * l'instance le 2026-10-16, jamais devinés. Ailleurs que sur cette base, la route
 * `/visite/sonneur-france/` répond 404.
 *
 * ⚠️ L'ordre de la liste des espèces vulnérables (Sonneur 1ᵉʳ, Lézard ocellé 2ᵉ, Vipère 4ᵉ) est
 * une donnée : 2.3 et 2.9b le citent en mots. Il se revérifie le jour de la répétition (AC6).
 *
 * Story `backlog-visites-13-retours-2026-10-29` (D13-6) : Omar Motte remplace Élise ; la couronne
 * grisée par le filtre est montrée (2.2b), les amphibiens sont choisis dans la couronne par un double
 * clic AVANT le tableau (2.4), le tableau est présenté par le cadre du taxon (2.5b à 2.5e, bureau
 * seulement), et les filtres activés sur la fiche de la classe servent : « En danger » (2.8b, 2.8c).
 */
import type { VisitesInstance } from '@/lib/visites/types'

const FICHE_DU_SONNEUR = '/espece/{{especeFilRouge}}/'
const FICHE_DE_LA_CLASSE = '/taxon/classe/{{classeFilRouge}}/'
const FICHE_DE_LA_VIPERE = '/espece/{{especeFinale}}/'
/** La liste des espèces vulnérables en France : le filtre voyage dans l'adresse (`?lr=`). */
const LISTE_VU = '/especes/?lr=nationale%3AVU'

/** Les lieux de la visite, pour le fil d'Ariane de la bulle (D8-6). */
const ESPECES = 'Espèces'
const LE_SONNEUR = 'Le Sonneur'
const LES_AMPHIBIENS = 'Les amphibiens'
const LA_VIPERE = 'La Vipère'

const visites = {
  slug: 'herpetologie',
  liaisons: {
    // *Bombina variegata*, le Sonneur à ventre jaune.
    especeFilRouge: '212',
    // La classe des amphibiens (*Amphibia*).
    classeFilRouge: '914450',
    // *Vipera berus*, la Vipère péliade.
    especeFinale: '78141',
    // Story `backlog-visites-4-etat-visiteur` (D4-5) : le stand repart du début de l'histoire.
    recommencer: '/visite/sonneur-france/?src=stand',
  },
  parcours: [
    {
      id: 'sonneur-france',
      titre: 'Le Sonneur à l’échelle de la France',
      dureeMin: 5,
      depart: '/especes/',
      // Le fil d'Ariane de la bulle (story `backlog-visites-8-habillage`, D8-6). 2.8b revient aux espèces.
      lieux: [ESPECES, LE_SONNEUR, LES_AMPHIBIENS, LA_VIPERE],
      etapes: [
        {
          id: '2.0',
          forme: 'carte',
          variante: 'chapitre',
          titre: 'Omar Motte change d’échelle',
          corps: 'Dans le parc, son Sonneur est vulnérable. Comment va-t-il ailleurs, et qui partage son sort ?',
          // On peut entrer ici sans la V1 (QR code du stand) : le personnage est présenté de nouveau.
          avertissement: 'Personnage imaginaire, données réelles (GBIF).',
          // Story 13 : neuf étapes de plus (couronne, tableau, filtre de la fiche).
          duree: 'Environ 5 min',
          boutons: [
            { libelle: 'Quitter', action: 'quitter' },
            { libelle: 'Commencer', action: 'commencer' },
          ],
        },
        {
          id: '2.1',
          forme: 'bulle',
          lieu: ESPECES,
          ancre: 'especes.filtres',
          question: 'Quelles espèces sont menacées en France ?',
          action: 'Ouvrez les filtres.',
          attente: { type: 'clic', ancre: 'especes.filtres' },
          // Sous 1024 px, les filtres sont dans le tiroir de la liste (story 3).
          ancrePetit: { ancre: 'especes.tiroir', action: 'Ouvrez le menu : les filtres y sont.' },
          // Le panneau s'ouvre sous le bouton : une bulle dessous le recouvrirait.
          cote: 'left',
        },
        {
          id: '2.2',
          forme: 'bulle',
          lieu: ESPECES,
          ancre: 'especes.lr-categories',
          action: 'Cliquez sur « Vulnérable » : seules les espèces VU en France restent.',
          attente: { type: 'store', id: 'lr-nationale-vu' },
          // Sous 1024 px, la Liste rouge est dans l'écran « Filtres » du menu (story backlog-bandeau-7).
          ancrePetit: { ancre: 'especes.tiroir-filtres', action: 'Touchez « Modifier les filtres », puis cliquez sur « Vulnérable ».' },
        },
        {
          id: '2.2b',
          forme: 'bulle',
          lieu: ESPECES,
          // L'étape résultat du filtre (retours du 2026-10-29, point 4) : la couronne grisée.
          ancre: 'especes.vue',
          question: 'Qu’est-ce qui a changé ?',
          action: 'Dans la couronne, les groupes sans espèce vulnérable passent en gris. Les autres gardent leur couleur.',
          attente: { type: 'jaiVu' },
          pret: { type: 'filtre-client' },
        },
        {
          id: '2.3',
          forme: 'bulle',
          lieu: ESPECES,
          ancre: 'especes.carte',
          cle: '{{especeFilRouge}}',
          dansListe: 'especes.liste',
          question: 'Mon Sonneur, en tête !',
          action: 'Premier par le nombre de données, pas par la menace.',
          attente: { type: 'jaiVu' },
          ancrePetit: { ancre: 'especes.tiroir', action: 'Ouvrez le menu : le Sonneur est en tête de la liste.' },
        },
        {
          id: '2.4',
          forme: 'bulle',
          lieu: ESPECES,
          // Retours du 2026-10-29, point 5 : le groupe se choisit dans la couronne, AVANT le tableau,
          // qui s'ouvre alors sur lui. Le double clic sélectionne et explore ; un simple clic retient
          // aussi la classe, l'attente est l'état du store.
          ancre: 'especes.vue',
          question: 'Et les autres amphibiens ?',
          action: 'Double-cliquez sur « Amphibiens » dans la couronne : la vue se resserre sur eux.',
          attente: { type: 'store', id: 'classe-amphibia-posee' },
          ancrePetit: { ancre: 'especes.vue', action: 'Touchez deux fois « Amphibiens » dans la couronne : la vue se resserre sur eux.' },
          // ⛔ Pas de `siPasse.aller` vers `?classe=Amphibia` : sur la même page, le lien de vue
          // n'est lu qu'au montage, l'adresse changerait sans la vue. « Passer » avance seulement.
        },
        {
          id: '2.4b',
          forme: 'bulle',
          lieu: ESPECES,
          ancre: 'especes.vue',
          question: 'Que reste-t-il ?',
          action: 'La couronne ne montre plus que les amphibiens, et la liste leurs seules espèces vulnérables.',
          attente: { type: 'jaiVu' },
          pret: { type: 'filtre-client' },
        },
        {
          id: '2.5',
          forme: 'bulle',
          lieu: ESPECES,
          ancre: 'especes.representation',
          question: 'Et en tableau ?',
          action: 'Ouvrez le menu « Représentation ».',
          // Retours du 2026-10-31 : une seule étape pour les deux gestes, le menu ouvert couvrait le
          // bouton et la bulle disait de le refermer avant d'avoir montré « Tableau ».
          attente: { type: 'visible', ancre: 'especes.representation-option', cle: 'table' },
          // Le menu des représentations s'ouvre sous le bouton.
          cote: 'left',
          siPasse: { aller: `${LISTE_VU}&repr=table` },
        },
        {
          id: '2.5a',
          forme: 'bulle',
          lieu: ESPECES,
          ancre: 'especes.representation-option',
          cle: 'table',
          action: 'Choisissez « Tableau » : il s’ouvre sur les amphibiens.',
          // La représentation n'est pas dans le store : elle s'écrit dans l'adresse.
          attente: { type: 'route', chemin: '/especes/', requete: { repr: 'table' } },
          // À droite de la vignette, hors du menu : à gauche ou dessous, la bulle couvre ses voisines.
          cote: 'right',
          siPasse: { aller: `${LISTE_VU}&repr=table` },
        },
        // 2.5b à 2.5e : le cadre du taxon n'existe qu'au large (story 26-12) ; sous 1024 px, passées.
        {
          id: '2.5b',
          forme: 'bulle',
          lieu: ESPECES,
          ancre: 'especes.vue',
          question: 'Que montre le tableau ?',
          action: 'À gauche, l’arbre et le nombre d’espèces de chaque groupe. À droite, le résumé des amphibiens.',
          attente: { type: 'jaiVu' },
          auLargeSeulement: true,
        },
        {
          id: '2.5c',
          forme: 'bulle',
          lieu: ESPECES,
          // ⚠️ Le cadre du taxon ne suit pas les filtres : toute la classe, vulnérable ou non.
          ancre: 'especes.cadre-kpi',
          question: 'Combien d’amphibiens ?',
          action: 'Les chiffres clés de toute la classe, sans les filtres : observations, espèces, période, zones.',
          attente: { type: 'jaiVu' },
          auLargeSeulement: true,
        },
        {
          id: '2.5d',
          forme: 'bulle',
          lieu: ESPECES,
          ancre: 'especes.cadre-statuts',
          question: 'Sont-ils menacés ?',
          action: 'La part des espèces de la classe dans chaque catégorie de Liste rouge.',
          attente: { type: 'jaiVu' },
          auLargeSeulement: true,
        },
        {
          id: '2.5e',
          forme: 'bulle',
          lieu: ESPECES,
          ancre: 'especes.cadre-liste',
          question: 'Lesquels ?',
          action: 'Toutes les espèces de la classe, avec leurs statuts. Chaque nom ouvre sa fiche.',
          attente: { type: 'jaiVu' },
          auLargeSeulement: true,
        },
        {
          id: '2.6',
          forme: 'bulle',
          lieu: ESPECES,
          ancre: 'especes.carte-fiche',
          cle: '{{especeFilRouge}}',
          dansListe: 'especes.liste',
          question: 'Où vit-il en France ?',
          action: 'Ouvrez la fiche du Sonneur.',
          attente: { type: 'route', chemin: FICHE_DU_SONNEUR },
          ancrePetit: { ancre: 'especes.tiroir', action: 'Ouvrez le menu : la fiche du Sonneur y est.' },
          siPasse: { aller: FICHE_DU_SONNEUR },
        },
        {
          id: '2.7',
          forme: 'bulle',
          lieu: LE_SONNEUR,
          ancre: 'fiche.ariane-rang',
          cle: 'classe',
          question: 'Et tous les amphibiens ?',
          action: 'Remontez à la classe par le fil d’Ariane.',
          attente: { type: 'route', chemin: FICHE_DE_LA_CLASSE },
          siPasse: { aller: FICHE_DE_LA_CLASSE },
        },
        {
          id: '2.8',
          forme: 'bulle',
          lieu: LES_AMPHIBIENS,
          ancre: 'fiche.optin',
          question: 'Je veux filtrer quand même.',
          // ⚠️ L'attente est le CLIC (D6-7) : le bouton disparaît au clic, l'indicateur de calcul ne
          // vit que quelques dixièmes de seconde. Le texte annonce l'attente du calcul.
          action: 'Activez les filtres : l’observatoire prévient, puis recalcule. Quelques secondes.',
          attente: { type: 'clic', ancre: 'fiche.optin' },
        },
        {
          id: '2.8b',
          forme: 'bulle',
          lieu: LES_AMPHIBIENS,
          // Retours du 2026-10-29, point 6 : les filtres activés servent. Le filtre vit dans le store
          // de la fiche : l'attente lit la sélection que la carte expose (D13-8).
          ancre: 'fiche.listes-rouges',
          question: 'Lesquels sont en danger ?',
          action: 'Cliquez sur la barre « EN » : toute la fiche ne garde que les amphibiens en danger.',
          attente: { type: 'attribut', ancre: 'fiche.listes-rouges', attribut: 'data-tour-selection', valeur: 'EN' },
          ancrePetit: { ancre: 'fiche.listes-rouges', action: 'Touchez la barre « EN », puis son bouton « Filtrer » : la fiche ne garde que les espèces en danger.' },
        },
        {
          id: '2.8c',
          forme: 'bulle',
          lieu: LES_AMPHIBIENS,
          ancre: 'fiche.especes',
          question: 'Qui sont-ils ?',
          action: 'La liste des espèces ne garde que les amphibiens en danger en France. Lisez leurs noms.',
          attente: { type: 'jaiVu' },
        },
        {
          id: '2.9a',
          forme: 'bulle',
          lieu: LES_AMPHIBIENS,
          // Sans ancre : bulle centrée. La fiche de la classe n'a qu'un « Retour à l'espèce » ; la
          // visite ramène elle-même à la liste (D6-4).
          question: 'Une autre espèce de chez moi ?',
          action: 'Revenez aux espèces vulnérables de France.',
          bouton: { libelle: 'Revenir aux espèces vulnérables', aller: LISTE_VU },
          attente: { type: 'route', chemin: '/especes/' },
          siPasse: { aller: LISTE_VU },
        },
        {
          id: '2.9b',
          forme: 'bulle',
          lieu: ESPECES,
          ancre: 'especes.carte-fiche',
          cle: '{{especeFinale}}',
          // La Vipère est hors de la fenêtre : la liste défile jusqu'à elle (D6-5).
          dansListe: 'especes.liste',
          // Le Lézard ocellé est cité, jamais ouvert (D6-6) : « le n°2 » du scénario, écrit en mots.
          // ⚠️ Retenus depuis 2.4, les amphibiens ne sont plus filtrés ici : « Revenir aux espèces
          // vulnérables » recharge `LISTE_VU`, sans lignée.
          action: 'Le deuxième ne vit pas chez vous. La Vipère péliade, si : vulnérable elle aussi. Ouvrez sa fiche.',
          attente: { type: 'route', chemin: FICHE_DE_LA_VIPERE },
          ancrePetit: { ancre: 'especes.tiroir', action: 'Ouvrez le menu : la Vipère péliade y est.' },
          siPasse: { aller: FICHE_DE_LA_VIPERE },
        },
        {
          id: '2.10',
          forme: 'bulle',
          lieu: LA_VIPERE,
          ancre: 'fiche.carte',
          question: 'Deux bastions en France…',
          action: 'Le Nord-Ouest, et le Massif central : chez Omar.',
          attente: { type: 'jaiVu' },
        },
        {
          id: '2.F',
          forme: 'carte',
          variante: 'recompense',
          titre: 'Ce que vous venez de faire, votre base peut le faire',
          // Toute la carte parle au visiteur réel : la ligne du scénario est le corps, sans texte ajouté.
          corps: 'Cette question, Omar ne vous l’a pas envoyée par mail.',
          // D6-8 : adresses fournies avant le gel du 30/10. Vides, les boutons ne sont
          // pas rendus ; `scripts/visites-avant-gel.ts` (story 7) les liste.
          boutons: [
            { libelle: 'Essayer sur ma base', href: '', nouvelOnglet: true },
            { libelle: 'Comment installer un observatoire', href: '', nouvelOnglet: true },
            { libelle: 'Recevoir la newsletter', href: '', nouvelOnglet: true },
          ],
        },
      ],
    },
  ],
} satisfies VisitesInstance

export default visites
