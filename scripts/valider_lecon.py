"""Vérifie une leçon et met à jour apprendre/lecons/index.json.
Usage : python3 scripts/valider_lecon.py apprendre/lecons/ID.json"""
import json, sys, os
from illustrations import verifier_objet
from activites import verifier_etapes, verifier_carte_mentale
path = sys.argv[1]
l = json.load(open(path, encoding="utf-8"))
parcours = json.load(open("apprendre/parcours.json", encoding="utf-8"))
ids = {x["id"] for m in parcours["modules"] for x in m["lecons"]} | {x["id"] for x in parcours.get("a_la_demande", [])}
err = []
if os.path.basename(path) != l.get("id", "") + ".json": err.append("nom de fichier différent de l'id")
if l.get("id") not in ids: err.append("id absent de parcours.json")
for f in ("titre", "accroche", "sections", "a_retenir", "quiz", "sources"):
    if not l.get(f): err.append(f"champ {f} manquant")
if not 3 <= len(l.get("sections", [])) <= 6: err.append("3 à 6 sections")
for q in l.get("quiz", []):
    if not (0 <= q.get("reponse", -1) < len(q.get("choix", []))): err.append(f"quiz : réponse invalide ({q.get('question')})")
if len(l.get("quiz", [])) < 3: err.append("au moins 3 questions de quiz")
medias = {s.get("nom") for s in l.get("sources", [])}
if len(medias) < 3: err.append("au moins 3 sources de médias ou institutions différents")
for s in l.get("sources", []):
    if not str(s.get("url", "")).startswith("https://"): err.append(f"lien invalide : {s}")
illus = 0
for i, s in enumerate(l.get("sections", [])):
    e, a, illu = verifier_objet(s, f"section {i + 1}")
    err += e; illus += illu
    for x in a: print("AVERTISSEMENT : " + x)
if illus < 1: err.append("au moins une section doit avoir une carte (ou une image)")
mots = sum(len(s.get("texte", "").split()) for s in l.get("sections", []))
print(f"Mots : {mots}")
if mots > 1100: err.append("leçon trop longue (> 1100 mots)")
e, a = verifier_etapes(l.get("etapes"))
err += e
e2, a2 = verifier_carte_mentale(l.get("carte_mentale"))
err += e2
a += a2
for x in a: print("AVERTISSEMENT : " + x)
if err:
    print("ERREURS :\n- " + "\n- ".join(err)); sys.exit(1)
ip = "apprendre/lecons/index.json"
idx = json.load(open(ip)) if os.path.exists(ip) else {"lecons": []}
if l["id"] not in idx["lecons"]: idx["lecons"].append(l["id"])
json.dump(idx, open(ip, "w"), indent=2)
print("OK, index des leçons mis à jour.")
