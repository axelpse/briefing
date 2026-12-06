"""Vérifie les activités du parcours en 5 étapes (champ `etapes` d'une fiche, voir PROMPT.md).
Utilisé par valider_regle.py ; utilisable seul : python3 scripts/activites.py CHEMIN.json"""
import json, re, sys

TYPES = {"qcm", "scenario", "vrai_faux", "trous", "association", "classement", "tri", "ordre",
         "reponse_courte", "ouverte", "etiquetage", "conjugaison"}
ETAPES = {"decouvrir", "memoriser", "comprendre", "verifier"}
TROU = re.compile(r"_{3,}")


def verifier_activite(a, ou):
    if not isinstance(a, dict):
        return [f"{ou} : activité invalide (objet attendu)"]
    t = a.get("type")
    if t not in TYPES:
        return [f"{ou} : type inconnu ({t}), choisir parmi {sorted(TYPES)}"]
    err = []
    if t in ("qcm", "scenario"):
        if not (a.get("question") or a.get("phrase")): err.append(f"{ou} : question manquante")
        ch = a.get("choix") or []
        if not 2 <= len(ch) <= 4: err.append(f"{ou} : 2 à 4 choix")
        if not (isinstance(a.get("reponse"), int) and 0 <= a["reponse"] < len(ch)): err.append(f"{ou} : reponse hors des choix")
        if a.get("retours") is not None and len(a["retours"]) != len(ch): err.append(f"{ou} : un retour par choix")
        if t == "scenario" and not a.get("situation"): err.append(f"{ou} : un scénario a une situation")
    elif t == "vrai_faux":
        if not a.get("affirmation"): err.append(f"{ou} : affirmation manquante")
        if not isinstance(a.get("reponse"), bool): err.append(f"{ou} : reponse doit être true ou false")
    elif t == "trous":
        n = len(TROU.findall(a.get("texte", "")))
        if not n: err.append(f"{ou} : le texte doit contenir des ___")
        if len(a.get("reponses") or []) != n: err.append(f"{ou} : {n} trou(s) mais {len(a.get('reponses') or [])} réponse(s)")
    elif t == "association":
        p = a.get("paires") or []
        if not 3 <= len(p) <= 6: err.append(f"{ou} : 3 à 6 paires")
        if any(not (isinstance(x, list) and len(x) == 2 and x[0] and x[1]) for x in p): err.append(f"{ou} : chaque paire = [gauche, droite]")
        if len({x[1] for x in p if isinstance(x, list) and len(x) == 2}) != len(p): err.append(f"{ou} : deux paires ont la même réponse à droite")
    elif t == "classement":
        c = a.get("categories") or []
        e = a.get("elements") or []
        if not 2 <= len(c) <= 4: err.append(f"{ou} : 2 à 4 catégories")
        if not 3 <= len(e) <= 8: err.append(f"{ou} : 3 à 8 éléments")
        if any(not (x.get("t") and isinstance(x.get("c"), int) and 0 <= x["c"] < len(c)) for x in e): err.append(f"{ou} : élément sans t ou c invalide")
    elif t == "tri":
        e = a.get("elements") or []
        if not 3 <= len(e) <= 8: err.append(f"{ou} : 3 à 8 éléments")
        if not any(x.get("ok") for x in e): err.append(f"{ou} : au moins un élément ok")
    elif t == "ordre":
        if not 3 <= len(a.get("elements") or []) <= 7: err.append(f"{ou} : 3 à 7 éléments, dans le bon ordre")
    elif t == "reponse_courte":
        if not a.get("question"): err.append(f"{ou} : question manquante")
        if not a.get("reponses"): err.append(f"{ou} : au moins une réponse acceptée")
    elif t == "conjugaison":
        err += verifier_conj(a, ou)
    elif t == "ouverte":
        if not (a.get("question") and a.get("modele")): err.append(f"{ou} : question et modele (le corrigé) obligatoires")
    elif t == "etiquetage":
        mots = a.get("mots") or []
        et = a.get("etiquettes") or []
        cibles = [m for m in mots if not isinstance(m, str)]
        if not cibles: err.append(f"{ou} : aucun mot à étiqueter")
        if any(m.get("r") not in et for m in cibles): err.append(f"{ou} : chaque mot à étiqueter a un r parmi les etiquettes")
    if t not in ("ouverte",) and not a.get("explication"):
        err.append(f"{ou} : explication manquante (feedback immédiat)")
    return err


