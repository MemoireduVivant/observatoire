// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * **Le brouillon d'une page de l'admin** (story backlog-admin-10, AC3, AC4).
 *
 * L'écran charge ses clés (`charger`), les affiche (`valeur`) et les modifie (`modifier`) ; la
 * barre d'enregistrement (`SaveBar`) compte, annule, enregistre ou prévisualise. Rien n'est écrit
 * avant « Enregistrer » : pas d'autosave (S3-D1).
 *
 * Le brouillon vit dans `AdminDraftProvider`, au-dessus des pages, indexé par chemin de page : il
 * survit au changement d'onglet `?monde=` (AC5). Sans provider (écran rendu seul), il vit dans
 * l'écran.
 *
 * ⛔ **Un seul point de capture** : `enregistrer` construit le lot et le confie à
 * `useAdminConfig().saveMany`, qui écrit, capture le refus du bac à sable et pose les toasts. Ce
 * hook n'écrit jamais lui-même dans `admin_config` et ne touche pas à la charge du bac à sable
 * (rideau D de `previewChargeCablage.test.ts`) : le refus se lit par `dernierRefusSandbox()`, le
 * lien de prévisualisation par `ouvrirPreview()`, deux fonctions de la porte `useAdminConfig`.
 *
 * Story backlog-admin-13b (AC2) : une clé peut s'écrire **hors lot** (`options.horsLot`), dans une
 * table distincte d'`admin_config` (les explications de graphique, `stat_info_overrides`). Elle
 * vit dans le brouillon comme les autres (comptée, annulable, gardée à la sortie de page), mais ne
 * part jamais dans `saveMany` : elle s'écrit APRÈS le lot, par l'écriture que l'écran déclare, hors
 * transaction, avec un verdict par écriture (`Promise.allSettled`, AC11 de la story 06).
 */
import { useCallback, useMemo, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useAdminConfig, type ChangementAdmin, type ResultatLot } from '@/hooks/useAdminConfig'
import type { AdminConfigKey } from '@/lib/adminConfig'
import { MESSAGE_SUCCES_ENREGISTREMENT, messageEchecHorsLot } from '@/lib/adminMessagesEcriture'
import { MESSAGE_REFUS_SANDBOX, estRefusSandbox } from '@/lib/sandboxAdmin'
import {
  type EtatBrouillon,
  appliquerSucces,
  annuler as annulerEtat,
  charger as chargerEtat,
  clesModifiees as clesModifieesEtat,
  modifier as modifierEtat,
  nbModifications as nbModificationsEtat,
  rebaser as rebaserEtat,
} from '@/lib/adminDraft'
import { cheminDeBrouillon, useContexteBrouillon, useMagasinBrouillons } from '@/components/admin/AdminDraftProvider'

/**
 * Comment une clé du brouillon part dans le lot. Défaut : `[{ key, data: brouillon, version }]`.
 * Un écran qui écrit une clé LOGIQUE (un fragment path-scopé, `features_territoire`) la déclare
 * ici, avec `options.valeurComplete` pour la charge du bac à sable. Une entrée sans `version`
 * reçoit celle de la clé du brouillon (la clé de table : `features` pour `features_territoire`).
 *
 * `etat` : tout le brouillon de la page, tel qu'il part au lot (story `backlog-sommaire-14a`). Une
 * clé dont l'écriture dépend d'une autre le lit ici, jamais par une ref de l'écran : la clé
 * d'attributs des Graphiques y lit la clé du layout pour transférer l'ordre au premier enregistrement.
 */
export type VersLot = (reference: unknown, brouillon: unknown, etat: EtatBrouillon) => ChangementAdmin[]

/**
 * Une écriture **hors lot** (story backlog-admin-13b, AC2) : une table que `saveMany` ne porte pas.
 *
 * ⚠️ `ecrire` REJETTE sur un échec, refus du bac à sable compris (`RefusSandboxError`, posé par
 * `rejeterEchecEcritureAdmin`, qui déclare aussi le réglage non portable au bandeau) : ce hook
 * distingue le refus de la panne, l'écran n'a rien à rédiger.
 */
export interface EcritureHorsLot {
  /** Ce que l'écriture enregistre, tel que le message d'échec le nomme : « l’explication de « Phénologie » ». */
  nom: string
  ecrire: (reference: unknown, brouillon: unknown) => Promise<void>
}

