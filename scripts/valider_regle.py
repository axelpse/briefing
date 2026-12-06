"""Vérifie une fiche (orthographe, grammaire, IA, rhétorique) : schémas et activités des 5 étapes compris.
Usage : python3 scripts/valider_regle.py grammaire/regles/ID.json   (ou orthographe/regles/ID.json)"""
import json, os, sys, unicodedata
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from activites import verifier_etapes, verifier_carte_mentale, verifier_conj

NATURES = {"nom", "determinant", "adjectif", "pronom", "verbe", "adverbe", "preposition", "conjonction", "auxiliaire"}
TYPES = {"phrase", "tableau", "arbre", "etapes", "manip"}


def cle(n):
    return "".join(c for c in unicodedata.normalize("NFD", str(n)) if unicodedata.category(c) != "Mn").lower().strip()


def verifier_schema(s, ou):
    err = []
    if not isinstance(s, dict):
        return [f"{ou} : schéma invalide (objet attendu)"]
    t = s.get("type")
    if t not in TYPES:
        return [f"{ou} : type de schéma inconnu ({t}), choisir parmi {sorted(TYPES)}"]
    if not s.get("titre"): err.append(f"{ou} : le schéma n'a pas de titre")
    if not s.get("legende"): err.append(f"{ou} : le schéma n'a pas de legende (ce qu'il faut y voir)")
    if t == "phrase":
        phrases = s.get("phrases") or ([s["mots"]] if s.get("mots") else [])
        if not phrases: err.append(f"{ou} : phrase sans mots")
        ids, tags = set(), 0
        for mots in phrases:
            for m in mots:
                if isinstance(m, str): continue
                if not isinstance(m, dict) or not m.get("t"):
                    err.append(f"{ou} : mot invalide {m} (texte simple, ou objet avec t)"); continue
                if m.get("nature") is not None and cle(m["nature"]) not in NATURES:
                    err.append(f"{ou} : nature inconnue « {m['nature']} » ({', '.join(sorted(NATURES))})")
                if m.get("nature") or m.get("fonction") or m.get("etiquette"): tags += 1
                if m.get("id"): ids.add(m["id"])
        if not tags: err.append(f"{ou} : aucun mot annoté (nature ou fonction)")
        for l in s.get("liens", []):
            if l.get("de") not in ids or l.get("vers") not in ids:
                err.append(f"{ou} : lien {l} vers un mot sans id")
    elif t == "tableau":
        lignes = s.get("lignes") or []
        if len(lignes) < 2: err.append(f"{ou} : tableau de 2 lignes au moins")
        n = len(s.get("colonnes") or []) or (len(lignes[0]) if lignes else 0)
        if any(len(l) != n for l in lignes): err.append(f"{ou} : toutes les lignes du tableau doivent avoir {n} cases")
        if n > 4: err.append(f"{ou} : 4 colonnes au maximum (lisible sur téléphone)")
    elif t == "arbre":
        if not s.get("question"): err.append(f"{ou} : arbre sans question")
        b = s.get("branches") or []
        if not 2 <= len(b) <= 3: err.append(f"{ou} : un arbre a 2 ou 3 branches")
        for x in b:
            if not (x.get("si") and x.get("alors")): err.append(f"{ou} : branche sans si / alors")
            if x.get("nature") is not None and cle(x["nature"]) not in NATURES: err.append(f"{ou} : nature inconnue « {x['nature']} »")
    elif t == "etapes":
        e = s.get("etapes") or []
        if not 2 <= len(e) <= 6: err.append(f"{ou} : 2 à 6 étapes")
        for x in e:
            if not x.get("question"): err.append(f"{ou} : étape sans question")
            if x.get("nature") is not None and cle(x["nature"]) not in NATURES: err.append(f"{ou} : nature inconnue « {x['nature']} »")
    elif t == "manip":
        l = s.get("lignes") or []
        if not 1 <= len(l) <= 5: err.append(f"{ou} : 1 à 5 manipulations")
        for x in l:
            if not (x.get("avant") and x.get("apres")): err.append(f"{ou} : manipulation sans avant / apres")
    return err


def main(path):
    r = json.load(open(path, encoding="utf-8"))
    err, avert = [], []
    for f in ("id", "titre", "accroche", "regle", "exemples", "exercices", "sources"):
        if not r.get(f): err.append(f"champ manquant : {f}")
    if len(r.get("regle", [])) != 4: err.append("regle : 4 cartes")
    if len(r.get("exemples", [])) != 3: avert.append("exemples : 3 attendus")
    ortho = "orthographe/" in path.replace("\\", "/")
    for ex in r.get("exercices", []):
        for i, it in enumerate(ex.get("items", [])):
            ou = f"série {ex.get('jour')}, question {i + 1}"
            if it.get("type") == "conjugaison":
                err += verifier_conj(it, ou)
                if not it.get("explication"): err.append(f"{ou} : explication manquante")
                continue
            ch = it.get("choix", [])
            if not 2 <= len(ch) <= 4: err.append(f"{ou} : 2 à 4 choix")
            if not (isinstance(it.get("reponse"), int) and 0 <= it["reponse"] < len(ch)): err.append(f"{ou} : reponse hors des choix")
            if not it.get("explication"): err.append(f"{ou} : explication manquante")
            if ortho and "___" not in it.get("phrase", ""): err.append(f"{ou} : la phrase doit contenir ___")
    illustrees = 0
    for i, c in enumerate(r.get("regle", [])):
        sch = c.get("schema")
        if sch is None: continue
        liste = sch if isinstance(sch, list) else [sch]
        for s in liste: err += verifier_schema(s, f"carte {i + 1} ({c.get('titre', '')})")
        illustrees += 1
    if illustrees < 2:
        err.append(f"{illustrees} carte(s) illustrée(s) : au moins 2 des 4 cartes de la règle doivent avoir un schema")
    rp = r.get("rappel")
    if rp is None: avert.append("pas de champ rappel : la carte de rappel reprendra les cartes 📌 et 💡 (plus longue)")
    elif not (isinstance(rp, dict) and rp.get("regle") and rp.get("astuce")): err.append("rappel : objet avec regle et astuce")
    e, a = verifier_etapes(r.get("etapes"))
    err += e; avert += a
    e, a = verifier_carte_mentale(r.get("carte_mentale"))
    err += e; avert += a
    for a in avert: print("AVERTISSEMENT : " + a)
    if err:
        print("ERREURS :\n- " + "\n- ".join(err)); sys.exit(1)
    print(f"OK ({illustrees} cartes illustrées)")


if __name__ == "__main__":
    main(sys.argv[1])
