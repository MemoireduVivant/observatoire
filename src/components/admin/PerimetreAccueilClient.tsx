// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Layers, Leaf, LayoutGrid, Filter } from 'lucide-react'
import { useAdminConfig } from '@/hooks/useAdminConfig'
import { useAdminDraft } from '@/hooks/useAdminDraft'
import { SaveBar } from '@/components/admin/SaveBar'
import { AdminCard } from '@/components/admin/kit'
import { AdminNotice } from '@/components/admin/AdminNotice'
import { formaterModifieLe } from '@/lib/formaterModifieLe'
// ⚠️ `@/lib/appModeCore` (noyau PUR) et non `@/lib/appMode` : ce dernier importe `pool`
// (`pg`) et n'est pas bundlable côté navigateur. C'est ce qui permet de DÉRIVER le monde
// effectif ici, au lieu de recopier la règle de `landingFor` (AC5.6).
import { landingFor, mondeDeCible } from '@/lib/appModeCore'
import type { AppMode, Monde } from '@/lib/appModeCore'
// ⚠️ `@/lib/perimetreRegnesCore` (noyau PUR) et non `@/lib/perimetreRegnes` : ce dernier
// importe `pool` (`pg`) et n'est pas bundlable côté navigateur. Même partition que
// `appModeCore` juste au-dessus. `RegnePresent` est un type pur, importable de l'un ou
// l'autre — on le prend ici via `import type` pour ne pas tirer le module serveur.
import type { PerimetreRegnes, RegnePresent } from '@/lib/perimetreRegnesCore'
import NomTaxonAdmin from '@/components/admin/NomTaxonAdmin'
import { nomAffichableTaxon, nomEtLatin } from '@/lib/nomsFr/nomAffichableTaxon'

// Page « Périmètre et accueil » (story backlog-admin-14a, groupe Général) : les deux sections de
// l'ancienne page d'accueil admin (story 12-1) qui disent CE QUE l'observatoire publie. L'année de
// début est partie sur « Présentation des fiches », l'état des lieux et « Voir mon site » sont
// restés sur l'Accueil, devenu un tableau de bord (story backlog-admin-15).
//   1. Type d'application : UNE carte compacte (story backlog-admin-15, S3-6) : trois choix en
//      radiogroup sur une ligne, puis le monde d'ouverture (« Les deux ») ou la phrase de mémoire
//      (D10) à sa place, puis l'aide du choix courant.
//   2. Règnes affichés (`perimetre_regnes`).
//
// INV-A — la sauvegarde du mode n'écrit QUE la clé `app_mode` (les cartes ne
// nettoient/désactivent rien d'autre ; la réassurance « réglages conservés » est VRAIE).
// INV-A ÉTENDU (story backlog-monde-par-defaut-url-racine, AC5.4) — la sauvegarde du monde
// d'ouverture n'écrit QUE `default_world` : jamais `app_mode`, jamais `features`. Les deux
// réglages sont orthogonaux (périmètre vs présentation) et le restent en écriture.
//
// ── BAS-8 — le clic AFFICHE, le bouton ÉCRIT ────────────────────────────────────────────
//
// ⛔ **Les trois réglages de cet écran postaient AU CLIC DIRECT** (`app_mode`, `default_world`,
// `perimetre_regnes`), seuls du back-office à le faire. Le visiteur apprend une grammaire sur
// neuf sections — je règle, je clique « Enregistrer » —, l'applique sur la dixième, et elle ne
// marche pas : il clique une carte, ne voit rien se passer, cherche le bouton, il n'existe pas.
// Ce n'est pas un manque de bouton, **c'est une leçon contredite**.
//
// ⚠️ Et ce n'est pas cosmétique en bac à sable : le clic direct POSTE, donc **accumule** dans la
// charge du lien de démonstration, et le bandeau annonce « Ce lien emporte 1 réglage » pour un
// simple geste d'exploration.
//
// ⇒ Le clic met à jour l'état AFFICHÉ (D5), l'enregistrement poste. Story backlog-admin-13b : les
// trois réglages vivent dans le BROUILLON de la page (`useAdminDraft`) et partent par la barre
// d'enregistrement, en UN lot, chacun avec sa version. La barre dit le décalage entre l'écran et la
// base (« N modifications non enregistrées ») : plus de mention locale ni de bouton par section.
//
// ⛔ **Seul ce qui a CHANGÉ part, comparé à la valeur PERSISTÉE (la référence du brouillon), jamais
// un drapeau « l'admin a cliqué ».** Un aller-retour qui revient au point de départ (je coche, je
// décoche, j'enregistre) matérialiserait un défaut en base. Pour `perimetre_regnes` ce serait pire
// qu'une ligne inutile : écrire la liste complète des règnes fige le périmètre du tenant tel qu'il
// est AUJOURD'HUI, et un règne qui apparaîtrait demain dans sa base serait invisible à vie. C'est
// la règle de `kpi_placement` (`src/lib/kpiPlacement.ts`), pour la même raison mesurée.
//
// ⚠️ La comparaison est **RÉSOLUE des deux côtés**, jamais brute : `null` en base et « la valeur
// par défaut à l'écran » désignent le MÊME rendu. Quand le geste revient au même rendu, le
// brouillon reprend la référence EXACTE (absence comprise) : la barre ne compte rien, rien ne part.

