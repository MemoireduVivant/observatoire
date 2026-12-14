# Catalogue des cas de la fixture F-calc

Story `backlog-sensibilite-0`, AC1. Une ligne par cas : son identifiant est celui de l'en-tête
`-- CAS-nn` de `donnees.sql` et des entrées de `attendus.json` (un test vérifie que les trois
listes sont égales).

F-calc prouve le **calcul du niveau** par le moteur de sensibilité, appelé comme une
bibliothèque, et le **repli prudent**. Depuis le lot B, elle prouve aussi la chaîne entière sur
ces mêmes observations : écriture du niveau dans `sensi.niveau_calcule`, déclaration de la source,
construction de la couche de diffusion. Chaque entrée de `attendus.json` porte alors son grain,
son origine et son escalade dans la couche (`couche`). Les règles de diffusion elles-mêmes (grain,
dilution, escalade) sont prouvées par F-diff (stories 2 et 3) ; F-calc vérifie que le niveau
calculé y arrive intact, repli prudent compris.

Sources des attendus : réponses de l'AC0 de la story 2 (cadrage
`backlog-diffusion-especes-sensibles.md` §15, code GeoNature 2.17.5) et lecture du moteur de
sensibilité (`scripts/sensibilite/moteur/gn_sensitivity.sql`), qui diffère de 2.17.5 sur deux
points : le critère `METH_OBS`, et une vue des règles qui ne descend pas aux taxons fils.

Légende : *strict* = le niveau que rend le moteur tel quel ; *prudent* = le niveau quand chaque
critère manquant vaut toutes ses valeurs ; *retenu* = le niveau écrit.

| Cas | Récit du producteur | Retenu | Origine | Ce qui serait faux |
|---|---|---|---|---|
| CAS-01 | Mon espèce est sensible de janvier à mars ; je l'ai vue le 15 février. | `2` | `referentiel` | `0` : la saison ignorée diffuse un site d'hivernage au point. |
| CAS-02 | La même, au même endroit, le 15 juillet. | `0` | `non_sensible` | `2` : le « plus strict par taxon » floute tout l'été (écarté au §9.3). |
| CAS-03 | Ma règle court de novembre à février ; vue en décembre, puis en janvier. | `2` | `referentiel` | `0` : le moteur ne lit pas une période à cheval sur le 31 décembre ; l'installation refuse une telle règle (le harnais le prouve), le référentiel la porte donc scindée en deux règles, novembre-décembre et janvier-février. |
| CAS-04 | Ma règle vaut 20 ans ; observation de 1990. | `0` | `non_sensible` | `1` : une durée expirée encore appliquée. |
| CAS-05 | La même règle, observation de 2020. | `1` | `referentiel` | `0` : une durée lue à l'envers. |
| CAS-06 | Ma règle porte sur le genre ; observation saisie au genre. | `3` | `referentiel` | `0` : la règle du genre perdue. |
| CAS-07 | La même règle ; observation saisie à l'espèce du genre. | `0` | `non_sensible` | `3` : une descente aux fils que le moteur de sensibilité ne fait pas (il porte ses règles d'espèces explicitement). |
| CAS-08 | Ma règle est écrite sous un synonyme ; observation sous le nom valide. | `1b` | `referentiel` | `0` : une règle comparée sur `cd_nom` au lieu de `cd_ref`. |
| CAS-09 | Observation saisie sous ce synonyme. | `1b` | `referentiel` | `0` : idem, dans l'autre sens. |
| CAS-10 | Ma règle vise J1 ; mon polygone est à cheval sur J1 et J2. | `2` | `referentiel` | `0` : une observation qui touche la zone sortie de la règle. |
| CAS-11 | La même règle ; observation entièrement dans J2. | `0` | `non_sensible` | `2` : une règle appliquée hors de sa zone. |
| CAS-12 | La même règle ; point exactement sur la frontière J1 / J2. | `2` | `referentiel` | `0` : le contact de bord écarté. |
| CAS-13 | Deux règles, niveaux `1` et `1b`. | `1b` | `referentiel` | `1` : le maximum pris par identifiant ou par nombre. |
| CAS-14 | Deux règles, niveaux `1b` et `2`. | `2` | `referentiel` | `1b` : idem. |
| CAS-15 | Ma règle ne vaut qu'en hibernation ; le statut biologique n'est pas renseigné. | `2` | `referentiel_prudent` | `0` : le moteur seul, permissif sur un NULL. |
| CAS-16 | Même règle ; statut biologique « Hibernation ». | `2` | `referentiel` | `0` : un critère renseigné non lu. |
| CAS-17 | Même règle ; statut biologique « Reproduction ». | `0` | `non_sensible` | `2` : de la prudence sur une valeur connue. |
| CAS-18 | Même règle ; statut biologique « Non renseigné », que la règle liste. | `2` | `referentiel` | `0` : la valeur « Non renseigné » confondue avec un NULL. |
| CAS-19 | Ma règle ne vaut que vu, au gîte ou méthode inconnue ; la méthode n'est pas renseignée (le Grand rhinolophe SiRF). | `2` | `referentiel_prudent` | `0` : le critère `METH_OBS` oublié par le repli prudent. |
| CAS-20 | Même règle ; méthode « Entendu ». | `0` | `non_sensible` | `2` : de la prudence sur une valeur connue. |
| CAS-21 | Même règle ; méthode « Nid/Gîte ». | `2` | `referentiel` | `0` : un critère renseigné non lu. |
| CAS-22 | Ma règle ne vaut qu'en hivernage ; le statut biologique est renseigné, le comportement non. | `1` | `referentiel_prudent` | `0` : l'élargissement abandonné dès qu'un autre critère est renseigné. |
| CAS-23 | Une règle sans critère (`1`) et une règle au gîte (`3`) ; méthode non renseignée. | `3` | `referentiel_prudent` | `1` : le niveau strict retenu alors que le prudent le dépasse. |
| CAS-24 | Mon espèce n'a aucune règle. | `0` | `non_sensible` | Tout niveau autre que `0`. |
| CAS-25 | Mon taxon n'existe pas dans TaxRef. | aucun | `defaut` | `0` : une observation non évaluée déclarée non sensible. |
| CAS-26 | Mon observation n'a pas de géométrie. | aucun | `defaut` | `0` : idem. |
| CAS-27 | Ma règle vise le département J1 ; une commune leurre porte le code `J1`, et j'y ai vu l'espèce. | `0` | `non_sensible` | `2` : une zone résolue par son code sans son type. |