export interface OptionsAdminDraft {
  versLot?: Readonly<Record<string, VersLot>>
  /** L'écriture d'une clé HORS LOT, `undefined` pour une clé du lot (story backlog-admin-13b). */
  horsLot?: (cle: string) => EcritureHorsLot | undefined
  /**
   * Après une écriture RÉUSSIE (jamais une capture) : la page met à jour sa date « Modifié le »,
   * ou son état persisté. `envoyes` : par clé du brouillon, la valeur qui vient d'être écrite.
   */
  apresSucces?: (resultat: ResultatLot, envoyes: Readonly<Record<string, unknown>>) => void
  /**
   * La vue d'une valeur que la barre COMPTE, quand ce n'est pas la valeur elle-même (story
   * `backlog-sommaire-14a`). La clé du layout porte un monde stocké : le premier déplacement sur un
   * monde dérivé y matérialise toute la racine, et compté brut il vaudrait un bloc par graphique.
   * ⚠️ Le comptage seulement : « modifié ou non » reste la comparaison des valeurs brutes.
   */
  projeterPourCompter?: (cle: string, valeur: unknown) => unknown
}

/**
 * Les codes de refus dont la barre RETIENT le message jusqu'au geste suivant (méta-patron 11) : ceux
 * qui demandent de recharger la page. Les autres causes passent par le toast.
 */
const CODES_RETENUS: ReadonlySet<string> = new Set(['conflit_version', 'layout_illisible'])

/** Ce qu'est devenu un « Enregistrer ». */
export type IssueEnregistrement = 'rien' | 'enregistre' | 'capture' | 'echec'

export interface AdminDraft {
  /** Pose une clé lue en base. Une clé qui porte déjà des modifications garde son brouillon. */
  charger: (cle: string, valeur: unknown, version: string | null | undefined) => void
  /**
   * Avance la référence et la version d'une clé, même modifiée : son brouillon est gardé (story
   * `backlog-sommaire-14a`). Pour `apresSucces`, quand l'écran écrit une clé absente du lot.
   */
  rebaser: (cle: string, reference: unknown, version: string | null | undefined) => void
  /** Modifie le brouillon d'une clé chargée. */
  modifier: <T>(cle: string, f: (brouillon: T) => T) => void
  /** Le brouillon d'une clé, `undefined` tant qu'elle n'est pas chargée. */
  valeur: <T>(cle: string) => T | undefined
  /**
   * La référence d'une clé : la valeur persistée (lue, ou enregistrée depuis), `undefined` tant
   * qu'elle n'est pas chargée. Story backlog-admin-13b : un écran dont deux valeurs désignent le
   * même rendu (`null` en base et le défaut affiché) y ramène son brouillon, pour qu'un aller-retour
   * ne compte aucune modification et n'écrive jamais le défaut.
   */
  reference: <T>(cle: string) => T | undefined
  /** Ramène tout le brouillon de la page à la référence. */
  annuler: () => void
  /** Enregistre les clés modifiées en UN lot. */
  enregistrer: () => Promise<IssueEnregistrement>
  /** Bac à sable : capture le brouillon, puis ouvre la page publique qui le porte (AC8). */
  previsualiser: () => Promise<void>
  /**
   * Story `backlog-sommaire-15-reglages-affichage-admin` (AC10, AC11, AC15) : un lien « Voir
   * l’effet… ». `onglet` est ouvert par l'écran DANS le clic ; `chemin`, la page du monde, se lit
   * pendant ce temps. `enregistrer` (bac à sable, monde lisible) capture d'abord le brouillon, et
   * sans modification la charge déjà accumulée part quand même : le geste ne reste jamais sans
   * réponse. Un échec d'enregistrement ferme l'onglet ; le toast de `saveMany` en dit la cause.
   */
  apercu: (cible: { chemin: Promise<string>; onglet: Window }, enregistrer: boolean) => Promise<void>
  /** Le nombre de feuilles modifiées (AC2). */
  nbModifications: number
  clesModifiees: string[]
  /** Un enregistrement est en vol. */
  enCours: boolean
  /**
   * Story backlog-admin-14b (AC9b) : le message du dernier 409, qui nomme les réglages modifiés
   * ailleurs, `null` sinon. Tenu dans la `SaveBar` jusqu'au geste suivant (Enregistrer, Annuler) :
   * le toast, lui, s'efface en trois secondes. Le brouillon n'est ni écrasé ni renvoyé. Revue 14a :
   * le 409 `layout_illisible` (« Rechargez la page… ») est tenu de même (`CODES_RETENUS`).
   */
  conflit: string | null
  /** Le toast de `useAdminConfig` : succès, refus du bac à sable, échec. */
  toast: ReturnType<typeof useAdminConfig>['toast']
}

