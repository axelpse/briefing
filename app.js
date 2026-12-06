"use strict";

const app = document.getElementById("app");
const cache = {};

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "#");

const fmtDate = (iso) =>
  new Date(iso + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

async function getJSON(path) {
  if (cache[path]) return cache[path];
  const res = await fetch(path, { cache: "no-cache" });
  if (!res.ok) throw new Error(res.status + " " + path);
  const data = await res.json();
  cache[path] = data;
  return data;
}

const getIndex = () => getJSON("briefings/index.json");
const getDay = (date) => getJSON(`briefings/${date}.json`);

function allItems(day) {
  return [
    ...(day.essentiel || []).map((x) => ({ ...x, rubrique: "L'essentiel" })),
    ...(day.economie || []).map((x) => ({ ...x, rubrique: "Économie" })),
    ...(day.defense || []).map((x) => ({ ...x, rubrique: "Défense" })),
    ...(day.signaux_faibles || []).map((x) => ({ ...x, rubrique: "Signaux faibles" })),
  ];
}

const LUS_KEY = "briefing-lus";
const lus = (date) => (JSON.parse(localStorage.getItem(LUS_KEY) || "{}")[date] || []);
function marquerLu(date, id, lu = true) {
  const t = JSON.parse(localStorage.getItem(LUS_KEY) || "{}");
  const set = new Set(t[date] || []);
  lu ? set.add(id) : set.delete(id);
  t[date] = [...set];
  // on ne garde que 60 jours
  Object.keys(t).sort().slice(0, -60).forEach((k) => delete t[k]);
  localStorage.setItem(LUS_KEY, JSON.stringify(t));
}

const nbMedias = (item) => new Set((item.sources || []).map((s) => s.nom)).size;

function badge(item) {
  const n = nbMedias(item);
  if (!n) return "";
  if (n === 1) return `<span class="badge b1">⚠️ Source unique, à confirmer</span>`;
  const pays = new Set((item.sources || []).map((s) => s.pays).filter(Boolean)).size;
  const cls = n >= 3 ? "b3" : "b2";
  return `<span class="badge ${cls}">✓ ${n} sources croisées${pays > 1 ? ` · ${pays} pays` : ""}</span>`;
}

function card(item, date, n, lu) {
  const hasFiche = !!item.comprendre;
  if (lu && hasFiche)
    return `<a class="card read" href="#/jour/${date}/${encodeURIComponent(item.id)}"><span class="readmark">✓</span><b>${esc(item.titre)}</b><small>${esc(item.rubrique || "")} ›</small></a>`;
  if (lu)
    return `<details class="card read rd"><summary><span class="readmark">✓</span><b>${esc(item.titre)}</b><small>${esc(item.rubrique || "")} ▾</small></summary>
      <div class="rdbody"><p>${esc(item.faits)}</p>${item.pourquoi ? `<div class="why">🔎 <b>Pourquoi ça compte :</b> ${esc(item.pourquoi)}</div>` : ""}${badge(item)}
      <button class="marklu unread" data-id="${esc(item.id)}">↺ Remettre dans le fil</button></div></details>`;
  const tag = hasFiche ? "a" : "div";
  const href = hasFiche ? ` href="#/jour/${date}/${encodeURIComponent(item.id)}"` : "";
  return `
  <${tag} class="card"${href}>
    ${vignette(item)}
    <h3>${n ? `<span class="num">${n}.</span>` : ""}${esc(item.titre)}</h3>
    <p>${esc(item.faits)}</p>
    ${item.pourquoi ? `<div class="why">🔎 <b>Pourquoi ça compte :</b> ${esc(item.pourquoi)}</div>` : ""}
    ${hasFiche ? `<span class="more">Comprendre →</span>` : `<button class="marklu" data-id="${esc(item.id)}">✓ Lu</button>`}
    ${badge(item)}
  </${tag}>`;
}

async function viewDay(date) {
  const [idx] = await Promise.all([getIndex(), chargerMonde()]);
  if (!date) date = idx.dates[0];
  if (!date) {
    app.innerHTML = `<p class="empty">Aucun briefing pour l'instant. Le premier arrive demain à 6 h.</p>`;
    return;
  }
  const d = await getDay(date);
  const pos = idx.dates.indexOf(date);
  const older = idx.dates[pos + 1];
  const newer = pos > 0 ? idx.dates[pos - 1] : null;
  const vus = new Set(lus(date));
  const tous = allItems(d);
  const dejaLus = tous.filter((x) => vus.has(x.id));
  const rubrique = (titre, cls, items, num, intro) => {
    const reste = (items || []).map((x, i) => [x, i + 1]).filter(([x]) => !vus.has(x.id));
    if (!reste.length) return "";
    return `<h2 class="section-title ${cls}">${titre}</h2>${intro ? `<p class="meta">${intro}</p>` : ""}${reste
      .map(([x, i]) => card({ ...x, rubrique: titre }, date, num ? i : 0))
      .join("")}`;
  };
  const progresLecture = `<div class="readprog"><div class="progress"><div style="width:${tous.length ? (100 * dejaLus.length) / tous.length : 0}%"></div></div><small>${
    dejaLus.length === tous.length && tous.length ? "🎉 Tout est lu !" : `${dejaLus.length} / ${tous.length} lus`
  }</small></div>`;

  app.innerHTML = `
    <a class="back" href="#/">← Accueil</a>
    ${d.exemple ? `<div class="banner">Briefing d'exemple pour tester l'app. Les vrais briefings commencent avec la tâche quotidienne de 6 h.</div>` : ""}
    <p class="dateline">${esc(cap(fmtDate(d.date)))}</p>
    <h1>${esc(d.titre_du_jour || "Le briefing du jour")}</h1>
    <p class="meta">Lecture : ${esc(d.temps_lecture || 3)} min · Géopolitique, économie, défense</p>

    ${progresLecture}
    ${rubrique("L'essentiel", "", d.essentiel, true)}
    ${rubrique("Économie", "eco", d.economie)}
    ${rubrique("Défense", "def", d.defense)}
    ${rubrique("Signaux faibles", "weak", d.signaux_faibles, false, "Infos importantes rapportées par une seule source pour l'instant.")}

    <h2 class="section-title">À surveiller</h2>
    <ul class="watch">
      ${(d.a_surveiller || [])
        .map((w) => `<li><div class="when">${esc(w.quand)}</div><div><b>${esc(w.evenement)}</b></div><div>${esc(w.enjeu)}</div></li>`)
        .join("")}
    </ul>

    ${
      dejaLus.length
        ? `<h2 class="section-title done-title">✓ Déjà lus (${dejaLus.length})</h2>${dejaLus.map((x) => card(x, date, 0, true)).join("")}`
        : ""
    }

    <p class="footer">
      ${older ? `<a href="#/jour/${older}">← Veille</a>` : ""}
      ${older && newer ? " · " : ""}
      ${newer ? `<a href="#/jour/${newer}">Lendemain →</a>` : ""}
      <br>Sources : presse française et internationale de référence. Faits et analyse séparés.
    </p>`;
  app.querySelectorAll("a.card").forEach((a) => a.addEventListener("click", () => sessionStorage.setItem("briefing-scroll-" + date, window.scrollY)));
  app.querySelectorAll(".marklu").forEach((b) =>
    b.addEventListener("click", (e) => {
      e.preventDefault();
      marquerLu(date, b.dataset.id, !b.classList.contains("unread"));
      const y = window.scrollY;
      viewDay(date).then(() => window.scrollTo(0, y));
    })
  );
  const ret = sessionStorage.getItem("briefing-scroll-" + date);
  if (ret != null) {
    sessionStorage.removeItem("briefing-scroll-" + date);
    window.scrollTo(0, +ret);
  } else window.scrollTo(0, 0);
}

async function viewFiche(date, id) {
  const [d] = await Promise.all([getDay(date), chargerMonde()]);
  const item = allItems(d).find((x) => x.id === id);
  if (!item || !item.comprendre) return viewDay(date);
  const c = item.comprendre;
  const list = (arr) => `<ul>${(arr || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;

  app.innerHTML = `
  <article class="fiche">
    <a class="back" href="#/jour/${date}">← Briefing du ${esc(fmtDate(date))}</a>
    <p class="dateline">${esc(item.rubrique)} · Comprendre</p>
    <h1>${esc(item.titre)}</h1>
    <p class="lead">${esc(item.faits)}</p>
    <p>${badge(item)}</p>
    ${item.non_confirme ? `<p class="unconfirmed">⚠️ ${esc(item.non_confirme)}</p>` : ""}
    ${item.carte || item.image ? `<section class="block"><h2>🗺️ La carte</h2>${illustrations(item)}</section>` : ""}

    <section class="block"><h2>🧭 C'est quoi ?</h2><p>${esc(c.cest_quoi)}</p></section>
    ${racines(c.racines)}
    <section class="block"><h2>⏱️ Pourquoi maintenant ?</h2><p>${esc(c.pourquoi_maintenant)}</p></section>
    <div class="duo">
      <section class="block win"><h2>↗ Qui gagne</h2>${list(c.gagnants)}</section>
      <section class="block lose"><h2>↘ Qui perd</h2>${list(c.perdants)}</section>
    </div>
    ${
      (c.liens || []).length
        ? `<section class="block links"><h2>🔗 Les liens</h2><ul>${c.liens
            .map((l) => `<li><b>${esc(l.sujet)}</b> : ${esc(l.explication)}</li>`)
            .join("")}</ul></section>`
        : ""
    }
    ${
      (item.regards || []).length
        ? `<section class="block"><h2>🌍 Regards croisés</h2><ul>${item.regards
            .map((r) => `<li><b>${esc(r.media)}</b> : ${esc(r.angle)}</li>`)
            .join("")}</ul></section>`
        : ""
    }
    <section class="block"><h2>📍 Et pour moi ?</h2><p>${esc(c.pour_moi)}</p></section>
    ${c.a_retenir ? `<section class="block"><h2>💡 À retenir</h2><p>${esc(c.a_retenir)}</p></section>` : ""}
    <section class="block sources"><h2>📰 Pour aller plus loin</h2><ul>${(item.sources || [])
      .map((s) => `<li><a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">${esc(s.nom)}${s.pays ? " (" + esc(s.pays) + ")" : ""}${s.titre ? " : " + esc(s.titre) : ""}</a></li>`)
      .join("")}</ul></section>
    <button class="done" id="finiArticle">✓ J'ai terminé l'article</button>
    <p class="meta center" id="suiteArticle"></p>
  </article>`;
  const tous = allItems(d);
  const btn = document.getElementById("finiArticle");
  const reste = tous.filter((x) => !lus(date).includes(x.id) && x.id !== id).length;
  document.getElementById("suiteArticle").textContent = reste ? `Encore ${reste} sujet${reste > 1 ? "s" : ""} à lire dans ce briefing.` : "C'était le dernier sujet de ce briefing.";
  if (lus(date).includes(id)) btn.textContent = "← Retour au briefing";
  btn.addEventListener("click", () => {
    if (!lus(date).includes(id)) {
      marquerLu(date, id);
      gagner(5, "article lu");
      if (!tous.some((x) => !lus(date).includes(x.id))) celebrer("🎉 Briefing terminé !");
    }
    sessionStorage.removeItem("briefing-scroll-" + date);
    location.hash = `#/jour/${date}`;
  });
  window.scrollTo(0, 0);
}

function racines(r) {
  if (!r) return "";
  return `<section class="block roots"><h2>📜 Les racines</h2>
    ${r.origines ? `<p>${esc(r.origines)}</p>` : ""}
    ${r.en_une_phrase ? `<p class="precedent"><b>En une phrase :</b> ${esc(r.en_une_phrase)}</p>` : ""}
    ${
      (r.dates_cles || []).length
        ? `<ol class="timeline">${r.dates_cles
            .map((x) => `<li><span class="yr">${esc(x.date)}</span><span>${esc(x.fait)}</span></li>`)
            .join("")}</ol>`
        : ""
    }
    ${r.precedent ? `<p class="precedent"><b>Un précédent :</b> ${esc(r.precedent)}</p>` : ""}
  </section>`;
}

async function viewArchives() {
  const idx = await getIndex();
  app.innerHTML = `
    <a class="back" href="#/">← Accueil</a>
    <h1>Archives</h1>
    <p class="meta">${idx.dates.length} briefing${idx.dates.length > 1 ? "s" : ""}</p>
    <ul class="archive-list">
      ${idx.dates.map((dt) => `<li><a href="#/jour/${dt}">${esc(cap(fmtDate(dt)))}<span>Lire →</span></a></li>`).join("")}
    </ul>`;
  window.scrollTo(0, 0);
}

/* ---------- Apprendre ---------- */

const PROG_KEY = "briefing-progression";
const prog = () => JSON.parse(localStorage.getItem(PROG_KEY) || '{"lues":{},"quiz":{}}');
const saveProg = (p) => localStorage.setItem(PROG_KEY, JSON.stringify(p));

/* ---------- Jeu : points, niveaux, série de jours, badges ---------- */

const JEU_KEY = "briefing-jeu";
const NIVEAUX = [
  [0, "Curieux", "🌱"],
  [100, "Observateur", "🔭"],
  [300, "Analyste", "🧠"],
  [700, "Stratège", "♟️"],
  [1500, "Diplomate", "🕊️"],
  [3000, "Géopolitologue", "🌍"],
];
const BADGES = {
  m1: ["🧭", "Les bases acquises"], m2: ["🛢️", "Maître des ressources"], m3: ["🏛️", "Connaisseur des puissances"],
  m4: ["💶", "Décrypteur de l'argent"], m5: ["🛡️", "Stratège de la défense"], m6: ["🌊", "Expert de l'océan Indien"],
  serie7: ["🔥", "7 jours d'affilée"], serie30: ["☄️", "30 jours d'affilée"], sansfaute: ["🎯", "Un quiz sans faute"],
  pays5: ["🧳", "5 pays explorés"], ortho1: ["✍️", "Toutes les séries d'une règle"], gram1: ["🧩", "Toutes les séries d'une notion de grammaire"], ia1: ["🤖", "Toutes les séries d'une leçon sur l'IA"], rheto1: ["🎤", "Toutes les séries d'une technique de rhétorique"], revision50: ["🔁", "50 révisions réussies"],
};
const jeu = () => JSON.parse(localStorage.getItem(JEU_KEY) || '{"xp":0,"jours":[],"badges":[],"revok":0,"pays":[]}');
const saveJeu = (j) => localStorage.setItem(JEU_KEY, JSON.stringify(j));

function niveau(xp) {
  let i = 0;
  while (i + 1 < NIVEAUX.length && xp >= NIVEAUX[i + 1][0]) i++;
  const [min, nom, ico] = NIVEAUX[i];
  const max = NIVEAUX[i + 1] ? NIVEAUX[i + 1][0] : min;
  return { nom, ico, min, max, pct: max > min ? Math.round((100 * (xp - min)) / (max - min)) : 100, suivant: NIVEAUX[i + 1]?.[1] };
}

function serie(j) {
  const s = new Set(j.jours);
  let n = 0, d = today();
  if (!s.has(d)) d = addDays(d, -1); // la série tient jusqu'à minuit
  while (s.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

function gagner(xp, raison, maj) {
  const j = jeu();
  const avant = niveau(j.xp).nom;
  j.xp += xp;
  if (!j.jours.includes(today())) j.jours = [...j.jours, today()].slice(-400);
  if (maj) maj(j);
  const nouveaux = [];
  const donner = (b) => {
    if (!j.badges.includes(b)) {
      j.badges.push(b);
      nouveaux.push(b);
    }
  };
  const sr = serie(j);
  if (sr >= 7) donner("serie7");
  if (sr >= 30) donner("serie30");
  if ((j.pays || []).length >= 5) donner("pays5");
  if ((j.revok || 0) >= 50) donner("revision50");
  (maj && maj.badges ? maj.badges : []).forEach(donner);
  saveJeu(j);
  toast(`+${xp} points · ${raison}`);
  const apres = niveau(j.xp);
  if (apres.nom !== avant) setTimeout(() => celebrer(`${apres.ico} Nouveau niveau : ${apres.nom} !`), 600);
  nouveaux.forEach((b, i) => setTimeout(() => celebrer(`${BADGES[b][0]} Badge débloqué : ${BADGES[b][1]}`), 900 + 900 * i));
  return j;
}

// Une mauvaise réponse coûte des points (demandé par Axel). Jamais en dessous de zéro.
const MALUS = 2;
function perdre(n = MALUS, raison = "mauvaise réponse") {
  const j = jeu();
  const avant = j.xp;
  j.xp = Math.max(0, j.xp - n);
  saveJeu(j);
  if (avant > j.xp) toast(`−${avant - j.xp} points · ${raison}`);
}

// Carte de rappel affichée sous une mauvaise réponse : la règle en bref et une astuce pour la retenir.
// Champ `rappel` de la fiche ({ regle, astuce }) s'il existe, sinon tiré des cartes 📌 et 💡 (ou « À retenir » d'une leçon).
function carteRappel(f) {
  if (!f) return "";
  const court = (t, n = 2) => String(t || "").split(/\n\n+/).slice(0, n).join("\n\n");
  let regle = "", astuce = "";
  const r = f.rappel || {};
  if (r.regle || r.astuce) {
    regle = r.regle || "";
    astuce = r.astuce || "";
  } else if ((f.regle || []).length) {
    regle = court(f.regle[0].texte);
    const c = f.regle.find((x) => /astuce|retenir|repérer/i.test(x.titre)) || f.regle.find((x) => /💡/.test(x.titre));
    if (c && c !== f.regle[0]) astuce = court(c.texte);
  } else if ((f.a_retenir || []).length) {
    regle = f.a_retenir.join("\n\n");
  }
  const cm = f.carte_mentale;
  if (!regle && !astuce && !cm) return "";
  return `<div class="carterappel"><p class="cr-titre">📌 Rappel · ${esc(f.titre || "")}</p>${paras2(regle)}${cm && cm.mnemo ? `<div class="cm">${mnemoCM(cm.mnemo)}</div>` : ""}${
    astuce ? `<div class="cr-astuce"><b>💡 Pour ne plus te tromper</b>${paras2(astuce)}</div>` : ""
  }${cm ? `<details class="cr-carte"><summary>🗺️ Revoir la carte mentale</summary>${carteMentale(cm)}</details>` : ""}</div>`;
}

function donnerBadge(b) {
  const j = jeu();
  if (j.badges.includes(b)) return;
  j.badges.push(b);
  saveJeu(j);
  setTimeout(() => celebrer(`${BADGES[b][0]} Badge débloqué : ${BADGES[b][1]}`), 700);
}

function toast(txt) {
  const t = document.createElement("div");
  t.className = "toast";
  t.textContent = txt;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add("show"), 10);
  setTimeout(() => {
    t.classList.remove("show");
    setTimeout(() => t.remove(), 400);
  }, 2200);
}

function celebrer(txt) {
  confettis();
  const t = document.createElement("div");
  t.className = "toast big";
  t.textContent = txt;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add("show"), 10);
  setTimeout(() => {
    t.classList.remove("show");
    setTimeout(() => t.remove(), 400);
  }, 3200);
}

function confettis() {
  const couleurs = ["#e0705f", "#ffd678", "#6fb3d2", "#79c99a", "#b3392f"];
  for (let i = 0; i < 40; i++) {
    const c = document.createElement("i");
    c.className = "confetti";
    c.style.left = Math.random() * 100 + "vw";
    c.style.background = couleurs[i % couleurs.length];
    c.style.animationDelay = Math.random() * 0.4 + "s";
    c.style.transform = `rotate(${Math.random() * 360}deg)`;
    document.body.appendChild(c);
    setTimeout(() => c.remove(), 2600);
  }
}

function carteJoueur() {
  const j = jeu();
  const n = niveau(j.xp);
  const sr = serie(j);
  return `<div class="player">
    <div class="lvl"><span class="lvlico">${n.ico}</span><div><b>${n.nom}</b><small>${j.xp} points${n.suivant ? ` · encore ${n.max - j.xp} pour ${n.suivant}` : ""}</small>
      <div class="progress"><div style="width:${n.pct}%"></div></div></div></div>
    <div class="streak ${sr ? "on" : ""}"><span>🔥</span><b>${sr}</b><small>jour${sr > 1 ? "s" : ""}</small></div>
  </div>
  ${
    j.badges.length
      ? `<div class="badges">${j.badges.map((b) => (BADGES[b] ? `<span title="${esc(BADGES[b][1])}">${BADGES[b][0]}</span>` : "")).join("")}</div>`
      : ""
  }`;
}

/* ---------- Apprendre : le chemin ---------- */

async function viewParcours() {
  const [parcours, dispo] = await Promise.all([getJSON("apprendre/parcours.json"), getJSON("apprendre/lecons/index.json")]);
  const ok = new Set(dispo.lecons);
  const p = prog();
  const suivante = parcours.modules.flatMap((m) => m.lecons).find((l) => ok.has(l.id) && !p.lues[l.id]);
  const rev = dues("geo:").length;
  const flash = flashTuile("#/apprendre/flash", statsFlash(await paquetGeo()));
  let k = 0;
  app.innerHTML = `
    <a class="back" href="#/">← Accueil</a>
    ${carteJoueur()}
    ${
      rev
        ? `<a class="revcard" href="#/apprendre/revision"><span>🔁</span><div><b>${rev} question${rev > 1 ? "s" : ""} à réviser</b><small>Le bon moment pour ancrer ce que tu as appris · +5 points par bonne réponse</small></div><span>›</span></a>`
        : ""
    }
    ${flash}
    ${parcours.modules
      .map((m) => {
        const lues = m.lecons.filter((l) => p.lues[l.id]).length;
        return `<section class="unit">
          <div class="unithead"><div><b>${esc(m.titre)}</b><small>${esc(m.description)}</small></div><span class="mcount">${lues}/${m.lecons.length}</span></div>
          <div class="path">${m.lecons
            .map((l) => {
              const etat = p.lues[l.id] ? "lue" : l === suivante ? "actuelle" : ok.has(l.id) ? "dispo" : "bientot";
              const pos = ["c", "r", "c", "l"][k++ % 4];
              const ico = etat === "lue" ? "✓" : etat === "bientot" ? "🔒" : etat === "actuelle" ? "★" : "●";
              const score = p.quiz[l.id] ? ` · ${p.quiz[l.id]}` : "";
              const c5 = ((p.etapes || {})[l.id]?.faites || []).filter(Boolean).length;
              const inner = `<span class="node ${etat}">${ico}</span><span class="nodelabel">${(l.reprend || []).length ? "🌀 " : ""}${esc(l.titre)}<small>${c5 && c5 < 5 && etat !== "bientot" ? `Étapes ${c5}/5 · ` : ""}${
                etat === "bientot" ? "Bientôt" : etat === "actuelle" ? "À toi de jouer !" : etat === "lue" ? "Terminée" + score : "Disponible"
              }</small></span>`;
              return etat === "bientot"
                ? `<div class="step ${pos}">${inner}</div>`
                : `<a class="step ${pos}" href="#/apprendre/${l.id}">${inner}</a>`;
            })
            .join("")}${m.lecons.length >= 2 ? noeudBilan(`#/apprendre/bilan/${m.id}`, lues === m.lecons.length, (p.bilans || {})[m.id], m.lecons.length - lues) : ""}</div></section>`;
      })
      .join("")}
    <p class="footer">Une nouvelle leçon se débloque chaque matin.</p>`;
  const cur = app.querySelector(".node.actuelle");
  if (cur) setTimeout(() => cur.scrollIntoView({ block: "center", behavior: "smooth" }), 150);
  else window.scrollTo(0, 0);
}

/* ---------- Apprendre : une leçon en cartes ---------- */