def verifier_conj(a, ou):
    """Question de conjugaison en saisie libre : verbe, temps, reponses (formes acceptées, accents compris)."""
    err = []
    if not a.get("verbe"): err.append(f"{ou} : verbe manquant (à l'infinitif)")
    if not a.get("temps"): err.append(f"{ou} : temps manquant (ex. « conditionnel passé »)")
    reps = a.get("reponses") or []
    if not (isinstance(reps, list) and reps and all(isinstance(r, str) and r.strip() for r in reps)):
        err.append(f"{ou} : reponses = liste des formes acceptées")
    if a.get("phrase") is not None and not TROU.search(a["phrase"]): err.append(f"{ou} : la phrase doit contenir ___")
    if not a.get("phrase") and not a.get("sujet"): err.append(f"{ou} : sans phrase, préciser le sujet (ex. « ils »)")
    return err


def verifier_etapes(e):
    """Renvoie (erreurs, avertissements) pour le champ etapes d'une fiche."""
    if e is None:
        return [], ["pas de champ etapes : l'app construira les 5 étapes à partir des séries (moins varié)"]
    if not isinstance(e, dict):
        return ["etapes : objet attendu"], []
    err, avert = [], []
    for k in e:
        if k not in ETAPES: err.append(f"etapes : clé inconnue « {k} » ({', '.join(sorted(ETAPES))})")
    for k in ("memoriser", "comprendre", "verifier"):
        for i, a in enumerate(e.get(k) or []):
            err += verifier_activite(a, f"etapes.{k}[{i + 1}]")
    types = lambda k: {a.get("type") for a in e.get(k) or [] if isinstance(a, dict)}
    if e.get("memoriser") and not types("memoriser") & {"association", "classement", "etiquetage", "trous"}:
        avert.append("etapes.memoriser : prévoir une association, un classement, un étiquetage ou un texte à trous")
    if e.get("comprendre") and not types("comprendre") & {"scenario", "tri", "ordre"}:
        avert.append("etapes.comprendre : prévoir au moins une situation concrète (scenario, tri ou ordre)")
    if e.get("verifier") is not None and len(e["verifier"]) != 5:
        err.append(f"etapes.verifier : 5 questions exactement ({len(e['verifier'])})")
    if e.get("verifier") and len(types("verifier")) < 3:
        avert.append("etapes.verifier : varier les types (au moins 3 différents)")
    d = e.get("decouvrir")
    if d is not None:
        im = (d or {}).get("image") or {}
        if im and not str(im.get("url", "")).startswith("https://upload.wikimedia.org/"):
            err.append("etapes.decouvrir.image : seules les images de upload.wikimedia.org sont affichées")
    return err, avert


def verifier_carte_mentale(c):
    """Renvoie (erreurs, avertissements) pour le champ carte_mentale d'une fiche ou d'une leçon."""
    if c is None:
        return [], ["pas de champ carte_mentale : la fiche n'aura pas de carte mentale ni de phrase mnémotechnique"]
    err, avert = [], []
    if not isinstance(c, dict) or not c.get("centre"):
        return ["carte_mentale : objet avec un centre (le nom de la notion)"], []
    if len(c["centre"]) > 40: avert.append("carte_mentale.centre : 40 caractères au plus (lisible sur téléphone)")
    b = c.get("branches") or []
    if not 3 <= len(b) <= 6: err.append(f"carte_mentale : 3 à 6 branches ({len(b)})")
    for i, x in enumerate(b):
        if not (isinstance(x, dict) and x.get("titre") and x.get("points")):
            err.append(f"carte_mentale.branches[{i + 1}] : titre et points obligatoires"); continue
        if len(x["points"]) > 4: avert.append(f"carte_mentale.branches[{i + 1}] : 4 points au plus")
        for p in x["points"]:
            t = p if isinstance(p, str) else (p.get("t", "") + " ".join(p.get("sous", [])))
            if len(t) > 110: avert.append(f"carte_mentale.branches[{i + 1}] : point trop long ({len(t)} caractères, 110 au plus)")
    m = c.get("mnemo")
    if not (isinstance(m, dict) and m.get("phrase") and m.get("liste")):
        err.append("carte_mentale.mnemo : phrase (le moyen mnémotechnique) et liste (ce qu'elle permet de retenir) obligatoires")
    elif not m.get("image"):
        avert.append("carte_mentale.mnemo : ajoute une image (2 ou 3 emojis qui illustrent la phrase)")
    return err, avert


if __name__ == "__main__":
    f = json.load(open(sys.argv[1], encoding="utf-8"))
    err, avert = verifier_etapes(f.get("etapes"))
    e2, a2 = verifier_carte_mentale(f.get("carte_mentale"))
    err += e2; avert += a2
    for a in avert: print("AVERTISSEMENT : " + a)
    if err:
        print("ERREURS :\n- " + "\n- ".join(err)); sys.exit(1)
    print("OK")