interface ModeCard {
  mode: AppMode
  /** Le nom d'un monde, jamais un verbe (guide de rédaction, story 12) : c'est le nom du radio. */
  label: string
  icon: typeof Layers
  /** Ce que le visiteur voit : la description du radio (`aria-describedby`). */
  desc: string
  /**
   * L'aide affichée sous les choix quand ce mode est le choix COURANT (story backlog-admin-15,
   * AC3) : ce qu'il masque, et que les réglages du monde masqué restent (INV-A, la phrase est vraie).
   */
  reassurance?: string
}

const MODE_CARDS: ModeCard[] = [
  {
    mode: 'territoire',
    label: 'Territoires',
    icon: Layers,
    desc: 'Fiches territoire (communes, EPCI, zonages…)',
    reassurance: 'Le monde Espèces sera masqué pour vos visiteurs. Vos réglages Espèces sont conservés.',
  },
  {
    mode: 'espece',
    label: 'Espèces',
    icon: Leaf,
    desc: 'Fiches espèce et arbre du vivant',
    reassurance: 'Le monde Territoires sera masqué pour vos visiteurs. Vos réglages Territoires sont conservés.',
  },
  {
    mode: 'dual',
    label: 'Les deux',
    icon: LayoutGrid,
    desc: 'Vos visiteurs passent de l’un à l’autre',
  },
]

const MODES: AppMode[] = MODE_CARDS.map((c) => c.mode)

interface PerimetreAccueilClientProps {
  initialMode: AppMode
  /**
   * Valeur **STOCKÉE** de `default_world` (`null` = aucune ligne en base), et non la valeur
   * résolue : la phrase de mémoire doit rester ABSENTE tant que le tenant n'a rien choisi.
   */
  initialDefaultWorld: Monde | null
  /**
   * Valeur **STOCKÉE** de `perimetre_regnes` (`null` = aucune ligne en base), et non la
   * valeur résolue : l'écran doit distinguer « tous les règnes cochés » de « jamais réglé ».
   */
  initialPerimetreRegnes: PerimetreRegnes | null
  /** Règnes RÉELS de la base du tenant, du plus volumineux au plus petit (jamais codés en dur). */
  regnesPresents: RegnePresent[]
  /**
   * `APP_MODE` est-il posé et valide ? (story `backlog-admin-04a`, AC9) Alors le type
   * d'application est imposé par l'instance : les cartes sont désactivées et l'écran le dit.
   * Calculé côté SERVEUR (`appModeVerrouilleParEnv`), défaut `false`.
   */
  modeVerrouille?: boolean
  /**
   * Le monde imposé par `APP_DEFAULT_WORLD`, ou `null` quand la variable n'est pas posée (AC9).
   * Une VALEUR et pas un booléen : le radio coché doit montrer ce que le visiteur voit
   * réellement, pas la valeur stockée que l'environnement écrase.
   */
  mondeImposeParEnv?: Monde | null
  /**
   * Story backlog-admin-13b (AC3) : le jeton de version de chaque clé, lu par la page serveur
   * (`getAdminConfigReperes`), porté par son entrée de lot. `null` : la ligne n'existe pas encore ;
   * `undefined` : inconnu, rien à contrôler.
   */
  versions?: Partial<Record<'app_mode' | 'default_world' | 'perimetre_regnes', string | null | undefined>>
  /** La date « Modifié le » de chaque carte, déjà formatée (`formaterModifieLe`), `null` sans ligne. */
  modifieLe?: { typeApplication?: string | null; regnes?: string | null }
  /** Le transport `?preview=` est actif (bac à sable) : « Prévisualiser » est rendu. */
  previewDisponible?: boolean
}