async function viewLecon(id) {
  const [parcours, l] = await Promise.all([getJSON("apprendre/parcours.json"), getJSON(`apprendre/lecons/${id}.json`), chargerMonde()]);
  const toutes = parcours.modules.flatMap((m) => m.lecons.map((x) => ({ ...x, module: m })));
  const i = toutes.findIndex((x) => x.id === id);
  const info = toutes[i];
  const suiv = toutes[i + 1];
  const paras = (t) => String(t || "").split(/\n\n+/).map((x) => `<p>${esc(x)}</p>`).join("");

  const slides = [];
  slides.push(`<div class="slide intro"><p class="dateline">${esc(info?.module.titre || "")}</p><h1>${esc(l.titre)}</h1><p class="lead">${esc(l.accroche)}</p><p class="meta">⏱️ ${esc(l.temps_lecture || 5)} min · ${l.quiz?.length || 0} questions</p></div>`);
  (l.sections || []).forEach((s) => slides.push(`<div class="slide"><h2>${esc(s.titre)}</h2>${paras(s.texte)}${illustrations(s)}</div>`));
  if ((l.chiffres || []).length)
    slides.push(`<div class="slide"><h2>🔢 En chiffres</h2>${l.chiffres
      .map((c) => `<div class="fig2"><b>${esc(c.valeur)}</b><div><div>${esc(c.legende)}</div>${c.sens ? `<div class="sens">→ ${esc(c.sens)}</div>` : ""}</div></div>`)
      .join("")}</div>`);
  if (l.racines) slides.push(`<div class="slide">${racines(l.racines).replace('class="block roots"', 'class="roots"')}</div>`);
  if ((l.a_retenir || []).length || l.dans_l_actu)
    slides.push(`<div class="slide"><h2>💡 À retenir</h2><ul class="keys">${(l.a_retenir || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>${
      l.dans_l_actu ? `<h2>📰 Dans l'actualité</h2><p>${esc(l.dans_l_actu)}</p>` : ""
    }</div>`);
  const nbContenu = slides.length;
  (l.quiz || []).forEach((q, qi) =>
    slides.push(`<div class="slide quizslide" data-q="${qi}"><p class="dateline">Question ${qi + 1}/${l.quiz.length}</p><h2>${esc(q.question)}</h2>${q.choix
      .map((c, ci) => `<button class="choice" data-q="${qi}" data-c="${ci}">${esc(c)}</button>`)
      .join("")}<div class="feedback" hidden></div></div>`)
  );
  slides.push(`<div class="slide fin"><div class="trophy">🏆</div><h1>Leçon terminée !</h1><p class="bigscore" id="finscore"></p><p class="meta" id="finxp"></p>
    ${suiv ? `<a class="done" href="#/apprendre">Retour au chemin</a>` : ""}
    <details class="srcs"><summary>📚 Sources</summary><ul>${(l.sources || [])
      .map((s) => `<li><a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">${esc(s.nom)}${s.titre ? " : " + esc(s.titre) : ""}</a></li>`)
      .join("")}</ul></details></div>`);

  app.innerHTML = `
    <div class="lessonbar"><a class="close" href="#/apprendre" aria-label="Fermer">✕</a><div class="segs">${slides
      .map(() => `<i></i>`)
      .join("")}</div></div>
    <div id="stage"></div>
    <div class="navbtns"><button class="ghostbtn" id="prev">←</button><button class="done" id="next">Continuer</button></div>`;

  let cur = 0, bons = 0;
  const repondu = {};
  const stage = document.getElementById("stage");
  const next = document.getElementById("next"), prev = document.getElementById("prev");

  function show(n) {
    cur = n;
    stage.innerHTML = slides[n];
    stage.firstElementChild.classList.add("enter");
    app.querySelectorAll(".segs i").forEach((s, k) => s.classList.toggle("on", k <= n));
    prev.style.visibility = n > 0 && n < slides.length - 1 ? "visible" : "hidden";
    const estQuiz = n >= nbContenu && n < slides.length - 1;
    next.hidden = n === slides.length - 1;
    next.disabled = estQuiz && !(n - nbContenu in repondu);
    next.textContent = n === slides.length - 2 ? "Terminer" : estQuiz ? "Continuer" : n === 0 ? "Commencer" : "Continuer";
    if (estQuiz) brancher(n - nbContenu);
    if (n === slides.length - 1) terminer();
    window.scrollTo(0, 0);
  }

  function brancher(qi) {
    const q = l.quiz[qi];
    if (qi in repondu) {
      marquer(qi, repondu[qi]);
      return;
    }
    stage.querySelectorAll(".choice").forEach((b) =>
      b.addEventListener("click", () => {
        if (qi in repondu) return;
        repondu[qi] = +b.dataset.c;
        const juste = repondu[qi] === q.reponse;
        if (juste) bons++;
        else perdre();
        noter(`geo:${id}:${qi}`, juste);
        marquer(qi, repondu[qi]);
        next.disabled = false;
        if (navigator.vibrate) navigator.vibrate(juste ? 30 : [60, 40, 60]);
      })
    );
  }

  function marquer(qi, choix) {
    const q = l.quiz[qi];
    const juste = choix === q.reponse;
    stage.querySelectorAll(".choice").forEach((x) => {
      x.disabled = true;
      if (+x.dataset.c === q.reponse) x.classList.add("good");
      else if (+x.dataset.c === choix) x.classList.add("bad", "shake");
    });
    const fb = stage.querySelector(".feedback");
    fb.className = "feedback " + (juste ? "ok" : "ko");
    fb.innerHTML = `<b>${juste ? "✓ Bravo !" : "✗ Pas tout à fait"}</b><p>${esc(q.explication)}</p>${juste ? "" : carteRappel(l)}`;
    fb.hidden = false;
  }

  let fini = false;
  function terminer() {
    const total = (l.quiz || []).length;
    document.getElementById("finscore").textContent = total ? `${bons} / ${total}` : "";
    if (fini) return;
    fini = true;
    const pr = prog();
    const deja = !!pr.lues[id];
    pr.lues[id] = true;
    if (total) pr.quiz[id] = `${bons}/${total}`;
    saveProg(pr);
    const xp = (deja ? 0 : 20) + bons * 10;
    document.getElementById("finxp").textContent = xp ? `+${xp} points` : "Leçon révisée";
    if (xp) gagner(xp, deja ? "quiz" : "leçon terminée");
    confettis();
    if (total && bons === total) donnerBadge("sansfaute");
    const mod = info?.module;
    if (mod && mod.lecons.every((x) => pr.lues[x.id])) donnerBadge(mod.id);
  }

  next.addEventListener("click", () => cur < slides.length - 1 && show(cur + 1));
  prev.addEventListener("click", () => cur > 0 && show(cur - 1));
  show(0);
}

/* ---------- Révisions espacées (commun aux pays et à la géopolitique) ---------- */

const SRS_KEY = "briefing-revisions";
const INTERVALLES = [0, 1, 3, 7, 14, 30, 60]; // jours d'attente selon la « boîte »
const today = () => new Date().toLocaleDateString("sv-SE"); // AAAA-MM-JJ local
const addDays = (iso, n) => {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString("sv-SE");
};
const srs = () => JSON.parse(localStorage.getItem(SRS_KEY) || "{}");
const saveSrs = (s) => localStorage.setItem(SRS_KEY, JSON.stringify(s));

function noter(cardId, juste) {
  const s = srs();
  const c = s[cardId] || { box: 0, vus: 0, ok: 0, debut: today() };
  c.vus++;
  if (juste) {
    c.ok++;
    c.box = Math.min(c.box + 1, INTERVALLES.length - 1);
  } else {
    c.box = 1;
  }
  c.due = addDays(today(), juste ? INTERVALLES[c.box] : 1);
  s[cardId] = c;
  saveSrs(s);
}

const dues = (prefix) => {
  const s = srs(), t = today();
  return Object.keys(s).filter((k) => k.startsWith(prefix) && s[k].due <= t);
};

const shuffle = (a) => {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// Lance une série de questions. q = { id, intitule (HTML), choix: [], bonne: index, explication }
function lancerSerie(titre, questions, retour, opts = {}) {
  let i = 0, score = 0;
  const etape = () => {
    if (i >= questions.length) {
      app.innerHTML = `
        <a class="back" href="${retour}">← Retour</a>
        <h1>Série terminée</h1>
        <p class="bigscore">${score} / ${questions.length}</p>
        <p class="meta">${score === questions.length ? "Parfait ! " : ""}Les questions ratées reviendront demain, les autres un peu plus tard : c'est ce qui ancre la mémoire.</p>
        ${score ? `<p class="meta"><b>+${score * (opts.xp || 5)} points</b></p>` : ""}
        <a class="done" href="${retour}">Continuer</a>`;
      if (!opts.fini) confettis();
      if (opts.fini) opts.fini(score);
      return;
    }
    const q = questions[i];
    app.innerHTML = `
      <a class="back" href="${retour}">← Arrêter</a>
      <p class="dateline">${esc(titre)} · ${i + 1}/${questions.length}</p>
      <div class="progress"><div style="width:${(100 * i) / questions.length}%"></div></div>
      <div class="qcard">${q.intitule}${q.act ? '<div class="actin"></div>' : ""}</div>
      ${q.act ? "" : q.choix.map((c, ci) => `<button class="choice" data-c="${ci}">${esc(c)}</button>`).join("")}
      <p class="expl" hidden></p>
      <button class="done" id="suivant" hidden>Suivant →</button>`;
    const suivant = () => {
      const s = document.getElementById("suivant");
      s.hidden = false;
      s.onclick = () => {
        i++;
        etape();
      };
    };
    // Question sous forme d'activité (conjugaison…) : mêmes règles, −2 points et carte de rappel si c'est faux.
    if (q.act) {
      const zone = app.querySelector(".actin");
      ACTIVITES[q.act.type](zone, q.act, (juste) => {
        if (juste) score++;
        noter(q.id, juste);
        if (juste) gagner(opts.xp || 5, opts.raison || "révision", (j) => (j.revok = (j.revok || 0) + 1));
        else {
          perdre();
          if (q.carte) zone.insertAdjacentHTML("beforeend", q.carte);
        }
        suivant();
      });
      window.scrollTo(0, 0);
      return;
    }
    app.querySelectorAll(".choice").forEach((b) =>
      b.addEventListener("click", () => {
        const juste = +b.dataset.c === q.bonne;
        if (juste) score++;
        noter(q.id, juste);
        if (juste) gagner(opts.xp || 5, opts.raison || "révision", (j) => (j.revok = (j.revok || 0) + 1));
        else perdre();
        app.querySelectorAll(".choice").forEach((x) => {
          x.disabled = true;
          if (+x.dataset.c === q.bonne) x.classList.add("good");
          else if (x === b) x.classList.add("bad");
        });
        const ex = app.querySelector(".expl");
        if (q.explication) {
          ex.textContent = q.explication;
          ex.hidden = false;
        }
        if (!juste && q.carte) ex.insertAdjacentHTML("afterend", q.carte);
        const s = document.getElementById("suivant");
        s.hidden = false;
        s.onclick = () => {
          i++;
          etape();
        };
      })
    );
    window.scrollTo(0, 0);
  };
  etape();
}

/* ---------- Lecteur en cartes (pays de la semaine, jour par jour) ---------- */

function lecteur({ slides, quiz, cle, retour, onFin, apres }) {
  const nbContenu = slides.length;
  const all = [...slides];
  (quiz || []).forEach((q, qi) =>
    all.push(`<div class="slide quizslide"><p class="dateline">Question ${qi + 1}/${quiz.length}</p><h2>${esc(q.question)}</h2>${q.choix
      .map((c, ci) => `<button class="choice" data-c="${ci}">${esc(c)}</button>`)
      .join("")}<div class="feedback" hidden></div></div>`)
  );
  all.push(`<div class="slide fin"><div class="trophy">🏆</div><h1>Journée terminée !</h1><p class="bigscore" id="finscore"></p><p class="meta" id="finxp"></p><a class="done" href="${retour}">Retour</a></div>`);
  app.innerHTML = `
    <div class="lessonbar"><a class="close" href="${retour}" aria-label="Fermer">✕</a><div class="segs">${all.map(() => "<i></i>").join("")}</div></div>
    <div id="stage"></div>
    <div class="navbtns"><button class="ghostbtn" id="prev">←</button><button class="done" id="next">Continuer</button></div>`;
  let cur = 0, bons = 0, fini = false;
  const rep = {};
  const stage = document.getElementById("stage"), next = document.getElementById("next"), prev = document.getElementById("prev");
  const marquer = (qi, choix) => {
    const q = quiz[qi], juste = choix === q.reponse;
    stage.querySelectorAll(".choice").forEach((x) => {
      x.disabled = true;
      if (+x.dataset.c === q.reponse) x.classList.add("good");
      else if (+x.dataset.c === choix) x.classList.add("bad", "shake");
    });
    const fb = stage.querySelector(".feedback");
    fb.className = "feedback " + (juste ? "ok" : "ko");
    fb.innerHTML = `<b>${juste ? "✓ Bravo !" : "✗ Pas tout à fait"}</b><p>${esc(q.explication)}</p>`;
    fb.hidden = false;
  };
  function show(n) {
    cur = n;
    stage.innerHTML = all[n];
    stage.firstElementChild.classList.add("enter");
    app.querySelectorAll(".segs i").forEach((s, k) => s.classList.toggle("on", k <= n));
    prev.style.visibility = n > 0 && n < all.length - 1 ? "visible" : "hidden";
    const qi = n - nbContenu, estQuiz = qi >= 0 && n < all.length - 1;
    next.hidden = n === all.length - 1;
    next.disabled = estQuiz && !(qi in rep);
    next.textContent = n === all.length - 2 ? "Terminer" : n === 0 ? "Commencer" : "Continuer";
    if (estQuiz) {
      if (qi in rep) marquer(qi, rep[qi]);
      else
        stage.querySelectorAll(".choice").forEach((b) =>
          b.addEventListener("click", () => {
            if (qi in rep) return;
            rep[qi] = +b.dataset.c;
            const juste = rep[qi] === quiz[qi].reponse;
            if (juste) bons++;
            noter(cle(qi), juste);
            marquer(qi, rep[qi]);
            next.disabled = false;
          })
        );
    }
    if (n === all.length - 1 && !fini) {
      fini = true;
      document.getElementById("finscore").textContent = quiz.length ? `${bons} / ${quiz.length}` : "";
      const xp = onFin(bons, quiz.length);
      document.getElementById("finxp").textContent = xp ? `+${xp} points` : "";
      confettis();
    }
    if (apres) apres(stage);
    window.scrollTo(0, 0);
  }
  next.addEventListener("click", () => cur < all.length - 1 && show(cur + 1));
  prev.addEventListener("click", () => cur > 0 && show(cur - 1));
  show(0);
}

const PJ_KEY = "briefing-pays-jours";
const pjEtat = () => JSON.parse(localStorage.getItem(PJ_KEY) || "{}");

async function blocPays(f, k) {
  const paras = (t) => String(t || "").split(/\n\n+/).map((x) => `<p>${esc(x)}</p>`).join("");
  if (k === "accroche") return `<div class="slide intro"><div class="cflag big">${f.drapeau}</div><h1 style="text-align:center">${esc(f.nom)}</h1><p class="lead">${esc(f.accroche)}</p></div>`;
  if (k === "identite") return `<div class="slide"><h2>🪪 Carte d'identité</h2><dl class="ident">${(f.identite || []).map((x) => `<dt>${esc(x.label)}</dt><dd>${esc(x.valeur)}</dd>`).join("")}</dl></div>`;
  if (k === "carte") return `<div class="slide">${(await carteHtml(f.id, f.carte)).replace('class="block"', 'class="nob"')}</div>`;
  if (k === "racines") return `<div class="slide">${racines(f.racines).replace('class="block roots"', 'class="roots"')}</div>`;
  if (k === "chiffres")
    return `<div class="slide"><h2>🔢 Les chiffres et ce qu'ils veulent dire</h2>${(f.chiffres || [])
      .map((c) => `<div class="fig2"><b>${esc(c.valeur)}</b><div><div>${esc(c.legende)}</div>${c.sens ? `<div class="sens">→ ${esc(c.sens)}</div>` : ""}</div></div>`)
      .join("")}</div>`;
  if (k === "a_retenir") return `<div class="slide"><h2>💡 À retenir</h2><ul class="keys">${(f.a_retenir || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>`;
  if (k.startsWith("section:")) {
    const s = f.sections[+k.split(":")[1]];
    return s ? `<div class="slide"><h2>${esc(s.titre)}</h2>${paras(s.texte)}</div>` : "";
  }
  return "";
}

