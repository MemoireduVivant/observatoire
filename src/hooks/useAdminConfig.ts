// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import type { AdminConfigKey } from '@/lib/adminConfig'
import { SANDBOX_LECTURE_SEULE, MESSAGE_REFUS_SANDBOX } from '@/lib/sandboxAdmin'
import { useSandboxCharge } from '@/components/admin/SandboxChargeProvider'
import { cheminApercu, construireChargePreview, libellesSections, traduireCleLogique } from '@/lib/previewCharge'
import {
  MESSAGE_ENREGISTREMENT_EN_COURS,
  MESSAGE_FILET_ENREGISTREMENT,
  MESSAGE_SUCCES_ENREGISTREMENT,
  messageConflitVersion,
  messageEchecEcriture,
} from '@/lib/adminMessagesEcriture'

interface ToastState {
  visible: boolean
  message: string
  isError: boolean
}

/**
 * Options d'un `save` — story BAS-10 (D3).
 *
 * ⛔ **Elles ne franchissent JAMAIS le réseau** : le POST continue de porter la clé (logique ou
 * réelle) et son fragment path-scopé, exactement comme avant (AC5). Traduire avant l'envoi
 * rétablirait sur une instance NORMALE la panne que `backlog-kpi-placement` a payée en revue
 * adverse : le panneau Espèces qui poste `{ fiche: … }` effacerait `kpi_placement.territoire`,
 * toast vert à l'appui.
 */
interface SaveOptions {
  /**
   * La section COMPLÈTE que l'écran affiche déjà, quand `key` est une clé d'API **logique**
   * (`features_fiche`, `features_especes`, `features_annee_debut`, `features_territoire`,
   * `kpi_placement_surface`) — c'est-à-dire quand le
   * payload posté est un FRAGMENT et non la section.
   *
   * ⚠️ **L'état de l'écran, jamais la sortie d'un résolveur ni la configuration relue** (D1) :
   * `resolveKpiPlacement` rend une chaîne, `resolveStatutsConfig` du camelCase, et
   * `resolveLayersConfig` une forme acceptée mais AMPUTÉE — lien valide, démonstration fausse.
   * L'écran, lui, porte déjà la valeur complète dans son `useState`, sinon il ne rendrait rien.
   *
   * ⚠️ **Sans effet hors bac à sable** (le refus 403 n'a pas lieu) et **sans effet sur une clé
   * réelle** (elle poste déjà la section entière : empiler une base dessus rendrait impossible
   * d'en RETIRER un champ).
   */
  valeurComplete?: unknown
  /**
   * Le bandeau du hook se tait : story backlog-admin-06 (AC12, D7 de la story absorbée
   * `backlog-admin-carte-verdict-enregistrement`). Pour un écran qui porte SON propre bandeau de
   * verdict (`/admin/carte`) : sans lui, le toast du hook s'empilait sur celui de la section, et
   * un succès produisait trois bandeaux. ⚠️ L'écran lit alors la cause par `dernierEchec()` et le
   * refus du bac à sable par `dernierRefusSandbox()` : un enregistrement, un seul bandeau.
   */
  silencieux?: boolean
}

/** Une entrée d'un lot : une clé, sa valeur, et le jeton de version lu (story backlog-admin-06). */
export interface ChangementAdmin {
  key: AdminConfigKey
  data: unknown
  /**
   * Le jeton servi par `GET /api/admin/config` (`versions[cléDeTable]`). Fourni, il fait refuser
   * le lot en 409 si la base a bougé depuis la lecture ; `null` affirme que la ligne n'existait
   * pas. ⚠️ Absent, il ne contrôle rien : c'est le régime des écrans non migrés (stories 13a à 13c).
   */
  version?: string | null
  /** Options de l'entrée (`valeurComplete`). ⛔ Ne franchissent jamais le réseau. */
  options?: SaveOptions
  /**
   * **Client seulement**, comme `options` : le nom sous lequel le lot rend la version de cette
   * entrée, quand ce n'est pas `key` (story `backlog-sommaire-14a`, AC4). Une clé à portées rend
   * `versions['layout_config_monde.espece']`, jamais `versions['layout_config_monde']` : relu sous
   * `key`, le jeton n'avançait pas, et le second enregistrement rendait un faux 409.
   */
  cleVersion?: string
  /**
   * Le geste « Retirer les réglages inconnus » (story `backlog-sommaire-14a`, AC11) : seul ce
   * drapeau permet d'écraser un monde illisible de `layout_config` (story `backlog-sommaire-5`).
   * Seul champ ajouté au corps, et seulement quand il est vrai.
   */
  ecraser_illisible?: boolean
}

