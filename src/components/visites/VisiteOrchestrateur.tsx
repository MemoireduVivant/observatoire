// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * L'orchestrateur d'une visite en cours, story `backlog-visites-1-moteur` (D1-3, D1-11 à D1-16).
 *
 * Chargé par `import()` depuis l'amorce, et seulement quand une visite est en cours. Il charge le
 * contenu de l'instance, pilote la machine d'étapes, cherche l'ancre, branche l'attente, affiche
 * la bulle par l'interface `RenduEtiquette`, et tient la progression de l'onglet.
 *
 * Une étape `carte` (story `backlog-visites-2-cartes`, D2-2) n'est PAS une bulle : la bulle est
 * masquée, et `CarteVisite` est montée dans un portail. ⛔ Jamais les deux à la fois : deux couches
 * modales se disputeraient le focus et l'Échap. La carte porte son propre Échap.
 *
 * ⚠️ `useSearchParams` est sans risque ICI, contrairement au RootLayout (`layout.tsx`) : ce
 * composant n'est jamais rendu côté serveur (l'amorce rend `null` au premier rendu, et ne le monte
 * qu'après un `import()` client).
 *
 * ⛔ La visite OBSERVE le store, elle n'y écrit pas. Toute navigation passe par `avecPreviewHref`.
 * Deux exceptions, par les actions du store et jamais par `setState` (story
 * `backlog-visites-4-etat-visiteur`) : le toast d'abandon (`notify`), et « Recommencer pour le
 * visiteur suivant », qui remet le poste à zéro (`@/lib/visites/recommencer`).
 *
 * **L'état du visiteur** (même story, version légère du cadrage §11) : ce que le visiteur a fait
 * lui appartient. À la fin, « Explorer librement l’observatoire » (défaut) ou « Revenir à ma vue de départ » ; à
 * l'abandon, rien n'est défait et un toast le dit. Revenir est un chargement COMPLET de la vue de
 * départ : un `router.push` vers la même adresse garderait les filtres posés pendant la visite (le
 * territoire ne les écrit pas dans l'adresse), alors qu'un store neuf plus l'adresse rendent
 * exactement la vue d'avant, filtres d'un lien partagé compris (`applyFiltersFromURL`).
 *
 * **L'étape résultat** (story `backlog-visites-10-etape-resultat`) : une étape qui porte `pret`
 * passe d'abord par la phase `preparation`. Aucune bulle n'y est affichée (D10-6) ; l'orchestrateur
 * attend que la page ait peint le changement (`attendrePeint`), puis cherche la cible comme pour
 * toute étape. Démontée ou changée d'étape entre-temps, l'attente est annulée et n'affiche rien.
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { usePreviewHref } from '@/components/PreviewProvider'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useGabarit } from '@/hooks/useGabarit'
import { useAppStore } from '@/store/useAppStore'
import { useAccordeonStore } from '@/store/accordeonStore'
import { chargerVisites } from '@/content/visites'
import { resoudreParcours } from '@/lib/visites/liaisons'
import { ETAT_INITIAL, etapeCourante, transition } from '@/lib/visites/machine'
import { estEtroit, etapeSelonGabarit } from '@/lib/visites/gabarit'
import { brancherAttente, creerEmetteur, routeAtteinte } from '@/lib/visites/attentes'
import { ATTRIBUTS_OBSERVES, attendreCible, choisirCible, memeChoix, type ChoixCible } from '@/lib/visites/cible'
import { echapPourLaVisite } from '@/lib/visites/echap'
import { defilerJusquA } from '@/lib/visites/defilement'
import { attendrePeint } from '@/lib/visites/attendrePeint'
import { sourceDuSignal } from '@/lib/visites/signauxPret'
import { abonnerCartePeinte, lireCartePeinte } from '@/lib/cartePeinte'
import { bulleDepuisEtape, type FabriqueRendu, type RappelsRendu } from '@/lib/visites/rendu'
import type { Etape } from '@/lib/visites/types'
import { ecrireProgression, effacerProgression, noterVisiteFaite, type Progression } from '@/lib/visites/amorce'
import { hrefRecommencer, recommencer } from '@/lib/visites/recommencer'
import { CALME_CIBLE_MS, DELAI_ANCRE_MS, DELAI_CIBLE_PRETE_MAX_MS, DELAI_RELANCE_MS, INTERVALLE_ROUTE_MS, LIBELLE_REVENIR, MESSAGE_VISITE_QUITTEE } from '@/lib/visites/constantes'
import { attendreCiblePrete } from '@/lib/visites/ciblePrete'
import { prechargerDonnees } from '@/lib/visites/prechargement'
import { creerRenduDriver } from './renduDriver'
import CarteVisite, { type ActionCarte } from './CarteVisite'