async function viewJourPays(id, jour) {
  const f = await getJSON(`pays/fiches/${id}.json`);
  const j = (f.jours || []).find((x) => x.jour === +jour);
  if (!j) return viewFichePays(id);
  const slides = [];
  for (const k of j.contenu) slides.push(await blocPays(f, k));
  slides[0] = slides[0].replace(/^(<div class="slide[^>]*>)/, `$1<p class="dateline">${f.drapeau} ${esc(f.nom)} · Jour ${j.jour} : ${esc(j.titre)}</p>`);
  lecteur({
    slides: slides.filter(Boolean),
    quiz: j.quiz || [],
    cle: (qi) => `paysj:${id}:${j.jour}:${qi}`,
    retour: "#/pays",
    onFin: (bons, total) => {
      const et = pjEtat();
      const deja = !!et[`${id}:${j.jour}`];
      et[`${id}:${j.jour}`] = `${bons}/${total}`;
      localStorage.setItem(PJ_KEY, JSON.stringify(et));
      const xp = (deja ? 0 : 10) + bons * 10;
      if (xp) gagner(xp, "pays de la semaine", (g) => { if (f.jours.every((x) => et[`${id}:${x.jour}`]) && !(g.pays || []).includes(id)) g.pays = [...(g.pays || []), id]; });
      if (total && bons === total) donnerBadge("sansfaute");
      return xp;
    },
    apres: (stage) => {
      const sc = stage.querySelector(".mapscroll"), on = stage.querySelector(".mapscroll .land.on");
      if (sc && on) {
        const b = on.getBoundingClientRect(), c = sc.getBoundingClientRect();
        sc.scrollLeft = b.left - c.left + b.width / 2 - c.width / 2;
      }
    },
  });
}

async function revisionPays() {
  const ks = dues("paysj:");
  const qs = [];
  for (const id of [...new Set(ks.map((k) => k.split(":")[1]))]) {
    try {
      const f = await getJSON(`pays/fiches/${id}.json`);
      ks.filter((k) => k.split(":")[1] === id).forEach((k) => {
        const [, , jr, qi] = k.split(":");
        const q = (f.jours.find((x) => x.jour === +jr) || {}).quiz?.[+qi];
        if (!q) return;
        const ordre = shuffle(q.choix.map((_, ci) => ci));
        qs.push({ id: k, intitule: `<p class="meta">${f.drapeau} ${esc(f.nom)}</p><h2 class="qtitle">${esc(q.question)}</h2>`, choix: ordre.map((ci) => q.choix[ci]), bonne: ordre.indexOf(q.reponse), explication: q.explication });
      });
    } catch (e) {}
  }
  if (!qs.length) {
    app.innerHTML = `<a class="back" href="#/pays">← Retour</a><h1>Rien à réviser aujourd'hui</h1><p>Les questions déjà vues reviendront ici au bon moment.</p>`;
    return;
  }
  lancerSerie("Révisions pays", shuffle(qs).slice(0, 15), "#/pays");
}

/* ---------- Le pays de la semaine ---------- */

async function viewPaysSemaine() {
  const idx = await getJSON("pays/fiches/index.json");
  const [actuel, ...anciens] = idx.fiches;
  const rev = dues("paysj:").length + dues("pays:").length;
  let semaine = `<p class="empty">Le premier pays arrive lundi.</p>`;
  if (actuel) {
    const f = await getJSON(`pays/fiches/${actuel.id}.json`);
    const jr = jourDeRegle(f.date);
    const et = pjEtat();
    semaine = `
      <div class="card next country"><span class="more">Cette semaine</span><div class="cflag">${f.drapeau}</div><h3>${esc(f.nom)}</h3><p>${esc(f.accroche)}</p></div>
      <h2 class="section-title">Une partie par jour</h2>
      <ul class="lessons">${(f.jours || [])
        .map((j) => {
          const fait = et[`${f.id}:${j.jour}`];
          const etat = fait ? "lue" : j.jour === Math.min(jr, 7) ? "actuelle" : j.jour < jr ? "dispo" : "bientot";
          const ico = fait ? "✓" : etat === "bientot" ? "🔒" : j.jour;
          const inner = `<span class="ico ${etat === "actuelle" ? "dispo" : etat}">${ico}</span><span><b>Jour ${j.jour} · ${esc(j.titre)}</b><br><small>${
            fait ? "Terminé · " + esc(fait) : etat === "actuelle" ? "À faire aujourd'hui" : etat === "bientot" ? "Se débloque dans " + (j.jour - jr) + " jour" + (j.jour - jr > 1 ? "s" : "") : "Disponible"
          }</small></span>`;
          return `<li>${etat === "bientot" ? `<div class="lesson off">${inner}</div>` : `<a class="lesson ${etat === "actuelle" ? "today" : ""}" href="#/pays/${f.id}/jour/${j.jour}">${inner}</a>`}</li>`;
        })
        .join("")}</ul>
      <a class="done ghost" href="#/pays/${f.id}">Voir la fiche entière</a>`;
  }
  app.innerHTML = `
    <a class="back" href="#/">← Accueil</a>
    <h1>Le pays de la semaine</h1>
    <p class="meta">Un pays par semaine, découvert un peu chaque jour, avec un petit quiz. Les questions reviennent ensuite en révision.</p>
    ${rev ? `<a class="revcard" href="#/pays/revision"><span>🔁</span><div><b>${rev} question${rev > 1 ? "s" : ""} à réviser</b><small>Les pays des semaines passées reviennent au bon moment</small></div><span>›</span></a>` : ""}
    ${semaine}
    ${
      anciens.length
        ? `<h2 class="section-title">Les semaines précédentes</h2><ul class="lessons">${anciens
            .map((f) => `<li><a class="lesson" href="#/pays/${f.id}"><span class="ico flagico">${f.drapeau}</span><span><b>${esc(f.nom)}</b><br><small>Semaine du ${esc(fmtDate(f.date))}</small></span></a></li>`)
            .join("")}</ul>`
        : ""
    }`;
  window.scrollTo(0, 0);
}

async function viewFichePays(id) {
  const f = await getJSON(`pays/fiches/${id}.json`);
  const carte = await carteHtml(f.id, f.carte);
  app.innerHTML = `
  <article class="fiche lecon">
    <a class="back" href="#/pays">← Le pays de la semaine</a>
    <div class="cflag big">${f.drapeau}</div>
    <h1>${esc(f.nom)}</h1>
    <p class="lead">${esc(f.accroche)}</p>
    <section class="block"><h2>🪪 Carte d'identité</h2><dl class="ident">${(f.identite || [])
      .map((x) => `<dt>${esc(x.label)}</dt><dd>${esc(x.valeur)}</dd>`)
      .join("")}</dl></section>
    ${carte}
    ${
      (f.chiffres || []).length
        ? `<section class="block"><h2>🔢 Les chiffres et ce qu'ils veulent dire</h2>${f.chiffres
            .map((c) => `<div class="fig2"><b>${esc(c.valeur)}</b><div><div>${esc(c.legende)}</div>${c.sens ? `<div class="sens">→ ${esc(c.sens)}</div>` : ""}</div></div>`)
            .join("")}</section>`
        : ""
    }
    ${(f.sections || []).map((s) => `<section class="block"><h2>${esc(s.titre)}</h2>${String(s.texte || "").split(/\n\n+/).map((t) => `<p>${esc(t)}</p>`).join("")}</section>`).join("")}
    ${racines(f.racines)}
    ${(f.a_retenir || []).length ? `<section class="block"><h2>💡 À retenir</h2><ul>${f.a_retenir.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></section>` : ""}
    ${f.quiz ? quizHtml(f.quiz) : ""}
    <section class="block sources"><h2>📚 Sources</h2><ul>${(f.sources || [])
      .map((s) => `<li><a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">${esc(s.nom)}${s.titre ? " : " + esc(s.titre) : ""}</a></li>`)
      .join("")}</ul></section>
    <button class="done" id="paysLu"></button>
  </article>`;
  if (f.quiz) brancherQuiz(f.quiz, (qi) => `pays:${id}:${qi}`, (n) => {
    if (n) gagner(n * 10, "quiz", () => {});
    if (n === f.quiz.length) donnerBadge("sansfaute");
  });
  const lu = document.getElementById("paysLu");
  const majLu = () => {
    const vu = (jeu().pays || []).includes(id);
    lu.textContent = vu ? "✓ Fiche lue" : "J'ai lu cette fiche (+15 points)";
    lu.classList.toggle("is-done", vu);
  };
  majLu();
  lu.addEventListener("click", () => {
    if ((jeu().pays || []).includes(id)) return;
    gagner(15, "fiche pays", (j) => (j.pays = [...(j.pays || []), id]));
    confettis();
    majLu();
  });
  const sc = app.querySelector(".mapscroll"), on = app.querySelector(".mapscroll .land.on");
  if (sc && on) {
    const b = on.getBoundingClientRect(), c = sc.getBoundingClientRect();
    sc.scrollLeft = b.left - c.left + b.width / 2 - c.width / 2;
  }
  window.scrollTo(0, 0);
}

// Carte du monde en projection équirectangulaire : x = (lon + 180) * 10, y = (90 - lat) * 10.
const XY = (lat, lon) => [(lon + 180) * 10, (90 - lat) * 10];

async function carteHtml(code, carte) {
  let monde;
  try {
    monde = await getJSON("pays/monde.json");
  } catch (e) {
    return "";
  }
  const pays = (focus) =>
    Object.entries(monde)
      .map(([k, d]) => `<path d="${d}" class="${k === code ? "land on" : "land"}"${focus ? ' vector-effect="non-scaling-stroke"' : ""}/>`)
      .join("");
  const pts = (carte && carte.points) || [];
  const r = 44;
  const monde_svg = `<p class="meta">Fais glisser la carte pour explorer.</p><div class="mapscroll"><svg class="map wide" viewBox="0 40 3600 1720" role="img" aria-label="Carte du monde">
    <rect x="0" y="40" width="3600" height="1720" class="sea"/>${pays()}
    ${pts
      .map((p, i) => {
        const [x, y] = XY(p.lat, p.lon);
        return `<g class="pin"><circle cx="${x}" cy="${y}" r="${r}"/><text x="${x}" y="${y + 15}" font-size="44">${i + 1}</text></g>`;
      })
      .join("")}
  </svg></div>`;
  const legende = pts.length
    ? `<ol class="maplegend">${pts.map((p) => `<li>${esc(p.nom)}</li>`).join("")}</ol>`
    : "";
  let zoom = "";
  const z = carte && carte.zoom;
  if (z && z.bbox) {
    const [lo1, la1, lo2, la2] = z.bbox;
    const [x1, y1] = XY(la2, lo1), [x2, y2] = XY(la1, lo2);
    const w = x2 - x1, h = y2 - y1, fs = w / 28;
    zoom = `<p class="maptitle">${esc(z.titre || "Zoom")}</p>
    <svg class="map" viewBox="${x1} ${y1} ${w} ${h}" role="img" aria-label="${esc(z.titre || "Zoom")}">
      <rect x="${x1}" y="${y1}" width="${w}" height="${h}" class="sea"/>${pays(true)}
      ${(z.points || [])
        .map((p) => {
          const [x, y] = XY(p.lat, p.lon);
          return `<g class="pin"><circle cx="${x}" cy="${y}" r="${fs / 3}"/><text class="lbl" x="${x + fs / 2}" y="${y + fs / 3}" font-size="${fs}">${esc(p.nom)}</text></g>`;
        })
        .join("")}
    </svg>`;
  }
  return `<section class="block"><h2>🗺️ Où est-ce ?</h2>${monde_svg}${legende}${zoom}</section>`;
}

/* ---------- Illustrations : cartes thématiques et images (briefings et leçons) ---------- */
// Une carte se décrit en JSON (voir PROMPT.md) : l'app la dessine à partir de pays/monde.json,
// sans image externe. Champs : titre, projection, bbox ou centre, groupes, points, fleches, legende, source.
let MONDE = null;
async function chargerMonde() {
  if (!MONDE) MONDE = await getJSON("pays/monde.json").catch(() => ({}));
  return MONDE;
}

// Les tracés de monde.json sont en projection équirectangulaire (10 unités par degré). Les projections proposées
// sont toutes cylindriques : x reste le même, seule la hauteur y dépend de la projection.
const PROJS = {
  equi: { nom: "Projection équirectangulaire", y: (lat) => (90 - lat) * 10 },
  mercator: {
    nom: "Projection de Mercator (1569) : les angles sont justes, les surfaces gonflent vers les pôles",
    y: (lat) => {
      const p = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
      return 900 - (Math.log(Math.tan(Math.PI / 4 + p / 2)) * 1800) / Math.PI;
    },
  },
  peters: {
    nom: "Projection de Gall-Peters (1855, 1973) : les surfaces sont justes, les formes s'étirent",
    y: (lat) => 900 - (3600 / Math.PI) * Math.sin((lat * Math.PI) / 180),
  },
};
const tracesCache = {};
function traces(proj) {
  if (tracesCache[proj]) return tracesCache[proj];
  const fy = PROJS[proj].y, out = {};
  for (const [k, d] of Object.entries(MONDE || {})) {
    if (proj === "equi") { out[k] = d; continue; }
    const t = d.match(/[MLlz]|-?\d+(?:\.\d+)?/g) || [];
    let x = 0, y = 0, x0 = 0, y0 = 0, cmd = "M", s = "", i = 0;
    while (i < t.length) {
      const v = t[i];
      if (v === "M" || v === "l" || v === "L") { cmd = v; i++; continue; }
      if (v === "z") { s += "z"; x = x0; y = y0; i++; continue; }
      const a = +t[i], b = +t[i + 1];
      i += 2;
      if (cmd === "l") { x += a; y += b; } else { x = a; y = b; }
      if (cmd === "M") { x0 = x; y0 = y; }
      s += `${cmd === "M" ? "M" : "L"}${x} ${Math.round(fy(90 - y / 10) * 10) / 10}`;
      if (cmd === "M") cmd = "L";
    }
    out[k] = s;
  }
  return (tracesCache[proj] = out);
}

let numCarte = 0;
function svgCarte(c, cls = "map") {
  const proj = PROJS[c.projection] ? c.projection : "equi";
  const fy = PROJS[proj].y;
  const ctr = typeof c.centre === "number" ? c.centre : 0;
  let [lo1, la1, lo2, la2] = Array.isArray(c.bbox) && c.bbox.length === 4 ? c.bbox : [ctr - 180, -58, ctr + 180, 84];
  if (lo2 <= lo1) lo2 += 360; // zone à cheval sur l'antiméridien (Pacifique)
  const x1 = (lo1 + 180) * 10, x2 = (lo2 + 180) * 10, y1 = fy(la2), y2 = fy(la1);
  const w = x2 - x1, h = y2 - y1;
  const groupe = {};
  (c.groupes || []).forEach((g, i) => (g.pays || []).forEach((k) => (groupe[k] = i % 4)));
  const t = traces(proj);
  const copies = [0];
  if (x1 < 0) copies.push(-3600);
  if (x2 > 3600) copies.push(3600);
  const terres = copies
    .map((dx) => `<g${dx ? ` transform="translate(${dx} 0)"` : ""}>${Object.entries(t)
      .map(([k, d]) => `<path d="${d}" class="land${k in groupe ? " g" + groupe[k] : ""}" vector-effect="non-scaling-stroke"/>`)
      .join("")}</g>`)
    .join("");
  const P = (lat, lon) => {
    let x = (lon + 180) * 10;
    if (x < x1) x += 3600;
    if (x > x2) x -= 3600;
    return [x, fy(lat)];
  };
  const id = "fl" + ++numCarte;
  const sw = w / 260;
  const fleches = (c.fleches || [])
    .map((f) => {
      if (!Array.isArray(f.de) || !Array.isArray(f.vers)) return "";
      const [ax, ay] = P(f.de[0], f.de[1]), [bx, by] = P(f.vers[0], f.vers[1]);
      const mx = (ax + bx) / 2 - (by - ay) * 0.18, my = (ay + by) / 2 + (bx - ax) * 0.18;
      return `<path class="arrow" d="M${ax} ${ay}Q${mx} ${my} ${bx} ${by}" stroke-width="${sw}" marker-end="url(#${id})"/>`;
    })
    .join("");
  const pts = c.points || [];
  const numerotes = w > 1500; // carte très large : pastilles numérotées + légende, sinon étiquettes sur la carte
  const fs = numerotes ? w / 38 : w / 30;
  const pins = pts
    .map((p, i) => {
      const [x, y] = P(p.lat, p.lon);
      if (numerotes)
        return `<g class="pin"><circle cx="${x}" cy="${y}" r="${fs * 0.75}"/><text x="${x}" y="${y + fs * 0.35}" font-size="${fs}">${i + 1}</text></g>`;
      const gauche = p.cote ? p.cote === "gauche" : x > x1 + w * 0.68;
      return `<g class="pin"><circle cx="${x}" cy="${y}" r="${fs / 3}"/><text class="lbl${gauche ? " end" : ""}" x="${gauche ? x - fs / 2 : x + fs / 2}" y="${y + fs / 3}" font-size="${fs}">${esc(p.nom)}</text></g>`;
    })
    .join("");
  return `<svg class="${cls}" viewBox="${x1} ${y1} ${w} ${h}" role="img" aria-label="${esc(c.titre || "Carte")}">
    <defs><marker id="${id}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="arrowhead"/></marker></defs>
    <rect x="${x1}" y="${y1}" width="${w}" height="${h}" class="sea"/>${terres}${fleches}${pins}</svg>`;
}

function legendeCarte(c) {
  const groupes = (c.groupes || []).filter((g) => g.nom);
  const pts = c.points || [];
  const large = (() => {
    const b = c.bbox;
    if (!Array.isArray(b) || b.length !== 4) return true;
    let w = b[2] - b[0];
    if (w <= 0) w += 360;
    return w * 10 > 1500;
  })();
  const fl = (c.fleches || []).filter((f) => f.nom);
  return `${groupes.length ? `<ul class="mapkey">${groupes.map((g, i) => `<li><i class="sw g${i % 4}"></i>${esc(g.nom)}</li>`).join("")}</ul>` : ""}
    ${fl.length ? `<ul class="mapkey">${fl.map((f) => `<li><i class="sw arr"></i>${esc(f.nom)}</li>`).join("")}</ul>` : ""}
    ${large && pts.length ? `<ol class="maplegend">${pts.map((p) => `<li>${esc(p.nom)}</li>`).join("")}</ol>` : ""}
    ${c.legende ? `<p class="figcap">👁️ ${esc(c.legende)}</p>` : ""}
    ${c.source ? `<p class="figsrc">Source : ${esc(c.source)}</p>` : ""}`;
}

function carteFig(c) {
  if (!c || !MONDE || !Object.keys(MONDE).length) return "";
  const titre = c.titre ? `<p class="figtitle">${esc(c.titre)}</p>` : "";
  if (c.projection === "comparer")
    return `<figure class="fig">${titre}${["mercator", "peters"]
      .map((p) => `<p class="maptitle">${esc(PROJS[p].nom)}</p>${svgCarte({ ...c, projection: p })}`)
      .join("")}${legendeCarte(c)}</figure>`;
  return `<figure class="fig">${titre}${svgCarte(c)}${legendeCarte(c)}</figure>`;
}

// Images : uniquement des fichiers libres de Wikimedia Commons, avec leur crédit.
const safeImg = (u) => (/^https:\/\/upload\.wikimedia\.org\//.test(u || "") ? u : "");
function imageFig(im) {
  const u = safeImg(im && im.url);
  if (!u) return "";
  const credit = im.credit
    ? `<small>${im.source ? `<a href="${esc(safeUrl(im.source))}" target="_blank" rel="noopener">${esc(im.credit)}</a>` : esc(im.credit)}</small>`
    : "";
  return `<figure class="fig"><img src="${esc(u)}" alt="${esc(im.alt || im.legende || "")}" loading="lazy">${
    im.legende || credit ? `<figcaption>${esc(im.legende || "")} ${credit}</figcaption>` : ""
  }</figure>`;
}

const illustrations = (o) => (o ? carteFig(o.carte) + imageFig(o.image) : "");
const vignette = (item) => (item.carte && MONDE && Object.keys(MONDE).length ? `<div class="thumb">${svgCarte({ ...item.carte, projection: item.carte.projection === "comparer" ? "mercator" : item.carte.projection, points: (item.carte.points || []).map((p) => ({ ...p, nom: "" })) }, "map mini")}</div>` : "");

function quizHtml(quiz) {
  if (!(quiz || []).length) return "";
  return `<section class="block quiz"><h2>🧠 Testez-vous</h2>${quiz
    .map(
      (q, qi) => `<div class="q" data-q="${qi}"><p><b>${qi + 1}. ${esc(q.question)}</b></p>${q.choix
        .map((c, ci) => `<button class="choice" data-q="${qi}" data-c="${ci}">${esc(c)}</button>`)
        .join("")}<p class="expl" hidden>${esc(q.explication)}</p></div>`
    )
    .join("")}<p class="score" hidden></p></section>`;
}

function brancherQuiz(quiz, carte, fini) {
  const answered = {};
  app.querySelectorAll(".quiz .choice").forEach((b) =>
    b.addEventListener("click", () => {
      const qi = +b.dataset.q, ci = +b.dataset.c;
      if (qi in answered) return;
      const bonne = quiz[qi].reponse;
      answered[qi] = ci === bonne;
      noter(carte(qi), answered[qi]);
      app.querySelectorAll(`.choice[data-q="${qi}"]`).forEach((x) => {
        x.disabled = true;
        if (+x.dataset.c === bonne) x.classList.add("good");
        else if (x === b) x.classList.add("bad");
      });
      app.querySelector(`.q[data-q="${qi}"] .expl`).hidden = false;
      if (Object.keys(answered).length === quiz.length) {
        const n = Object.values(answered).filter(Boolean).length;
        const el = app.querySelector(".score");
        el.textContent = `Score : ${n}/${quiz.length}. Ces questions reviendront en révision.`;
        el.hidden = false;
        if (fini) fini(n);
      }
    })
  );
}

/* ---------- Révision de la géopolitique ---------- */

async function serieGeo(prefix = "geo", dossier = "apprendre/lecons", retour = "#/apprendre") {
  const ids = [...new Set(dues(prefix + ":").map((k) => k.split(":")[1]))];
  const qs = [];
  for (const id of ids) {
    try {
      const l = await getJSON(`${dossier}/${id}.json`);
      dues(`${prefix}:${id}:`).forEach((k) => {
        const qi = +k.split(":")[2];
        const q = l.quiz[qi];
        if (!q) return;
        const ordre = shuffle(q.choix.map((c, ci) => ci));
        qs.push({
          id: k,
          intitule: `<p class="meta">${esc(l.titre || l.nom)}</p><h2 class="qtitle">${esc(q.question)}</h2>`,
          choix: ordre.map((ci) => q.choix[ci]),
          bonne: ordre.indexOf(q.reponse),
          explication: q.explication,
          carte: carteRappel(l),
        });
      });
    } catch (e) {}
  }
  if (!qs.length) {
    app.innerHTML = `<a class="back" href="${retour}">← Retour</a><h1>Rien à réviser aujourd'hui</h1><p>Les questions déjà vues reviendront ici au bon moment.</p>`;
    return;
  }
  lancerSerie("Révisions", shuffle(qs), retour);
}

/* ---------- Schémas de grammaire et d'orthographe (rendus par l'app, sans image) ---------- */
// Une règle d'orthographe ou une notion de grammaire porte des `schema` sur ses cartes (voir PROMPT.md).
// Types : phrase (mots colorés selon leur nature, flèches « remplace »), tableau, arbre (un test qui oriente),
// etapes (une méthode pas à pas), manip (une manipulation : avant → après).
const NATURES = {
  nom: "Nom", determinant: "Déterminant", adjectif: "Adjectif", pronom: "Pronom", verbe: "Verbe",
  adverbe: "Adverbe", preposition: "Préposition", conjonction: "Conjonction", auxiliaire: "Auxiliaire",
};
const natKey = (n) => String(n || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const natCls = (n) => (NATURES[natKey(n)] ? ` nat-${natKey(n)}` : "");
// *mot* = mot mis en valeur ; {pronom:leur} = mot coloré selon sa nature.
const marque = (s) =>
  esc(s)
    .replace(/\{([a-zéèêàâîôûç]+):([^}]+)\}/gi, (m, n, t) => `<b class="nat${natCls(n)}">${t}</b>`)
    .replace(/\*([^*]+)\*/g, "<mark>$1</mark>");

function schemaPhrase(s) {
  const lignes = Array.isArray(s.phrases) ? s.phrases : [s.mots || []];
  const liens = (s.liens || []).filter((l) => l.de && l.vers);
  const html = lignes
    .map((mots) => `<p class="ph">${(mots || [])
      .map((m) => {
        if (typeof m === "string") return `<span class="w">${esc(m)}</span>`;
        const lbl = m.etiquette || m.fonction || NATURES[natKey(m.nature)] || "";
        return `<span class="w wtag${natCls(m.nature)}"${m.id ? ` data-id="${esc(m.id)}"` : ""}><span class="wt">${esc(m.t)}</span>${lbl ? `<small>${esc(lbl)}</small>` : ""}</span>`;
      })
      .join(" ")}</p>`)
    .join("");
  return `<div class="phrases${liens.length ? " avec-liens" : ""}" data-liens="${esc(JSON.stringify(liens))}">${html}</div>`;
}

function schemaTableau(s) {
  const cols = s.colonnes || [];
  return `<div class="tabwrap"><table class="tab">${cols.length ? `<thead><tr>${cols.map((c) => `<th>${marque(c)}</th>`).join("")}</tr></thead>` : ""}<tbody>${(s.lignes || [])
    .map((l) => `<tr>${(l || []).map((c, i) => (i === 0 && s.entete_ligne !== false ? `<th>${marque(c)}</th>` : `<td>${marque(c)}</td>`)).join("")}</tr>`)
    .join("")}</tbody></table></div>`;
}

function schemaArbre(s) {
  const b = s.branches || [];
  return `<div class="arbre"><div class="q">❓ ${marque(s.question)}</div><div class="branches n${b.length}">${b
    .map((x) => `<div class="br${natCls(x.nature)}"><div class="si">${marque(x.si)}</div><div class="alors">${marque(x.alors)}</div>${(x.exemples || []).length ? `<ul>${x.exemples.map((e) => `<li>${marque(e)}</li>`).join("")}</ul>` : ""}${x.note ? `<p class="note">${marque(x.note)}</p>` : ""}</div>`)
    .join("")}</div></div>`;
}

function schemaEtapes(s) {
  return `<ol class="etapes">${(s.etapes || [])
    .map((e) => `<li><div class="q">${marque(e.question)}</div>${e.oui ? `<div class="oui${natCls(e.nature)}"><span>Oui →</span> ${marque(e.oui)}</div>` : ""}${e.non ? `<div class="non"><span>Non ↓</span> ${marque(e.non)}</div>` : ""}</li>`)
    .join("")}</ol>${s.fin ? `<p class="fin">🏁 ${marque(s.fin)}</p>` : ""}`;
}

function schemaManip(s) {
  return `<div class="manips">${(s.lignes || [])
    .map((l) => `<div class="manip${l.ok === false ? " ko" : ""}"><div class="av">${marque(l.avant)}</div><div class="fl">${esc(l.geste || "")}</div><div class="ap">${marque(l.apres)}</div>${l.verdict ? `<div class="vd">${l.ok === false ? "✗" : "✓"} ${marque(l.verdict)}</div>` : ""}</div>`)
    .join("")}</div>`;
}

const SCHEMAS = { phrase: schemaPhrase, tableau: schemaTableau, arbre: schemaArbre, etapes: schemaEtapes, manip: schemaManip };

function schemaFig(s) {
  if (!s || !SCHEMAS[s.type]) return "";
  return `<figure class="fig schema s-${s.type}">${s.titre ? `<p class="figtitle">${esc(s.titre)}</p>` : ""}${SCHEMAS[s.type](s)}${
    s.legende ? `<p class="figcap">👁️ ${esc(s.legende)}</p>` : ""
  }</figure>`;
}
const schemas = (o) => (o ? [].concat(o.schema || []).map(schemaFig).join("") : "");

// Flèches « remplace » : dessinées une fois la page affichée, d'après la position réelle des mots.
function dessinerLiens(root = document) {
  root.querySelectorAll(".phrases.avec-liens").forEach((box) => {
    box.querySelector("svg.liens")?.remove();
    let liens = [];
    try { liens = JSON.parse(box.dataset.liens || "[]"); } catch (e) {}
    const r0 = box.getBoundingClientRect();
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "liens");
    svg.setAttribute("width", r0.width);
    svg.setAttribute("height", r0.height);
    const mid = "fl-" + Math.random().toString(36).slice(2, 8);
    svg.innerHTML = `<defs><marker id="${mid}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z"/></marker></defs>`;
    liens.forEach((l) => {
      const a = box.querySelector(`[data-id="${CSS.escape(l.de)}"] .wt`), b = box.querySelector(`[data-id="${CSS.escape(l.vers)}"] .wt`);
      if (!a || !b) return;
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      const ax = ra.left + ra.width / 2 - r0.left, ay = ra.top - r0.top - 2;
      const bx = rb.left + rb.width / 2 - r0.left, by = rb.top - r0.top - 2;
      const haut = Math.min(ay, by) - Math.min(26, 10 + Math.abs(bx - ax) / 8);
      const p = document.createElementNS(ns, "path");
      p.setAttribute("d", `M${ax} ${ay}C${ax} ${haut} ${bx} ${haut} ${bx} ${by}`);
      p.setAttribute("marker-end", `url(#${mid})`);
      svg.appendChild(p);
      if (l.nom) {
        const t = document.createElementNS(ns, "text");
        t.setAttribute("x", (ax + bx) / 2);
        t.setAttribute("y", haut + 6);
        t.textContent = l.nom;
        svg.appendChild(t);
      }
    });
    box.appendChild(svg);
  });
  dessinerCM(root);
}
/* ---------- Carte mentale (demandée par Axel) ---------- */
// La notion au centre, des encadrés thématiques reliés par des flèches, des exemples surlignés,
// des pictos, et une phrase mnémotechnique illustrée. Format dans PROMPT.md (« La carte mentale »).
// Dans les textes : [mot] = mot encadré (le mot étudié), **mot** = gras, *mot* = surligné, {pronom:leur} = couleur de nature.
const marqueCM = (t) =>
  esc(t)
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/\[([^\]]+)\]/g, '<span class="cm-box">$1</span>')
    .replace(/\{([a-zéèêàâîôûç]+):([^}]+)\}/gi, (m, n, x) => `<b class="nat${natCls(n)}">${x}</b>`)
    .replace(/\*([^*]+)\*/g, "<mark>$1</mark>");

function pointsCM(points) {
  return `<ul>${(points || [])
    .map((x) => (typeof x === "string" ? `<li>${marqueCM(x)}</li>` : `<li>${marqueCM(x.t || "")}${(x.sous || []).length ? pointsCM(x.sous) : ""}</li>`))
    .join("")}</ul>`;
}

function mnemoCM(m) {
  if (!m || !m.phrase) return "";
  return `<div class="cm-br cm-mnemo"><p class="cm-tab">🧠 Phrase mnémotechnique</p><div class="cm-in">${m.image ? `<div class="cm-img" aria-hidden="true">${esc(m.image)}</div>` : ""}<p class="cm-phrase">« ${marqueCM(m.phrase)} »</p>${
    m.liste ? `<p class="cm-liste">→ ${marqueCM(m.liste)}</p>` : ""
  }${m.explication ? `<p class="cm-expl">${marqueCM(m.explication)}</p>` : ""}</div></div>`;
}

function carteMentale(c) {
  if (!c || !c.centre) return "";
  const br = (c.branches || []).map(
    (b, i) => `<div class="cm-br c${i % 6}"><p class="cm-tab">${b.ico ? `<span class="cm-ico">${esc(b.ico)}</span> ` : ""}${esc(b.titre || "")}</p><div class="cm-in">${pointsCM(b.points)}</div></div>`
  );
  const haut = br.slice(0, Math.ceil(br.length / 2)), bas = br.slice(Math.ceil(br.length / 2));
  return `<div class="cm"><div class="cm-grid">${haut.join("")}${haut.length % 2 ? '<div class="cm-vide"></div>' : ""}<div class="cm-centre"><span>${esc(c.centre)}</span>${
    c.sous_titre ? `<small>${esc(c.sous_titre)}</small>` : ""
  }</div>${bas.join("")}${bas.length % 2 ? '<div class="cm-vide"></div>' : ""}${mnemoCM(c.mnemo)}</div></div>`;
}

const figCarteMentale = (c) =>
  c && c.centre ? `<figure class="fig schema s-cm">${c.titre ? `<p class="figtitle">${esc(c.titre)}</p>` : ""}${carteMentale(c)}${c.legende ? `<p class="figcap">👁️ ${esc(c.legende)}</p>` : ""}</figure>` : "";

// Flèches du centre vers chaque encadré, tracées une fois la carte affichée (comme les liens des schémas).
function dessinerCM(root = document) {
  root.querySelectorAll(".cm").forEach((box) => {
    box.querySelector("svg.cm-fl")?.remove();
    const centre = box.querySelector(".cm-centre");
    if (!centre || !box.offsetWidth) return;
    const r0 = box.getBoundingClientRect(), rc = centre.getBoundingClientRect();
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "cm-fl");
    svg.setAttribute("width", r0.width);
    svg.setAttribute("height", r0.height);
    const mid = "cm-" + Math.random().toString(36).slice(2, 8);
    svg.innerHTML = `<defs><marker id="${mid}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z"/></marker></defs>`;
    // Les flèches partent du centre et suivent la gouttière entre les deux colonnes, puis entrent dans
    // l'encadré par le côté : elles ne traversent jamais un autre encadré.
    const cx = rc.left + rc.width / 2 - r0.left;
    box.querySelectorAll(".cm-br").forEach((b) => {
      const rb = b.getBoundingClientRect();
      const dessus = rb.bottom <= rc.top + 2;
      const sy = dessus ? rc.top - r0.top : rc.bottom - r0.top;
      let d;
      if (rb.width > r0.width * 0.7) {
        d = `M${cx} ${sy}V${dessus ? rb.bottom - r0.top + 1 : rb.top - r0.top - 1}`;
      } else {
        const gauche = rb.left + rb.width / 2 - r0.left < cx;
        const y = rb.top - r0.top + Math.min(16, rb.height / 2);
        d = `M${cx} ${sy}V${y}H${gauche ? rb.right - r0.left + 1 : rb.left - r0.left - 1}`;
      }
      const l = document.createElementNS(ns, "path");
      l.setAttribute("d", d);
      l.setAttribute("marker-end", `url(#${mid})`);
      svg.appendChild(l);
    });
    box.appendChild(svg);
  });
}

let liensTimer;
document.addEventListener("toggle", (e) => e.target.matches?.(".cr-carte") && e.target.open && dessinerCM(e.target), true);
window.addEventListener("resize", () => { clearTimeout(liensTimer); liensTimer = setTimeout(() => dessinerLiens(), 150); });

/* ---------- Modules « règle + séries d'exercices » : orthographe et rhétorique ---------- */

