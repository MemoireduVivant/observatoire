// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Story `backlog-bac-a-sable-admin-4-partage` (BAS-4, D3) — **l'accumulateur du bac à sable.**
 *
 * Ce que le visiteur vient de régler, en mémoire, dans son onglet, et **nulle part ailleurs**.
 *
 * ## Pourquoi il vit dans le LAYOUT et pas dans une page
 *
 * Les 10 écrans ouverts par BAS-3 sont atteints par navigation **douce** (`AdminSidebar`) : un
 * état de layout survit, un état de page non. C'est exactement ce qui permet de régler la
 * couleur sur `/admin/couleurs`, puis les couches sur `/admin/carte`, et de repartir avec **un
 * seul** lien portant les deux (AC2).
 *
 * ## ⛔ AUCUNE PERSISTANCE — ni cookie, ni `localStorage`, ni `sessionStorage`, ni base (AC10)
 *
 * C'est la doctrine du lot (décision 1 de BAS-0, qui a déjà refusé le cookie pour le transport)
 * et c'est aussi ce que le bandeau **promet au visiteur** : « rien n'est enregistré, votre
 * configuration ne vit que dans l'adresse de cette page ». Une persistance, même bien
 * intentionnée, rendrait cette phrase fausse — et un aveu faux coûte plus qu'une fonction
 * manquante. L'accumulateur meurt avec l'onglet, et c'est le comportement voulu. Une garde
 * statique le vérifie (`previewChargeCablage.test.ts`).
 *
 * ## ⚠️ Dégradation hors provider OBLIGATOIRE
 *
 * `useAdminConfig` est consommé par 13+ écrans et **mocké dans autant de fichiers de tests**.
 * Le contexte porte donc une valeur par défaut **inerte** (`enregistrer` = no-op, `entrees`
 * vide) et le hook ne lève JAMAIS l'absence de provider — sinon cette story casserait une suite
 * qu'elle ne touche pas. Même discipline que `PreviewProvider` (BAS-1bis, D11), pour la même
 * raison : un contexte de commodité ne doit pas devenir une dépendance dure.
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { publierCollecteNonPortable } from '@/lib/sandboxNonPortable'
import { loadAdminConfig } from '@/lib/data/admin'

interface SandboxCharge {
  /**
   * Enregistre une section COMPLÈTE, dernière écriture gagnante par clé.
   *
   * ## ⚠️ `fusionner` — story BAS-10 (D2, AC11)
   *
   * Les clés d'API **logiques** (`features_fiche`, `features_especes`, `features_annee_debut`,
   * `features_territoire`, `kpi_placement_surface`) postent un **fragment**, jamais la section : l'écriture réelle est
   * un `jsonb_set` path-scopé. Le point de capture les traduit en (clé réelle, fusion) et passe
   * ici la fusion, que le provider applique **sur la valeur déjà accumulée, lue par une ref**
   * (un setter fonctionnel jusqu'à la story backlog-admin-10), sans faire entrer `entrees` dans
   * les dépendances de `save` (ce qui ferait changer son identité à chaque enregistrement, et
   * boucler les écrans qui la mettent en dépendance d'un `useEffect`).
   *
   * ⛔ Sans elle, deux écritures de `features` dans la même session se remplaceraient l'une
   * l'autre : le prospect règle les toggles de fiche, puis le panneau « À propos », et le
   * premier réglage disparaît de son lien sans un mot.
   */
  enregistrer: (
    cle: string,
    valeur: unknown,
    fusionner?: (base: unknown) => unknown
  ) => void
  /** Ce que le visiteur a réglé, dans l'ordre de première écriture. */
  entrees: ReadonlyMap<string, unknown>
  /**
   * Le même accumulateur, lu À L'INSTANT (story backlog-admin-10, AC8) : `entrees` est un état
   * React, il ne voit une capture qu'au rendu suivant. « Prévisualiser » capture puis fabrique le
   * lien dans la même continuation, d'où ce getter.
   */
  lireEntrees: () => ReadonlyMap<string, unknown>
  /**
   * Le thème que la BASE stocke, lu une fois par onglet (story `backlog-bac-a-sable-admin-13`,
   * partie D) : l'encodeur en a besoin pour dire `null` d'un champ que le visiteur a retiré
   * (« Automatique », « Rétablir… »). Seules les deux portes qui fabriquent le lien l'appellent, et
   * seulement quand la charge porte `theme`.
   *
   * ⚠️ Ce n'est PAS la « configuration relue » que BAS-4 interdit comme SOURCE de la charge : aucune
   * valeur n'en voyage, elle ne dit que quels champs existent en base. ⛔ Lu ici, jamais par un écran
   * (rideau D de `previewChargeCablage.test.ts`). Illisible : `null`, aucun retrait ne voyage (le
   * comportement d'avant la story), et la lecture suivante réessaie.
   */
  lireThemeStocke: () => Promise<unknown>
  /**
   * Sommes-nous dans le bac à sable ? — story BAS-7.
   *
   * ⚠️ La valeur vient du **serveur** (`estSandboxAnonyme`, calculée par le layout admin), jamais
   * d'une déduction côté client : `SANDBOX_ADMIN_ENABLED` n'est pas exposée au navigateur, et elle
   * ne doit pas l'être. Défaut `false` hors provider — le sens sûr, celui qui n'affiche rien.
   */
  sandbox: boolean
}

