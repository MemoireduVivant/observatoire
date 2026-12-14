// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Interrupteur du **bac à sable admin** — story `backlog-bac-a-sable-admin-0-transport` (BAS-0).
 *
 * Une instance de démonstration ouvre son back-office sans authentification, pour qu'un
 * prospect vérifie lui-même, en trois minutes, que l'autonomie de paramétrage annoncée est
 * réelle. L'ouverture elle-même est livrée en **BAS-3** : ici le flag est **posé et lu, pas
 * encore agi** (AC6).
 *
 * ⚠️ **Une variable d'environnement, JAMAIS une clé `admin_config`** (décision 3). Le
 * middleware protège `/admin` en **edge runtime, sans accès `pg`** — c'est déjà la raison
 * pour laquelle la gate `mustChangePassword` est faite dans `src/app/admin/layout.tsx` et
 * pas ici. Et c'est heureux : une configuration qui déciderait de sa propre protection
 * serait un cercle. Même discipline qu'`OBS_E2E_BYPASS_SECRET` : **inerte sans la
 * variable**, absente partout sauf sur l'instance de démonstration.
 *
 * ⛔ **AUCUNE garde `NODE_ENV !== 'production'` ici, et c'est DÉLIBÉRÉ (décision 4, AC5).**
 * Le réflexe du dépôt, hérité des flags `BETA_*` (`envBetaFlag`, `src/lib/betaFeatures.ts`),
 * est de rendre un override inerte en production. **Ici ce serait une erreur** :
 * l'instance de démonstration **tourne en production**. La garde rendrait le bac à sable
 * inerte exactement là où il doit vivre. Un futur lecteur verra un « oubli » évident et
 * voudra le corriger : ce commentaire, et le test `sandboxPreviewGardes.test.ts`, existent
 * pour l'en empêcher.
 *
 * ⚠️ **Ce que cela coûte, écrit noir sur blanc** : `SANDBOX_ADMIN_ENABLED` posée par erreur
 * sur une instance servant un tenant réel **ouvre son back-office au monde** dès BAS-3. Il
 * n'y a aucun filet derrière — la défense est de ne pas poser la variable, et les 403 en
 * écriture **côté serveur** que BAS-3 livre dans le même commit.
 *
 * ⛔ Ne JAMAIS préfixer `NEXT_PUBLIC_` : ce serait un flag public lisible par tous.
 */
export const SANDBOX_ADMIN_ENV = 'SANDBOX_ADMIN_ENABLED'

/**
 * Vrai uniquement si la variable vaut `'1'` ou `'true'`.
 *
 * Pas de coercition truthy (même convention qu'`envBetaFlag`) : `SANDBOX_ADMIN_ENABLED=oui`
 * ou `=0` ne l'allume pas. Une valeur inattendue est **ignorée**, jamais interprétée comme
 * un oui — c'est le sens le plus sûr pour un interrupteur qui ouvre un back-office.
 *
 * ⛔ **Accès LITTÉRAL `process.env.SANDBOX_ADMIN_ENABLED`, jamais `process.env[UNE_CONSTANTE]`.**
 * Les bundlers (Next compris, pour le runtime edge du middleware) substituent statiquement la
 * forme littérale et **ne voient pas** l'indexation dynamique : celle-ci rendait `undefined` là
 * où le flag doit vivre, c'est-à-dire en production sur l'instance de démonstration — panne
 * parfaitement muette, et qu'aucun test Vitest ne peut voir (il tourne en Node, pas en edge).
 * La constante `SANDBOX_ADMIN_ENV` reste, mais pour NOMMER la variable (doc, messages), jamais
 * pour la lire.
 */
export function isSandboxAdminEnabled(): boolean {
  const raw = process.env.SANDBOX_ADMIN_ENABLED
  return raw === '1' || raw === 'true'
}

/**
 * Code machine du refus d'écriture du bac à sable — story BAS-3 (D4, AC3, AC13).
 *
 * ⛔ **Il existe parce que le 403 était DÉJÀ pris.** `requireCsrfHeader` (`src/lib/csrf.ts`)
 * renvoie lui aussi un 403, et le client traite tout `!res.ok` par un unique toast « Erreur
 * lors de la sauvegarde ». Sans ce code, BAS-3 livrerait une démonstration où **chaque clic
 * produit un message de panne générique** — l'inverse exact de sa condition d'arrêt.
 *
 * ⚠️ Une constante EXPORTÉE, jamais une chaîne recopiée aux call-sites : elle voyage du
 * middleware et de 5 routes jusqu'à `useAdminConfig` et `postAdminMutation`, et une
 * huitième copie divergerait en silence (le refus redeviendrait une panne anonyme).
 */