const MODULES = {
  ortho: {
    id: "ortho", dir: "orthographe/regles", key: "briefing-ortho", titre: "Orthographe", ico: "✍️", programme: "orthographe/programme.json",
    unite: "règle", enCours: "Règle en cours", vues: "Règles déjà vues", badge: "ortho1", jours: [1, 3, 5],
    intro: "Une nouvelle règle le lundi, le mercredi et le vendredi. Exercices et entraînement sans limite, et les anciennes règles reviennent en rappel pour bien s'ancrer.",
  },
  gram: {
    id: "gram", dir: "grammaire/regles", key: "briefing-gram", titre: "Grammaire", ico: "🧩", programme: "grammaire/programme.json",
    unite: "notion", enCours: "Notion en cours", vues: "Notions déjà vues", badge: "gram1", jours: [1, 2, 3, 4, 5, 6],
    seuil: 0.8, // demandé par Axel : la notion suivante s'ouvre avec 80 % de réussite à la précédente
    intro: "En parallèle de l'orthographe : une nouvelle notion chaque jour sauf le dimanche, pour toujours en avoir une d'avance, pour reconnaître la nature et la fonction des mots. La notion suivante s'ouvre quand tu as 80 % à la précédente (quiz Vérifier ou série bilan). Exercices sans limite, et les anciennes notions reviennent en rappel.",
  },
  ia: {
    id: "ia", dir: "ia/lecons", key: "briefing-ia", titre: "Comprendre l'IA", ico: "🤖",
    unite: "leçon", enCours: "Leçon en cours", vues: "Leçons déjà vues", badge: "ia1",
    intro: "Du macro au micro : la techno, les ressources, les acteurs, puis les usages et les subtilités. Une leçon courte le mercredi et le dimanche, exercices sans limite et rappels des leçons précédentes.",
  },
  rheto: {
    id: "rheto", dir: "rhetorique/fiches", key: "briefing-rheto", titre: "Rhétorique", ico: "🎤",
    unite: "technique", enCours: "Technique de la semaine", vues: "Techniques déjà vues", badge: "rheto1",
    intro: "Une technique par semaine, chaque lundi : la reconnaître dans un discours, savoir y répondre, et l'utiliser toi-même. Exercices sans limite, et les anciennes techniques reviennent en rappel.",
  },
};

const jourDeRegle = (debut) => Math.floor((new Date(today() + "T12:00:00") - new Date(debut + "T12:00:00")) / 864e5) + 1;
const trou = (phrase) => esc(phrase).replace(/_{3,}/g, '<span class="blank">______</span>');
const modEtat = (M) => JSON.parse(localStorage.getItem(M.key) || '{"fait":{}}');
const orthoEtat = () => modEtat(MODULES.ortho);
const estConj = (it) => it && it.type === "conjugaison";
const poolMod = (r) => r.exercices.flatMap((ex) => ex.items.map((it, i) => ({ it, j: ex.jour, i })));

function questionsMod(M, regle, items, rappel = false) {
  return items.map(({ it, j, i }) => {
    const meta = `<p class="meta">${rappel ? '<span class="rappel">🔁 Rappel</span> ' : ""}${esc(regle.titre)}</p>`;
    // Une question de conjugaison (saisie libre) passe par le moteur d'activités.
    if (estConj(it)) return { id: `${M.id}:${regle.id}:${j}:${i}`, intitule: meta, act: it, carte: carteRappel(regle) };
    const ordre = shuffle(it.choix.map((_, ci) => ci));
    return {
      id: `${M.id}:${regle.id}:${j}:${i}`,
      intitule: `<p class="meta">${rappel ? '<span class="rappel">🔁 Rappel</span> ' : ""}${esc(regle.titre)}</p>${it.consigne ? `<p class="consigne">${esc(it.consigne)}</p>` : ""}<h2 class="qtitle phrase">${trou(it.phrase)}</h2>`,
      choix: ordre.map((ci) => it.choix[ci]),
      bonne: ordre.indexOf(it.reponse),
      explication: it.explication,
      carte: carteRappel(regle),
    };
  });
}

// Quelques questions des fiches précédentes, glissées en fin de série pour ancrer.
async function rappelsMod(M, idActuelle, n = 2) {
  try {
    const idx = await getJSON(`${M.dir}/index.json`);
    const anciennes = idx.regles.filter((a) => a.id !== idActuelle).slice(0, 6);
    if (!anciennes.length) return [];
    const regles = await Promise.all(anciennes.map((a) => getJSON(`${M.dir}/${a.id}.json`).catch(() => null)));
    const tous = regles.filter(Boolean).flatMap((r) => poolMod(r).map((x) => ({ r, x })));
    const dus = new Set(dues(M.id + ":"));
    const prio = tous.filter(({ r, x }) => dus.has(`${M.id}:${r.id}:${x.j}:${x.i}`));
    const choix = [...shuffle(prio), ...shuffle(tous.filter((t) => !prio.includes(t)))].slice(0, n);
    return choix.flatMap(({ r, x }) => questionsMod(M, r, [x], true));
  } catch (e) {
    return [];
  }
}

// Progression par seuil (M.seuil, ex. 0.8) : une notion publiée reste verrouillée tant que la précédente du chemin
// n'a pas été réussie à ce niveau. Réussite = le meilleur de : quiz Vérifier, série bilan (la dernière), moyenne des séries
// quand elles sont toutes faites, bilan de l'unité de la notion.
// Une notion déjà commencée reste ouverte, et la première du chemin l'est toujours.
const ratio = (s) => {
  const m = String(s || "").match(/(\d+)\s*\/\s*(\d+)/);
  return m && +m[2] ? +m[1] / +m[2] : 0;
};
async function reussiteMod(M, et, id, unite) {
  const st = (et.etapes || {})[id] || {};
  let best = Math.max(ratio(st.meilleur), ratio(st.verifier));
  if (unite !== undefined) best = Math.max(best, ratio((et.bilans || {})[unite]));
  try {
    const r = await getJSON(`${M.dir}/${id}.json`);
    const scores = r.exercices.map((ex) => et.fait[`${id}:${ex.jour}`]);
    if (scores.length) best = Math.max(best, ratio(scores.at(-1)));
    if (scores.length && scores.every(Boolean)) {
      const [b, t] = scores.reduce(([b, t], x) => { const m = String(x).match(/(\d+)\s*\/\s*(\d+)/); return m ? [b + +m[1], t + +m[2]] : [b, t]; }, [0, 0]);
      if (t) best = Math.max(best, b / t);
    }
  } catch (e) {}
  return best;
}
async function verrousMod(M) {
  const v = new Map();
  if (!M.seuil || !M.programme) return v;
  let prog, idx;
  try { [prog, idx] = await Promise.all([getJSON(M.programme), getJSON(`${M.dir}/index.json`)]); } catch (e) { return v; }
  const pub = new Map(idx.regles.map((a) => [a.id, a]));
  const ordre = (prog.unites || []).flatMap((u) => u.regles);
  (prog.regles || []).forEach((r) => !ordre.includes(r.id) && ordre.push(r.id));
  [...idx.regles].reverse().forEach((a) => !ordre.includes(a.id) && ordre.push(a.id));
  const pubs = ordre.filter((id) => pub.has(id));
  const et = modEtat(M);
  const commencee = (id) => (etapesEtat(et, id).faites || []).some(Boolean) || Object.keys(et.fait).some((k) => k.startsWith(id + ":"));
  for (let k = 1; k < pubs.length; k++) {
    const id = pubs[k], prec = pubs[k - 1];
    if (commencee(id)) continue;
    const ui = (prog.unites || []).findIndex((u) => u.regles.includes(prec));
    const score = await reussiteMod(M, et, prec, ui >= 0 ? ui : undefined);
    if (v.has(prec) || score < M.seuil) v.set(id, { prec, titre: pub.get(prec).titre, score });
  }
  return v;
}
const msgVerrou = (M, x) =>
  `Réussis « ${x.titre} » à ${Math.round(M.seuil * 100)} % (quiz Vérifier ou série bilan) pour débloquer cette ${M.unite}.${x.score ? ` Ton meilleur score : ${Math.round(x.score * 100)} %.` : ""}`;
function pageVerrou(M, x) {
  app.innerHTML = `<a class="back" href="#/${M.id}">← Retour</a>
    <div class="slide intro"><div class="trophy">🔒</div><h1>Pas encore débloquée</h1><p class="lead">${esc(msgVerrou(M, x))}</p>
    <a class="done" href="#/${M.id}/regle/${x.prec}">Travailler « ${esc(x.titre)} »</a></div>`;
  window.scrollTo(0, 0);
}

// Jour prévu de parution des prochaines fiches, dans l'ordre du chemin (une par jour de parution du module).
function datesParution(M, idx, ids) {
  if (!M.jours || !ids.length) return {};
  const iso = (d) => d.toLocaleDateString("sv-SE");
  const d = new Date(today() + "T12:00:00");
  const derniere = idx.regles[0]?.debut;
  if (derniere && derniere >= today()) d.setDate(d.getDate() + 1); // déjà une parution aujourd'hui
  const res = {};
  const auj = today(), demain = iso(new Date(Date.now() + 864e5));
  for (const id of ids) {
    while (!M.jours.includes(d.getDay())) d.setDate(d.getDate() + 1);
    const j = iso(d);
    res[id] = j === auj ? "aujourd'hui" : j === demain ? "demain" : d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
    d.setDate(d.getDate() + 1);
  }
  return res;
}

// Le parcours en chemin, comme la géopolitique : unités en bandeaux, une pastille par règle ou notion.
// Terminée = toutes ses séries faites ; l'étoile = la première publiée pas encore terminée ; cadenas = pas encore publiée.
async function cheminMod(M, idx, et, verrous = new Map()) {
  let prog;
  try { prog = await getJSON(M.programme); } catch (e) { return ""; }
  const titres = Object.fromEntries((prog.regles || []).map((r) => [r.id, r.titre]));
  const spir = new Set((prog.regles || []).filter((r) => (r.reprend || []).length).map((r) => r.id));
  const unites = (prog.unites || []).map((u) => ({ ...u, regles: [...u.regles] }));
  const ranges = new Set(unites.flatMap((u) => u.regles));
  const reste = (prog.regles || []).map((r) => r.id).filter((id) => !ranges.has(id));
  const publiees = new Map(idx.regles.map((a) => [a.id, a]));
  // Une notion publiée qui n'est pas au programme (découpe, demande d'Axel) rejoint la fin.
  idx.regles.forEach((a) => { if (!ranges.has(a.id) && !reste.includes(a.id)) { reste.push(a.id); titres[a.id] = a.titre; } });
  if (reste.length) unites.push({ titre: `${unites.length + 1}. La suite`, description: "Les prochaines au programme.", regles: reste });
  const fichiers = await Promise.all([...publiees.keys()].map((id) => getJSON(`${M.dir}/${id}.json`).then((r) => [id, r]).catch(() => [id, null])));
  const series = Object.fromEntries(fichiers.map(([id, r]) => [id, r ? r.exercices.map((ex) => ex.jour) : []]));
  const faites = (id) => series[id].filter((j) => et.fait[`${id}:${j}`]).length;
  const cinq = (id) => etapesEtat(et, id).faites.filter(Boolean).length;
  // Terminée : les 5 étapes faites, ou toutes les séries (les deux chemins restent valables).
  const finie = (id) => publiees.has(id) && (cinq(id) === 5 || (series[id].length > 0 && faites(id) === series[id].length));
  const ordre = unites.flatMap((u) => u.regles);
  const suivante = ordre.find((id) => publiees.has(id) && !verrous.has(id) && !finie(id));
  // Pas encore publiée ≠ verrouillée : on annonce le jour prévu de publication (jours de parution du module).
  const prevues = datesParution(M, idx, ordre.filter((id) => !publiees.has(id)));
  let k = 0;
  return unites
    .map((u, ui) => {
      const n = u.regles.filter(finie).length;
      return `<section class="unit u-${M.id}">
        <div class="unithead"><div><b>${esc(u.titre)}</b><small>${esc(u.description || "")}</small></div><span class="mcount">${n}/${u.regles.length}</span></div>
        <div class="path">${u.regles
          .map((id) => {
            const pub = publiees.has(id);
            const verrou = verrous.get(id);
            const etat = finie(id) ? "lue" : id === suivante ? "actuelle" : verrou ? "bientot" : pub ? "dispo" : "bientot";
            const pos = ["c", "r", "c", "l"][k++ % 4];
            const ico = etat === "lue" ? "✓" : etat === "bientot" ? (pub ? "🔒" : "⏳") : etat === "actuelle" ? "★" : "●";
            const f = pub ? faites(id) : 0, tot = pub ? series[id].length : 0;
            const c5 = pub ? cinq(id) : 0;
            const enCours = c5 ? `Étapes ${c5}/5` : `En cours · ${f}/${tot}`;
            const sous = verrou ? `${Math.round(M.seuil * 100)} % à la précédente` : etat === "bientot" ? (prevues[id] ? `Pas encore écrite · prévue ${prevues[id]}` : "Pas encore écrite") : etat === "lue" ? (c5 === 5 ? "Terminée · 5 étapes" : `Terminée · ${f}/${tot}`) : c5 || f ? enCours : etat === "actuelle" ? "À toi de jouer !" : "Disponible";
            const inner = `<span class="node ${etat}">${ico}</span><span class="nodelabel">${spir.has(id) ? "🌀 " : ""}${esc(titres[id] || id)}<small>${sous}</small></span>`;
            return pub && !verrou ? `<a class="step ${pos}" href="#/${M.id}/regle/${id}">${inner}</a>` : `<div class="step ${pos}">${inner}</div>`;
          })
          .join("")}${
          ui < (prog.unites || []).length && u.regles.length >= 2
            ? noeudBilan(`#/${M.id}/bilan/${ui}`, n === u.regles.length, (et.bilans || {})[ui], u.regles.length - n)
            : ""
        }</div></section>${u.regles.includes(idx.regles[0]?.id) ? "<!--en-cours-->" : ""}`;
    })
    .join("");
}

async function viewMod(M) {
  let idx = { regles: [] };
  try { idx = await getJSON(`${M.dir}/index.json`); } catch (e) {}
  const [actuelle, ...anciennes] = idx.regles;
  const et = modEtat(M);
  const rev = dues(M.id + ":").length;
  const flash = idx.regles.length ? flashTuile(`#/${M.id}/flash`, statsFlash(await paquetMod(M))) : "";
  let bloc = "";
  const verrous = await verrousMod(M);
  const vActuelle = actuelle && verrous.get(actuelle.id);
  if (vActuelle) {
    bloc = `<div class="card next verrou"><span class="more">🔒 ${M.enCours}</span><h3>${esc(actuelle.titre)}</h3><p>${esc(msgVerrou(M, vActuelle))}</p>
      <a class="more" href="#/${M.id}/regle/${vActuelle.prec}">Travailler « ${esc(vActuelle.titre)} » →</a></div>`;
  } else if (actuelle) {
    const r = await getJSON(`${M.dir}/${actuelle.id}.json`);
    const prochaine = r.exercices.find((ex) => !et.fait[`${r.id}:${ex.jour}`]);
    const vue = Object.keys(et.fait).some((k) => k.startsWith(r.id + ":"));
    bloc = `
      <a class="card next" href="#/${M.id}/regle/${r.id}"><span class="more">${M.enCours}</span><h3>${esc(r.titre)}</h3><p>${esc(r.accroche)}</p><span class="more">${vue ? "Revoir" : "Découvrir"} la ${M.unite} →</span></a>
      <h2 class="section-title">Les séries d'exercices</h2>
      <p class="meta">Toutes débloquées : enchaîne-les à ton rythme.${anciennes.length ? ` Chaque série finit par 2 questions de rappel des ${M.unite}s précédentes.` : ""}</p>
      <div class="days">${r.exercices
        .map((ex) => {
          const fait = et.fait[`${r.id}:${ex.jour}`];
          const etat = fait ? "lue" : ex === prochaine ? "actuelle" : "dispo";
          const inner = `<span class="node ${etat}">${fait ? "✓" : ex.jour}</span><small>${fait ? esc(fait) : "Série " + ex.jour}</small>`;
          const href = !vue && ex === prochaine ? `#/${M.id}/regle/${r.id}` : `#/${M.id}/exercice/${r.id}/${ex.jour}`;
          return `<a class="day" href="${href}">${inner}</a>`;
        })
        .join("")}</div>
      <a class="revcard" href="#/${M.id}/entrainement/${r.id}"><span>🎯</span><div><b>Entraînement libre</b><small>10 questions tirées au hasard, autant de fois que tu veux</small></div><span>›</span></a>`;
  }
  const chemin = M.programme ? await cheminMod(M, idx, et, verrous) : "";
  app.innerHTML = `
    <a class="back" href="#/">← Accueil</a>
    <h1>${M.titre}</h1>
    <p class="meta">${M.intro}</p>
    ${rev ? `<a class="revcard" href="#/${M.id}/revision"><span>🔁</span><div><b>${rev} question${rev > 1 ? "s" : ""} à réviser</b><small>Les ${M.unite}s déjà vues reviennent au bon moment</small></div><span>›</span></a>` : ""}
    ${flash}
    ${chemin.includes("<!--en-cours-->") ? chemin.replace("<!--en-cours-->", `<div class="encours">${bloc}</div>`) : `${chemin}${bloc || `<p class="empty">La première ${M.unite} arrive bientôt.</p>`}`}
    ${
      !chemin && anciennes.length
        ? `<h2 class="section-title">${M.vues}</h2><ul class="lessons">${anciennes
            .map((a) => `<li><a class="lesson" href="#/${M.id}/regle/${a.id}"><span class="ico lue">✓</span><span><b>${esc(a.titre)}</b><br><small>Vue le ${esc(fmtDate(a.debut))}</small></span></a></li>`)
            .join("")}</ul>`
        : ""
    }`;
  const cur = chemin && app.querySelector(".node.actuelle");
  if (cur) setTimeout(() => cur.scrollIntoView({ block: "center", behavior: "smooth" }), 150);
  else window.scrollTo(0, 0);
}

async function viewRegleMod(M, id) {
  const r = await getJSON(`${M.dir}/${id}.json`);
  const paras = (t) => String(t || "").split(/\n\n+/).map((x) => `<p>${esc(x)}</p>`).join("");
  const et = modEtat(M);
  const prochaine = r.exercices.find((ex) => !et.fait[`${r.id}:${ex.jour}`]);
  app.innerHTML = `
  <article class="fiche lecon">
    <a class="back" href="#/${M.id}">← ${M.titre}</a>
    <p class="dateline">${M.titre}</p>
    <h1>${esc(r.titre)}</h1>
    <p class="lead">${esc(r.accroche)}</p>
    ${bandeauSpirale(await titresReprises(M.id, r))}
    ${blocEtapes(M, r.id)}
    ${r.carte_mentale ? `<h2 class="section-title">🗺️ La carte mentale</h2>${figCarteMentale(r.carte_mentale)}` : ""}
    <h2 class="section-title">La fiche</h2>
    ${(r.regle || []).map((s) => `<section class="block"><h2>${esc(s.titre)}</h2>${paras(s.texte)}${schemas(s)}</section>`).join("")}
    ${
      (r.exemples || []).length
        ? `<section class="block"><h2>✅ Exemples</h2>${r.exemples
            .map((e) => `<div class="fig2 ex"><b>✓</b><div><div>${esc(e.bon)}</div>${e.pourquoi ? `<div class="sens">→ ${esc(e.pourquoi)}</div>` : ""}</div></div>`)
            .join("")}</section>`
        : ""
    }
    ${prochaine ? `<a class="done" href="#/${M.id}/exercice/${r.id}/${prochaine.jour}">S'exercer : série ${prochaine.jour}</a>` : `<a class="done" href="#/${M.id}/entrainement/${r.id}">🎯 Entraînement libre</a>`}
    <a class="done ghost" href="#/${M.id}/flash/${r.id}">🃏 Flash cards de cette ${M.unite}</a>
    <details class="srcs"><summary>📚 Pour aller plus loin</summary><ul>${(r.sources || [])
      .map((s) => `<li><a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">${esc(s.nom)}${s.titre ? " : " + esc(s.titre) : ""}</a></li>`)
      .join("")}</ul></details>
  </article>`;
  dessinerLiens(app);
  window.scrollTo(0, 0);
}

async function exerciceMod(M, id, jour) {
  const r = await getJSON(`${M.dir}/${id}.json`);
  const ex = r.exercices.find((e) => e.jour === +jour);
  if (!ex) return viewMod(M);
  const qs = [...questionsMod(M, r, ex.items.map((it, i) => ({ it, j: ex.jour, i }))), ...(await rappelsMod(M, r.id))];
  lancerSerie(`Série ${ex.jour} · ${ex.titre}`, qs, `#/${M.id}`, {
    xp: 10,
    raison: M.titre.toLowerCase(),
    fini: (score) => {
      const et = modEtat(M);
      et.fait[`${id}:${jour}`] = `${score}/${qs.length}`;
      localStorage.setItem(M.key, JSON.stringify(et));
      confettis();
      if (score === qs.length) donnerBadge("sansfaute");
      if (r.exercices.every((e) => et.fait[`${id}:${e.jour}`])) donnerBadge(M.badge);
    },
  });
}

async function entrainementMod(M, id) {
  const r = await getJSON(`${M.dir}/${id}.json`);
  const qs = [...questionsMod(M, r, shuffle(poolMod(r)).slice(0, 8)), ...(await rappelsMod(M, r.id))];
  lancerSerie(`Entraînement · ${r.titre}`, qs, `#/${M.id}`, { xp: 5, raison: "entraînement" });
}

async function revisionMod(M) {
  const ids = [...new Set(dues(M.id + ":").map((k) => k.split(":")[1]))];
  const items = [];
  for (const id of ids) {
    try {
      const r = await getJSON(`${M.dir}/${id}.json`);
      dues(`${M.id}:${id}:`).forEach((k) => {
        const [, , j, i] = k.split(":");
        const ex = r.exercices.find((e) => e.jour === +j);
        if (ex && ex.items[+i]) items.push(...questionsMod(M, r, [{ it: ex.items[+i], j: +j, i: +i }]));
      });
    } catch (e) {}
  }
  if (!items.length) {
    app.innerHTML = `<a class="back" href="#/${M.id}">← Retour</a><h1>Rien à réviser aujourd'hui</h1><p>Les questions déjà travaillées reviendront ici au bon moment.</p>`;
    return;
  }
  lancerSerie(`Révisions · ${M.titre}`, shuffle(items).slice(0, 15), `#/${M.id}`, { xp: 5, raison: "révision" });
}

async function routeMod(parts) {
  const M = MODULES[parts[0]];
  if (M.seuil && ["regle", "exercice", "entrainement", "flash", "etapes"].includes(parts[1]) && parts[2]) {
    const x = (await verrousMod(M)).get(parts[2]);
    if (x) return pageVerrou(M, x);
  }
  if (parts[1] === "regle") return viewRegleMod(M, parts[2]);
  if (parts[1] === "exercice") return exerciceMod(M, parts[2], parts[3]);
  if (parts[1] === "entrainement") return entrainementMod(M, parts[2]);
  if (parts[1] === "revision") return revisionMod(M);
  if (parts[1] === "flash") return flashMod(M, parts[2]);
  if (parts[1] === "etapes") return parcoursMod(M, parts[2], parts[3]);
  if (parts[1] === "bilan") return bilanMod(M, parts[2]);
  return viewMod(M);
}

/* ---------- Flash cards : recto / verso, « je savais » ou « à revoir » ---------- */
// Les cartes sont tirées du contenu existant (exercices, exemples, quiz, chiffres) : chaque nouvelle fiche publiée en ajoute.
// La progression passe par la même répétition espacée que les révisions, sous le préfixe « flash: ».

const FLASH_N = 12;

function cartesMod(M, r) {
  const cartes = [];
  poolMod(r).forEach(({ it, j, i }) => {
    if (estConj(it)) {
      const rep = (it.reponses || [])[0] || "";
      cartes.push({
        id: `flash:${M.id}:${r.id}:${j}:${i}`,
        theme: r.titre,
        recto: `<p class="consigne">Conjugue</p>${it.phrase ? `<p class="fc-q">${trou(it.phrase)}</p>` : ""}<p class="fc-q"><b>${esc(it.verbe)}</b> · ${esc(it.temps)}${it.sujet ? ` · ${esc(it.sujet)}` : ""}</p>`,
        verso: `<p class="fc-big">${esc(rep)}</p>${it.explication ? `<p class="fc-expl">${esc(it.explication)}</p>` : ""}`,
      });
      return;
    }
    const bonne = it.choix[it.reponse];
    const aTrou = /_{3,}/.test(it.phrase);
    cartes.push({
      id: `flash:${M.id}:${r.id}:${j}:${i}`,
      theme: r.titre,
      recto: `${it.consigne ? `<p class="consigne">${esc(it.consigne)}</p>` : aTrou ? `<p class="consigne">Complète la phrase</p>` : ""}<p class="fc-q">${trou(it.phrase)}</p>`,
      verso: `${aTrou ? `<p class="fc-q">${esc(it.phrase).replace(/_{3,}/g, `<b class="fc-rep">${esc(bonne)}</b>`)}</p>` : `<p class="fc-big">${esc(bonne)}</p>`}${it.explication ? `<p class="fc-expl">${esc(it.explication)}</p>` : ""}`,
    });
  });
  (r.exemples || []).forEach((e, k) => {
    if (!e.pourquoi) return;
    cartes.push({
      id: `flash:${M.id}:${r.id}:ex:${k}`,
      theme: r.titre,
      recto: `<p class="consigne">Explique cet exemple</p><p class="fc-q">${esc(e.bon)}</p>`,
      verso: `<p class="fc-q">${esc(e.bon)}</p><p class="fc-expl">${esc(e.pourquoi)}</p>`,
    });
  });
  return cartes;
}

function cartesGeo(l) {
  const cartes = [];
  (l.quiz || []).forEach((q, k) =>
    cartes.push({
      id: `flash:geo:${l.id}:q:${k}`,
      theme: l.titre,
      recto: `<p class="fc-q">${esc(q.question)}</p>`,
      verso: `<p class="fc-big">${esc(q.choix[q.reponse])}</p>${q.explication ? `<p class="fc-expl">${esc(q.explication)}</p>` : ""}`,
    })
  );
  (l.chiffres || []).forEach((c, k) =>
    cartes.push({
      id: `flash:geo:${l.id}:c:${k}`,
      theme: l.titre,
      recto: `<p class="consigne">À quoi correspond ce chiffre ?</p><p class="fc-big">${esc(c.valeur)}</p>`,
      verso: `<p class="fc-big">${esc(c.valeur)}</p><p class="fc-q">${esc(c.legende)}</p>${c.sens ? `<p class="fc-expl">${esc(c.sens)}</p>` : ""}`,
    })
  );
  return cartes;
}