export function useAdminDraft(options: OptionsAdminDraft = {}): AdminDraft {
  const { saveMany, dernierRefusSandbox, dernierConflit, dernierEchec, dernierCodeEchec, ouvrirPreview, notify, toast } =
    useAdminConfig()
  const contexte = useContexteBrouillon()
  const local = useMagasinBrouillons()
  const magasin = contexte ?? local
  const { lire, mettreAJour, etats } = magasin
  const chemin = cheminDeBrouillon(usePathname())
  const [enCours, setEnCours] = useState(false)
  const [conflit, setConflit] = useState<string | null>(null)
  const enCoursRef = useRef(false)
  const optionsRef = useRef(options)
  optionsRef.current = options

  const etat = etats[chemin]

  const charger = useCallback(
    (cle: string, valeur: unknown, version: string | null | undefined) =>
      mettreAJour(chemin, (e) => chargerEtat(e, cle, valeur, version)),
    [chemin, mettreAJour]
  )

  const rebaser = useCallback(
    (cle: string, reference: unknown, version: string | null | undefined) =>
      mettreAJour(chemin, (e) => rebaserEtat(e, cle, reference, version)),
    [chemin, mettreAJour]
  )

  const modifier = useCallback(
    <T,>(cle: string, f: (brouillon: T) => T) =>
      mettreAJour(chemin, (e) => modifierEtat(e, cle, (b) => f(b as T))),
    [chemin, mettreAJour]
  )

  const valeur = useCallback(<T,>(cle: string) => etat?.[cle]?.brouillon as T | undefined, [etat])
  const reference = useCallback(<T,>(cle: string) => etat?.[cle]?.reference as T | undefined, [etat])

  const annuler = useCallback(() => {
    setConflit(null)
    mettreAJour(chemin, annulerEtat)
  }, [chemin, mettreAJour])

  const enregistrer = useCallback(async (): Promise<IssueEnregistrement> => {
    if (enCoursRef.current) return 'rien'
    const courant = lire(chemin)
    const cles = clesModifieesEtat(courant)
    if (cles.length === 0) return 'rien'
    setConflit(null)
    const horsLot = optionsRef.current.horsLot
    const clesHorsLot = cles.filter((cle) => horsLot?.(cle) !== undefined)
    const clesDuLot = cles.filter((cle) => !clesHorsLot.includes(cle))

    // Par clé du brouillon, les entrées qu'elle ajoute au lot.
    const parCle = clesDuLot.map((cle) => {
      const { reference: ref, brouillon, version } = courant[cle]
      const adaptateur = optionsRef.current.versLot?.[cle]
      const entrees: ChangementAdmin[] = adaptateur
        ? adaptateur(ref, brouillon, courant)
        : [{ key: cle as AdminConfigKey, data: brouillon }]
      return {
        cle,
        envoye: brouillon,
        entrees: entrees.map((c) => (Object.hasOwn(c, 'version') ? c : { ...c, version })),
      }
    })
    const envoyes = Object.fromEntries(parCle.map((p) => [p.cle, p.envoye]))

    enCoursRef.current = true
    setEnCours(true)
    try {
      let issueLot: IssueEnregistrement = 'rien'
      if (parCle.length > 0) {
        const res = await saveMany(parCle.flatMap((p) => p.entrees))
        if (res) {
          // La version d'une clé du brouillon : celle que le serveur rend pour une de ses entrées
          // (une clé logique rend la version de sa clé de table), sous `cleVersion` quand l'entrée
          // en déclare un (une clé à portées rend `<clé>.<portée>`, story `backlog-sommaire-14a`).
          const versions: Record<string, string | null> = {}
          for (const p of parCle) {
            const v = p.entrees.map((c) => res.versions?.[c.cleVersion ?? c.key]).find((x) => x !== undefined)
            if (v !== undefined) versions[p.cle] = v
          }
          mettreAJour(chemin, (e) => appliquerSucces(e, versions, envoyes))
          optionsRef.current.apresSucces?.(res, envoyes)
          issueLot = 'enregistre'
        } else if (dernierRefusSandbox()) {
          // ⛔ Capture du bac à sable : rien n'est écrit, mais la référence avance (AC4), la bannière
          // annonce déjà le réglage emporté, la barre disparaît.
          mettreAJour(chemin, (e) => appliquerSucces(e, {}, envoyes))
          issueLot = 'capture'
        } else {
          // Échec ou 409 : rien ne bouge, et rien n'est écrit hors lot. L'admin relance le tout,
          // ou, sur un 409, recharge la page : le message le lui dit, et la barre le garde. Les deux
          // 409 qui demandent de recharger : le conflit de version, et le monde illisible (revue 14a).
          if (dernierConflit().length > 0 || CODES_RETENUS.has(dernierCodeEchec() ?? '')) setConflit(dernierEchec())
          return 'echec'
        }
      }
      if (clesHorsLot.length === 0) return issueLot

      // ⛔ Story backlog-admin-13b (AC2) : APRÈS le lot, hors transaction, un verdict par écriture.
      // Jamais `Promise.all` sur des mutations : un rejet y masquerait le sort des autres.
      // pool-concurrence-exempt: des `fetch` du NAVIGATEUR vers une route admin, une requête par
      // explication modifiée à la main ; aucun client du pool `pg` n'est pris ici
      const verdicts = await Promise.allSettled(
        clesHorsLot.map((cle) => horsLot!(cle)!.ecrire(courant[cle].reference, courant[cle].brouillon))
      )
      const passees: string[] = []
      const refusees: string[] = []
      const ratees: string[] = []
      verdicts.forEach((v, i) => {
        const cle = clesHorsLot[i]
        if (v.status === 'fulfilled') passees.push(cle)
        else if (estRefusSandbox(v.reason)) refusees.push(cle)
        else ratees.push(cle)
      })
      // Un refus du bac à sable avance la référence, comme la capture d'un lot : le bandeau nomme
      // déjà ce réglage parmi ceux qui ne voyagent pas. Une écriture ratée reste au brouillon.
      const avancees = [...passees, ...refusees]
      if (avancees.length > 0) {
        const envoyesHorsLot = Object.fromEntries(avancees.map((cle) => [cle, courant[cle].brouillon]))
        mettreAJour(chemin, (e) => appliquerSucces(e, {}, envoyesHorsLot))
      }

      if (ratees.length > 0) {
        const resteEnregistre = issueLot === 'enregistre' || passees.length > 0
        notify(messageEchecHorsLot(ratees.map((cle) => horsLot!(cle)!.nom), resteEnregistre), true)
        return 'echec'
      }
      if (refusees.length > 0 || issueLot === 'capture') {
        // Sans lot, aucun toast n'a encore été posé : le refus se dit ici, sans ton d'erreur.
        if (issueLot === 'rien') notify(MESSAGE_REFUS_SANDBOX, false)
        return 'capture'
      }
      if (issueLot === 'rien') notify(MESSAGE_SUCCES_ENREGISTREMENT, false)
      return 'enregistre'
    } finally {
      enCoursRef.current = false
      setEnCours(false)
    }
  }, [chemin, dernierCodeEchec, dernierConflit, dernierEchec, dernierRefusSandbox, lire, mettreAJour, notify, saveMany])

  const previsualiser = useCallback(async () => {
    if ((await enregistrer()) === 'capture') await ouvrirPreview()
  }, [enregistrer, ouvrirPreview])

  const apercu = useCallback(
    async ({ chemin, onglet }: { chemin: Promise<string>; onglet: Window }, avecEnregistrement: boolean) => {
      try {
        const [issue, page] = await Promise.all([avecEnregistrement ? enregistrer() : ('rien' as const), chemin])
        if (issue === 'echec') {
          onglet.close()
          return
        }
        await ouvrirPreview({ chemin: page, onglet })
      } catch {
        // Une exception ne laisse jamais l'onglet ouvert au clic vierge.
        onglet.close()
      }
    },
    [enregistrer, ouvrirPreview]
  )

  const projeter = options.projeterPourCompter
  const nbModifications = useMemo(() => nbModificationsEtat(etat ?? {}, projeter), [etat, projeter])
  const clesModifiees = useMemo(() => clesModifieesEtat(etat ?? {}), [etat])

  return {
    charger,
    rebaser,
    modifier,
    valeur,
    reference,
    annuler,
    enregistrer,
    previsualiser,
    apercu,
    nbModifications,
    clesModifiees,
    enCours,
    conflit,
    toast,
  }
}