const session = () => window.sessionStorage
const local = () => window.localStorage
/** L'adresse courante, telle que l'attente `route` la lit. */
const routeCourante = () => ({ chemin: window.location.pathname, requete: new URLSearchParams(window.location.search) })
/** L'étape est une bulle qui attendait cette adresse, et on y est (D13-5). */
const routeDeLEtapeAtteinte = (etape: Etape | null) => etape?.forme === 'bulle' && routeAtteinte(etape.attente, routeCourante())

export interface PropsVisiteOrchestrateur {
  instance: string
  progression: Progression
  onFin: () => void
  /** Injectable pour les tests ; par défaut, l'adaptateur driver.js. */
  fabriqueRendu?: FabriqueRendu
  /** Chargement complet d'une page, cible déjà décorée. Injectable pour les tests (jsdom ne navigue pas). */
  naviguerPleinePage?: (href: string) => void
}

export default function VisiteOrchestrateur({
  instance,
  progression,
  onFin,
  fabriqueRendu = creerRenduDriver,
  naviguerPleinePage,
}: PropsVisiteOrchestrateur) {
  const [etat, envoyer] = useReducer(transition, ETAT_INITIAL)
  const [relance, setRelance] = useState(false)
  const [annonce, setAnnonce] = useState('')
  // Ce que la bulle désigne, choisi en direct (`cible.ts`) : la cible, l'ouvreur, ou ce qui ferme
  // la modale posée devant. `null` : rien d'atteignable, la bulle est centrée.
  const [choix, setChoix] = useState<ChoixCible | null>(null)
  const choixRef = useRef<ChoixCible | null>(null)
  choixRef.current = choix
  const dernierGeste = useRef(0)
  const onFinRef = useRef(onFin)
  onFinRef.current = onFin
  // L'adresse de départ du stand (liaison `recommencer`), connue au chargement du contenu.
  const [hrefStand, setHrefStand] = useState<string | null>(null)
  // « Recommencer » a eu lieu : la page s'en va, plus rien ne s'écrit (ni progression, ni marque).
  const remiseAZero = useRef(false)
  const retour = progression.retour

  const router = useRouter()
  const avecPreviewHref = usePreviewHref()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const mouvementReduit = usePrefersReducedMotion()
  const gabarit = useGabarit()
  // Sous 1024 px, l'élément du bureau peut vivre dans un tiroir : l'étape prend son `ancrePetit` (D3-3).
  // La bulle y devient aussi une feuille pleine largeur, sans flèche (story `backlog-visites-8-habillage`,
  // D8-5) : une infobulle de 320 px ne tient pas à côté de sa cible sur une tablette.
  const etroit = estEtroit(gabarit)

  const naviguerRef = useRef<(href: string) => void>(() => {})
  naviguerRef.current = (href: string) => {
    if (naviguerPleinePage) naviguerPleinePage(avecPreviewHref(href))
    else window.location.assign(avecPreviewHref(href))
  }

  const emetteurRoute = useMemo(creerEmetteur, [])
  const emetteurJaiVu = useMemo(creerEmetteur, [])

  // Le rendu suit le mouvement réduit et le gabarit ; le précédent est détruit à chaque changement.
  const rendu = useMemo(() => fabriqueRendu({ mouvementReduit, petit: etroit }), [fabriqueRendu, mouvementReduit, etroit])
  useEffect(() => () => rendu.detruire(), [rendu])

  // 1. Le contenu de l'instance et le parcours demandé, liaisons résolues.
  useEffect(() => {
    let vivant = true
    void chargerVisites(instance).then((visites) => {
      if (!vivant) return
      const brut = visites?.parcours.find((p) => p.id === progression.parcours)
      const parcours = visites && brut ? resoudreParcours(brut, visites.liaisons) : null
      if (!visites || !parcours) {
        effacerProgression(session)
        onFinRef.current()
        return
      }
      setHrefStand(hrefRecommencer(visites.liaisons))
      envoyer({ type: 'demarrer', parcours, index: progression.etape })
    }).catch(() => {
      // Contenu indisponible (réseau, déploiement) : la visite s'arrête, la page reste intacte.
      if (!vivant) return
      effacerProgression(session)
      onFinRef.current()
    })
    return () => {
      vivant = false
    }
  }, [instance, progression.parcours, progression.etape])

  // 2. La progression de l'onglet, et la fin. Un abandon ne défait rien, et le dit (D4-3).
  useEffect(() => {
    if (remiseAZero.current) return
    if (etat.phase === 'preparation' || etat.phase === 'recherche' || etat.phase === 'etape') {
      ecrireProgression(session, {
        parcours: etat.parcours.id,
        etape: etat.index,
        demarreeLe: progression.demarreeLe,
        ...(retour ? { retour } : {}),
      })
    } else if (etat.phase === 'terminee' || etat.phase === 'quittee') {
      if (etat.phase === 'terminee') noterVisiteFaite(local, etat.parcours.id)
      effacerProgression(session)
      rendu.detruire()
      if (etat.phase === 'quittee') {
        useAppStore.getState().notify({
          type: 'info',
          message: MESSAGE_VISITE_QUITTEE,
          duration: 5000,
          ...(retour ? { action: { libelle: LIBELLE_REVENIR, surClic: () => naviguerRef.current(retour) } } : {}),
        })
      }
      onFinRef.current()
    }
  }, [etat, progression.demarreeLe, retour, rendu])

  // « Recommencer pour le visiteur suivant » (D4-5) : poste remis à zéro, puis l'adresse du stand.
  const recommencerRef = useRef(() => {})
  recommencerRef.current = () => {
    if (!hrefStand || remiseAZero.current) return
    remiseAZero.current = true
    rendu.detruire()
    recommencer(hrefStand, { store: useAppStore, session, local, document, naviguer: naviguerRef.current })
    onFinRef.current()
  }

  const index = etat.phase === 'preparation' || etat.phase === 'recherche' || etat.phase === 'etape' ? etat.index : -1
  const etapeBrute = etapeCourante(etat)

  // Story `backlog-bandeau-5` (D5-12) : sur une page en accordéon (disposition `lateral`), une carte
  // d'une section fermée n'est pas montée, et l'étape qui la vise ne trouverait jamais sa cible. Le
  // temps de la visite, toutes les sections sont montées et visibles (le même compteur que l'export) ;
  // la fin, l'abandon ou le démontage les relâchent.
  const visiteEnCours = index !== -1
  const accordeonActif = useAccordeonStore((s) => s.actif)
  useEffect(() => {
    if (!visiteEnCours || !accordeonActif) return
    useAccordeonStore.getState().monterTout()
    return () => useAccordeonStore.getState().relacher()
  }, [visiteEnCours, accordeonActif])
  const etape = useMemo(() => (etapeBrute ? etapeSelonGabarit(etapeBrute, etroit) : null), [etapeBrute, etroit])

  // 2 bis. La préparation d'une étape résultat (D10-2, D10-6) : la bulle du geste est retirée, la
  //        navigation d'un « Passer » a lieu ici (une seule fois), puis la page doit avoir peint le
  //        changement. Le délai de secours tranche si le signal n'arrive pas.
  const allerPreparation = etat.phase === 'preparation' ? etat.aller : undefined
  useEffect(() => {
    if (etat.phase !== 'preparation' || etapeBrute?.forme !== 'bulle' || !etapeBrute.pret) return
    rendu.masquer()
    setChoix(null)
    if (allerPreparation) router.push(avecPreviewHref(allerPreparation))
    const controleur = new AbortController()
    const source = sourceDuSignal(etapeBrute.pret, {
      store: useAppStore,
      cartePeinte: { lire: lireCartePeinte, abonner: abonnerCartePeinte },
    })
    void attendrePeint(source, { signal: controleur.signal }).then(() => envoyer({ type: 'pret' }))
    return () => controleur.abort()
    // La clé est (phase, index, aller), comme pour la recherche.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etat.phase, index, allerPreparation, rendu])

  // 3. Recherche de la cible (après la navigation d'un « Passer » avec `siPasse`).
  const aller = etat.phase === 'recherche' ? etat.aller : undefined
  useEffect(() => {
    if (etat.phase !== 'recherche' || !etapeBrute || etapeBrute.forme !== 'bulle') return
    rendu.masquer()
    setChoix(null)
    if (aller) router.push(avecPreviewHref(aller))
    // D13-6 : rien à montrer sous 1024 px, l'étape est passée sans bulle ni aveu.
    if (etroit && etapeBrute.auLargeSeulement) {
      envoyer({ type: 'passer' })
      return
    }
    let actif = true
    const visee = etapeBrute
    // Une carte d'une liste virtualisée n'est montée que près de la fenêtre (D6-5) : la liste
    // défile jusqu'à elle pendant que la cible est attendue. L'attente la voit apparaître.
    const defilement =
      visee.dansListe && visee.ancre
        ? defilerJusquA(
            { liste: visee.dansListe, ancre: visee.ancre, cle: visee.cle },
            // Le même trajet que la bulle (story `backlog-visites-9-trajet`, D9-7).
            { delaiMs: DELAI_ANCRE_MS, etroit, mouvementReduit },
          )
        : null
    // À l'entrée, le visiteur n'est pas en chemin : un ouvreur recouvert fait désigner ce qui ferme.
    const { promesse, annuler } = attendreCible(() => choisirCible(document, visee, etroit, undefined, { fermerDevantOuvreur: true }), {
      delaiMs: DELAI_ANCRE_MS,
    })
    // Story `backlog-visites-13` (retours du 2026-10-30) : la bulle n'arrive qu'une fois la cible
    // chargée (`ciblePrete.ts`). Elle attendait la seule présence de l'ancre, et pointait sur la page
    // du parc des graphiques pas encore dessinés. La cible seule, jamais ses cadres (`cadrer`) :
    // La bulle paraît dès que SON graphique est dessiné, sans attendre les voisins.
    let pretAttente: { annuler: () => void } | null = null
    void promesse.then(async (c) => {
      if (!actif) return
      if (c?.el) {
        const attente = attendreCiblePrete([c.el], { calmeMs: CALME_CIBLE_MS, maxMs: DELAI_CIBLE_PRETE_MAX_MS })
        pretAttente = attente
        await attente.promesse
        if (!actif) return
      }
      setChoix(c)
      envoyer({ type: c ? 'ancreTrouvee' : 'ancreIntrouvable' })
    })
    return () => {
      actif = false
      annuler()
      pretAttente?.annuler()
      defilement?.annuler()
    }
    // `etat` entier changerait à chaque rendu de la même étape : la clé est (phase, index, aller, etroit).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etat.phase, index, aller, rendu, etroit])

  // 3 bis. La cible suivie en direct (story `backlog-visites-5-v1-pnr`) : une feuille qui s'ouvre
  //        devant elle, un tiroir qui la découvre, la cible qui apparaît enfin. Une réévaluation
  //        par image au plus. Rien d'atteignable : la bulle reste où elle est (le visiteur est en
  //        chemin), sauf si l'élément désigné a quitté la page : la cible est alors recherchée.
  useEffect(() => {
    if (etat.phase !== 'etape' || !etapeBrute || etapeBrute.forme !== 'bulle') return
    const visee = etapeBrute
    let image = 0
    const reevaluer = () => {
      image = 0
      // Déjà en train de refermer (un panneau, puis le tiroir) : on continue, sans repasser par la
      // règle « en chemin », qui laisserait la bulle sur un « Retour » disparu.
      const c = choisirCible(document, visee, etroit, undefined, { fermerDevantOuvreur: choixRef.current?.raison === 'fermer' })
      if (c) {
        if (!memeChoix(choixRef.current, c)) setChoix(c)
      } else if (choixRef.current?.el && !choixRef.current.el.isConnected) {
        // Story `backlog-visites-13-retours-2026-10-29` (D13-5) : la cible part avec la page que
        // l'étape demandait de quitter. L'étape est faite, son attente `route` (relue toutes les
        // 300 ms) la remplit ; la rechercher attendrait 8 s une cible restée sur l'ancienne page.
        if (!routeDeLEtapeAtteinte(visee)) envoyer({ type: 'rechercher', index: etat.index })
      }
    }
    const planifier = () => {
      if (!image) image = requestAnimationFrame(reevaluer)
    }
    const observateur = new MutationObserver(planifier)
    observateur.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ATTRIBUTS_OBSERVES,
    })
    window.addEventListener('resize', planifier)
    return () => {
      observateur.disconnect()
      window.removeEventListener('resize', planifier)
      if (image) cancelAnimationFrame(image)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etat.phase, index, etroit])

  // 3 ter. Story `backlog-visites-13` (retours du 2026-10-30) : l'étape affichée demande d'avance les
  //        données de la page où la visite va (`prechargement.ts`), pendant que le visiteur lit.
  const precharger = etat.phase === 'etape' && etapeBrute?.forme === 'bulle' ? etapeBrute.precharger : undefined
  useEffect(() => {
    if (precharger) void prechargerDonnees(precharger)
  }, [precharger])

  // 4. L'attente de l'étape : branchée à l'entrée, LIBÉRÉE à la sortie (sinon deux étapes d'un coup).
  useEffect(() => {
    if (etat.phase !== 'etape' || !etape || etape.forme !== 'bulle') return
    return brancherAttente(
      etape.attente,
      {
        document,
        store: useAppStore,
        route: {
          courante: routeCourante,
          // Le routeur ne voit pas toutes les réécritures d'adresse (`INTERVALLE_ROUTE_MS`) : elle est
          // aussi relue à intervalle, seulement tant que l'attente est branchée.
          abonner: (rappel) => {
            const desabonner = emetteurRoute.abonner(rappel)
            const minuterie = setInterval(rappel, INTERVALLE_ROUTE_MS)
            return () => {
              desabonner()
              clearInterval(minuterie)
            }
          },
        },
        jaiVu: emetteurJaiVu,
      },
      () => envoyer({ type: 'attenteRemplie' }),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etat.phase, index, etroit])

  // 5. « Passer » mis en avant après 20 s sur la même étape.
  useEffect(() => {
    setRelance(false)
    if (etat.phase !== 'etape') return
    const t = setTimeout(() => setRelance(true), DELAI_RELANCE_MS)
    return () => clearTimeout(t)
  }, [etat.phase, index])

  // 6. La bulle, et son annonce polie. Une carte masque la bulle : elle est rendue plus bas.
  useEffect(() => {
    if (etat.phase !== 'etape' || !etape) return
    if (etape.forme === 'carte') {
      rendu.masquer()
      setAnnonce(`Visite guidée : ${etape.titre}`)
      return
    }
    if (etapeBrute?.forme !== 'bulle') return
    const boutonAller = etapeBrute.bouton?.aller
    // Une bulle sans ancre est centrée par nature (D6-4) : ce n'est pas un élément introuvable.
    // ⛔ Elle ne passe pas par la recherche, donc `choix` est encore celui de l'étape d'avant (une
    // cible souvent retirée du DOM par son geste) : il est ignoré, jamais transmis au rendu.
    const sansCible = etat.cible === 'aucune'
    const choixEtape = sansCible ? null : choix
    const bulle = bulleDepuisEtape(etapeBrute, {
      introuvable: !sansCible && choixEtape === null,
      raison: choixEtape?.raison,
      etroit,
      relance,
      numero: etat.index + 1,
      total: etat.parcours.etapes.length,
      lieux: etat.parcours.lieux,
    })
    // Anti-rebond : un double clic ne doit pas sauter l'étape suivante, apparue au même endroit.
    const antiRebond = (action: () => void) => () => {
      const maintenant = Date.now()
      if (maintenant - dernierGeste.current < 500) return
      dernierGeste.current = maintenant
      action()
    }
    const rappels: RappelsRendu = {
      passer: antiRebond(() => envoyer({ type: 'passer' })),
      quitter: () => envoyer({ type: 'quitter' }),
      jaiVu: antiRebond(() => emetteurJaiVu.emettre()),
      // D6-4 : la visite ramène le visiteur où l'étape suivante l'attend, et l'étape est faite.
      ...(boutonAller !== undefined
        ? {
            bouton: antiRebond(() => {
              router.push(avecPreviewHref(boutonAller))
              envoyer({ type: 'attenteRemplie' })
            }),
          }
        : {}),
      ...(hrefStand ? { recommencer: () => recommencerRef.current() } : {}),
    }
    rendu.afficher(bulle, choixEtape?.el ?? null, rappels)
    setAnnonce(`Visite guidée, étape ${bulle.numero} sur ${bulle.total} : ${bulle.titre}`)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etat.phase, index, choix, relance, rendu, etroit])

  // 7. Échap quitte (D1-12), depuis la bulle seulement (`echapPourLaVisite`) : dans la page, Échap
  //    ferme ce que la page a ouvert. Sur une carte, c'est la carte qui l'écoute (modale).
  const surCarte = etat.phase === 'etape' && etape?.forme === 'carte'
  useEffect(() => {
    if (etat.phase !== 'preparation' && etat.phase !== 'recherche' && etat.phase !== 'etape') return
    if (surCarte) return
    const surTouche = (e: KeyboardEvent) => {
      if (echapPourLaVisite(e, document)) envoyer({ type: 'quitter' })
    }
    document.addEventListener('keydown', surTouche)
    return () => document.removeEventListener('keydown', surTouche)
  }, [etat.phase, surCarte])

  // 8. Les changements de route nourrissent les attentes `route`, et une cible disparue avec la
  //    page est recherchée de nouveau.
  const requete = searchParams?.toString() ?? ''
  useEffect(() => {
    emetteurRoute.emettre()
    // D13-5 : `emettre` vient peut-être de remplir l'étape (attente `route`) ; `etat` est encore
    // celui d'avant. `rechercher` porte l'index : une relance en retard est ignorée par la machine.
    if (etat.phase === 'etape' && choix?.el && !choix.el.isConnected && !routeDeLEtapeAtteinte(etapeBrute)) {
      envoyer({ type: 'rechercher', index: etat.index })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, requete])

  // 8 bis. Le gabarit bascule pendant une étape (rotation, fenêtre redimensionnée) : l'élément
  //        visé n'est plus le même, il est recherché de nouveau.
  const etroitPrecedent = useRef(etroit)
  useEffect(() => {
    if (etroitPrecedent.current === etroit) return
    etroitPrecedent.current = etroit
    if (etat.phase === 'etape' && etapeBrute?.forme === 'bulle' && etapeBrute.ancrePetit) {
      envoyer({ type: 'rechercher', index: etat.index })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [etroit])

  // 9. Les gestes d'une carte. « Quitter » sur la carte de récompense TERMINE la visite : le
  //    visiteur est arrivé au bout, elle est notée faite. De même « Explorer librement l’observatoire » et
  //    « Revenir à ma vue de départ », qui charge en plus la vue de départ (D4-2).
  const variante = surCarte && etape?.forme === 'carte' ? etape.variante : null
  const surActionCarte = useCallback(
    (action: ActionCarte) => {
      if (action === 'recommencer') {
        recommencerRef.current()
        return
      }
      if (action === 'garder' || action === 'revenir') {
        envoyer({ type: 'terminer' })
        if (action === 'revenir' && retour) naviguerRef.current(retour)
        return
      }
      if (action === 'quitter') {
        envoyer({ type: variante === 'recompense' ? 'terminer' : 'quitter' })
        return
      }
      const maintenant = Date.now()
      if (maintenant - dernierGeste.current < 500) return
      dernierGeste.current = maintenant
      envoyer({ type: 'attenteRemplie' })
    },
    [variante, retour],
  )

  return (
    <>
      <div role="status" aria-live="polite" className="sr-only">
        {annonce}
      </div>
      {surCarte && etape?.forme === 'carte' && (
        <CarteVisite
          key={etape.id}
          carte={etape}
          mouvementReduit={mouvementReduit}
          onAction={surActionCarte}
          vueDeDepart={Boolean(retour)}
          recommencer={hrefStand !== null}
        />
      )}
    </>
  )
}