async function paquetMod(M, id) {
  const ids = id ? [id] : (await getJSON(`${M.dir}/index.json`)).regles.map((a) => a.id);
  const fiches = await Promise.all(ids.map((x) => getJSON(`${M.dir}/${x}.json`).catch(() => null)));
  return fiches.filter(Boolean).flatMap((r) => cartesMod(M, r));
}

async function paquetGeo() {
  const dispo = await getJSON("apprendre/lecons/index.json");
  const p = prog();
  // Seulement les leçons déjà ouvertes : pas de cartes sur ce qu'on n'a pas encore appris.
  const ids = dispo.lecons.filter((x) => p.lues[x]);
  const lecons = await Promise.all(ids.map((x) => getJSON(`apprendre/lecons/${x}.json`).catch(() => null)));
  return lecons.filter(Boolean).flatMap(cartesGeo);
}

// Le tirage : d'abord les cartes dues, puis les nouvelles, puis celles qu'on reverra bientôt.
function tirerCartes(cartes, n = FLASH_N) {
  const s = srs(), t = today();
  const dues = shuffle(cartes.filter((c) => s[c.id] && s[c.id].due <= t));
  const neuves = shuffle(cartes.filter((c) => !s[c.id]));
  const autres = cartes.filter((c) => s[c.id] && s[c.id].due > t).sort((a, b) => (s[a.id].due < s[b.id].due ? -1 : 1));
  return [...dues, ...neuves, ...autres].slice(0, n);
}

function statsFlash(cartes) {
  const s = srs(), t = today();
  return {
    total: cartes.length,
    dues: cartes.filter((c) => s[c.id] && s[c.id].due <= t).length,
    neuves: cartes.filter((c) => !s[c.id]).length,
    sues: cartes.filter((c) => s[c.id] && s[c.id].box >= 3).length,
  };
}

function flashTuile(href, st) {
  if (!st.total) return "";
  const pl = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
  const detail =
    st.neuves === st.total
      ? `${pl(st.total, "carte")} à découvrir`
      : `${st.dues ? `<b>${st.dues} à revoir aujourd'hui</b> · ` : ""}${st.neuves ? `${pl(st.neuves, "nouvelle")} · ` : ""}${pl(st.sues, "carte")} bien ancrée${st.sues > 1 ? "s" : ""} sur ${st.total}`;
  return `<a class="revcard flashcard-tile" href="${href}"><span>🃏</span><div><b>Flash cards</b><small>${detail}</small></div><span>›</span></a>`;
}

// Clavier : espace pour retourner, ← à revoir, → je savais (un seul écouteur pour toute l'app).
let flashClavier = null;
document.addEventListener("keydown", (e) => {
  if (flashClavier && /\/flash/.test(location.hash) && !e.target.closest?.("input, textarea")) flashClavier(e);
});

function lancerFlash(titre, cartes, retour) {
  if (!cartes.length) {
    app.innerHTML = `<a class="back" href="${retour}">← Retour</a><h1>Pas encore de cartes</h1><p>Les flash cards apparaissent dès qu'une première fiche ou leçon est disponible.</p>`;
    return;
  }
  const file = tirerCartes(cartes);
  const total = file.length;
  const resultat = {}; // id -> true (su du premier coup) / false (à revoir)
  let i = 0;
  const etape = () => {
    if (i >= file.length) return fin();
    const c = file[i];
    const faites = Object.keys(resultat).length;
    app.innerHTML = `
      <a class="back" href="${retour}">← Arrêter</a>
      <p class="dateline">${esc(titre)} · ${Math.min(faites + 1, total)}/${total}${i >= total ? " · 🔁 Deuxième passage" : ""}</p>
      <div class="progress"><div style="width:${(100 * faites) / total}%"></div></div>
      <div class="flip" tabindex="0" role="button" aria-label="Retourner la carte">
        <div class="flip-in">
          <div class="face recto"><p class="meta">${esc(c.theme)}</p>${c.recto}<p class="fc-hint">Touche la carte pour la retourner</p></div>
          <div class="face verso"><p class="meta">${esc(c.theme)}</p>${c.verso}</div>
        </div>
      </div>
      <div class="fc-btns" hidden>
        <button class="done ghost" id="arevoir">😕 À revoir</button>
        <button class="done" id="savais">✅ Je savais</button>
      </div>`;
    const flip = app.querySelector(".flip"), btns = app.querySelector(".fc-btns");
    const retourner = () => {
      flip.classList.toggle("vue");
      btns.hidden = false;
      ajuster();
    };
    // La carte prend la hauteur de sa face la plus longue.
    const ajuster = () => {
      const h = Math.max(...[...flip.querySelectorAll(".face")].map((f) => f.scrollHeight));
      flip.style.height = h + "px";
    };
    ajuster();
    flip.addEventListener("click", retourner);
    const noterCarte = (su) => {
      const premiere = !(c.id in resultat);
      if (premiere) {
        resultat[c.id] = su;
        noter(c.id, su);
      }
      // Une carte ratée revient en fin de paquet, jusqu'à ce qu'elle soit sue.
      if (!su) file.push(c);
      i++;
      etape();
    };
    document.getElementById("arevoir").onclick = () => noterCarte(false);
    document.getElementById("savais").onclick = () => noterCarte(true);
    flashClavier = (e) => {
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); retourner(); }
      else if (!btns.hidden && e.key === "ArrowLeft") noterCarte(false);
      else if (!btns.hidden && e.key === "ArrowRight") noterCarte(true);
    };
    window.scrollTo(0, 0);
  };
  const fin = () => {
    flashClavier = null;
    const sues = Object.values(resultat).filter(Boolean).length;
    const arevoir = total - sues;
    app.innerHTML = `
      <a class="back" href="${retour}">← Retour</a>
      <h1>Paquet terminé</h1>
      <p class="bigscore">${sues} / ${total}</p>
      <p class="meta">${sues === total ? "Tout juste du premier coup ! " : `${arevoir} carte${arevoir > 1 ? "s" : ""} à revoir : elle${arevoir > 1 ? "s" : ""} reviendr${arevoir > 1 ? "ont" : "a"} demain. `}Les cartes sues reviennent de plus en plus espacées : c'est ce qui ancre la mémoire.</p>
      ${sues ? `<p class="meta"><b>+${sues * 3} points</b></p>` : ""}
      <a class="done" href="${location.hash}" id="encore">🃏 Un autre paquet</a>
      <a class="done ghost" href="${retour}">Continuer</a>`;
    document.getElementById("encore").onclick = (e) => { e.preventDefault(); route(); };
    if (sues) gagner(sues * 3, "flash cards");
    confettis();
  };
  etape();
}

async function flashMod(M, id) {
  const cartes = await paquetMod(M, id);
  let titre = `Flash cards · ${M.titre}`;
  if (id && cartes[0]) titre = `Flash cards · ${cartes[0].theme}`;
  lancerFlash(titre, cartes, id ? `#/${M.id}/regle/${id}` : `#/${M.id}`);
}

async function flashGeo() {
  lancerFlash("Flash cards · Géopolitique", await paquetGeo(), "#/apprendre");
}

/* ---------- Activités : les types d'exercices (moteur commun) ---------- */
// Une activité est un objet { type, consigne?, …, explication? } (format décrit dans PROMPT.md, « Les 5 étapes »).
// Chaque type s'affiche dans un conteneur, montre tout de suite la correction (feedback immédiat)
// et appelle fini(juste) une seule fois, quand la réponse est complète.

const normRep = (s) =>
  String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z0-9',.\- ]/g, " ").replace(/\s+/g, " ").trim();
const nombre = (s) => parseFloat(String(s).replace(/\s/g, "").replace(",", "."));

function retourAct(el, juste, a, extra = "") {
  const fb = document.createElement("div");
  fb.className = "feedback " + (juste ? "ok" : "ko");
  fb.innerHTML = `<b>${juste ? "✓ Bravo !" : "✗ Pas tout à fait"}</b>${extra}${a.explication ? `<p>${esc(a.explication)}</p>` : ""}`;
  el.appendChild(fb);
  if (navigator.vibrate) navigator.vibrate(juste ? 30 : [60, 40, 60]);
}

const enTete = (a, defaut = "") => {
  const c = a.consigne || defaut;
  return `${a.situation ? `<div class="situation">${esc(a.situation)}</div>` : ""}${c ? `<p class="consigne">${esc(c)}</p>` : ""}`;
};

// Conjugaison : touches accentuées, comparaison des réponses et aide sur les temps.
const ACCENTS = ["é", "è", "à", "ê", "î", "â", "û", "ô", "ù", "ï", "ç"];
const SUJET_RE = /^(?:(que |qu')\s*)?(je |j'|tu |il |elle |on |nous |vous |ils |elles )\s*/;
const conjNet = (s) => String(s || "").toLowerCase().replace(/[’`]/g, "'").replace(/[.!?…]+$/, "").replace(/\s+/g, " ").replace(/' /g, "'").trim();
// Le sujet peut être tapé ou non, mais s'il est tapé il doit être le bon (« je chante » ≠ « il chante »).
function memeConj(v, r, sujet) {
  v = conjNet(v);
  r = conjNet(r);
  if (v === r) return true;
  const tete = (s) => {
    const m = s.match(SUJET_RE);
    return m ? [((m[1] || "").replace("qu'", "que ") + m[2].replace("j'", "je ")).trim(), s.slice(m[0].length)] : ["", s];
  };
  const [tv, cv] = tete(v), [tr, cr] = tete(r);
  if (tv && tr && tv !== tr) return false;
  if (tv && !tr && sujet && conjNet(sujet).replace("j'", "je") !== tv) return false;
  return cv === cr;
}

const TEMPS_AIDE = {
  "present": "Ce qui se passe maintenant, ou une vérité générale.\n\nRadical + -e, -es, -e, -ons, -ez, -ent (1er groupe) ; -s, -s, -t, -ons, -ez, -ent (la plupart des autres). Ex. : il vaut, ils valent.",
  "imparfait": "Le décor, l'habitude ou ce qui durait dans le passé.\n\nRadical de « nous » au présent + -ais, -ais, -ait, -ions, -iez, -aient. Ex. : nous valons → je valais.",
  "passe simple": "Une action passée, terminée et ponctuelle, dans un récit écrit.\n\n-ai, -as, -a, -âmes, -âtes, -èrent (1er groupe) ; sinon -is… ou -us… Ex. : il valut, ils valurent.",
  "futur simple": "Ce qui arrivera.\n\nInfinitif (ou radical du futur) + -ai, -as, -a, -ons, -ez, -ont. Ex. : je vaudrai.",
  "passe compose": "Une action passée et terminée, à l'oral et dans la presse.\n\nAvoir ou être au présent + participe passé. Ex. : ils ont valu.",
  "plus-que-parfait": "Une action passée qui a eu lieu avant une autre action passée.\n\nAvoir ou être à l'imparfait + participe passé. Ex. : ils avaient valu.",
  "passe anterieur": "Une action terminée juste avant une autre, au passé simple, dans un récit écrit.\n\nAvoir ou être au passé simple + participe passé. Ex. : dès qu'il eut fini.",
  "futur anterieur": "Ce qui sera terminé avant un moment du futur.\n\nAvoir ou être au futur + participe passé. Ex. : quand ils auront voté.",
  "conditionnel present": "Ce qui arriverait si une condition était remplie, une demande polie, une information pas confirmée.\n\nRadical du futur + terminaisons de l'imparfait : -rais, -rais, -rait, -rions, -riez, -raient. Ex. : je vaudrais.",
  "conditionnel passe": "Ce qui serait arrivé si une condition avait été remplie (un regret, un reproche, une information pas confirmée sur le passé).\n\nAvoir ou être au conditionnel présent + participe passé. Ex. : ils auraient valu.",
  "subjonctif present": "Après « il faut que », « bien que », « pour que », un souhait, une crainte, un doute.\n\nQue + radical de « ils » au présent + -e, -es, -e, -ions, -iez, -ent. Ex. : qu'il vaille.",
  "subjonctif passe": "Comme le subjonctif présent, pour une action déjà terminée.\n\nAvoir ou être au subjonctif présent + participe passé. Ex. : bien qu'ils aient valu.",
  "subjonctif imparfait": "La langue très soutenue, dans un récit au passé (« Il fallait qu'il vînt »).\n\nRadical du passé simple + -sse, -sses, accent circonflexe + t, -ssions, -ssiez, -ssent. Ex. : qu'il valût.",
  "imperatif present": "Un ordre, un conseil. Pas de sujet : seulement tu, nous, vous.\n\n1er groupe : pas de s à « tu » (chante !). Ex. : vaux, valons, valez.",
};
const aideTemps = (t) => TEMPS_AIDE[normRep(t).replace(/ (de l')?indicatif$/, "").replace(/ (du )?mode /, " ")] || "";

const ACTIVITES = {
  // Choix multiple, aussi utilisé pour les phrases à trou des séries existantes.
  qcm(el, a, fini) {
    const ordre = shuffle(a.choix.map((_, i) => i));
    el.innerHTML = `${enTete(a)}<h2 class="qtitle phrase">${trou(a.question || a.phrase || "")}</h2>${ordre
      .map((ci) => `<button class="choice" data-c="${ci}">${esc(a.choix[ci])}</button>`)
      .join("")}`;
    el.querySelectorAll(".choice").forEach((b) =>
      b.addEventListener("click", () => {
        const c = +b.dataset.c, juste = c === a.reponse;
        el.querySelectorAll(".choice").forEach((x) => {
          x.disabled = true;
          if (+x.dataset.c === a.reponse) x.classList.add("good");
          else if (x === b) x.classList.add("bad", "shake");
        });
        const r = (a.retours || [])[c];
        retourAct(el, juste, a, r ? `<p>${esc(r)}</p>` : "");
        fini(juste);
      })
    );
  },

  // Scénario : une situation concrète, une action à choisir, un retour propre à chaque choix.
  scenario(el, a, fini) {
    ACTIVITES.qcm(el, { ...a, question: a.question || "Que fais-tu ?" }, fini);
  },

  vrai_faux(el, a, fini) {
    el.innerHTML = `${enTete(a, "Vrai ou faux ?")}<h2 class="qtitle phrase">${esc(a.affirmation)}</h2>
      <div class="vf"><button class="choice" data-v="1">✓ Vrai</button><button class="choice" data-v="0">✗ Faux</button></div>`;
    el.querySelectorAll(".choice").forEach((b) =>
      b.addEventListener("click", () => {
        const v = b.dataset.v === "1", juste = v === !!a.reponse;
        el.querySelectorAll(".choice").forEach((x) => {
          x.disabled = true;
          if ((x.dataset.v === "1") === !!a.reponse) x.classList.add("good");
          else if (x === b) x.classList.add("bad", "shake");
        });
        retourAct(el, juste, a);
        fini(juste);
      })
    );
  },

  // Texte à trous : on touche un mot de la banque, il remplit le premier trou libre (toucher un trou le vide).
  trous(el, a, fini) {
    const morceaux = String(a.texte).split(/_{3,}/);
    const n = morceaux.length - 1;
    const banque = shuffle([...a.reponses, ...(a.intrus || [])].map((t, i) => ({ t, i })));
    const rempli = Array(n).fill(null);
    el.innerHTML = `${enTete(a, "Complète avec les bons mots")}<p class="trous">${morceaux
      .map((m, i) => esc(m) + (i < n ? `<button class="slot" data-s="${i}">…</button>` : ""))
      .join("")}</p><div class="banque">${banque.map((b) => `<button class="chip" data-b="${b.i}">${esc(b.t)}</button>`).join("")}</div>
      <button class="done" id="valider" disabled>Valider</button>`;
    const maj = () => {
      el.querySelectorAll(".slot").forEach((s, i) => {
        s.textContent = rempli[i] === null ? "…" : banque.find((b) => b.i === rempli[i]).t;
        s.classList.toggle("plein", rempli[i] !== null);
      });
      el.querySelectorAll(".chip").forEach((c) => (c.disabled = rempli.includes(+c.dataset.b)));
      el.querySelector("#valider").disabled = rempli.includes(null);
    };
    el.querySelectorAll(".chip").forEach((c) =>
      c.addEventListener("click", () => {
        const libre = rempli.indexOf(null);
        if (libre >= 0) rempli[libre] = +c.dataset.b;
        maj();
      })
    );
    el.querySelectorAll(".slot").forEach((s) => s.addEventListener("click", () => ((rempli[+s.dataset.s] = null), maj())));
    el.querySelector("#valider").addEventListener("click", (e) => {
      e.target.remove();
      let bons = 0;
      el.querySelectorAll(".slot").forEach((s, i) => {
        s.disabled = true;
        const ok = normRep(s.textContent) === normRep(a.reponses[i]);
        if (ok) bons++;
        s.classList.add(ok ? "good" : "bad");
        if (!ok) s.innerHTML = `<s>${esc(s.textContent)}</s> ${esc(a.reponses[i])}`;
      });
      el.querySelectorAll(".chip").forEach((c) => (c.disabled = true));
      retourAct(el, bons === n, a);
      fini(bons === n);
    });
  },

  // Association : toucher un élément à gauche puis son partenaire à droite.
  association(el, a, fini) {
    const droite = shuffle(a.paires.map((p, i) => i));
    el.innerHTML = `${enTete(a, "Relie chaque élément à son partenaire")}<div class="assoc"><div class="col">${a.paires
      .map((p, i) => `<button class="tuile" data-g="${i}">${marque(p[0])}</button>`)
      .join("")}</div><div class="col">${droite.map((i) => `<button class="tuile" data-d="${i}">${marque(a.paires[i][1])}</button>`).join("")}</div></div>`;
    let sel = null, erreurs = 0, trouves = 0;
    const g = el.querySelectorAll("[data-g]"), d = el.querySelectorAll("[data-d]");
    g.forEach((b) =>
      b.addEventListener("click", () => {
        g.forEach((x) => x.classList.remove("sel"));
        sel = +b.dataset.g;
        b.classList.add("sel");
      })
    );
    d.forEach((b) =>
      b.addEventListener("click", () => {
        if (sel === null) return;
        const gb = el.querySelector(`[data-g="${sel}"]`);
        if (+b.dataset.d === sel) {
          [gb, b].forEach((x) => ((x.disabled = true), x.classList.remove("sel"), x.classList.add("good", `paire${trouves % 6}`)));
          trouves++;
          sel = null;
          if (trouves === a.paires.length) {
            retourAct(el, erreurs === 0, a, erreurs ? `<p>${erreurs} erreur${erreurs > 1 ? "s" : ""} en chemin.</p>` : "");
            fini(erreurs === 0);
          }
        } else {
          erreurs++;
          b.classList.add("bad", "shake");
          setTimeout(() => b.classList.remove("bad", "shake"), 450);
        }
      })
    );
  },

  // Classement : chaque élément arrive à son tour, on touche sa catégorie. Correction immédiate.
  classement(el, a, fini) {
    const elements = shuffle(a.elements);
    let k = 0, bons = 0;
    el.innerHTML = `${enTete(a, "Range chaque élément dans la bonne catégorie")}<div class="aclasser"></div><div class="bacs">${a.categories
      .map((c, i) => `<div class="bac" data-c="${i}"><button class="choice">${esc(c)}</button><ul></ul></div>`)
      .join("")}</div>`;
    const zone = el.querySelector(".aclasser");
    const montrer = () => (zone.innerHTML = k < elements.length ? `<div class="qcard">${trou(elements[k].t)}<small>${k + 1}/${elements.length}</small></div>` : "");
    montrer();
    el.querySelectorAll(".bac").forEach((bac) =>
      bac.querySelector("button").addEventListener("click", () => {
        if (k >= elements.length) return;
        const e = elements[k], c = +bac.dataset.c, ok = c === e.c;
        if (ok) bons++;
        const li = `<li class="${ok ? "good" : "bad"}">${trou(e.t)}${ok ? "" : ` <small>→ ${esc(a.categories[e.c])}</small>`}</li>`;
        el.querySelector(`.bac[data-c="${ok ? c : e.c}"] ul`).insertAdjacentHTML("beforeend", li);
        if (!ok) bac.querySelector("button").classList.add("shake"), setTimeout(() => bac.querySelector("button").classList.remove("shake"), 400);
        k++;
        montrer();
        if (k === elements.length) {
          el.querySelectorAll(".bac button").forEach((x) => (x.disabled = true));
          retourAct(el, bons === elements.length, a, `<p>${bons}/${elements.length} bien rangés.</p>`);
          fini(bons === elements.length);
        }
      })
    );
  },

  // Tri d'informations / trouver les erreurs : sélectionner les bons éléments puis valider.
  tri(el, a, fini) {
    const elements = shuffle(a.elements.map((e, i) => ({ ...e, i })));
    el.innerHTML = `${enTete(a, "Sélectionne les éléments pertinents")}${elements
      .map((e) => `<button class="choice coche" data-i="${e.i}">${esc(e.t)}</button>`)
      .join("")}<button class="done" id="valider">Valider</button>`;
    el.querySelectorAll(".coche").forEach((b) => b.addEventListener("click", () => b.classList.toggle("sel")));
    el.querySelector("#valider").addEventListener("click", (e) => {
      e.target.remove();
      let juste = true;
      el.querySelectorAll(".coche").forEach((b) => {
        b.disabled = true;
        const attendu = !!a.elements[+b.dataset.i].ok, pris = b.classList.contains("sel");
        b.classList.remove("sel");
        if (attendu !== pris) juste = false;
        if (attendu) b.classList.add(pris ? "good" : "manque");
        else if (pris) b.classList.add("bad");
        const pq = a.elements[+b.dataset.i].pourquoi;
        if (pq && (attendu || pris)) b.insertAdjacentHTML("beforeend", `<small class="pq">${esc(pq)}</small>`);
      });
      retourAct(el, juste, a);
      fini(juste);
    });
  },

  // Remise en ordre : toucher les éléments dans l'ordre (toucher un élément placé le retire).
  ordre(el, a, fini) {
    const melange = shuffle(a.elements.map((t, i) => i));
    const choisi = [];
    el.innerHTML = `${enTete(a, "Remets dans le bon ordre")}<ol class="rangee"></ol><div class="reserve"></div><button class="done" id="valider" disabled>Valider</button>`;
    const maj = () => {
      el.querySelector(".rangee").innerHTML = choisi.map((i) => `<li><button class="tuile" data-i="${i}">${esc(a.elements[i])}</button></li>`).join("");
      el.querySelector(".reserve").innerHTML = melange
        .filter((i) => !choisi.includes(i))
        .map((i) => `<button class="choice" data-i="${i}">${esc(a.elements[i])}</button>`)
        .join("");
      el.querySelectorAll(".reserve .choice").forEach((b) => b.addEventListener("click", () => (choisi.push(+b.dataset.i), maj())));
      el.querySelectorAll(".rangee .tuile").forEach((b) => b.addEventListener("click", () => (choisi.splice(choisi.indexOf(+b.dataset.i), 1), maj())));
      el.querySelector("#valider").disabled = choisi.length < a.elements.length;
    };
    maj();
    el.querySelector("#valider").addEventListener("click", (e) => {
      e.target.remove();
      const juste = choisi.every((v, i) => v === i);
      el.querySelectorAll(".rangee .tuile").forEach((b, i) => {
        b.disabled = true;
        b.classList.add(+b.dataset.i === i ? "good" : "bad");
      });
      retourAct(el, juste, a, juste ? "" : `<ol class="solution">${a.elements.map((t) => `<li>${esc(t)}</li>`).join("")}</ol>`);
      fini(juste);
    });
  },

  // Réponse courte : texte libre, comparé sans tenir compte des accents ni des majuscules.
  // Un nombre (exercice de calcul) accepte une marge : tolerance.
  reponse_courte(el, a, fini) {
    el.innerHTML = `${enTete(a)}<h2 class="qtitle phrase">${trou(a.question)}</h2>
      <input class="saisie" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Ta réponse">
      <button class="done" id="valider">Valider</button>`;
    const inp = el.querySelector(".saisie");
    const valider = () => {
      if (!inp.value.trim()) return;
      inp.disabled = true;
      el.querySelector("#valider").remove();
      const v = inp.value;
      const juste = (a.reponses || []).some((r) =>
        a.tolerance !== undefined && !isNaN(nombre(r)) ? Math.abs(nombre(v) - nombre(r)) <= a.tolerance : normRep(v) === normRep(r)
      );
      inp.classList.add(juste ? "good" : "bad");
      retourAct(el, juste, a, juste ? "" : `<p>Réponse attendue : <b>${esc(a.reponses[0])}</b></p>`);
      if (!juste) {
        // Une faute de frappe ne doit pas compter comme une erreur : on peut se corriger soi-même.
        const b = document.createElement("button");
        b.className = "done ghost";
        b.textContent = "J'avais juste (faute de frappe)";
        b.onclick = () => (b.remove(), fini(true, true));
        el.appendChild(b);
      }
      fini(juste);
    };
    el.querySelector("#valider").addEventListener("click", valider);
    inp.addEventListener("keydown", (e) => e.key === "Enter" && valider());
    setTimeout(() => inp.focus(), 50);
  },

  // Conjugaison (demandé par Axel) : « valoir au conditionnel passé » → il tape « ils auraient valu ».
  // Saisie libre avec une rangée de touches accentuées ; « ? » sur le temps rappelle à quoi il sert et comment il se forme.
  // Ici les accents comptent (c'est de l'orthographe) ; le sujet peut être tapé ou non.
  conjugaison(el, a, fini) {
    const aide = a.aide || aideTemps(a.temps);
    const ph = a.phrase ? `<h2 class="qtitle phrase">${trou(a.phrase)}</h2>` : "";
    el.innerHTML = `${enTete(a, a.phrase ? "Conjugue le verbe pour compléter la phrase" : "Conjugue le verbe")}${ph}
      <p class="conj-q"><b>${esc(a.verbe)}</b> ${/^[aeiouyéèêh]/i.test(a.temps) ? "à l'" : "au "}${
        aide ? `<button type="button" class="conj-temps">${esc(a.temps)}<sup>?</sup></button>` : `<span class="conj-temps">${esc(a.temps)}</span>`
      }${a.sujet ? ` <span class="conj-sujet">avec « ${esc(a.sujet)} »</span>` : ""}</p>
      ${aide ? `<div class="conj-aide" hidden>${paras2(aide)}</div>` : ""}
      <div class="conj-ligne"><span class="conj-fl">→</span><input class="saisie conj-in" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="${
        a.sujet && !a.phrase ? esc(a.sujet) + " …" : "Ta réponse"
      }"></div>
      <div class="accents">${ACCENTS.map((c) => `<button type="button" class="acc">${c}</button>`).join("")}</div>
      <button class="done" id="valider">Valider</button>`;
    const inp = el.querySelector(".conj-in");
    el.querySelector("button.conj-temps")?.addEventListener("click", () => {
      const b = el.querySelector(".conj-aide");
      b.hidden = !b.hidden;
    });
    el.querySelectorAll(".acc").forEach((b) => {
      // mousedown sans focus : le clavier du téléphone reste ouvert et le curseur ne bouge pas.
      b.addEventListener("mousedown", (e) => e.preventDefault());
      b.addEventListener("click", () => {
        if (inp.disabled) return;
        const d = inp.selectionStart ?? inp.value.length, f = inp.selectionEnd ?? d;
        inp.value = inp.value.slice(0, d) + b.textContent + inp.value.slice(f);
        inp.focus();
        inp.setSelectionRange(d + 1, d + 1);
      });
    });
    const valider = () => {
      if (!inp.value.trim()) return;
      inp.disabled = true;
      el.querySelector("#valider").remove();
      el.querySelectorAll(".acc").forEach((b) => (b.disabled = true));
      const v = inp.value, reps = a.reponses || [];
      const juste = reps.some((r) => memeConj(v, r, a.sujet));
      const accents = !juste && reps.some((r) => memeConj(normRep(v), normRep(r), a.sujet && normRep(a.sujet)));
      inp.classList.add(juste ? "good" : "bad");
      retourAct(
        el,
        juste,
        a,
        juste ? "" : `${accents ? "<p>Presque : regarde bien les accents.</p>" : ""}<p>Réponse attendue : <b>${esc(reps[0])}</b></p>`
      );
      fini(juste);
    };
    el.querySelector("#valider").addEventListener("click", valider);
    inp.addEventListener("keydown", (e) => e.key === "Enter" && valider());
    setTimeout(() => inp.focus(), 50);
  },

  // Question ouverte : on écrit avec ses mots, puis on compare au corrigé et on s'évalue soi-même.
  ouverte(el, a, fini) {
    el.innerHTML = `${enTete(a, "Explique avec tes propres mots")}<h2 class="qtitle phrase">${esc(a.question)}</h2>
      <textarea class="saisie" rows="4" placeholder="Écris ta réponse (quelques phrases)"></textarea>
      <button class="done" id="valider">Voir le corrigé</button>`;
    el.querySelector("#valider").addEventListener("click", (e) => {
      e.target.remove();
      el.querySelector("textarea").disabled = true;
      el.insertAdjacentHTML(
        "beforeend",
        `<div class="corrige"><b>Corrigé</b><p>${esc(a.modele || "")}</p>${(a.criteres || []).length ? `<p class="consigne">Ta réponse contient-elle :</p><ul>${a.criteres.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : ""}</div>
        <div class="fc-btns"><button class="done ghost" data-v="0">😕 Pas encore</button><button class="done" data-v="1">✅ J'avais l'essentiel</button></div>`
      );
      el.querySelectorAll(".fc-btns .done").forEach((b) =>
        b.addEventListener("click", () => {
          el.querySelector(".fc-btns").remove();
          fini(b.dataset.v === "1");
        })
      );
    });
  },

  // Étiquetage : toucher un mot surligné, puis choisir son étiquette (nature, fonction…).
  etiquetage(el, a, fini) {
    const cibles = a.mots.filter((m) => typeof m !== "string");
    const pose = {};
    let actif = null;
    el.innerHTML = `${enTete(a, "Touche chaque mot surligné et donne-lui son étiquette")}<p class="phrase etiq">${a.mots
      .map((m, i) => (typeof m === "string" ? esc(m) : `<button class="cible" data-i="${i}">${esc(m.t)}<small>?</small></button>`))
      .join(" ")}</p><div class="etiquettes" hidden>${a.etiquettes
      .map((e) => `<button class="chip${natCls(e)}" data-e="${esc(e)}">${esc(e)}</button>`)
      .join("")}</div><button class="done" id="valider" disabled>Valider</button>`;
    const pal = el.querySelector(".etiquettes");
    el.querySelectorAll(".cible").forEach((b) =>
      b.addEventListener("click", () => {
        el.querySelectorAll(".cible").forEach((x) => x.classList.remove("sel"));
        actif = +b.dataset.i;
        b.classList.add("sel");
        pal.hidden = false;
      })
    );
    pal.querySelectorAll(".chip").forEach((c) =>
      c.addEventListener("click", () => {
        if (actif === null) return;
        pose[actif] = c.dataset.e;
        const b = el.querySelector(`.cible[data-i="${actif}"]`);
        b.className = `cible pose${natCls(c.dataset.e)}`;
        b.querySelector("small").textContent = c.dataset.e;
        actif = null;
        pal.hidden = true;
        el.querySelector("#valider").disabled = Object.keys(pose).length < cibles.length;
      })
    );
    el.querySelector("#valider").addEventListener("click", (e) => {
      e.target.remove();
      pal.remove();
      let bons = 0;
      el.querySelectorAll(".cible").forEach((b) => {
        b.disabled = true;
        const m = a.mots[+b.dataset.i], ok = normRep(pose[b.dataset.i]) === normRep(m.r);
        if (ok) bons++;
        b.classList.add(ok ? "good" : "bad");
        if (!ok) b.querySelector("small").innerHTML = `<s>${esc(pose[b.dataset.i])}</s> ${esc(m.r)}`;
      });
      retourAct(el, bons === cibles.length, a, `<p>${bons}/${cibles.length} bien étiquetés.</p>`);
      fini(bons === cibles.length);
    });
  },
};