const ENTREES_VIDES: ReadonlyMap<string, unknown> = new Map()

/**
 * ⛔ Valeur par défaut **inerte**, jamais `null` : un `useContext` qui exigerait un provider
 * ferait planter les écrans rendus hors arbre (tests, rendus isolés) et n'apporterait rien —
 * l'absence de provider signifie simplement « pas de bac à sable ici ».
 */
const SandboxChargeContext = createContext<SandboxCharge>({
  enregistrer: () => {},
  entrees: ENTREES_VIDES,
  lireEntrees: () => ENTREES_VIDES,
  lireThemeStocke: async () => null,
  sandbox: false,
})

export function SandboxChargeProvider({
  children,
  sandbox = false,
}: {
  children: React.ReactNode
  sandbox?: boolean
}) {
  const [entrees, setEntrees] = useState<ReadonlyMap<string, unknown>>(ENTREES_VIDES)
  // Story backlog-admin-10 (AC8) : le MIROIR SYNCHRONE de l'accumulateur. « Prévisualiser » capture
  // le brouillon puis fabrique le lien dans la même continuation : l'état React, lui, ne serait
  // relu qu'au rendu suivant, et le lien porterait l'avant-dernier réglage.
  const entreesRef = useRef<ReadonlyMap<string, unknown>>(ENTREES_VIDES)

  // ⚠️ Référence STABLE (`useCallback` sans dépendance, lecture par la ref). `save` de
  // `useAdminConfig` la prend en dépendance de son propre `useCallback` : une fonction
  // recréée à chaque rendu ferait changer l'identité de `save` à chaque rendu, et les écrans
  // qui la mettent en dépendance d'un `useEffect` boucleraient.
  const enregistrer = useCallback(
    (cle: string, valeur: unknown, fusionner?: (base: unknown) => unknown) => {
      const precedent = entreesRef.current
      // ⚠️ **La fusion PRÉCÈDE la copie, et l'ordre compte** (BAS-10). Elle part de la valeur
      // déjà accumulée — déjà copiée, donc sûre — ou, à défaut, de l'état de l'écran, dont
      // elle ne fait qu'un spread de surface : ses SOUS-OBJETS resteraient partagés avec le
      // state du composant. Cloner le RÉSULTAT ferme cette seconde fuite.
      //
      // ⚠️ Depuis la story backlog-admin-10, le calcul est SYNCHRONE (il lit la ref, plus un
      // setter fonctionnel exécuté au rendu suivant) : la fenêtre que la revue adverse du
      // 2026-09-12 avait relevée entre le `await save(...)` et ce rendu est refermée ici aussi.
      // Les valeurs que `fusionner` capture restent figées **au point d'appel** par
      // `traduireCleLogique` (`copieSure`) : deux défenses valent mieux qu'une.
      // ⚠️ Le repli du `catch` ci-dessous ré-ouvre l'aliasing qu'on ferme ici : c'est assumé,
      // un crash du layout admin coûterait plus cher.
      const brut = fusionner ? fusionner(precedent.get(cle)) : valeur
      // ⛔ **Une COPIE, jamais la référence de l'écran** (correctif de revue adverse, 2026-09-04).
      // L'accumulateur est le témoin de « ce que l'écran vient de POSTER ». Un écran qui mute son
      // objet de state en place après le refus — patron courant avec un state d'objet stable —
      // ferait autrement voyager dans le lien une valeur que le POST n'a jamais portée, et le
      // bandeau annoncerait un réglage pour un autre. `structuredClone` peut lever sur ce qu'il ne
      // sait pas cloner (fonction, `Symbol`) : un payload d'écran n'en porte jamais, mais un crash
      // du layout admin coûterait plus que l'aliasing qu'on évite, donc on replie.
      let copie: unknown
      try {
        copie = structuredClone(brut)
      } catch {
        copie = brut
      }
      const suivant = new Map(precedent)
      suivant.set(cle, copie)
      entreesRef.current = suivant
      setEntrees(suivant)
    },
    []
  )

  /** L'accumulateur à l'instant de l'appel, captures de la continuation en cours comprises. */
  const lireEntrees = useCallback(() => entreesRef.current, [])

  // Une lecture par onglet : en bac à sable la base ne bouge jamais (les écritures sont refusées).
  const themeStockeRef = useRef<Promise<unknown> | null>(null)
  const lireThemeStocke = useCallback(() => {
    themeStockeRef.current ??= loadAdminConfig().then(
      (d) => d.config.theme ?? null,
      () => {
        themeStockeRef.current = null
        return null
      },
    )
    return themeStockeRef.current
  }, [])

  // ⛔ **PENDANT LE RENDU, JAMAIS DANS UN `useEffect`** — story BAS-11 (D3), même geste et même
  // justification que `publierPreviewCourant` dans `PreviewProvider` (BAS-2, D3).
  //
  // La couche de données (`src/lib/data/admin.ts`) n'est **pas** un composant React : elle ne
  // peut pas consommer ce contexte, et trois de ses appelants ne sont pas non plus des
  // composants. La valeur est donc publiée dans un `let` de module, lu sans contexte par le
  // point où le refus du bac à sable est détecté et typé.
  //
  // ⚠️ Le piège d'ordonnancement est MUET : React exécute les effets **des enfants avant ceux du
  // parent**, et ce provider est le parent des dix écrans ouverts. Une écriture déclenchée par
  // le `useEffect` d'un écran verrait `_collecte` encore à `null`, son marqueur serait perdu, et
  // perdre un marqueur c'est revenir **exactement** au silence que BAS-11 répare : le bandeau
  // annoncerait « Ce lien emporte 2 réglages » sans nommer le troisième, jeté.
  //
  // ⚠️ Idempotent : `enregistrer` est une référence STABLE (`useCallback` sans dépendance), donc
  // tous les rendus — double rendu de StrictMode compris — publient la MÊME valeur.
  publierCollecteNonPortable(enregistrer)

  const valeur = useMemo(
    () => ({ enregistrer, entrees, lireEntrees, lireThemeStocke, sandbox }),
    [enregistrer, entrees, lireEntrees, lireThemeStocke, sandbox],
  )
  return <SandboxChargeContext.Provider value={valeur}>{children}</SandboxChargeContext.Provider>
}

/** L'accumulateur courant — inerte hors provider, jamais une exception. */
export function useSandboxCharge(): SandboxCharge {
  return useContext(SandboxChargeContext)
}