/** Les valeurs des trois clés, telles que le brouillon les porte. */
type ValeurMode = { mode: AppMode }
/** `null` : aucune ligne en base (la phrase de mémoire doit le savoir, D10). */
type ValeurMonde = { world: Monde } | null
type ValeurRegnes = PerimetreRegnes

/** Libellé du verrou d'environnement (AC9), à faire valider par le guide de rédaction (story 12). */
const LIBELLE_VERROU_ENV = 'Verrouillé par l’environnement de l’instance'

/**
 * Le verrou et, en aide, la variable qui le pose (story backlog-admin-15, AC4). Son `id` est cité
 * par le `aria-describedby` de chaque option verrouillée : le lecteur d'écran dit pourquoi.
 */
function VerrouEnv({ id, variable }: { id: string; variable: 'APP_MODE' | 'APP_DEFAULT_WORLD' }) {
  return (
    <div id={id} className="text-xs">
      <p className="font-semibold text-(--admin-text)">{LIBELLE_VERROU_ENV}</p>
      <p className="text-(--admin-text-muted)">Ce choix est fixé par la variable {variable} de l’instance.</p>
    </div>
  )
}

/**
 * Navigation clavier d'un radiogroup (pattern WAI-ARIA APG) : les flèches déplacent le focus ET la
 * sélection (« selection follows focus », légitime ici : la sélection n'écrit rien, BAS-8), en
 * boucle. Partagée par les deux groupes de la carte, pour qu'ils ne divergent pas.
 *
 * `bloque` (verrou d'environnement, lot en cours) : ni la sélection ni le focus ne bougent, le
 * focus ne part pas seul sur une option non cochée.
 */
function flecheRadio<T>(
  e: React.KeyboardEvent<HTMLButtonElement>,
  valeurs: readonly T[],
  courante: T,
  bloque: boolean,
  choisir: (v: T) => void,
) {
  if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(e.key)) return
  e.preventDefault()
  if (bloque) return
  const delta = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1
  const j = (valeurs.indexOf(courante) + delta + valeurs.length) % valeurs.length
  const groupe = e.currentTarget.closest('[role="radiogroup"]')
  groupe?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[j]?.focus()
  choisir(valeurs[j])
}

/**
 * Le rond d'une option de radiogroup : l'état coché se voit sans la couleur seule (le point).
 * Bordure et point à l'ENCRE d'accent, jamais l'accent brut, qu'un accent pâle rendrait
 * invisible.
 */
function PastilleRadio({ coche }: { coche: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="w-3.5 h-3.5 shrink-0 rounded-full border-2 flex items-center justify-center"
      style={{ borderColor: 'var(--color-accent-ink)' }}
    >
      {coche && <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--color-accent-ink)' }} />}
    </span>
  )
}

const MONDE_LABEL: Record<Monde, string> = {
  territoire: 'Territoires',
  espece: 'Espèces',
}

/** Options du radiogroup « À l'ouverture… » — 2 valeurs, jamais un select (D9). */
const MONDE_OPTIONS: Array<{ monde: Monde; icon: typeof Layers }> = [
  { monde: 'territoire', icon: Layers },
  { monde: 'espece', icon: Leaf },
]

/**
 * La préférence de monde d'accueil, **RÉSOLUE** — `null` (jamais réglé) et « Territoires »
 * désignent le même rendu.
 *
 * ⛔ Résolue par `landingFor` lui-même en forçant le mode `'dual'`, **jamais par un
 * `?? 'territoire'` recopié** : la règle du défaut vit dans `appModeCore`, et une seconde copie
 * ici divergerait le jour où elle changerait. Le mode est neutralisé exprès — cette fonction
 * répond « quelle PRÉFÉRENCE est stockée ? », pas « où atterrit le visiteur ? ». Les mêler ferait
 * compter un changement de `app_mode` comme un changement de `default_world`, et le bouton
 * écrirait une clé que personne n'a touchée.
 */
function preferenceResolue(v: Monde | null): Monde {
  return mondeDeCible(landingFor('dual', v))
}

/**
 * Le périmètre AFFICHÉ pour une valeur stockée — `null` / `[]` (jamais réglé) ⇒ tout coché.
 *
 * ⚠️ **Une seule fonction pour l'état initial ET pour la référence de comparaison** : deux copies
 * répondraient un jour différemment à « l'admin a-t-il changé quelque chose ? », et le bouton
 * écrirait la liste complète des règnes sur une instance vierge — ce que D4 existe pour empêcher.
 */
function perimetreAffiche(stocke: PerimetreRegnes | null, presents: RegnePresent[]): string[] {
  return stocke && stocke.regnes.length > 0 ? [...stocke.regnes] : presents.map((r) => r.regne)
}

