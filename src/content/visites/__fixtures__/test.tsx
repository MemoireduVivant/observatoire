// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le parcours de TEST du moteur de visite, story `backlog-visites-1-moteur` (AC9).
 *
 * Servi seulement sous `VISITES_INSTANCE=__test__`, hors production (registre `../index.ts`).
 * Les ancres `visite-test-*` ne sont posées sur aucun écran réel : l'E2E les pose lui-même sur des
 * éléments de `/territoires/`, ce qui exerce aussi l'attente d'une ancre qui apparaît après coup.
 */
import type { VisitesInstance } from '@/lib/visites/types'

const visites = {
  slug: '__test__',
  liaisons: {
    pageDepart: 'territoires',
    // Story `backlog-visites-4-etat-visiteur` (AC5) : une zone que les mocks E2E servent sans base.
    typeZone: 'znieff',
    codeZone: 'FR220080001',
    // Story `backlog-visites-4-etat-visiteur` (D4-5) : l'adresse de départ du stand.
    recommencer: '/visite/etat/?src=stand',
  },
  parcours: [
    {
      id: 'moteur',
      titre: 'Essai du moteur',
      dureeMin: 1,
      depart: '/{{pageDepart}}/',
      etapes: [
        {
          id: 'un',
          forme: 'bulle',
          ancre: 'visite-test-1',
          question: 'Par où commencer ?',
          action: 'Cliquez sur l’élément mis en valeur.',
          attente: { type: 'clic', ancre: 'visite-test-1' },
        },
        {
          id: 'deux',
          forme: 'bulle',
          ancre: 'visite-test-2',
          action: 'Regardez cet élément.',
          contenu: () => <p data-testid="visite-contenu-riche">Un contenu monté par React.</p>,
          attente: { type: 'jaiVu' },
        },
        {
          id: 'trois',
          forme: 'bulle',
          ancre: 'visite-test-3',
          action: 'Choisissez le mois de mai.',
          attente: { type: 'store', id: 'mois-mai-pose' },
          siPasse: { aller: '/{{pageDepart}}/' },
        },
      ],
    },
    {
      // Story `backlog-visites-2-cartes` (AC4, AC7) : une carte d'ouverture, une bulle, une carte de fin.
      id: 'cartes',
      titre: 'Essai des cartes',
      dureeMin: 1,
      depart: '/{{pageDepart}}/',
      etapes: [
        {
          id: 'ouverture',
          forme: 'carte',
          variante: 'chapitre',
          surtitre: 'Visite d’essai',
          titre: 'La carte d’ouverture',
          corps: 'Elle présente le personnage et ce que le visiteur va savoir faire.',
          duree: 'Environ 1 min',
          avertissement: 'Le personnage est imaginaire, les données sont réelles.',
          pourVotreStructure: 'Pour votre structure : cette ligne s’adresse au visiteur réel.',
          boutons: [
            { libelle: 'Quitter', action: 'quitter' },
            { libelle: 'Commencer', action: 'commencer' },
          ],
        },
        {
          id: 'milieu',
          forme: 'bulle',
          ancre: 'visite-test-1',
          question: 'Par où commencer ?',
          action: 'Cliquez sur l’élément mis en valeur.',
          attente: { type: 'clic', ancre: 'visite-test-1' },
        },
        {
          id: 'fin',
          forme: 'carte',
          variante: 'recompense',
          titre: 'La carte de fin',
          corps: 'Elle dit au visiteur quoi faire ensuite.',
          boutons: [
            { libelle: 'Lien sortant', href: 'https://example.org/', nouvelOnglet: true },
            { libelle: 'Adresse à fournir', href: 'A_DEFINIR', nouvelOnglet: true },
            { libelle: 'Quitter', action: 'quitter' },
          ],
        },
      ],
    },
    {
      // Story `backlog-visites-4-etat-visiteur` (AC5) : une bulle sur une page de zone, une carte de fin.
      id: 'etat',
      titre: 'Essai de l’état du visiteur',
      dureeMin: 1,
      depart: '/territoire/{{typeZone}}/{{codeZone}}/',
      etapes: [
        {
          id: 'regarder',
          forme: 'bulle',
          ancre: 'visite-test-1',
          action: 'Regardez cet élément.',
          attente: { type: 'jaiVu' },
        },
        {
          id: 'fin',
          forme: 'carte',
          variante: 'recompense',
          titre: 'La fin de l’essai',
          corps: 'Le visiteur garde sa vue, revient à celle de départ, ou laisse la place au suivant.',
          boutons: [],
        },
      ],
    },
    {
      // Story `backlog-visites-6-v2-herpeto` (D6-4, AC3) : une bulle sans cible et son bouton de
      // navigation, puis une bulle cherchée dans une liste qui défile (D6-5).
      id: 'bouton',
      titre: 'Essai du bouton de bulle',
      dureeMin: 1,
      depart: '/{{pageDepart}}/',
      etapes: [
        {
          // Une étape à cible AVANT la bulle centrée : la cible ne doit pas lui être transmise.
          id: 'avant',
          forme: 'bulle',
          ancre: 'visite-test-2',
          action: 'Regardez.',
          attente: { type: 'jaiVu' },
        },
        {
          id: 'revenir',
          forme: 'bulle',
          question: 'Une autre ?',
          action: 'Revenez à la liste.',
          bouton: { libelle: 'Revenir à la liste', aller: '/especes/?lr=nationale%3AVU' },
          attente: { type: 'route', chemin: '/especes/' },
        },
        {
          id: 'apres',
          forme: 'bulle',
          ancre: 'visite-test-1',
          action: 'Regardez.',
          attente: { type: 'jaiVu' },
        },
        {
          // Une adresse réécrite par `history.replaceState`, hors du routeur (répétition AC6).
          id: 'tableau',
          forme: 'bulle',
          ancre: 'visite-test-1',
          action: 'Passez en tableau.',
          attente: { type: 'route', chemin: '/especes/', requete: { repr: 'table' } },
        },
      ],
    },
    {
      // Story `backlog-visites-10-etape-resultat` (AC2, AC3) : un geste qui filtre, son étape
      // résultat qui attend la page, puis le geste suivant.
      id: 'resultat',
      titre: 'Essai de l’étape résultat',
      dureeMin: 1,
      depart: '/{{pageDepart}}/',
      etapes: [
        {
          id: 'mai',
          forme: 'bulle',
          ancre: 'visite-test-1',
          action: 'Choisissez le mois de mai.',
          attente: { type: 'store', id: 'mois-mai-pose' },
        },
        {
          id: 'mai-resultat',
          forme: 'bulle',
          ancre: 'visite-test-2',
          action: 'Regardez la page se filtrer.',
          attente: { type: 'jaiVu' },
          pret: { type: 'territoire-charge' },
        },
        {
          id: 'amphibiens',
          forme: 'bulle',
          ancre: 'visite-test-3',
          action: 'Choisissez les Amphibiens.',
          attente: { type: 'store', id: 'groupe-amphibiens-pose' },
        },
      ],
    },
    {
      // Une liaison absente de l'instance : le parcours n'est pas proposé (404), jamais cassé.
      id: 'liaison-manquante',
      titre: 'Liaison manquante',
      dureeMin: 1,
      depart: '/espece/{{especeAbsente}}/',
      etapes: [],
    },
  ],
} satisfies VisitesInstance

export default visites