// Vérifie qu'une activité a ce qu'il faut pour s'afficher (une activité mal formée est ignorée, jamais bloquante).
function activiteValide(a) {
  if (!a || !ACTIVITES[a.type]) return false;
  const t = a.type;
  if (t === "qcm" || t === "scenario") return (a.question || a.phrase) && Array.isArray(a.choix) && a.choix[a.reponse] !== undefined;
  if (t === "vrai_faux") return !!a.affirmation && typeof a.reponse === "boolean";
  if (t === "trous") return Array.isArray(a.reponses) && String(a.texte || "").split(/_{3,}/).length - 1 === a.reponses.length && a.reponses.length > 0;
  if (t === "association") return Array.isArray(a.paires) && a.paires.length >= 2;
  if (t === "classement") return Array.isArray(a.categories) && Array.isArray(a.elements) && a.elements.length && a.elements.every((e) => a.categories[e.c] !== undefined);
  if (t === "tri") return Array.isArray(a.elements) && a.elements.length >= 2;
  if (t === "ordre") return Array.isArray(a.elements) && a.elements.length >= 2;
  if (t === "conjugaison") return !!(a.verbe && a.temps) && Array.isArray(a.reponses) && a.reponses.length > 0;
  if (t === "reponse_courte") return !!a.question && Array.isArray(a.reponses) && a.reponses.length;
  if (t === "ouverte") return !!a.question;
  if (t === "etiquetage") return Array.isArray(a.mots) && Array.isArray(a.etiquettes) && a.mots.some((m) => typeof m !== "string");
  return true;
}

/* ---------- Le parcours d'une notion en 5 étapes ---------- */
// Découvrir → Mémoriser → Comprendre → Vérifier (quiz de 5) → Réactiver, puis une autoévaluation.
// Chaque étape est une suite d'écrans : du contenu (html) ou une activité (act, avec un id de répétition espacée).

const ETAPES = [
  { nom: "Découvrir", ico: "👀", but: "Découvre la notion en images et en exemples." },
  { nom: "Mémoriser", ico: "🧠", but: "Relie et range pour fixer l'essentiel." },
  { nom: "Comprendre", ico: "🧭", but: "Mets-toi en situation et fais les bons choix." },
  { nom: "Vérifier", ico: "✅", but: "Un quiz de 5 questions pour voir où tu en es." },
  { nom: "Réactiver", ico: "🔁", but: "Des questions déjà rencontrées reviennent, pour ancrer dans la durée." },
];
const AUTOEVAL = ["😕 Pas encore", "🙂 Presque", "😎 Acquis"];

// def = { titre, retour, etapes: [[écran…] × 5], depart, faites: [bool × 5], onEtape(k, bons, total), onAuto(v) }
function lancerEtapes(def) {
  let k = def.depart, e = -1, bons = 0, total = 0, repondu = false, resultat = null;
  const ecran = () => def.etapes[k][e];
  const pastilles = () =>
    ETAPES.map((s, i) => `<span class="pas${i === k ? " on" : ""}${def.faites[i] ? " ok" : ""}" title="${s.nom}">${def.faites[i] && i !== k ? "✓" : s.ico}</span>`).join("");
  app.innerHTML = `
    <div class="lessonbar"><a class="close" href="${def.retour}" aria-label="Fermer">✕</a><div class="pasbar"></div></div>
    <p class="dateline" id="ou"></p>
    <div class="progress"><div id="avance"></div></div>
    <div id="stage"></div>
    <div class="navbtns"><button class="done" id="next">Continuer</button></div>`;
  const stage = document.getElementById("stage"), next = document.getElementById("next");

  function afficher() {
    const s = ETAPES[k], n = def.etapes[k].length;
    app.querySelector(".pasbar").innerHTML = pastilles();
    document.getElementById("ou").textContent = `${def.titre} · Étape ${k + 1}/5 · ${s.nom}`;
    document.getElementById("avance").style.width = `${(100 * Math.max(e, 0)) / Math.max(n, 1)}%`;
    repondu = false;
    resultat = null;
    if (e < 0) {
      stage.innerHTML = `<div class="slide intro etape-intro"><div class="trophy">${s.ico}</div><p class="dateline">Étape ${k + 1} sur 5</p><h1>${s.nom}</h1><p class="lead">${s.but}</p>${
        n ? "" : `<p class="meta">Rien à faire ici pour l'instant : passe à la suite.</p>`
      }</div>`;
      next.disabled = false;
      next.textContent = "C'est parti";
    } else {
      const sc = ecran();
      if (sc.html) {
        stage.innerHTML = `<div class="slide">${sc.html}</div>`;
        next.disabled = false;
        dessinerLiens(stage);
      } else {
        stage.innerHTML = `<div class="slide act">${sc.rappel ? `<p class="meta"><span class="rappel">🔁 Déjà vu</span> ${esc(sc.rappel)}</p>` : ""}<div class="actin"></div></div>`;
        next.disabled = true;
        ACTIVITES[sc.act.type](stage.querySelector(".actin"), sc.act, (juste, correction) => {
          if (correction && resultat === false) {
            bons++;
            gagner(MALUS, "faute de frappe corrigée");
            stage.querySelector(".carterappel")?.remove();
          } else if (!repondu && juste) bons++;
          else if (!repondu && !juste) {
            perdre();
            const carte = sc.carte || def.carte;
            if (carte) stage.querySelector(".actin").insertAdjacentHTML("beforeend", carte);
          }
          if (!repondu) total++;
          resultat = !!juste;
          repondu = true;
          next.disabled = false;
        });
      }
      next.textContent = e === n - 1 ? (k === 4 ? "Terminer" : "Étape suivante") : "Continuer";
    }
    stage.firstElementChild.classList.add("enter");
    window.scrollTo(0, 0);
  }

  function finEtape() {
    def.faites[k] = true;
    def.onEtape(k, bons, total);
    if (k === 3 && total) {
      stage.innerHTML = `<div class="slide fin"><div class="trophy">${bons === total ? "🏆" : "📊"}</div><h1>Quiz terminé</h1><p class="bigscore">${bons} / ${total}</p><p class="meta">${
        bons === total ? "Sans faute !" : "Les questions ratées reviendront en révision et à l'étape Réactiver."
      }</p>${def.apresVerif && def.apresVerif(bons, total) ? `<p class="lead">${esc(def.apresVerif(bons, total))}</p>` : ""}</div>`;
      next.textContent = "Dernière étape";
      k = 4;
      e = -2; // le prochain clic ouvre l'introduction de l'étape 5
      bons = total = 0;
      return;
    }
    if (k === 4) return autoeval();
    k++;
    e = -1;
    bons = total = 0;
    afficher();
  }

  function autoeval() {
    app.querySelector(".pasbar").innerHTML = pastilles();
    stage.innerHTML = `<div class="slide fin"><div class="trophy">🪞</div><h1>Où en es-tu ?</h1><p class="lead">Sur cette notion, tu dirais…</p>${AUTOEVAL.map(
      (t, i) => `<button class="choice auto" data-v="${i}">${t}</button>`
    ).join("")}<p class="meta">Ta réponse règle les rappels : ce qui n'est « pas encore » acquis revient plus souvent.</p></div>`;
    next.hidden = true;
    stage.querySelectorAll(".auto").forEach((b) =>
      b.addEventListener("click", () => {
        def.onAuto(+b.dataset.v);
        stage.innerHTML = `<div class="slide fin"><div class="trophy">🎉</div><h1>Notion terminée !</h1><p class="lead">Les 5 étapes sont faites. ${
          +b.dataset.v < 2 ? "Fais un tour par les flash cards ou l'entraînement libre pour la consolider." : "Elle reviendra de temps en temps pour rester bien ancrée."
        }</p><a class="done" href="${def.retour}">Retour</a></div>`;
        confettis();
      })
    );
  }

  next.addEventListener("click", () => {
    if (repondu && ecran()?.id) noter(ecran().id, resultat);
    if (e === -2) {
      e = -1;
      return afficher();
    }
    if (e >= def.etapes[k].length - 1) return finEtape();
    e++;
    afficher();
  });
  afficher();
}

/* ----- Les 5 étapes pour l'orthographe, la grammaire, l'IA et la rhétorique ----- */
// Le champ facultatif `etapes` d'une fiche fournit des activités écrites pour l'occasion (voir PROMPT.md).
// Sans lui, l'app construit les étapes à partir des cartes, des exemples et des séries existantes.

const paras2 = (t) => String(t || "").split(/\n\n+/).map((x) => `<p>${esc(x)}</p>`).join("");
const itemAct = (it) => estConj(it) ? { ...it } : ({ type: "qcm", consigne: it.consigne, phrase: it.phrase, choix: it.choix, reponse: it.reponse, explication: it.explication });
const idItem = (M, r, x) => `${M.id}:${r.id}:${x.j}:${x.i}`;
const actsFiche = (M, r, etape) =>
  ((r.etapes || {})[etape] || []).filter(activiteValide).map((a, n) => ({ act: a, id: `act:${M.id}:${r.id}:${etape}:${n}` }));

function decouvrirMod(r) {
  const d = (r.etapes || {}).decouvrir || {};
  const ecrans = [];
  if (d.image && imageFig(d.image)) ecrans.push({ html: `<h2>👀 ${esc(d.titre || r.titre)}</h2>${imageFig(d.image)}${d.texte ? paras2(d.texte) : ""}` });
  (r.regle || []).forEach((c) => ecrans.push({ html: `<h2>${esc(c.titre)}</h2>${paras2(c.texte)}${schemas(c)}` }));
  if (r.carte_mentale) ecrans.push({ html: `<h2>🗺️ La carte mentale</h2><p class="meta">Tout sur une seule image : garde-la en tête.</p>${figCarteMentale(r.carte_mentale)}` });
  if ((r.exemples || []).length)
    ecrans.push({
      html: `<h2>✅ Exemples</h2>${r.exemples
        .map((x) => `<div class="fig2 ex"><b>✓</b><div><div>${esc(x.bon)}</div>${x.pourquoi ? `<div class="sens">→ ${esc(x.pourquoi)}</div>` : ""}</div></div>`)
        .join("")}`,
    });
  return ecrans;
}