/** Ce que rend un lot réussi : par clé postée, l'horodatage ISO et le jeton de version. */
export interface ResultatLot {
  updated_at: Record<string, string | null>
  versions: Record<string, string | null>
}

interface UseAdminConfigReturn {
  save: (
    key: AdminConfigKey,
    data: unknown,
    options?: SaveOptions
  ) => Promise<{ updated_at: Date } | null>
  /**
   * **Un enregistrement de N clés, une requête, une transaction** (story backlog-admin-06, AC8).
   * Tout passe ou rien n'est écrit : plus d'enregistrement à moitié fait, donc plus de verdict
   * partiel à rédiger. Rend `null` sur tout échec (refus, conflit, panne, ré-entrance) et ne
   * throw jamais, comme `save`.
   */
  saveMany: (changes: ChangementAdmin[], reglages?: { silencieux?: boolean }) => Promise<ResultatLot | null>
  /**
   * Affiche un message CHOISI PAR L'APPELANT, en écrasant celui que `save` vient de poser.
   *
   * ⚠️ Existe pour les écrans qui écrivent PLUSIEURS clés en un seul geste (story
   * `backlog-kpi-placement-3-admin-et-territoire`, AC7) : `save` ne connaît que son propre
   * appel, donc quand une moitié passe et l'autre échoue, le dernier toast gagne — et il peut
   * très bien être le vert. **Une réussite partielle qui se présente comme un succès est la
   * panne la plus coûteuse à diagnostiquer** : l'admin repart en croyant son réglage posé.
   * À n'utiliser QUE pour dire ce qui a été enregistré et ce qui ne l'a pas été ; le succès
   * complet garde le message standard.
   */
  notify: (message: string, isError?: boolean) => void
  toast: ToastState
  isSaving: (key: AdminConfigKey) => boolean
  /**
   * Le dernier `save` s'est-il heurté au refus du **bac à sable** (story BAS-3, AC13) ?
   *
   * ⚠️ **Un getter sur une ref, pas un état React**, et c'est délibéré : les écrans le lisent
   * IMMÉDIATEMENT après `await save(...)`, dans la même passe — un `useState` n'aurait pas
   * encore été rendu à ce moment-là, et le message serait celui du refus PRÉCÉDENT.
   *
   * ⛔ Il existe parce que `save()` **ne throw jamais** : il rend `null`, et les écrans qui
   * portent leur PROPRE toast (`/admin/carte`, `/admin/statistiques`) ne peuvent donc pas
   * distinguer un refus de bac à sable d'une panne. Sans lui, `/admin/carte` affichait un
   * toast VERT « Contraintes enregistrées » sur une écriture refusée — le pire cas possible :
   * l'écran affirme avoir enregistré ce qu'il n'a pas enregistré.
   */
  dernierRefusSandbox: () => boolean
  /**
   * Les clés du dernier lot refusé pour **conflit de version** (409), vide sinon (story
   * backlog-admin-06, AC10). Getter sur une ref, pour la même raison que `dernierRefusSandbox`.
   * Le texte d'écran du conflit (story backlog-admin-14b, AC9b) est alors `dernierEchec()`.
   */
  dernierConflit: () => string[]
  /**
   * Le message du dernier échec (la cause, rédigée par `@/lib/adminMessagesEcriture`), `null`
   * après un succès. Pour les écrans `silencieux` qui portent leur propre bandeau (AC12, AC13).
   */
  dernierEchec: () => string | null
  /**
   * Le code d'erreur du dernier refus (`error` du corps : `conflit_version`, `layout_illisible`…),
   * `null` après un succès ou sans code lisible. Getter sur une ref, même raison que
   * `dernierRefusSandbox`. Revue 14a : le brouillon y lit quels 409 la barre retient (méta-patron 11).
   */
  dernierCodeEchec: () => string | null
  /**
   * Sommes-nous dans le bac à sable anonyme ? La valeur du SERVEUR (`estSandboxAnonyme`, posée par
   * le layout admin sur le provider), relayée par le point de capture.
   *
   * ⛔ Story backlog-admin-06 (AC-BAS-3) : `/admin/carte` lisait ce booléen par
   * `useSandboxCharge()`, ce que le rideau D de `previewChargeCablage.test.ts` interdit à un écran
   * (le contexte porte aussi l'accumulateur). Le hook est la porte déclarée : il relaie le booléen,
   * jamais la charge. `false` hors provider, le sens sûr.
   */
  sandbox: boolean
  /**
   * Ouvre la page publique avec **tout ce que le bac à sable a capturé** (story backlog-admin-10,
   * AC8). Rend `false` sans lien à ouvrir (accumulateur vide, charge trop lourde, hors bac à sable).
   *
   * ⛔ Le lien est fabriqué ICI, porte déclarée du rideau D, jamais par la barre d'enregistrement
   * ni par le brouillon : le producteur `construireChargePreview` n'essaime pas dans les écrans.
   * ⚠️ Lu sur l'accumulateur À L'INSTANT (`lireEntrees`) : appelé juste après une capture, il voit
   * le lot qui vient d'être refusé, ce que l'état React ne montrerait qu'au rendu suivant.
   *
   * `cible` (story `backlog-sommaire-15-reglages-affichage-admin`, AC10) : une page du monde
   * (`chemin`, interne) et l'onglet que l'écran a ouvert DANS le clic (`onglet`) : un `window.open`
   * appelé après une attente n'est plus rattaché au geste, et Safari le bloque. L'onglet reçoit
   * toujours une adresse : le lien porteur de la charge, ou la page nue quand rien ne voyage (hors
   * bac à sable, accumulateur vide, charge trop lourde). Rend alors `true` si la charge voyage.
   */
  ouvrirPreview: (cible?: CibleApercu) => Promise<boolean>
}

