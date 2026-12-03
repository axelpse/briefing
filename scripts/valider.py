"""Vérifie un briefing et met à jour briefings/index.json.
Usage : python3 scripts/valider.py briefings/AAAA-MM-JJ.json"""
import json, sys, os, re
from illustrations import verifier_objet
path = sys.argv[1]
d = json.load(open(path, encoding="utf-8"))
err = []
if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", d.get("date", "")): err.append("date invalide")
if os.path.basename(path) != d["date"] + ".json": err.append("nom de fichier différent de la date")
if len(d.get("essentiel", [])) != 5: err.append("L'essentiel doit avoir 5 sujets")
for k in ("economie", "defense"):
    if not 2 <= len(d.get(k, [])) <= 3: err.append(f"{k} : 2 ou 3 points")
if len(d.get("signaux_faibles", [])) > 2: err.append("signaux faibles : 2 au maximum")
if len(d.get("a_surveiller", [])) < 2: err.append("à surveiller : 2 événements")
ids = set()
avert, toutes = [], []
illustres = 0
for sec in ("essentiel", "economie", "defense", "signaux_faibles"):
    for it in d.get(sec, []):
        for f in ("id", "titre", "faits", "pourquoi"):
            if not it.get(f): err.append(f"{sec}/{it.get('id')} : champ {f} manquant")
        if it.get("id") in ids: err.append(f"id en double : {it.get('id')}")
        ids.add(it.get("id"))
        if sec == "essentiel" and not it.get("comprendre"): err.append(f"{it.get('id')} : fiche comprendre manquante")
        if sec == "essentiel" and it.get("comprendre") and not (it["comprendre"].get("racines") or {}).get("dates_cles"):
            avert.append(f"{it.get('id')} : racines historiques manquantes")
        for s in it.get("sources", []):
            if not str(s.get("url", "")).startswith("https://"): err.append(f"{it.get('id')} : lien invalide")
        medias = {x.get("nom") for x in it.get("sources", [])}
        pays = {x.get("pays") for x in it.get("sources", []) if x.get("pays")}
        if not medias: err.append(f"{it.get('id')} : aucune source")
        if len(medias) == 1 and sec != "signaux_faibles" and not it.get("non_confirme"):
            err.append(f"{it.get('id')} : source unique, ajoute non_confirme (ou déplace en signaux_faibles)")
        mini = 3 if sec == "essentiel" else 2
        if len(it.get("sources", [])) < mini or len(pays) < 2:
            avert.append(f"{it.get('id')} : {len(it.get('sources', []))} source(s), {len(pays)} pays (objectif : {mini} sources, 2 pays)")
        toutes += [x.get("nom") for x in it.get("sources", [])]
        e, a, illu = verifier_objet(it, f"{sec}/{it.get('id')}")
        err += e; avert += a
        if sec == "essentiel":
            illustres += illu
            if not illu: avert.append(f"{it.get('id')} : pas de carte ni d'image")
if illustres < 3: err.append(f"L'essentiel : {illustres} sujet(s) illustré(s), au moins 3 sur 5 doivent avoir une carte ou une image")
mots = sum(len(str(it.get(f, "")).split()) for sec in ("essentiel", "economie", "defense", "signaux_faibles") for it in d.get(sec, []) for f in ("titre", "faits", "pourquoi"))
mots += sum(len((w.get("evenement", "") + " " + w.get("enjeu", "")).split()) for w in d["a_surveiller"])
print(f"Mots dans le briefing : {mots}")
if toutes:
    from collections import Counter
    top, n = Counter(toutes).most_common(1)[0]
    print(f"{len(set(toutes))} médias cités ; le plus cité : {top} ({n}/{len(toutes)})")
    if n / len(toutes) > 0.4: err.append(f"{top} représente plus de 40 % des sources : diversifie")
if avert: print("AVERTISSEMENTS :\n- " + "\n- ".join(avert))
if mots > 800: err.append("briefing trop long (> 800 mots)")
if err:
    print("ERREURS :\n- " + "\n- ".join(err)); sys.exit(1)
idx_path = os.path.join(os.path.dirname(path), "index.json")
idx = json.load(open(idx_path)) if os.path.exists(idx_path) else {"dates": []}
dates = set(idx["dates"]) | {d["date"]}
idx["dates"] = sorted(dates, reverse=True)
json.dump(idx, open(idx_path, "w"), indent=2)
print("OK, index mis à jour.")