// Mémoriser, sans contenu dédié : un classement des phrases qui partagent les mêmes choix, et une association.
function memoriserAuto(M, r, pris) {
  const pool = poolMod(r).filter((x) => !estConj(x.it)), ecrans = [];
  const groupes = {};
  pool.forEach((x) => (groupes[JSON.stringify([...x.it.choix].sort())] ||= []).push(x));
  const g = Object.values(groupes)
    .filter((g) => g.length >= 4 && g[0].it.choix.length <= 3 && new Set(g.map((x) => x.it.choix[x.it.reponse])).size >= 2)
    .sort((a, b) => b.length - a.length)[0];
  if (g) {
    const cats = g[0].it.choix;
    // Au moins une phrase de chaque catégorie, puis le reste au hasard, 6 au plus.
    const parCat = cats.map((c) => shuffle(g.filter((x) => x.it.choix[x.it.reponse] === c))[0]).filter(Boolean);
    const choix = [...parCat, ...shuffle(g.filter((x) => !parCat.includes(x)))].slice(0, 6);
    choix.forEach((x) => pris.add(x));
    const cons = Object.entries(choix.reduce((m, x) => ((m[x.it.consigne || ""] = (m[x.it.consigne || ""] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1])[0][0];
    ecrans.push({
      act: {
        type: "classement",
        consigne: `${cons && !/^(Réfléchis|Complète)/.test(cons) ? cons + " " : ""}Range chaque phrase dans la bonne case.`,
        categories: cats,
        elements: choix.map((x) => ({ t: x.it.phrase, c: cats.indexOf(x.it.choix[x.it.reponse]) })),
        explication: "Les phrases ratées reviendront dans tes révisions.",
      },
    });
  }
  const ex = (r.exemples || []).filter((x) => x.pourquoi);
  if (ex.length >= 3) {
    ecrans.push({ act: { type: "association", consigne: "Relie chaque exemple à son explication", paires: ex.slice(0, 4).map((x) => [x.bon, x.pourquoi]) } });
  } else {
    const vus = new Set();
    const paires = shuffle(pool.filter((x) => !pris.has(x)))
      .filter((x) => !vus.has(x.it.choix[x.it.reponse]) && vus.add(x.it.choix[x.it.reponse]))
      .slice(0, 4);
    if (paires.length >= 3)
      ecrans.push({ act: { type: "association", consigne: "Relie chaque phrase à sa bonne réponse", paires: paires.map((x) => [x.it.phrase.replace(/_{3,}/g, "…"), x.it.choix[x.it.reponse]]) } });
  }
  return ecrans;
}

// Vérifier, sans contenu dédié : 5 questions de la dernière série (le bilan), dont une en vrai / faux.
function verifierAuto(M, r, pris) {
  const series = r.exercices || [];
  const bilan = series.length ? series[series.length - 1] : null;
  let items = bilan ? bilan.items.map((it, i) => ({ it, j: bilan.jour, i })) : [];
  if (items.length < 5) items = [...items, ...shuffle(poolMod(r).filter((x) => !pris.has(x) && !items.some((y) => y.j === x.j && y.i === x.i)))];
  items = items.slice(0, 5);
  items.forEach((x) => pris.add(x));
  return items.map((x, n) => {
    if (n === 2 && !estConj(x.it) && x.it.choix.length >= 2) {
      const vrai = Math.random() < 0.5;
      const autre = x.it.choix.find((_, ci) => ci !== x.it.reponse);
      const prop = vrai ? x.it.choix[x.it.reponse] : autre;
      return {
        id: idItem(M, r, x),
        act: {
          type: "vrai_faux",
          consigne: `Vrai ou faux ?${x.it.consigne && !/^(Réfléchis|Complète)/.test(x.it.consigne) ? " " + x.it.consigne : ""}`,
          affirmation: `${x.it.phrase.replace(/_{3,}/g, "…")} → « ${prop} »`,
          reponse: vrai,
          explication: x.it.explication,
        },
      };
    }
    return { id: idItem(M, r, x), act: itemAct(x.it) };
  });
}

// Réactiver : des questions déjà rencontrées. D'abord celles des notions précédentes qui sont dues en révision,
// puis les notions reprises par la spirale (`reprend`) ou jugées « pas encore » acquises, puis au hasard.
async function reactiverMod(M, r, et, n = 3) {
  let idx = { regles: [] };
  try { idx = await getJSON(`${M.dir}/index.json`); } catch (e) {}
  const pos = idx.regles.findIndex((a) => a.id === r.id);
  const avant = idx.regles.filter((a, i) => a.id !== r.id && (pos < 0 || i > pos)).slice(0, 8).map((a) => a.id);
  const fiches = (await Promise.all(avant.map((id) => getJSON(`${M.dir}/${id}.json`).catch(() => null)))).filter(Boolean);
  return reactiver(M.id, r, fiches, et.auto, n);
}

const etapesEtat = (et, id) => ((et.etapes || {})[id] || { faites: [false, false, false, false, false] });

async function parcoursMod(M, id, depart) {
  if (depart === "test") return testMod(M, id);
  const r = await getJSON(`${M.dir}/${id}.json`);
  const et = modEtat(M);
  const st = etapesEtat(et, id);
  const pris = new Set();
  const e = r.etapes || {};
  const memo = actsFiche(M, r, "memoriser");
  const comp = actsFiche(M, r, "comprendre");
  const verif = actsFiche(M, r, "verifier");
  const etapes = [
    decouvrirMod(r),
    memo.length ? memo : memoriserAuto(M, r, pris),
    null,
    verif.length ? verif : verifierAuto(M, r, pris),
    await reactiverMod(M, r, et),
  ];
  // Comprendre, sans scénario dédié : 3 questions des séries intermédiaires, en situation.
  etapes[2] = comp.length
    ? comp
    : shuffle(poolMod(r).filter((x) => !pris.has(x) && x.j > 1 && x.j < (r.exercices.at(-1)?.jour || 99)))
        .slice(0, 3)
        .map((x) => ({ id: idItem(M, r, x), act: itemAct(x.it) }));
  if (!etapes[2].length) etapes[2] = shuffle(poolMod(r).filter((x) => !pris.has(x))).slice(0, 3).map((x) => ({ id: idItem(M, r, x), act: itemAct(x.it) }));
  const d = Math.min(Math.max((+depart || st.faites.findIndex((f) => !f) + 1 || 1) - 1, 0), 4);
  const sauver = (maj) => {
    const et2 = modEtat(M);
    et2.etapes = et2.etapes || {};
    et2.etapes[id] = et2.etapes[id] || { faites: [false, false, false, false, false] };
    maj(et2);
    localStorage.setItem(M.key, JSON.stringify(et2));
  };
  lancerEtapes({
    titre: r.titre,
    carte: carteRappel(r),
    apresVerif: (bons, total) =>
      !M.seuil
        ? ""
        : bons / total >= M.seuil
        ? `✅ ${Math.round(M.seuil * 100)} % atteints : la ${M.unite} suivante est débloquée.`
        : `🔒 Il faut ${Math.ceil(M.seuil * total - 1e-9)}/${total} pour débloquer la ${M.unite} suivante. Tu peux refaire l'étape Vérifier quand tu veux.`,
    retour: `#/${M.id}/regle/${id}`,
    etapes,
    depart: d,
    faites: [...st.faites],
    onEtape: (k, bons, total) => {
      let premiere = false;
      sauver((et2) => {
        const s = et2.etapes[id];
        if (s.faites.every((f, i) => f || i === k) && !s.faites[k]) premiere = true;
        s.faites[k] = true;
        if (k === 3) {
          s.verifier = `${bons}/${total}`;
          if (ratio(s.verifier) >= ratio(s.meilleur)) s.meilleur = s.verifier;
        }
      });
      const xp = bons * 5 + (premiere ? 30 : 0);
      if (xp) gagner(xp, premiere ? `${M.unite} terminée en 5 étapes` : `étape ${ETAPES[k].nom.toLowerCase()}`);
      if (k === 3 && total >= 5 && bons === total) donnerBadge("sansfaute");
    },
    onAuto: (v) =>
      sauver((et2) => {
        et2.auto = et2.auto || {};
        et2.auto[id] = v;
      }),
  });
}

// Le bloc « 5 étapes » en haut de la fiche d'une notion.
function blocEtapes(M, id) {
  const et = modEtat(M);
  return blocEtapesGen(`#/${M.id}/etapes/${id}`, etapesEtat(et, id), (et.auto || {})[id], true);
}

/* ---------- Spirale, test de positionnement et bilans ---------- */
// Spirale : une notion peut en reprendre d'autres, vues plus tôt, pour aller plus loin (`reprend` dans le programme
// ou dans la fiche : des id du même parcours, ou « module:id » pour un autre parcours, ex. « gram:g-pronom-nature »).

const DOSSIERS = { ortho: "orthographe/regles", gram: "grammaire/regles", ia: "ia/lecons", rheto: "rhetorique/fiches", geo: "apprendre/lecons" };

// Les questions déjà écrites d'une fiche, toutes sous forme d'activités avec leur id de répétition espacée.
function questionsFiche(mod, f) {
  if (mod === "geo")
    return [
      ...(f.quiz || []).map((q, qi) => ({ f, id: `geo:${f.id}:${qi}`, act: { type: "qcm", question: q.question, choix: q.choix, reponse: q.reponse, explication: q.explication } })),
      ...["memoriser", "comprendre", "verifier"].flatMap((e) => actsFiche({ id: "geo" }, f, e).map((a) => ({ f, ...a }))),
    ];
  return [
    ...poolMod(f).map((x) => ({ f, id: `${mod}:${f.id}:${x.j}:${x.i}`, act: itemAct(x.it) })),
    ...["memoriser", "comprendre", "verifier"].flatMap((e) => actsFiche({ id: mod }, f, e).map((a) => ({ f, ...a }))),
  ];
}

async function chargerFiche(mod, id) {
  try { return await getJSON(`${DOSSIERS[mod]}/${id}.json`); } catch (e) { return null; }
}

// Les notions reprises par une fiche, d'après la fiche elle-même et le programme.
async function reprises(mod, f) {
  const ids = new Set(f.reprend || []);
  try {
    const prog = mod === "geo" ? null : await getJSON({ ortho: "orthographe/programme.json", gram: "grammaire/programme.json", ia: "ia/programme.json", rheto: "rhetorique/programme.json" }[mod]);
    const ent = prog && [...(prog.regles || []), ...(prog.techniques || []), ...(prog.a_la_demande || [])].find((x) => x && x.id === f.id);
    (ent?.reprend || []).forEach((x) => ids.add(x));
    if (mod === "geo") {
      const p = await getJSON("apprendre/parcours.json");
      const l = p.modules.flatMap((m) => m.lecons).find((x) => x.id === f.id);
      (l?.reprend || []).forEach((x) => ids.add(x));
    }
  } catch (e) {}
  return [...ids].map((x) => (x.includes(":") ? x.split(":") : [mod, x]));
}

async function titresReprises(mod, f) {
  const r = await reprises(mod, f);
  const fs = await Promise.all(r.map(([m, id]) => chargerFiche(m, id)));
  return fs.filter(Boolean).map((x) => x.titre);
}

const bandeauSpirale = (titres) =>
  titres.length ? `<p class="spirale">🌀 <b>On remonte la spirale</b> : cette notion reprend et approfondit ${titres.map((t) => `« ${esc(t)} »`).join(", ")}.</p>` : "";

// Réactiver : questions déjà rencontrées. Priorité : dues en révision, puis notions reprises (spirale),
// puis notions jugées « pas encore » acquises, puis déjà vues, puis au hasard.
async function reactiver(mod, f, autres, auto, n = 3) {
  const rep = await reprises(mod, f);
  const fichesRep = (await Promise.all(rep.map(async ([m, id]) => [m, await chargerFiche(m, id)]))).filter(([, x]) => x);
  const s = srs(), t = today();
  const prio = new Set(rep.map(([m, id]) => id));
  const cand = [
    ...autres.flatMap((x) => questionsFiche(mod, x)),
    ...fichesRep.filter(([m, x]) => !autres.some((a) => a.id === x.id)).flatMap(([m, x]) => questionsFiche(m, x)),
  ];
  const pasEncore = new Set(Object.entries(auto || {}).filter(([, v]) => v === 0).map(([id]) => id));
  const score = (c) => (s[c.id] && s[c.id].due <= t ? 0 : prio.has(c.f.id) ? 1 : pasEncore.has(c.f.id) ? 2 : s[c.id] ? 3 : 4);
  let choix = shuffle(cand).sort((a, b) => score(a) - score(b)).slice(0, n);
  if (!choix.length) choix = shuffle(questionsFiche(mod, f)).slice(0, 2);
  return choix.map((c) => ({ id: c.id, act: c.act, rappel: c.f.titre, carte: carteRappel(c.f) }));
}

// Une suite d'activités simple (test de positionnement, bilan) : fin(resultats) reçoit [{ c, juste }].
function lancerSuite({ titre, ecrans, retour, intro, fin, noterSrs = true }) {
  let i = -1, repondu = false, juste = false;
  const res = [];
  app.innerHTML = `
    <div class="lessonbar"><a class="close" href="${retour}" aria-label="Fermer">✕</a><div class="segs">${ecrans.map(() => "<i></i>").join("")}</div></div>
    <p class="dateline" id="ou"></p><div id="stage"></div>
    <div class="navbtns"><button class="done" id="next">Commencer</button></div>`;
  const stage = document.getElementById("stage"), next = document.getElementById("next");
  const afficher = () => {
    app.querySelectorAll(".segs i").forEach((s, k) => s.classList.toggle("on", k <= i));
    if (i < 0) {
      document.getElementById("ou").textContent = titre;
      stage.innerHTML = `<div class="slide intro etape-intro">${intro}</div>`;
      return;
    }
    const c = ecrans[i];
    document.getElementById("ou").textContent = `${titre} · ${i + 1}/${ecrans.length}`;
    repondu = false;
    next.disabled = true;
    next.textContent = i === ecrans.length - 1 ? "Voir le résultat" : "Continuer";
    stage.innerHTML = `<div class="slide act">${c.rappel ? `<p class="meta">${esc(c.rappel)}</p>` : ""}<div class="actin"></div></div>`;
    ACTIVITES[c.act.type](stage.querySelector(".actin"), c.act, (j) => {
      if (!repondu && !j) {
        if (noterSrs) perdre();
        if (c.carte) stage.querySelector(".actin").insertAdjacentHTML("beforeend", c.carte);
      }
      juste = !!j;
      repondu = true;
      next.disabled = false;
    });
    stage.firstElementChild.classList.add("enter");
    window.scrollTo(0, 0);
  };
  next.addEventListener("click", () => {
    if (i >= 0 && repondu) {
      res.push({ c: ecrans[i], juste });
      if (noterSrs && ecrans[i].id) noter(ecrans[i].id, juste);
    }
    if (i >= ecrans.length - 1) {
      next.hidden = true;
      return fin(res, stage);
    }
    i++;
    afficher();
  });
  afficher();
}

// Test de positionnement d'une notion : 3 questions avant de commencer. Tout juste → on passe directement à Vérifier.
function testPositionnement({ titre, questions, retour, base, valider }) {
  lancerSuite({
    titre: `Test de positionnement · ${titre}`,
    ecrans: questions,
    retour,
    noterSrs: false,
    intro: `<div class="trophy">⚡</div><h1>Test de positionnement</h1><p class="lead">${questions.length} questions pour voir ce que tu sais déjà. Tout juste : tu passes directement au quiz de l'étape 4.</p>`,
    fin: (res, stage) => {
      const bons = res.filter((r) => r.juste).length, ok = bons === res.length;
      if (ok) valider();
      stage.innerHTML = `<div class="slide fin"><div class="trophy">${ok ? "🚀" : "🧭"}</div><h1>${bons} / ${res.length}</h1><p class="lead">${
        ok ? "Tu connais déjà l'essentiel : les étapes 1 à 3 sont validées, va droit au quiz." : "Pas encore tout : les 5 étapes vont t'aider à combler les trous."
      }</p><a class="done" href="${base}/${ok ? 4 : 1}">${ok ? "Aller au quiz (étape 4)" : "Commencer à l'étape 1"}</a><a class="done ghost" href="${retour}">Retour</a></div>`;
    },
  });
}

// Bilan de fin d'unité (ou de module) : 2 questions par notion, puis ce qui est acquis et ce qui est à revoir.
async function lancerBilan({ mod, titre, fiches, retour, lien, sauver }) {
  const ecrans = fiches.flatMap((f) => {
    const qs = questionsFiche(mod, f);
    const verif = qs.filter((q) => /:verifier:/.test(q.id));
    return shuffle(verif.length >= 2 ? verif : qs).slice(0, 2).map((q) => ({ ...q, rappel: f.titre, carte: carteRappel(f) }));
  });
  if (!ecrans.length) {
    app.innerHTML = `<a class="back" href="${retour}">← Retour</a><h1>Pas encore de bilan</h1><p>Le bilan s'ouvre quand l'unité a des notions publiées.</p>`;
    return;
  }
  lancerSuite({
    titre: `Bilan · ${titre}`,
    ecrans: shuffle(ecrans),
    retour,
    intro: `<div class="trophy">🏁</div><h1>Bilan de fin de parcours</h1><p class="lead">${esc(titre)} : ${ecrans.length} questions sur ${fiches.length} notion${fiches.length > 1 ? "s" : ""}, pour vérifier que les objectifs sont atteints.</p>`,
    fin: (res, stage) => {
      const parF = fiches.map((f) => {
        const r = res.filter((x) => x.c.f.id === f.id);
        return { f, bons: r.filter((x) => x.juste).length, n: r.length };
      });
      const bons = res.filter((r) => r.juste).length;
      sauver(`${bons}/${res.length}`, parF);
      if (bons) gagner(bons * 5, "bilan");
      if (bons === res.length) confettis();
      stage.innerHTML = `<div class="slide fin"><div class="trophy">${bons === res.length ? "🏆" : "📋"}</div><h1>Bilan : ${bons} / ${res.length}</h1>
        <ul class="bilan">${parF
          .map((x) => `<li class="${x.bons === x.n ? "ok" : "ko"}"><a href="${lien(x.f.id)}">${x.bons === x.n ? "✓" : "↻"} ${esc(x.f.titre)}</a><small>${x.bons}/${x.n} · ${x.bons === x.n ? "acquis" : "à revoir"}</small></li>`)
          .join("")}</ul>
        <p class="meta">Les notions à revoir reviendront en priorité à l'étape Réactiver.</p><a class="done" href="${retour}">Retour</a></div>`;
    },
  });
}

/* ----- Bloc « 5 étapes » commun (fiches et leçons) ----- */
function blocEtapesGen(base, st, auto, test) {
  const k = st.faites.findIndex((f) => !f);
  return `<section class="cinq">
    <div class="cinq-pas">${ETAPES.map(
      (s, i) => `<a class="cinq-et${st.faites[i] ? " ok" : ""}${i === k ? " cur" : ""}" href="${base}/${i + 1}"><span>${st.faites[i] ? "✓" : s.ico}</span><small>${s.nom}</small></a>`
    ).join("")}</div>
    ${st.verifier ? `<p class="meta">Quiz : ${esc(st.verifier)}${auto !== undefined ? ` · Ton avis : ${AUTOEVAL[auto]}` : ""}</p>` : ""}
    <a class="done" href="${base}/${k < 0 ? 1 : k + 1}">${k < 0 ? "🔁 Refaire les 5 étapes" : k === 0 ? "▶ Commencer en 5 étapes" : `▶ Reprendre : ${ETAPES[k].nom}`}</a>
    ${test && k === 0 ? `<a class="done ghost" href="${base}/test">⚡ Déjà à l'aise ? Test de positionnement</a>` : ""}
  </section>`;
}

/* ----- Géopolitique : chaque leçon en 5 étapes ----- */

const etatGeo = (id) => ((prog().etapes || {})[id] || { faites: [false, false, false, false, false] });
function sauverGeo(maj) {
  const p = prog();
  p.etapes = p.etapes || {};
  p.auto = p.auto || {};
  maj(p);
  saveProg(p);
}

function decouvrirGeo(l, info) {
  const e = [];
  const d = (l.etapes || {}).decouvrir || {};
  e.push({ html: `<p class="dateline">${esc(info?.module.titre || "")}</p><h1>${esc(l.titre)}</h1><p class="lead">${esc(l.accroche)}</p>${d.image ? imageFig(d.image) : ""}` });
  (l.sections || []).forEach((s) => e.push({ html: `<h2>${esc(s.titre)}</h2>${paras2(s.texte)}${illustrations(s)}` }));
  if ((l.chiffres || []).length)
    e.push({
      html: `<h2>🔢 En chiffres</h2>${l.chiffres
        .map((c) => `<div class="fig2"><b>${esc(c.valeur)}</b><div><div>${esc(c.legende)}</div>${c.sens ? `<div class="sens">→ ${esc(c.sens)}</div>` : ""}</div></div>`)
        .join("")}`,
    });
  if (l.racines) e.push({ html: racines(l.racines).replace('class="block roots"', 'class="roots"') });
  if (l.carte_mentale) e.push({ html: `<h2>🗺️ La carte mentale</h2>${figCarteMentale(l.carte_mentale)}` });
  if ((l.a_retenir || []).length || l.dans_l_actu)
    e.push({ html: `<h2>💡 À retenir</h2><ul class="keys">${(l.a_retenir || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>${l.dans_l_actu ? `<h2>📰 Dans l'actualité</h2><p>${esc(l.dans_l_actu)}</p>` : ""}` });
  return e;
}

function autoGeo(l) {
  const quiz = (l.quiz || []).map((q, qi) => ({ id: `geo:${l.id}:${qi}`, act: { type: "qcm", question: q.question, choix: q.choix, reponse: q.reponse, explication: q.explication } }));
  const memo = [];
  const ch = (l.chiffres || []).filter((c) => c.valeur && c.legende);
  if (ch.length >= 3) memo.push({ act: { type: "association", consigne: "Relie chaque chiffre à ce qu'il mesure", paires: ch.slice(0, 5).map((c) => [c.valeur, c.legende]), explication: "Ces ordres de grandeur reviendront dans les flash cards." } });
  const dates = (l.racines?.dates_cles || []).filter((d) => d.fait);
  const comp = [];
  if (dates.length >= 3)
    comp.push({
      act: {
        type: "ordre",
        consigne: "Remets ces événements dans l'ordre chronologique",
        elements: dates.slice(0, 5).map((d) => d.fait.split(/[:.]/)[0].trim()),
        explication: `Les dates : ${dates.slice(0, 5).map((d) => d.date).join(", ")}.`,
      },
    });
  // Comprendre : la chronologie, puis la moitié du quiz ; Vérifier : le reste, complété par des vrai / faux.
  const moitie = Math.min(2, Math.max(0, quiz.length - 3));
  comp.push(...quiz.slice(0, moitie));
  const verif = quiz.slice(moitie);
  let k = 0;
  while (verif.length < 5 && quiz.length && k < 10) {
    const q = l.quiz[k % l.quiz.length], vrai = k % 2 === 1;
    const prop = vrai ? q.choix[q.reponse] : q.choix.find((_, ci) => ci !== q.reponse);
    verif.push({ id: `geo:${l.id}:${k % l.quiz.length}`, act: { type: "vrai_faux", affirmation: `${q.question} → « ${prop} »`, reponse: vrai, explication: q.explication } });
    k++;
  }
  if (!memo.length && quiz.length >= 3)
    memo.push({ act: { type: "association", consigne: "Relie chaque question à sa réponse", paires: l.quiz.slice(0, 4).map((q) => [q.question, q.choix[q.reponse]]), explication: "Tu les retrouveras au quiz de l'étape 4." } });
  return { memo, comp, verif: verif.slice(0, 5) };
}

async function contexteGeo(id) {
  const [parcours, dispo, l] = await Promise.all([getJSON("apprendre/parcours.json"), getJSON("apprendre/lecons/index.json"), getJSON(`apprendre/lecons/${id}.json`), chargerMonde()]);
  const toutes = parcours.modules.flatMap((m) => m.lecons.map((x) => ({ ...x, module: m })));
  return { parcours, dispo, l, info: toutes.find((x) => x.id === id), toutes };
}

async function viewLeconHub(id) {
  const { l, info } = await contexteGeo(id);
  const p = prog();
  const st = etatGeo(id);
  const spi = bandeauSpirale(await titresReprises("geo", { ...l, reprend: [...(l.reprend || []), ...(info?.reprend || [])] }));
  app.innerHTML = `<article class="fiche lecon">
    <a class="back" href="#/apprendre">← Géopolitique</a>
    <p class="dateline">${esc(info?.module.titre || "")}</p>
    <h1>${esc(l.titre)}</h1>
    <p class="lead">${esc(l.accroche)}</p>
    ${spi}
    ${blocEtapesGen(`#/apprendre/${id}/etapes`, st, (p.auto || {})[id], (l.quiz || []).length >= 3)}
    ${l.carte_mentale ? figCarteMentale(l.carte_mentale) : ""}
    <a class="done ghost" href="#/apprendre/${id}/lire">📖 Lire la leçon d'une traite${p.lues[id] ? "" : " (comme avant)"}</a>
  </article>`;
  dessinerCM(app);
  window.scrollTo(0, 0);
}

async function parcoursGeo(id, depart) {
  const { l, info, dispo } = await contexteGeo(id);
  const base = `#/apprendre/${id}`;
  if (depart === "test") {
    const qs = shuffle((l.quiz || []).map((q, qi) => ({ id: `geo:${id}:${qi}`, act: { type: "qcm", question: q.question, choix: q.choix, reponse: q.reponse, explication: q.explication } }))).slice(0, 3);
    return testPositionnement({
      titre: l.titre, questions: qs, retour: base, base: `${base}/etapes`,
      valider: () => sauverGeo((p) => { p.etapes[id] = p.etapes[id] || { faites: [false, false, false, false, false] }; [0, 1, 2].forEach((i) => (p.etapes[id].faites[i] = true)); }),
    });
  }
  const st = etatGeo(id);
  const a = autoGeo(l);
  const pr = prog();
  const autres = (await Promise.all(dispo.lecons.filter((x) => x !== id && pr.lues[x]).map((x) => chargerFiche("geo", x)))).filter(Boolean);
  const memo = actsFiche({ id: "geo" }, l, "memoriser"), comp = actsFiche({ id: "geo" }, l, "comprendre"), verif = actsFiche({ id: "geo" }, l, "verifier");
  const etapes = [
    decouvrirGeo(l, info),
    memo.length ? memo : a.memo,
    comp.length ? comp : a.comp,
    verif.length ? verif : a.verif,
    await reactiver("geo", { ...l, reprend: [...(l.reprend || []), ...(info?.reprend || [])] }, autres, pr.auto),
  ];
  lancerEtapes({
    titre: l.titre,
    carte: carteRappel(l),
    retour: base,
    etapes,
    depart: Math.min(Math.max((+depart || st.faites.findIndex((f) => !f) + 1 || 1) - 1, 0), 4),
    faites: [...st.faites],
    onEtape: (k, bons, total) => {
      let premiere = false, deja = false;
      sauverGeo((p) => {
        const s = (p.etapes[id] = p.etapes[id] || { faites: [false, false, false, false, false] });
        if (s.faites.every((f, i) => f || i === k) && !s.faites[k]) premiere = true;
        s.faites[k] = true;
        if (k === 3) {
          s.verifier = `${bons}/${total}`;
          deja = !!p.lues[id];
          p.lues[id] = true; // la leçon compte comme lue : le chemin avance et les flash cards s'ouvrent
          p.quiz[id] = `${bons}/${total}`;
        }
      });
      const xp = bons * 5 + (premiere ? 30 : 0) + (k === 3 && !deja ? 20 : 0);
      if (xp) gagner(xp, premiere ? "leçon terminée en 5 étapes" : `étape ${ETAPES[k].nom.toLowerCase()}`);
      if (k === 3 && total >= 5 && bons === total) donnerBadge("sansfaute");
      const mod = info?.module;
      if (k === 3 && mod && mod.lecons.every((x) => prog().lues[x.id])) donnerBadge(mod.id);
    },
    onAuto: (v) => sauverGeo((p) => (p.auto[id] = v)),
  });
}

async function bilanGeo(mid) {
  const parcours = await getJSON("apprendre/parcours.json");
  const m = parcours.modules.find((x) => x.id === mid);
  if (!m) return viewParcours();
  const fiches = (await Promise.all(m.lecons.map((x) => chargerFiche("geo", x.id)))).filter(Boolean);
  lancerBilan({
    mod: "geo", titre: m.titre, fiches, retour: "#/apprendre", lien: (id) => `#/apprendre/${id}`,
    sauver: (score, parF) => sauverGeo((p) => {
      p.bilans = p.bilans || {};
      p.bilans[mid] = score;
      parF.forEach((x) => { if (x.bons < x.n) p.auto[x.f.id] = 0; });
    }),
  });
}

/* ----- Orthographe, grammaire… : test de positionnement et bilan d'unité ----- */

async function testMod(M, id) {
  const r = await getJSON(`${M.dir}/${id}.json`);
  const qs = shuffle(poolMod(r)).slice(0, 3).map((x) => ({ id: idItem(M, r, x), act: itemAct(x.it), carte: carteRappel(r) }));
  testPositionnement({
    titre: r.titre, questions: qs, retour: `#/${M.id}/regle/${id}`, base: `#/${M.id}/etapes/${id}`,
    valider: () => {
      const et = modEtat(M);
      et.etapes = et.etapes || {};
      et.etapes[id] = et.etapes[id] || { faites: [false, false, false, false, false] };
      [0, 1, 2].forEach((i) => (et.etapes[id].faites[i] = true));
      localStorage.setItem(M.key, JSON.stringify(et));
    },
  });
}

async function bilanMod(M, u) {
  const prog = await getJSON(M.programme);
  const unite = (prog.unites || [])[+u];
  if (!unite) return viewMod(M);
  let idx = { regles: [] };
  try { idx = await getJSON(`${M.dir}/index.json`); } catch (e) {}
  const pub = new Set(idx.regles.map((a) => a.id));
  const fiches = (await Promise.all(unite.regles.filter((id) => pub.has(id)).map((id) => chargerFiche(M.id, id)))).filter(Boolean);
  lancerBilan({
    mod: M.id, titre: unite.titre, fiches, retour: `#/${M.id}`, lien: (id) => `#/${M.id}/regle/${id}`,
    sauver: (score, parF) => {
      const et = modEtat(M);
      et.bilans = et.bilans || {};
      et.bilans[u] = score;
      et.auto = et.auto || {};
      parF.forEach((x) => { if (x.bons < x.n) et.auto[x.f.id] = 0; });
      localStorage.setItem(M.key, JSON.stringify(et));
    },
  });
}

// La pastille de bilan en bas d'une unité du chemin : ouverte quand toutes les notions publiées de l'unité sont terminées.
function noeudBilan(href, pret, score, reste) {
  const inner = `<span class="node bilan-node ${score ? "lue" : pret ? "actuelle" : "bientot"}">🏁</span><span class="nodelabel">Bilan de l'unité<small>${
    score ? `Fait · ${esc(score)}` : pret ? "Prêt : vérifie tes acquis" : `Encore ${reste} notion${reste > 1 ? "s" : ""}`
  }</small></span>`;
  return pret || score ? `<a class="step c" href="${href}">${inner}</a>` : `<div class="step c">${inner}</div>`;
}

/* ---------- Météo (Open-Meteo, gratuit et sans clé) ---------- */

const METEO_KEY = "briefing-lieu";
const LIEU_DEFAUT = { lat: -12.78, lon: 45.23, nom: "Mamoudzou (Mayotte)", defaut: true };
const lieu = () => JSON.parse(localStorage.getItem(METEO_KEY) || "null") || LIEU_DEFAUT;

const WMO = {
  0: ["☀️", "Ciel dégagé"], 1: ["🌤️", "Plutôt dégagé"], 2: ["⛅", "Partiellement nuageux"], 3: ["☁️", "Couvert"],
  45: ["🌫️", "Brouillard"], 48: ["🌫️", "Brouillard givrant"], 51: ["🌦️", "Bruine légère"], 53: ["🌦️", "Bruine"], 55: ["🌧️", "Bruine forte"],
  61: ["🌦️", "Pluie faible"], 63: ["🌧️", "Pluie"], 65: ["🌧️", "Forte pluie"], 66: ["🌧️", "Pluie verglaçante"], 67: ["🌧️", "Pluie verglaçante"],
  71: ["🌨️", "Neige faible"], 73: ["🌨️", "Neige"], 75: ["❄️", "Forte neige"], 77: ["🌨️", "Grains de neige"],
  80: ["🌦️", "Averses"], 81: ["🌧️", "Averses"], 82: ["⛈️", "Fortes averses"], 85: ["🌨️", "Averses de neige"], 86: ["❄️", "Averses de neige"],
  95: ["⛈️", "Orage"], 96: ["⛈️", "Orage avec grêle"], 99: ["⛈️", "Orage violent avec grêle"],
};
const wmo = (c, jour = 1) => {
  const [ico, txt] = WMO[c] || ["🌡️", "—"];
  return [!jour && (c === 0 || c === 1) ? "🌙" : ico, txt];
};
const heure = (iso) => iso.slice(11, 16).replace(":", " h ").replace(/^0/, "");

async function getMeteo(l) {
  const u =
    `https://api.open-meteo.com/v1/forecast?latitude=${l.lat}&longitude=${l.lon}&timezone=auto&forecast_days=7` +
    "&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_gusts_10m,is_day,precipitation" +
    "&hourly=temperature_2m,weather_code,precipitation_probability,is_day" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,uv_index_max,sunrise,sunset,wind_gusts_10m_max";
  const key = "meteo:" + u;
  const c = JSON.parse(sessionStorage.getItem(key) || "null");
  if (c && Date.now() - c.t < 15 * 60e3) return c.d;
  const r = await fetch(u);
  if (!r.ok) throw new Error("météo " + r.status);
  const d = await r.json();
  sessionStorage.setItem(key, JSON.stringify({ t: Date.now(), d }));
  return d;
}

async function getMer(l) {
  try {
    const r = await fetch(`https://marine-api.open-meteo.com/v1/marine?latitude=${l.lat}&longitude=${l.lon}&timezone=auto&current=wave_height,sea_surface_temperature`);
    if (!r.ok) return null;
    const d = await r.json();
    return d.current && d.current.wave_height != null ? d.current : null;
  } catch (e) {
    return null;
  }
}

async function getMaree(l) {
  try {
    const r = await fetch(
      `https://marine-api.open-meteo.com/v1/marine?latitude=${l.lat}&longitude=${l.lon}&timezone=auto&forecast_days=3&hourly=sea_level_height_msl`
    );
    if (!r.ok) return null;
    const d = await r.json();
    const v = d.hourly && d.hourly.sea_level_height_msl;
    if (!v || v.filter((x) => x != null).length < 24) return null;
    return { t: d.hourly.time, v };
  } catch (e) {
    return null;
  }
}

// Pleines et basses mers : extremums locaux, affinés par interpolation parabolique.
function extremums(t, v) {
  const out = [];
  for (let i = 1; i < v.length - 1; i++) {
    const a = v[i - 1], b = v[i], c = v[i + 1];
    if (a == null || b == null || c == null) continue;
    const haut = b >= a && b > c, bas = b <= a && b < c;
    if (!haut && !bas) continue;
    const den = a - 2 * b + c;
    const dx = den ? (0.5 * (a - c)) / den : 0;
    const h = b - 0.25 * (a - c) * dx;
    const ms = new Date(t[i] + ":00").getTime() + dx * 3600e3;
    out.push({ type: haut ? "PM" : "BM", ms, h });
  }
  return out;
}

const hm = (ms) => {
  const d = new Date(ms);
  return `${d.getHours()} h ${String(d.getMinutes()).padStart(2, "0")}`;
};
const m1 = (x) => (x >= 0 ? "+" : "−") + Math.abs(x).toFixed(1).replace(".", ",") + " m";

function mareeHtml(mr) {
  if (!mr) return "";
  // Aujourd'hui 0 h → demain 24 h
  const debut = new Date(mr.t[0] + ":00").getTime();
  const n = Math.min(48, mr.v.length);
  const pts = [];
  for (let i = 0; i < n; i++) if (mr.v[i] != null) pts.push([i, mr.v[i]]);
  const vals = pts.map((p) => p[1]);
  const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.15 || 0.2;
  const W = 340, H = 160, X0 = 30, Y0 = 20, PW = W - X0 - 6, PH = H - Y0 - 22;
  const x = (i) => X0 + (i / (n - 1)) * PW;
  const y = (h) => Y0 + PH - ((h - (lo - pad)) / (hi - lo + 2 * pad)) * PH;
  // courbe lissée (Catmull-Rom → Bézier)
  let d = `M${x(pts[0][0])},${y(pts[0][1])}`;
  for (let k = 0; k < pts.length - 1; k++) {
    const p0 = pts[k - 1] || pts[k], p1 = pts[k], p2 = pts[k + 1], p3 = pts[k + 2] || p2;
    const c1 = [x(p1[0]) + (x(p2[0]) - x(p0[0])) / 6, y(p1[1]) + (y(p2[1]) - y(p0[1])) / 6];
    const c2 = [x(p2[0]) - (x(p3[0]) - x(p1[0])) / 6, y(p2[1]) - (y(p3[1]) - y(p1[1])) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${x(p2[0]).toFixed(1)},${y(p2[1]).toFixed(1)}`;
  }
  const aire = `${d} L${x(pts[pts.length - 1][0])},${Y0 + PH} L${x(pts[0][0])},${Y0 + PH} Z`;
  const ext = extremums(mr.t.slice(0, n), mr.v.slice(0, n));
  const now = (Date.now() - debut) / 3600e3;
  const gx = [0, 6, 12, 18, 24, 30, 36, 42, 48].filter((g) => g < n);
  const svg = `<svg class="tide" viewBox="0 0 ${W} ${H}" role="img" aria-label="Courbe de marée sur deux jours">
    <rect x="${X0 + (24 / (n - 1)) * PW}" y="${Y0}" width="${PW - (24 / (n - 1)) * PW}" height="${PH}" class="tomorrow"/>
    ${gx.map((g) => `<line x1="${x(g)}" x2="${x(g)}" y1="${Y0}" y2="${Y0 + PH}" class="grid"/><text x="${x(g)}" y="${H - 6}" class="ax">${g % 24} h</text>`).join("")}
    <text x="${X0 + 3}" y="${Y0 + PH - 4}" class="ax l">Aujourd'hui</text><text x="${x(24) + 3}" y="${Y0 + PH - 4}" class="ax l">Demain</text>
    <text x="${X0 - 4}" y="${y(hi) + 3}" class="ax r">${hi.toFixed(1)}</text><text x="${X0 - 4}" y="${y(lo) + 3}" class="ax r">${lo.toFixed(1)}</text>
    <path d="${aire}" class="area"/><path d="${d}" class="line"/>
    ${ext
      .map((e) => {
        const i = (e.ms - debut) / 3600e3;
        return `<circle cx="${x(i)}" cy="${y(e.h)}" r="3.2" class="${e.type === "PM" ? "pm" : "bm"}"/><text x="${x(i)}" y="${e.type === "PM" ? y(e.h) - 7 : y(e.h) + 14}" class="ax">${hm(e.ms).replace(" h ", "h")}</text>`;
      })
      .join("")}
    <g id="tcur"><line y1="${Y0}" y2="${Y0 + PH}" class="now"/><circle r="5" class="curdot"/><rect class="tagbg" rx="4" height="15" y="${Y0 - 19}"/><text y="${Y0 - 8}" class="ax nowt"></text></g>
    <rect x="${X0}" y="0" width="${PW}" height="${H}" class="hit" id="thit"/>
  </svg>`;
  window._maree = { mr, n, debut, x, y, X0, PW };
  const prochains = ext.filter((e) => e.ms > Date.now() - 30 * 60e3).slice(0, 4);
  const aujourdhui = ext.filter((e) => e.ms < debut + 24 * 3600e3);
  const pmJ = aujourdhui.filter((e) => e.type === "PM").map((e) => e.h), bmJ = aujourdhui.filter((e) => e.type === "BM").map((e) => e.h);
  const marnage = pmJ.length && bmJ.length ? Math.max(...pmJ) - Math.min(...bmJ) : null;
  // tendance actuelle
  const iNow = Math.floor(now);
  const monte = mr.v[iNow + 1] != null && mr.v[iNow] != null ? mr.v[iNow + 1] > mr.v[iNow] : null;
  return `<section class="block"><h2>🌊 Marées</h2>
    ${prochains[0] ? `<p class="tidenow">Prochaine ${prochains[0].type === "PM" ? "pleine mer" : "basse mer"} à ${hm(prochains[0].ms)}</p>` : ""}
    <p class="tideread" id="tread"></p>
    ${svg}
    <p class="meta small">👆 Fais glisser ton doigt sur la courbe pour voir la hauteur d'eau à n'importe quelle heure. <a href="#" id="tnow">Revenir à maintenant</a></p>
    <div class="tides">${prochains
      .map((e) => `<div class="tidecell ${e.type === "PM" ? "pm" : "bm"}"><small>${e.type === "PM" ? "Pleine mer" : "Basse mer"}</small><b>${hm(e.ms)}</b><small>${m1(e.h)}</small></div>`)
      .join("")}</div>
    ${marnage != null ? `<p class="meta">Marnage aujourd'hui : environ ${marnage.toFixed(1).replace(".", ",")} m entre la plus basse et la plus haute mer.</p>` : ""}
    <p class="meta small">Hauteurs par rapport au niveau moyen de la mer, calculées par un modèle (précision de l'ordre de la dizaine de minutes). Pour la navigation ou la pêche à pied, vérifie l'annuaire officiel du <a href="https://maree.shom.fr/" target="_blank" rel="noopener">SHOM</a>.</p>
  </section>`;
}

// Hauteur d'eau à l'instant i (en heures depuis minuit), interpolation de Catmull-Rom
function hauteurA(v, i) {
  const k = Math.max(0, Math.min(v.length - 2, Math.floor(i)));
  const t = i - k;
  const p0 = v[k - 1] ?? v[k], p1 = v[k], p2 = v[k + 1], p3 = v[k + 2] ?? p2;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
}

function brancherMaree() {
  const g = window._maree;
  const svg = app.querySelector("svg.tide");
  if (!g || !svg) return;
  const cur = svg.querySelector("#tcur"), line = cur.querySelector("line"), dot = cur.querySelector("circle");
  const tag = cur.querySelector("text"), bg = cur.querySelector(".tagbg"), read = document.getElementById("tread");
  const nowI = () => (Date.now() - g.debut) / 3600e3;
  function placer(i) {
    i = Math.max(0, Math.min(g.n - 1, i));
    const h = hauteurA(g.mr.v, i);
    const pente = hauteurA(g.mr.v, Math.min(g.n - 1, i + 0.1)) - h;
    const ms = g.debut + i * 3600e3;
    const estMaintenant = Math.abs(i - nowI()) < 0.05;
    const X = g.x(i), Y = g.y(h);
    line.setAttribute("x1", X); line.setAttribute("x2", X);
    dot.setAttribute("cx", X); dot.setAttribute("cy", Y);
    const jour = i >= 24 ? "Demain " : "";
    tag.textContent = estMaintenant ? "maintenant" : jour + hm(ms).replace(" h ", "h");
    const w = tag.textContent.length * 5 + 10;
    const tx = Math.max(g.X0 + w / 2, Math.min(g.X0 + g.PW - w / 2, X));
    tag.setAttribute("x", tx); bg.setAttribute("x", tx - w / 2); bg.setAttribute("width", w);
    read.innerHTML = `${estMaintenant ? "Maintenant" : (i >= 24 ? "Demain à " : "À ") + hm(ms)} : <b>${m1(h)}</b> · ${pente > 0.002 ? "⬆️ la mer monte" : pente < -0.002 ? "⬇️ la mer descend" : "↔️ étale"}`;
  }
  const versI = (ev) => {
    const r = svg.getBoundingClientRect();
    const vbx = ((ev.clientX - r.left) / r.width) * svg.viewBox.baseVal.width;
    return ((vbx - g.X0) / g.PW) * (g.n - 1);
  };
  let actif = false;
  svg.addEventListener("pointerdown", (e) => { actif = true; svg.setPointerCapture(e.pointerId); placer(versI(e)); });
  svg.addEventListener("pointermove", (e) => { if (actif) placer(versI(e)); });
  ["pointerup", "pointercancel"].forEach((t) => svg.addEventListener(t, () => (actif = false)));
  document.getElementById("tnow").addEventListener("click", (e) => { e.preventDefault(); placer(nowI()); });
  placer(nowI());
}

function localiser() {
  return new Promise((ok) => {
    if (!navigator.geolocation) return ok(null);
    navigator.geolocation.getCurrentPosition(
      async (p) => {
        const l = { lat: +p.coords.latitude.toFixed(3), lon: +p.coords.longitude.toFixed(3), nom: "Ma position" };
        try {
          const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${l.lat}&longitude=${l.lon}&localityLanguage=fr`);
          const g = await r.json();
          l.nom = [g.city || g.locality, g.principalSubdivision].filter(Boolean).join(", ") || l.nom;
        } catch (e) {}
        localStorage.setItem(METEO_KEY, JSON.stringify(l));
        ok(l);
      },
      () => ok(null),
      { timeout: 10000, maximumAge: 30 * 60e3 }
    );
  });
}

async function viewMeteo(relocaliser) {
  let l = lieu();
  app.innerHTML = `<a class="back" href="#/">← Accueil</a><p class="loading">Chargement de la météo…</p>`;
  if (l.defaut || relocaliser) l = (await localiser()) || l;
  let d, mer, mr;
  try {
    [d, mer, mr] = await Promise.all([getMeteo(l), getMer(l), getMaree(l)]);
  } catch (e) {
    app.innerHTML = `<a class="back" href="#/">← Accueil</a><p class="empty">Météo indisponible pour le moment. Vérifie ta connexion.</p>`;
    return;
  }
  const c = d.current, j = d.daily, h = d.hourly;
  const [ico, txt] = wmo(c.weather_code, c.is_day);
  const maintenant = c.time.slice(0, 13);
  const i0 = Math.max(0, h.time.findIndex((t) => t.slice(0, 13) === maintenant));
  const heures = h.time.slice(i0, i0 + 24).map((t, k) => {
    const i = i0 + k;
    return `<div class="hr"><small>${k ? t.slice(11, 13) + " h" : "Maint."}</small><span>${wmo(h.weather_code[i], h.is_day[i])[0]}</span><b>${Math.round(h.temperature_2m[i])}°</b>${
      h.precipitation_probability[i] >= 20 ? `<small class="rain">💧${h.precipitation_probability[i]} %</small>` : `<small>&nbsp;</small>`
    }</div>`;
  });
  const jours = j.time.map((t, i) => {
    const nom = i === 0 ? "Aujourd'hui" : cap(new Date(t + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long" }));
    return `<div class="dayrow"><span class="dn">${nom}</span><span class="di">${wmo(j.weather_code[i])[0]}</span><span class="dp">${
      j.precipitation_probability_max[i] >= 20 ? "💧" + j.precipitation_probability_max[i] + " %" : ""
    }</span><span class="dt"><span class="tmin">${Math.round(j.temperature_2m_min[i])}°</span> <b>${Math.round(j.temperature_2m_max[i])}°</b></span></div>`;
  });
  const uv = j.uv_index_max[0];
  const uvTxt = uv >= 11 ? "extrême" : uv >= 8 ? "très fort" : uv >= 6 ? "fort" : uv >= 3 ? "modéré" : "faible";
  app.innerHTML = `
    <a class="back" href="#/">← Accueil</a>
    <section class="wx-now">
      <p class="wx-place">📍 ${esc(l.nom)}</p>
      <div class="wx-big"><span>${ico}</span><b>${Math.round(c.temperature_2m)}°</b></div>
      <p class="wx-txt">${esc(txt)} · ressenti ${Math.round(c.apparent_temperature)}°</p>
      <p class="meta">Min ${Math.round(j.temperature_2m_min[0])}° · Max ${Math.round(j.temperature_2m_max[0])}°</p>
    </section>
    <div class="hours">${heures.join("")}</div>
    <div class="figures wx">
      <div class="figure"><b>💨 ${Math.round(c.wind_speed_10m)}</b><span>km/h de vent, rafales ${Math.round(c.wind_gusts_10m)} km/h</span></div>
      <div class="figure"><b>💧 ${c.relative_humidity_2m} %</b><span>d'humidité · pluie aujourd'hui ${j.precipitation_sum[0]} mm</span></div>
      <div class="figure"><b>🔆 ${Math.round(uv)}</b><span>indice UV max : ${uvTxt}${uv >= 6 ? ", protège-toi" : ""}</span></div>
      <div class="figure"><b>🌅 ${heure(j.sunrise[0])}</b><span>lever · coucher ${heure(j.sunset[0])}</span></div>
      ${
        mer
          ? `<div class="figure"><b>🌊 ${mer.wave_height.toFixed(1)} m</b><span>de houle${mer.sea_surface_temperature != null ? ` · mer à ${Math.round(mer.sea_surface_temperature)}°` : ""}</span></div>`
          : ""
      }
    </div>
    ${mareeHtml(mr)}
    <section class="block"><h2>📅 Les 7 prochains jours</h2>${jours.join("")}</section>
    <button class="done ghost" id="relocal">📍 Mettre à jour ma position</button>
    <p class="footer">Données Open-Meteo, mises à jour toutes les 15 minutes. Pour les alertes cyclone officielles, consulte Météo-France Mayotte et la préfecture.</p>`;
  document.getElementById("relocal").onclick = () => viewMeteo(true);
  brancherMaree();
  window.scrollTo(0, 0);
}

/* ---------- Accueil ---------- */

async function viewHome() {
  let dernier = null, idx = { dates: [] };
  try {
    idx = await getIndex();
    if (idx.dates[0]) dernier = await getDay(idx.dates[0]);
  } catch (e) {}
  let parcours = null;
  try {
    parcours = await getJSON("apprendre/parcours.json");
  } catch (e) {}
  const p = prog();
  const total = parcours ? parcours.modules.reduce((n, m) => n + m.lecons.length, 0) : 0;
  const lues = Object.keys(p.lues).length;
  const revGeo = dues("geo:").length;
  let paysSem = null;
  try {
    paysSem = (await getJSON("pays/fiches/index.json")).fiches[0];
  } catch (e) {}
  const paysNouveau = false;
  let paysAFaire = false;
  try {
    const jr = jourDeRegle(paysSem.date);
    paysAFaire = jr <= 7 && !pjEtat()[`${paysSem.id}:${jr}`];
  } catch (e) {}
  let regleSem = null, orthoAFaire = false;
  try {
    regleSem = (await getJSON("orthographe/regles/index.json")).regles[0];
    const fait = orthoEtat().fait;
    orthoAFaire = !Object.keys(fait).some((k) => k.startsWith(regleSem.id + ":"));
  } catch (e) {}
  let gram = null, gramAFaire = false;
  try {
    gram = (await getJSON("grammaire/regles/index.json")).regles[0];
    gramAFaire = !Object.keys(modEtat(MODULES.gram).fait).some((k) => k.startsWith(gram.id + ":"));
  } catch (e) {}
  let ia = null, iaAFaire = false;
  try {
    ia = (await getJSON("ia/lecons/index.json")).regles[0];
    iaAFaire = !Object.keys(modEtat(MODULES.ia).fait).some((k) => k.startsWith(ia.id + ":"));
  } catch (e) {}
  let rheto = null, rhetoAFaire = false;
  try {
    rheto = (await getJSON("rhetorique/fiches/index.json")).regles[0];
    rhetoAFaire = !Object.keys(modEtat(MODULES.rheto).fait).some((k) => k.startsWith(rheto.id + ":"));
  } catch (e) {}
  const estDuJour = dernier && dernier.date === today();

  app.innerHTML = `
    <p class="dateline">${esc(cap(new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })))}</p>
    <h1>Bonjour Axel</h1>
    ${carteJoueur()}
    <a class="wx-tile" href="#/meteo" id="wxTile"><span class="wx-ico">🌤️</span><span><b>Météo</b><small>${esc(lieu().nom)}</small></span><span class="wx-t"></span></a>
    <div class="tiles">
      <a class="tile t-brief" href="#/briefing">
        <span class="tico">📰</span>
        <span class="ttitle">Le briefing ${estDuJour ? "du jour" : ""}${estDuJour ? ' <em class="new">Nouveau</em>' : ""}</span>
        <span class="tsub">${dernier ? esc(dernier.titre_du_jour) : "Le premier briefing arrive demain à 6 h."}</span>
        <span class="tmeta">3 minutes de lecture</span>
      </a>
      <a class="tile t-geo" href="#/apprendre">
        <span class="tico">🧭</span>
        <span class="ttitle">Apprendre la géopolitique</span>
        <span class="tsub">Une leçon par jour, des bases aux enjeux de notre région.</span>
        <span class="tmeta">${lues}/${total} leçons${revGeo ? ` · <b>${revGeo} à réviser</b>` : ""}</span>
      </a>
      <a class="tile t-pays" href="#/pays">
        <span class="tico">${paysSem ? paysSem.drapeau : "🌍"}</span>
        <span class="ttitle">Le pays de la semaine${paysAFaire ? ' <em class="new">À faire</em>' : ""}</span>
        <span class="tsub">${paysSem ? esc(paysSem.nom) + " : une partie par jour, cette semaine." : "Chaque lundi, un nouveau pays à découvrir sur la semaine."}</span>
        <span class="tmeta">${paysSem ? "Jour " + Math.min(7, jourDeRegle(paysSem.date)) + " sur 7" : "Chaque lundi"}${dues("paysj:").length ? ` · <b>${dues("paysj:").length} à réviser</b>` : ""}</span>
      </a>
      <a class="tile t-ortho" href="#/ortho">
        <span class="tico">✍️</span>
        <span class="ttitle">Orthographe${orthoAFaire ? ' <em class="new">À faire</em>' : ""}</span>
        <span class="tsub">${regleSem ? "En ce moment : " + esc(regleSem.titre) : "Une nouvelle règle lundi, mercredi et vendredi."}</span>
        <span class="tmeta">Nouvelle règle lun · mer · ven${dues("ortho:").length ? ` · <b>${dues("ortho:").length} à réviser</b>` : ""}</span>
      </a>
      <a class="tile t-gram" href="#/gram">
        <span class="tico">🧩</span>
        <span class="ttitle">Grammaire${gramAFaire ? ' <em class="new">À faire</em>' : ""}</span>
        <span class="tsub">${gram ? "En ce moment : " + esc(gram.titre) : "Reconnaître la nature et la fonction des mots."}</span>
        <span class="tmeta">Nouvelle notion mar · jeu · sam${dues("gram:").length ? ` · <b>${dues("gram:").length} à réviser</b>` : ""}</span>
      </a>
      <a class="tile t-rheto" href="#/rheto">
        <span class="tico">🎤</span>
        <span class="ttitle">Rhétorique${rhetoAFaire ? ' <em class="new">À faire</em>' : ""}</span>
        <span class="tsub">${rheto ? "Cette semaine : " + esc(rheto.titre) : "L'art de convaincre et de repérer les manipulations."}</span>
        <span class="tmeta">Une technique par semaine${dues("rheto:").length ? ` · <b>${dues("rheto:").length} à réviser</b>` : ""}</span>
      </a>
      <a class="tile t-ia" href="#/ia">
        <span class="tico">🤖</span>
        <span class="ttitle">Comprendre l'IA${iaAFaire ? ' <em class="new">À faire</em>' : ""}</span>
        <span class="tsub">${ia ? "En ce moment : " + esc(ia.titre) : "Comment ça marche, qui la contrôle, comment bien s'en servir."}</span>
        <span class="tmeta">Mercredi et dimanche${dues("ia:").length ? ` · <b>${dues("ia:").length} à réviser</b>` : ""}</span>
      </a>
      <a class="tile t-arch" href="#/archives">
        <span class="tico">🗂️</span>
        <span class="ttitle">Archives</span>
        <span class="tsub">Tous les briefings précédents.</span>
        <span class="tmeta">${idx.dates.length} briefing${idx.dates.length > 1 ? "s" : ""}</span>
      </a>
    </div>`;
  window.scrollTo(0, 0);
  try {
    const l = lieu();
    const d = await getMeteo(l);
    const [ico, txt] = wmo(d.current.weather_code, d.current.is_day);
    const t = document.getElementById("wxTile");
    if (t) {
      t.querySelector(".wx-ico").textContent = ico;
      t.querySelector("small").textContent = `${l.nom} · ${txt}`;
      t.querySelector(".wx-t").innerHTML = `<b>${Math.round(d.current.temperature_2m)}°</b><small>${Math.round(d.daily.temperature_2m_min[0])}° / ${Math.round(d.daily.temperature_2m_max[0])}°</small>`;
    }
  } catch (e) {}
}

async function route() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  try {
    if (parts[0] === "archives") return await viewArchives();
    if (parts[0] === "meteo") return await viewMeteo();
    if (MODULES[parts[0]]) return await routeMod(parts);
    if (parts[0] === "pays" && parts[1] === "revision") return await revisionPays();
    if (parts[0] === "pays" && parts[2] === "jour") return await viewJourPays(parts[1], parts[3]);
    if (parts[0] === "pays" && parts[1]) return await viewFichePays(parts[1]);
    if (parts[0] === "pays") return await viewPaysSemaine();
    if (parts[0] === "apprendre" && parts[1] === "revision") return await serieGeo();
    if (parts[0] === "apprendre" && parts[1] === "flash") return await flashGeo();
    if (parts[0] === "briefing" && parts[2]) return await viewFiche(parts[1], parts[2]);
    if (parts[0] === "briefing") return await viewDay(parts[1]);
    if (parts[0] === "apprendre" && parts[1] === "bilan") return await bilanGeo(parts[2]);
    if (parts[0] === "apprendre" && parts[1] && parts[2] === "lire") return await viewLecon(parts[1]);
    if (parts[0] === "apprendre" && parts[1] && parts[2] === "etapes") return await parcoursGeo(parts[1], parts[3]);
    if (parts[0] === "apprendre" && parts[1]) return await viewLeconHub(parts[1]);
    if (parts[0] === "apprendre") return await viewParcours();
    if (parts[0] === "jour" && parts[2]) return await viewFiche(parts[1], parts[2]);
    if (parts[0] === "jour") return await viewDay(parts[1]);
    return await viewHome();
  } catch (e) {
    console.error(e);
    app.innerHTML = `<p class="empty">Impossible de charger le briefing. Vérifie ta connexion puis réessaie.</p>`;
  }
}

window.addEventListener("hashchange", route);
document.addEventListener("visibilitychange", () => {
  // Au retour sur l'app, recharge l'index pour voir le nouveau briefing du matin.
  if (document.visibilityState === "visible") {
    delete cache["briefings/index.json"];
    if (!location.hash || location.hash === "#/" || location.hash === "#/briefing") route();
  }
});
route();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => {});
}