export const SANDBOX_LECTURE_SEULE = 'sandbox_lecture_seule'

/**
 * Le message montré au visiteur quand une écriture est refusée (D4, verbatim).
 *
 * ⛔ Rédaction actée en BAS-0 : ne pas improviser de variante, et ne JAMAIS y écrire
 * « tous les réglages sont disponibles », « démonstration complète », « les 32 paramètres »
 * ni « lien permanent » — toute promesse chiffrée ou exhaustive devient fausse à la clé
 * suivante.
 */
export const MESSAGE_REFUS_SANDBOX = 'Bac à sable : rien n’est enregistré.'

/**
 * Vrai pour toute méthode HTTP qui n'est pas une simple lecture.
 *
 * ⚠️ **ALLOW-LIST, jamais deny-list** : on nomme les deux méthodes ouvertes, et tout le reste
 * est refusé — y compris une méthode inconnue, ou celle qu'un framework introduira demain.
 * Une deny-list (`method === 'POST' || …`) laisserait passer la première méthode d'écriture
 * qu'on aurait oublié d'y inscrire, **en silence**, sur un back-office ouvert au monde.
 *
 * `OPTIONS` est classé en écriture délibérément : rien du bac à sable n'en a besoin, et le
 * refuser ne coûte rien (AC3 : « toute méthode autre que GET/HEAD »).
 */
export function methodeEcrit(method: string): boolean {
  const m = method.toUpperCase()
  return m !== 'GET' && m !== 'HEAD'
}

/**
 * Les écrans admin qui restent **FERMÉS** en bac à sable — story BAS-3 (D5).
 *
 * ⛔ **Ce ne sont pas des oublis, et la liste est nommée UNE seule fois** : elle sert à la
 * fois de garde statique de classement (AC7) et de masquage des entrées de navigation
 * (AC18). Deux listes divergeraient au premier écran ajouté, et la divergence est muette :
 * un lien resterait visible vers une page qui redirige vers un formulaire de mot de passe,
 * au milieu d'une démonstration qui promet le contraire.
 *
 * Ce qu'ouvrir `/admin/securite` publierait, pour mémoire : le changement du mot de passe
 * admin, le formulaire `site_access` (qui **éteint le site public entier**) et la « zone
 * dangereuse » qui remet toute la configuration aux valeurs par défaut.
 *
 * ⚠️ Le masquage est une **conséquence** de la fermeture, jamais sa cause : il ne remplace
 * ni la garde `auth()` de ces pages, ni le refus d'écriture du middleware. Un back-office
 * dont la défense est l'absence de lien n'est pas défendu.
 */
export const CHEMINS_ADMIN_FERMES_EN_SANDBOX = [
  '/admin/analytics',
  '/admin/securite',
  '/admin/operator/reset-password',
] as const

/**
 * Le refus d'écriture du bac à sable, **remonté aux écrans** — story BAS-3 (D4, AC13).
 *
 * ⛔ **Un TYPE d'erreur, jamais une comparaison de chaîne.** Le message voyage jusqu'aux toasts :
 * une erreur venue du serveur pourrait sinon se faire passer pour un refus de bac à sable.
 *
 * ⚠️ **Il vit ICI, et pas dans `src/lib/data/admin.ts` où il est levé, pour une raison
 * mesurée** : `@/lib/data/admin` est mocké par **treize** fichiers de tests, qui énumèrent ses
 * exports un par un. Un prédicat importé de là par un écran devient `undefined` dans chacun
 * d'eux — et `undefined(e)` lève au moment précis où l'écran essaie d'afficher son message
 * d'échec, donc AUCUN toast ne s'affiche. Ce module-ci n'est mocké nulle part (il est pur et
 * sans dépendance), et c'est déjà lui qui nomme le code machine et le texte du refus.
 */
export class RefusSandboxError extends Error {
  readonly refusSandbox = true
  constructor() {
    super(MESSAGE_REFUS_SANDBOX)
    this.name = 'RefusSandboxError'
  }
}

/** Vrai si le rejet est le refus d'écriture du bac à sable, et non une panne. */
export function estRefusSandbox(e: unknown): boolean {
  return e instanceof RefusSandboxError
}