/** Story `backlog-sommaire-15-reglages-affichage-admin` : la page visée et l'onglet déjà ouvert. */
export interface CibleApercu {
  chemin: string
  onglet: Window
}

export function useAdminConfig(): UseAdminConfigReturn {
  const [savingKeys, setSavingKeys] = useState<Set<AdminConfigKey>>(new Set())
  const savingKeysRef = useRef<Set<AdminConfigKey>>(new Set())
  const [toast, setToast] = useState<ToastState>({ visible: false, message: '', isError: false })
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Story BAS-3 (AC13) — voir `dernierRefusSandbox` dans le type de retour : une REF, parce
  // que les écrans la lisent dans la même passe que le `await save(...)`.
  const refusSandboxRef = useRef(false)
  // Story backlog-admin-06 : mêmes raisons, mêmes formes.
  const conflitRef = useRef<string[]>([])
  const echecRef = useRef<string | null>(null)
  const codeEchecRef = useRef<string | null>(null)
  // Story BAS-4 (D3, AC1) — l'accumulateur du bac à sable. ⚠️ INERTE hors provider (no-op) :
  // sur une instance normale, aucun provider n'est monté au-dessus des écrans qui appellent
  // ce hook hors du layout admin, et 13+ fichiers de tests le mockent sans en savoir rien.
  const { enregistrer: enregistrerDansCharge, lireEntrees, lireThemeStocke, sandbox } = useSandboxCharge()

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  const showToast = useCallback((message: string, isError = false) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setToast({ visible: true, message, isError })
    toastTimerRef.current = setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }))
    }, 3000)
  }, [])

  const saveMany = useCallback(
    async (changes: ChangementAdmin[], reglages?: { silencieux?: boolean }): Promise<ResultatLot | null> => {
      const silencieux = reglages?.silencieux === true
      // ⚠️ Story BAS-3 — la remise à zéro passe AVANT la garde de ré-entrance (revue adverse
      // 2026-09-03). Écrite après, elle était sautée par le `return null` : `dernierRefusSandbox()`
      // gardait alors la valeur d'un refus PRÉCÉDENT, et un écran qui double-clique affichait
      // « rien n'est enregistré » pour un appel qui n'a jamais été émis — sur une instance où
      // le premier enregistrement, lui, avait peut-être réussi.
      refusSandboxRef.current = false
      conflitRef.current = []
      echecRef.current = null
      codeEchecRef.current = null
      if (changes.length === 0) return null
      // Garde synchrone : une seule clé déjà en vol suffit à refuser le lot, sans requête.
      // Sans toast : le premier enregistrement est en vol. Mais la cause est posée, pour qu'un
      // écran `silencieux` n'affiche pas le filet (« erreur inattendue ») sur un double-clic.
      if (changes.some((c) => savingKeysRef.current.has(c.key))) {
        echecRef.current = MESSAGE_ENREGISTREMENT_EN_COURS
        return null
      }
      const next = new Set(savingKeysRef.current)
      for (const c of changes) next.add(c.key)
      savingKeysRef.current = next
      setSavingKeys(new Set(next))
      const echouer = (message: string): null => {
        echecRef.current = message
        if (!silencieux) showToast(message, true)
        return null
      }
      try {
        // preview-fetch-exempt: branche `/api/admin` — écrans de configuration, qui doivent
        // lire et écrire la configuration RÉELLE de la base, jamais une prévisualisation
        // (BAS-0, décision 5 ; BAS-1, G2). Le middleware y efface le header, et
        // `redirectToLoginOn401` ferait voyager le paramètre dans un `callbackUrl` (BAS-2, D13).
        const res = await fetch('/api/admin/config/batch/', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          // ⛔ `options` et `cleVersion` ne franchissent JAMAIS le réseau (BAS-10, D3) : seules la
          // clé (logique ou réelle), la valeur postée, la version et le drapeau d'écrasement partent.
          body: JSON.stringify({
            changes: changes.map(({ key, data, version, ecraser_illisible }) => ({
              key,
              data,
              ...(version === undefined ? {} : { version }),
              ...(ecraser_illisible === true ? { ecraser_illisible: true } : {}),
            })),
          }),
        })
        if (!res.ok) {
          // Corps vide, HTML de proxy, JSON cassé : `null`, et le message retombe sur le filet.
          const err: unknown = await res.json().catch(() => null)
          const code = err !== null && typeof err === 'object' ? (err as { error?: unknown }).error : undefined
          codeEchecRef.current = typeof code === 'string' ? code : null
          // ⛔ Story BAS-3 (D4, AC13) — le refus du bac à sable N'EST PAS UNE PANNE, et il
          // doit se distinguer du 403 CSRF, qui porte le MÊME statut (G5). Sans ce
          // branchement, la démonstration rougirait à chaque clic avec un message générique :
          // l'inverse exact de ce que le lot promet.
          if (res.status === 403 && code === SANDBOX_LECTURE_SEULE) {
            refusSandboxRef.current = true
            // ⛔ Story BAS-4 (D1, D3, AC1) — **LE POINT D'ÉCRITURE EST LA SOURCE DE LA CHARGE,
            // jamais la configuration relue.** Le geste naturel serait, au moment de fabriquer
            // le lien, de relire la configuration courante et d'en garder les clés
            // prévisualisables. Il est faux de quatre façons mesurées (cf. l'en-tête de
            // `previewCharge.ts`), dont deux produisent un **lien valide qui démontre le
            // contraire du réglage** — le pire cas possible dans une démonstration
            // commerciale. Ici, `data` est exactement ce que le schéma d'écriture vient
            // d'accepter, et `ADMIN_SCHEMAS[key]` / `previewAdminConfigSchema.shape[key]`
            // référencent le MÊME objet : ce qu'un écran poste est, par construction, ce qu'un
            // `?preview=` peut porter — section complète comprise, sans exception (celle de
            // `layout_config` est retirée par la story `backlog-bandeau-5`).
            // ⚠️ Sur la branche du refus UNIQUEMENT : sur une instance normale l'écriture
            // réussit, ce chemin n'est jamais pris, et l'accumulateur reste vide (AC11).
            // ⛔ Story BAS-10 (D1, D3) — **les clés d'API LOGIQUES sont TRADUITES ICI**,
            // et nulle part ailleurs. Elles postent un FRAGMENT (`{ fiche: 'entete' }`,
            // `{ show_apropos_especes: false }`, les seules surcharges `chart_*`) parce que
            // l'écriture réelle est un `jsonb_set` path-scopé ; le merge du preview, lui, est
            // SHALLOW au niveau de la clé. Les injecter telles quelles sous leur vraie clé
            // effacerait le reste de la section — lien valide, schéma satisfait, aucune erreur,
            // et une démonstration qui montre l'INVERSE du réglage.
            // ⚠️ `fusionner` empile sur ce que l'accumulateur porte DÉJÀ (AC11) : deux écritures
            // de `features` dans la même session — les deux clés logiques d'un même lot, ou
            // l'onglet Territoires puis l'onglet Espèces — se remplaceraient sinon l'une l'autre.
            // ⛔ Story backlog-admin-06 (AC-BAS-4) : CHAQUE entrée du lot est capturée, dans
            // l'ordre du lot. Un lot de sept clés refusé d'un bloc qui n'en capturerait qu'une
            // ferait annoncer au bandeau un seul réglage pour sept gestes.
            for (const { key, data, options } of changes) {
              const traduction = traduireCleLogique(key, data, options?.valeurComplete)
              if (traduction) enregistrerDansCharge(traduction.cle, data, traduction.fusionner)
              else enregistrerDansCharge(key, data)
            }
            // `isError: false` : c'est un refus ATTENDU. Un toast rouge ferait croire au
            // visiteur que le produit est cassé alors qu'il fonctionne comme annoncé. UN toast
            // pour le lot, quel que soit le nombre de clés.
            if (!silencieux) showToast(MESSAGE_REFUS_SANDBOX, false)
            // ⚠️ `null`, comme tout échec : plusieurs écrans mémorisent le dernier état
            // ENREGISTRÉ pour ne pas reposter un état fantôme. Rendre un objet les ferait
            // avancer sur une écriture qui n'a jamais eu lieu.
            return null
          }
          // Story backlog-admin-06 (AC10), conflit de version : les clés sont exposées par
          // `dernierConflit()`. Story backlog-admin-14b (AC9b) : le message nomme les réglages en
          // conflit, par le toast et par `dernierEchec()`, que le brouillon tient dans la `SaveBar`
          // tant que l'admin n'a pas agi (ce hook ne peut lire `previewCharge`, rideau D).
          if (res.status === 409 && code === 'conflit_version') {
            const cles = (err as { cles?: unknown }).cles
            conflitRef.current = Array.isArray(cles) ? cles.filter((c): c is string => typeof c === 'string') : []
            return echouer(messageConflitVersion(libellesSections(conflitRef.current)))
          }
          // ⛔ **Le message du serveur DOIT atteindre l'admin, sinon un refus « bruyant » est
          //    muet là où il compte** (revue adverse 2026-09-13, story backlog-images-admin-config).
          // ⚠️ Mais seuls les refus que le serveur sait nommer passent : 401 (session expirée),
          //    422 (la clé, le champ). Tout le reste (CSRF, 400 internes, 500) prend le filet :
          //    jamais un libellé interne, jamais le texte brut d'une exception PostgreSQL.
          return echouer(messageEchecEcriture(res.status, err))
        }
        const result = (await res.json()) as ResultatLot
        if (!silencieux) showToast(MESSAGE_SUCCES_ENREGISTREMENT, false)
        return result
      } catch {
        // Panne de transport (`TypeError: Failed to fetch`), réponse 200 illisible : un message
        // technique en anglais ne s'affiche jamais, le filet demande l'heure exacte.
        return echouer(MESSAGE_FILET_ENREGISTREMENT)
      } finally {
        const after = new Set(savingKeysRef.current)
        for (const c of changes) after.delete(c.key)
        savingKeysRef.current = after
        setSavingKeys(new Set(after))
      }
    },
    [showToast, enregistrerDansCharge] // savingKeys retiré des deps — on utilise le ref pour la garde
  )

  /**
   * Un lot d'UNE clé (story backlog-admin-06, AC8). Signature et retour inchangés pour les douze
   * écrans qui l'appellent ; identité stable tant que `saveMany` l'est.
   */
  const save = useCallback(
    async (key: AdminConfigKey, data: unknown, options?: SaveOptions): Promise<{ updated_at: Date } | null> => {
      const r = await saveMany([{ key, data, options }], { silencieux: options?.silencieux })
      return r ? { updated_at: r.updated_at?.[key] as unknown as Date } : null
    },
    [saveMany]
  )

  const isSaving = useCallback(
    (key: AdminConfigKey) => savingKeys.has(key),
    [savingKeys]
  )

  const dernierRefusSandbox = useCallback(() => refusSandboxRef.current, [])
  const dernierConflit = useCallback(() => conflitRef.current, [])
  const dernierEchec = useCallback(() => echecRef.current, [])
  const dernierCodeEchec = useCallback(() => codeEchecRef.current, [])

  const ouvrirPreview = useCallback(async (cible?: CibleApercu): Promise<boolean> => {
    if (typeof window === 'undefined') return false
    const origine = window.location.origin
    const entrees = lireEntrees()
    // Story backlog-bac-a-sable-admin-13 (partie D) : le thème stocké, comme le bandeau.
    const themeStocke = entrees.has('theme') ? await lireThemeStocke() : null
    const charge = await construireChargePreview(entrees, origine, { ...(cible ? { chemin: cible.chemin } : {}), themeStocke })
    if (cible) {
      // Sans charge, la page nue : `?preview=` est inerte hors bac à sable, et l'onglet ouvert au
      // clic ne reste jamais vide. Un chemin refusé (`cheminApercu`) vise la racine.
      // preview-lien-exempt: l'URL est PRODUITE par le bac à sable et porte DÉJÀ sa charge (ou rien
      // hors bac à sable) ; la décorer une seconde fois poserait un `preview` en DOUBLON (BAS-1bis, D3).
      cible.onglet.location.href = charge.url ?? `${origine}${cheminApercu(cible.chemin)}`
      return charge.url !== null
    }
    if (!charge.url) return false
    // preview-lien-exempt: l'URL est PRODUITE par le bac à sable et porte DÉJÀ sa charge, comme
    // dans `SandboxBanner` ; la décorer une seconde fois poserait un `preview` en DOUBLON, que le
    // middleware refuse en bloc (BAS-1bis, D3).
    window.open(charge.url, '_blank', 'noopener')
    return true
  }, [lireEntrees, lireThemeStocke])

  return {
    save,
    saveMany,
    notify: showToast,
    toast,
    isSaving,
    dernierRefusSandbox,
    dernierConflit,
    dernierEchec,
    dernierCodeEchec,
    sandbox,
    ouvrirPreview,
  }
}