/**
 * Même ENSEMBLE de règnes ? — jamais une comparaison de tableaux.
 *
 * ⚠️ Décocher puis recocher un règne le renvoie **en fin de liste** (`[...coches, regne]`) : un
 * `join()` ou un `every` positionnel conclurait « ça a changé » sur un aller-retour, c'est-à-dire
 * exactement le cas que le bouton ne doit pas poster. L'ordre n'a aucun sens pour cette clé (le
 * résolveur en fait un filtre d'appartenance).
 */
function memeEnsemble(a: readonly string[], b: readonly string[]): boolean {
  const sa = new Set(a)
  const sb = new Set(b)
  return sa.size === sb.size && [...sa].every((v) => sb.has(v))
}

export function PerimetreAccueilClient({
  initialMode,
  initialDefaultWorld,
  initialPerimetreRegnes,
  regnesPresents,
  modeVerrouille = false,
  mondeImposeParEnv = null,
  versions = {},
  modifieLe = {},
  previewDisponible = false,
}: PerimetreAccueilClientProps) {
  // ⛔ BAS-8 (D2) — `sandbox` vient du SERVEUR (`estSandboxAnonyme`, posé par le layout admin sur le
  // provider) et le hook le RELAIE (story backlog-admin-06, AC-BAS-3) : c'est la porte déclarée.
  // Il sert à TAIRE une phrase fausse en bac à sable (« aucun réglage n'est perdu », alors que rien
  // n'y est enregistré), et à rien d'autre. ⛔ Surtout PAS `useSandboxCharge()` dans l'écran : le
  // rideau D de `previewChargeCablage.test.ts` interdit à tout écran de configuration de lire
  // l'accumulateur — c'est là que naîtrait le fork que la décision 5 de BAS-0 proscrit.
  // Story backlog-admin-14a : avant, la page le passait en prop après un `auth()` ; Périmètre et
  // accueil est ouverte sans garde propre (AC-BAS-1), elle ne lit pas la session.
  const { sandbox } = useAdminConfig()
  const router = useRouter()

  const [dateTypeAppli, setDateTypeAppli] = useState<string | null>(modifieLe.typeApplication ?? null)
  const [dateRegnes, setDateRegnes] = useState<string | null>(modifieLe.regnes ?? null)
  useEffect(() => setDateTypeAppli(modifieLe.typeApplication ?? null), [modifieLe.typeApplication])
  useEffect(() => setDateRegnes(modifieLe.regnes ?? null), [modifieLe.regnes])

  // Story backlog-admin-13b (AC2) : un brouillon, un lot, la barre. INV-A tient par construction :
  // seule une clé modifiée part, avec sa seule valeur (`{ mode }`, `{ world }`, `{ regnes }`).
  // ⛔ La référence n'avance que sur un lot passé, ou sur une capture du bac à sable, où elle est
  // ce que le lien emporte (story backlog-admin-04a, revue adverse) : sans ça, un aller-retour
  // (Espèces, puis retour au mode double) ne serait jamais recapturé, et le lien garderait un
  // observatoire limité à Espèces sous un écran qui montre le mode double.
  const draft = useAdminDraft({
    apresSucces: (res, envoyes) => {
      // Story backlog-admin-14a (AC5) : le menu (layout serveur) suit le mode RÉEL : le groupe du
      // monde qu'on vient de dépublier doit disparaître sans rechargement manuel. Seulement sur
      // une écriture RÉUSSIE : un refus (bac à sable compris) n'a rien changé en base.
      if (envoyes.app_mode !== undefined) router.refresh()
      const ecritTypeAppli = formaterModifieLe(res.updated_at?.app_mode ?? res.updated_at?.default_world)
      if (ecritTypeAppli) setDateTypeAppli(ecritTypeAppli)
      const ecritRegnes = formaterModifieLe(res.updated_at?.perimetre_regnes)
      if (ecritRegnes) setDateRegnes(ecritRegnes)
    },
  })
  const { charger, modifier } = draft

  useEffect(() => {
    charger('app_mode', { mode: initialMode } satisfies ValeurMode, versions.app_mode)
    charger(
      'default_world',
      (initialDefaultWorld === null ? null : { world: initialDefaultWorld }) satisfies ValeurMonde,
      versions.default_world,
    )
    // Le brouillon porte l'ensemble AFFICHÉ (« jamais réglé » ⇒ tous les règnes présents) : décocher
    // un règne compte une modification, et revenir au même ensemble ramène la référence, jamais
    // écrite telle quelle (D4).
    charger(
      'perimetre_regnes',
      { regnes: perimetreAffiche(initialPerimetreRegnes, regnesPresents) } satisfies ValeurRegnes,
      versions.perimetre_regnes,
    )
  }, [
    charger,
    initialMode,
    initialDefaultWorld,
    initialPerimetreRegnes,
    regnesPresents,
    versions.app_mode,
    versions.default_world,
    versions.perimetre_regnes,
  ])

  // ── L'état AFFICHÉ, lu dans le brouillon (avant son chargement : les valeurs reçues) ──────────
  const mode = draft.valeur<ValeurMode>('app_mode')?.mode ?? initialMode
  const valeurMonde = draft.valeur<ValeurMonde>('default_world')
  const world: Monde | null = valeurMonde === undefined ? initialDefaultWorld : (valeurMonde?.world ?? null)
  // ⛔ BAS-8 : la phrase de mémoire (D10) lit la valeur PERSISTÉE, jamais l'état affiché : son mot
  // est « conservé », une affirmation de PERSISTANCE.
  const referenceMonde = draft.reference<ValeurMonde>('default_world')
  const worldPersiste: Monde | null = referenceMonde === undefined ? initialDefaultWorld : (referenceMonde?.world ?? null)
  const regnesCoches = draft.valeur<ValeurRegnes>('perimetre_regnes')?.regnes ?? perimetreAffiche(initialPerimetreRegnes, regnesPresents)
  const enCours = draft.enCours

  // ⛔ BAS-8 : le clic n'écrit PLUS, il met à jour l'état AFFICHÉ, c'est tout. L'écriture part de
  // la barre d'enregistrement, comme sur toutes les pages du back-office.
  const handleSelectMode = (next: AppMode) => {
    if (modeVerrouille || next === mode || enCours) return
    modifier<ValeurMode>('app_mode', () => ({ mode: next }))
  }

  // ⚠️ Source UNIQUE de la vérité affichée — dérivée de `landingFor`, jamais recopiée
  // (AC5.6). Le mode est prioritaire sur la préférence (D4) : c'est cette fonction, et
  // elle seule, qui porte cette règle. `mode` et `world` sont des états CLIENT ⇒ la ligne
  // « État des lieux » suit le clic optimiste, sans rechargement.
  // ⚠️ `APP_DEFAULT_WORLD` posé : le monde imposé remplace la préférence stockée (AC9), sinon
  // l'écran cocherait un monde que le visiteur ne verra jamais.
  const mondeEffectif = mondeDeCible(landingFor(mode, mondeImposeParEnv ?? world))

  const handleSelectWorld = (next: Monde) => {
    // ⚠️ La garde compare à `mondeEffectif` (ce qui est AFFICHÉ coché), pas à `world` (ce
    // qui est stocké) : les deux divergent quand rien n'est stocké (`world === null`), et
    // comparer au stocké ferait bouger l'état au clic sur l'option déjà cochée.
    if (mondeImposeParEnv !== null || next === mondeEffectif || enCours) return
    // ⛔ Revenir à la préférence persistée (RÉSOLUE : `null` vaut « Territoires ») rend la valeur
    // persistée EXACTE, absence comprise : on ne poste jamais une valeur dérivée d'une absence (D4).
    const reference = draft.reference<ValeurMonde>('default_world') ?? null
    modifier<ValeurMonde>('default_world', () =>
      preferenceResolue(next) === preferenceResolue(reference?.world ?? null) ? reference : { world: next },
    )
  }

  // Story backlog-admin-15 : les deux radiogroups de la carte partagent `flecheRadio`.
  const handleModeKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) =>
    flecheRadio(e, MODES, mode, modeVerrouille || enCours, handleSelectMode)
  const handleWorldKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) =>
    flecheRadio(
      e,
      MONDE_OPTIONS.map((o) => o.monde),
      mondeEffectif,
      mondeImposeParEnv !== null || enCours,
      handleSelectWorld,
    )

  /** L'aide du choix COURANT (AC3) : une seule, sous les choix, jamais dans une option. */
  const aideCourante = MODE_CARDS.find((c) => c.mode === mode)?.reassurance

  // ── Périmètre taxonomique (story backlog-perimetre-regnes-admin) ────────────
  // « Jamais réglé » (`null`) et « tout coché » se ressemblent à l'écran (toutes les cases sont
  // cochées) mais pas en base : le premier n'écrit aucune ligne. On coche donc tout par défaut, et
  // l'écriture ne part qu'à l'enregistrement d'un ensemble DIFFÉRENT : on n'écrit jamais une
  // intention non prise.
  const perimetreRestreint = regnesCoches.length < regnesPresents.length
  const regnesRetires = regnesPresents.filter((r) => !regnesCoches.includes(r.regne))

  // ⛔ BAS-8 : la case coche, elle n'écrit plus.
  const handleToggleRegne = (regne: string) => {
    if (enCours) return
    const prochain = regnesCoches.includes(regne)
      ? regnesCoches.filter((r) => r !== regne)
      : [...regnesCoches, regne]

    // ⚠️ Zéro règne coché = « aucun filtre » côté résolveur (cf. perimetreRegnesCore),
    // donc décocher le dernier règne RÉAFFICHERAIT tout — l'inverse de ce que le geste
    // exprime. On refuse le geste plutôt que de livrer cette surprise.
    if (prochain.length === 0) return

    // ⚠️ Décocher puis recocher un règne le renvoie en fin de liste : c'est l'ENSEMBLE qui compte
    // (`memeEnsemble`), et le retour au même ensemble rend la référence exacte, ordre compris.
    const reference = draft.reference<ValeurRegnes>('perimetre_regnes')
    modifier<ValeurRegnes>('perimetre_regnes', () =>
      reference && memeEnsemble(prochain, reference.regnes) ? reference : { regnes: prochain },
    )
  }

  return (
    <>
      {/* 1. Choix du type d'appli. Story backlog-admin-13b : une `AdminCard`, sa date sur les deux
          clés qu'elle écrit (`app_mode`, `default_world`). Story backlog-admin-15 : une carte
          COMPACTE. Trois choix sur une ligne, puis la ligne « À l'ouverture » (seulement en « Les
          deux ») ou la phrase de mémoire à sa place, puis l'aide du choix courant : aucun vide
          sous un choix, la hauteur ne dépend plus de l'option cochée. */}
      <AdminCard
        titre="Type d’application"
        icone={LayoutGrid}
        modifieLe={dateTypeAppli}
        description={
          <>
            Choisissez ce que vos visiteurs voient.{' '}
            {/* ⛔ BAS-8 (D2) — la réassurance est **VRAIE sur une instance normale** (100 % des
                tenants) et **FAUSSE en bac à sable**, où rien n'est enregistré du tout. On la
                conditionne plutôt que de la réécrire : la rendre vraie partout la rendrait tiède
                partout. ⚠️ C'est la ligne la plus grave de l'écran si on la laisse : une alerte
                jaune se néglige, **une phrase rassurante se croit**. ⛔ Et ce n'est PAS un fork
                d'écran au sens de la décision 5 de BAS-0 — la règle interdit d'entretenir DEUX
                écrans qui divergent, pas qu'un écran connaisse son contexte. */}
            {!sandbox && 'Vous pouvez revenir en arrière à tout moment, aucun réglage n’est perdu.'}
          </>
        }
      >
        {/* AC1 : un radiogroup, motif clavier du monde d'ouverture (une tabulation, des flèches
            qui déplacent et sélectionnent). `aria-disabled` et non `disabled` : un contrôle
            `disabled` quitte l'ordre de tabulation pendant le lot et le navigateur renvoie le focus
            sur <body>. Le no-op est porté par les handlers. */}
        <div role="radiogroup" aria-label="Type d’application" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {MODE_CARDS.map(({ mode: m, label, icon: Icon, desc }) => {
            const checked = mode === m
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={checked}
                tabIndex={checked ? 0 : -1}
                aria-labelledby={`type-appli-${m}-nom`}
                // AC9 (backlog-admin-04a) puis AC4 (backlog-admin-15) : `APP_MODE` l'emporte sur la
                // base ET sur le preview : un choix ici serait accepté et sans effet. On le dit.
                aria-describedby={modeVerrouille ? `type-appli-${m}-desc type-appli-verrou` : `type-appli-${m}-desc`}
                aria-disabled={modeVerrouille || enCours || undefined}
                onClick={() => handleSelectMode(m)}
                onKeyDown={handleModeKeyDown}
                className={`rounded-lg border-2 border-(--admin-text-muted)/25 p-3 text-left flex flex-col gap-1 transition-colors aria-disabled:opacity-60${checked ? ' voile-accent' : ''}`}
                style={checked ? { borderColor: 'var(--color-accent-ink)' } : undefined}
              >
                <span className="flex items-center gap-2">
                  <PastilleRadio coche={checked} />
                  <Icon size={18} className="shrink-0" style={{ color: 'var(--color-accent-ink)' }} aria-hidden="true" />
                  <span id={`type-appli-${m}-nom`} className="text-sm font-semibold text-(--admin-text)">
                    {label}
                  </span>
                </span>
                <span id={`type-appli-${m}-desc`} className="text-xs text-(--admin-text-muted) leading-snug">
                  {desc}
                </span>
              </button>
            )
          })}
        </div>

        {modeVerrouille && <VerrouEnv id="type-appli-verrou" variable="APP_MODE" />}

        {/* D9 — INTERACTIF en mode dual : le choix n'a de sens que là. AC2 (backlog-admin-15) :
            dans la même carte, sous les trois choix. */}
        {mode === 'dual' && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <p id="monde-ouverture-label" className="text-xs font-semibold text-(--admin-text)">
                À l’ouverture, vos visiteurs arrivent sur
              </p>
              <div role="radiogroup" aria-labelledby="monde-ouverture-label" className="flex flex-wrap gap-1.5">
                {MONDE_OPTIONS.map(({ monde, icon: MIcon }) => {
                  const checked = mondeEffectif === monde
                  return (
                    <button
                      key={monde}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      // Pattern WAI-ARIA radiogroup (docs/accessibility.md) : roving tabindex, UN
                      // seul arrêt de tabulation pour le groupe, et les flèches (`flecheRadio`).
                      tabIndex={checked ? 0 : -1}
                      onKeyDown={handleWorldKeyDown}
                      aria-disabled={mondeImposeParEnv !== null || enCours || undefined}
                      aria-describedby={mondeImposeParEnv !== null ? 'monde-ouverture-verrou' : undefined}
                      onClick={() => handleSelectWorld(monde)}
                      className="flex items-center gap-2 text-left text-xs rounded-lg px-2 py-1.5 transition-colors hover:bg-white/5 aria-disabled:opacity-60"
                    >
                      <PastilleRadio coche={checked} />
                      <MIcon size={14} className="shrink-0" style={{ color: 'var(--color-accent-ink)' }} aria-hidden="true" />
                      <span className={checked ? 'font-semibold text-(--admin-text)' : 'text-(--admin-text-muted)'}>
                        {MONDE_LABEL[monde]}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
            <p className="text-[11px] leading-snug text-(--admin-text-muted)">
              C’est ce qu’ils voient en tapant simplement l’adresse de votre observatoire. Ils peuvent
              basculer vers l’autre à tout moment.
            </p>
            {/* AC9 — `APP_DEFAULT_WORLD` l'emporte : le choix est imposé par l'instance. */}
            {mondeImposeParEnv !== null && <VerrouEnv id="monde-ouverture-verrou" variable="APP_DEFAULT_WORLD" />}
          </div>
        )}

        {/* D10 — HORS dual, le contrôle CHANGE DE NATURE : ni grisé (« tu as failli pouvoir »), ni
            retiré (l'admin retrouverait son site ouvert sur Espèces sans comprendre pourquoi). Une
            phrase de mémoire, qui rend la valeur STOCKÉE, à la place de la ligne « À l'ouverture ». */}
        {mode !== 'dual' && (
          <p className="text-xs leading-snug text-(--admin-text)">
            Vos visiteurs arrivent sur <strong>{MONDE_LABEL[mondeEffectif]}</strong> : c’est le seul
            monde publié.
            {/* Seconde phrase COUPÉE si stocké ≡ effectif — on ne prévient de rien quand il n'y a
                rien à prévenir — et ABSENTE si rien n'est stocké (pas de « Territoires » fantôme).
                ⛔ **BAS-8 — elle lit `worldPersiste`, JAMAIS `world`.** Le mot qu'elle emploie est
                « **conservé** » : c'est une affirmation de PERSISTANCE, donc elle ne peut parler que
                de la base. Avant BAS-8 les deux se confondaient (le clic écrivait), et lire l'état
                affiché était juste par accident. Depuis que le clic n'écrit plus, un admin qui
                bascule une option puis change de mode sans enregistrer lisait « votre choix
                (Espèces) est conservé » alors que rien n'était en base — la classe exacte de phrase
                rassurante et fausse que cette story existe pour tuer, réintroduite par elle. */}
            {/* ⛔ Tue aussi sous `APP_DEFAULT_WORLD` (AC9) : le monde imposé gagnera toujours,
                « redeviendra actif » serait faux. */}
            {mondeImposeParEnv === null && worldPersiste !== null && worldPersiste !== mondeEffectif && (
              <>
                {' '}Votre choix d’ouverture (<strong>{MONDE_LABEL[worldPersiste]}</strong>) est conservé
                et redeviendra actif si vous repassez en «&nbsp;Les deux&nbsp;».
              </>
            )}
          </p>
        )}

        {/* AC3 (backlog-admin-15) : les avertissements quittent les choix, UNE aide sous eux, celle
            du choix courant (affiché). Une information, jamais un avertissement ambre (BAS-8, AC1). */}
        {aideCourante && <AdminNotice ton="info">{aideCourante}</AdminNotice>}
      </AdminCard>

      {/* 2 — Périmètre taxonomique (story backlog-perimetre-regnes-admin).
          ⚠️ Section rendue SEULEMENT si la base porte au moins 2 règnes : sur une base
          mono-règne il n'y a rien à arbitrer, et une card à cases cochées qui ne peuvent
          pas bouger est pire que pas de card. Zéro règne lu (DB muette, fail-open de
          `getRegnesPresents`) ⇒ rien non plus, jamais un titre au-dessus du vide. */}
      {regnesPresents.length > 1 && (
        <AdminCard
          titre="Règnes affichés"
          icone={Filter}
          modifieLe={dateRegnes}
          description={
            <>
              Votre base contient parfois des observations qui sortent de votre sujet. Décochez
              un règne pour le retirer de l’arbre du vivant, du catalogue et des cartes&nbsp;:
              rien n’est supprimé de la base, vous pouvez le recocher à tout moment.
            </>
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {regnesPresents.map((r) => {
              const coche = regnesCoches.includes(r.regne)
              // Le dernier règne coché n'est pas décochable : zéro coché voudrait dire
              // « aucun filtre » côté résolveur, donc tout réafficher (cf. handleToggleRegne).
              const dernier = coche && regnesCoches.length === 1
              return (
                <label
                  key={r.regne || '∅'}
                  className={`flex items-start gap-3 rounded-lg border p-3 transition-colors ${
                    dernier ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                  }${coche ? ' voile-accent' : ''}`}
                  // Carte cochée : bordure à l'encre d'accent, voile d'accent (décision du 2026-10-20).
                  style={{ borderColor: coche ? 'var(--color-accent-ink)' : 'rgba(255,255,255,0.15)' }}
                >
                  <input
                    type="checkbox"
                    checked={coche}
                    disabled={dernier || enCours}
                    onChange={() => handleToggleRegne(r.regne)}
                    className="mt-0.5 shrink-0"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-gray-200">
                      {/* « Animaux (Animalia) » (backlog-noms-fr-4, D-N13) ; la valeur enregistrée reste le latin. */}
                      {r.regne ? <NomTaxonAdmin nom={nomAffichableTaxon({ rang: 'regne', latin: r.regne })} /> : 'Sans règne'}
                    </span>
                    {/* Montrer le volume AVANT de couper : c'est la différence entre
                        « décocher Plantae » et « décocher 2 espèces / 12 observations ». */}
                    <span className="block text-[11px] text-gray-500">
                      {r.nbEspeces.toLocaleString('fr-FR')} espèce{r.nbEspeces > 1 ? 's' : ''}
                      {' · '}
                      {r.nbObs.toLocaleString('fr-FR')} observation{r.nbObs > 1 ? 's' : ''}
                    </span>
                    {dernier && (
                      <span className="block text-[11px] italic text-gray-500 mt-1">
                        Dernier règne affiché : il ne peut pas être décoché.
                      </span>
                    )}
                  </span>
                </label>
              )
            })}
          </div>
          {perimetreRestreint && (
            <p className="text-[11px] leading-snug text-(--admin-note)">
              {/* Honnêteté sur la portée : les grands compteurs de l’accueil sont
                  précalculés SANS le règne (VMs `home_global_stats` /
                  `territoire_stats_summary` / `home_commune_stats`), donc aucun réglage
                  ne peut les corriger à chaud. Le taire ferait passer un écart connu
                  pour un bug. */}
              Retiré de l’affichage&nbsp;: {regnesRetires.map((r) => (r.regne ? nomEtLatin(nomAffichableTaxon({ rang: 'regne', latin: r.regne })) : 'Sans règne')).join(', ')}.
              Les compteurs généraux de la page d’accueil sont précalculés et resteront
              inchangés jusqu’au prochain rafraîchissement des vues.
            </p>
          )}
        </AdminCard>
      )}

      {/* Story backlog-admin-13b (AC2, AC4) : la barre remplace les deux boutons, les deux mentions
          « Modifications non enregistrées » et le toast de l'écran. */}
      <SaveBar draft={draft} previewDisponible={previewDisponible} />
    </>
  )
}
