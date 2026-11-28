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

const nbMedias = (item) => new Set((item.sources || []).map((s) => s.nom)).size;

function badge(item) {
  const n = nbMedias(item);
  if (!n) return "";
  if (n === 1) return `<span class="badge b1">⚠️ Source unique, à confirmer</span>`;
  const pays = new Set((item.sources || []).map((s) => s.pays).filter(Boolean)).size;
  const cls = n >= 3 ? "b3" : "b2";
  return `<span class="badge ${cls}">✓ ${n} sources croisées${pays > 1 ? ` · ${pays} pays` : ""}</span>`;
}

function card(item, date, n) {
  const hasFiche = !!item.comprendre;
  const tag = hasFiche ? "a" : "div";
  const href = hasFiche ? ` href="#/jour/${date}/${encodeURIComponent(item.id)}"` : "";
  return `
  <${tag} class="card"${href}>
    <h3>${n ? `<span class="num">${n}.</span>` : ""}${esc(item.titre)}</h3>
    <p>${esc(item.faits)}</p>
    ${item.pourquoi ? `<div class="why">🔎 <b>Pourquoi ça compte :</b> ${esc(item.pourquoi)}</div>` : ""}
    ${hasFiche ? `<span class="more">Comprendre →</span>` : ""}
    ${badge(item)}
  </${tag}>`;
}

async function viewDay(date) {
  const idx = await getIndex();
  if (!date) date = idx.dates[0];
  if (!date) {
    app.innerHTML = `<p class="empty">Aucun briefing pour l'instant. Le premier arrive demain à 6 h.</p>`;
    return;
  }
  const d = await getDay(date);
  const pos = idx.dates.indexOf(date);
  const older = idx.dates[pos + 1];
  const newer = pos > 0 ? idx.dates[pos - 1] : null;

  app.innerHTML = `
    <a class="back" href="#/">← Accueil</a>
    ${d.exemple ? `<div class="banner">Briefing d'exemple pour tester l'app. Les vrais briefings commencent avec la tâche quotidienne de 6 h.</div>` : ""}
    <p class="dateline">${esc(cap(fmtDate(d.date)))}</p>
    <h1>${esc(d.titre_du_jour || "Le briefing du jour")}</h1>
    <p class="meta">Lecture : ${esc(d.temps_lecture || 3)} min · Géopolitique, économie, défense</p>

    <h2 class="section-title">L'essentiel</h2>
    ${(d.essentiel || []).map((x, i) => card(x, date, i + 1)).join("")}

    <h2 class="section-title eco">Économie</h2>
    ${(d.economie || []).map((x) => card(x, date)).join("")}

    <h2 class="section-title def">Défense</h2>
    ${(d.defense || []).map((x) => card(x, date)).join("")}

    ${
      (d.signaux_faibles || []).length
        ? `<h2 class="section-title weak">Signaux faibles</h2>
           <p class="meta">Infos importantes rapportées par une seule source pour l'instant.</p>
           ${d.signaux_faibles.map((x) => card(x, date)).join("")}`
        : ""
    }

    <h2 class="section-title">À surveiller</h2>
    <ul class="watch">
      ${(d.a_surveiller || [])
        .map((w) => `<li><div class="when">${esc(w.quand)}</div><div><b>${esc(w.evenement)}</b></div><div>${esc(w.enjeu)}</div></li>`)
        .join("")}
    </ul>

    <p class="footer">
      ${older ? `<a href="#/jour/${older}">← Veille</a>` : ""}
      ${older && newer ? " · " : ""}
      ${newer ? `<a href="#/jour/${newer}">Lendemain →</a>` : ""}
      <br>Sources : presse française et internationale de référence. Faits et analyse séparés.
    </p>`;
  window.scrollTo(0, 0);
}

async function viewFiche(date, id) {
  const d = await getDay(date);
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
  </article>`;
  window.scrollTo(0, 0);
}

function racines(r) {
  if (!r) return "";
  return `<section class="block roots"><h2>📜 Les racines</h2>
    ${r.origines ? `<p>${esc(r.origines)}</p>` : ""}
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

async function viewParcours() {
  const [parcours, dispo] = await Promise.all([getJSON("apprendre/parcours.json"), getJSON("apprendre/lecons/index.json")]);
  const ok = new Set(dispo.lecons);
  const p = prog();
  const toutes = parcours.modules.flatMap((m) => m.lecons);
  const nbLues = toutes.filter((l) => p.lues[l.id]).length;
  const suivante = toutes.find((l) => ok.has(l.id) && !p.lues[l.id]);
  const pct = Math.round((100 * nbLues) / toutes.length);

  app.innerHTML = `
    <a class="back" href="#/">← Accueil</a>
    <h1>${esc(parcours.titre)}</h1>
    <p class="meta">${esc(parcours.description)}</p>
    <div class="progress"><div style="width:${pct}%"></div></div>
    <p class="meta">${nbLues} leçon${nbLues > 1 ? "s" : ""} lue${nbLues > 1 ? "s" : ""} sur ${toutes.length}</p>
    ${dues("geo:").length ? `<a class="done" href="#/apprendre/revision">Réviser (${dues("geo:").length} question${dues("geo:").length > 1 ? "s" : ""})</a>` : ""}
    ${
      suivante
        ? `<a class="card next" href="#/apprendre/${suivante.id}"><span class="more">À lire maintenant</span><h3>${esc(suivante.titre)}</h3><p>${esc(suivante.resume)}</p></a>`
        : ""
    }
    ${parcours.modules
      .map((m) => {
        const lues = m.lecons.filter((l) => p.lues[l.id]).length;
        return `<h2 class="section-title">${esc(m.titre)} <span class="mcount">${lues}/${m.lecons.length}</span></h2>
        <p class="meta mdesc">${esc(m.description)}</p>
        <ul class="lessons">${m.lecons
          .map((l) => {
            const etat = p.lues[l.id] ? "lue" : ok.has(l.id) ? "dispo" : "bientot";
            const icone = etat === "lue" ? "✓" : etat === "dispo" ? "●" : "○";
            const score = p.quiz[l.id] ? ` · quiz ${p.quiz[l.id]}` : "";
            const inner = `<span class="ico ${etat}">${icone}</span><span><b>${esc(l.titre)}</b><br><small>${
              etat === "bientot" ? "Bientôt disponible" : esc(l.resume) + score
            }</small></span>`;
            return `<li>${etat === "bientot" ? `<div class="lesson off">${inner}</div>` : `<a class="lesson" href="#/apprendre/${l.id}">${inner}</a>`}</li>`;
          })
          .join("")}</ul>`;
      })
      .join("")}
    <p class="footer">Une nouvelle leçon chaque matin avec le briefing. Sources croisées, comme pour l'actualité.</p>`;
  window.scrollTo(0, 0);
}

async function viewLecon(id) {
  const [parcours, l] = await Promise.all([getJSON("apprendre/parcours.json"), getJSON(`apprendre/lecons/${id}.json`)]);
  const toutes = parcours.modules.flatMap((m) => m.lecons.map((x) => ({ ...x, module: m.titre })));
  const i = toutes.findIndex((x) => x.id === id);
  const suiv = toutes[i + 1];
  const p = prog();

  app.innerHTML = `
  <article class="fiche lecon">
    <a class="back" href="#/apprendre">← Le parcours</a>
    <p class="dateline">${esc(toutes[i]?.module || "")} · ${esc(l.temps_lecture || 5)} min</p>
    <h1>${esc(l.titre)}</h1>
    <p class="lead">${esc(l.accroche)}</p>
    ${(l.sections || []).map((s) => `<section class="block"><h2>${esc(s.titre)}</h2>${String(s.texte || "").split(/\n\n+/).map((t) => `<p>${esc(t)}</p>`).join("")}</section>`).join("")}
    ${
      (l.chiffres || []).length
        ? `<div class="figures">${l.chiffres.map((c) => `<div class="figure"><b>${esc(c.valeur)}</b><span>${esc(c.legende)}</span></div>`).join("")}</div>`
        : ""
    }
    ${racines(l.racines)}
    ${(l.a_retenir || []).length ? `<section class="block"><h2>💡 À retenir</h2><ul>${l.a_retenir.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></section>` : ""}
    ${l.dans_l_actu ? `<section class="block"><h2>📰 Dans l'actualité</h2><p>${esc(l.dans_l_actu)}</p></section>` : ""}
    ${
      (l.quiz || []).length
        ? `<section class="block quiz"><h2>🧠 Testez-vous</h2>${l.quiz
            .map(
              (q, qi) => `<div class="q" data-q="${qi}"><p><b>${qi + 1}. ${esc(q.question)}</b></p>${q.choix
                .map((c, ci) => `<button class="choice" data-q="${qi}" data-c="${ci}">${esc(c)}</button>`)
                .join("")}<p class="expl" hidden>${esc(q.explication)}</p></div>`
            )
            .join("")}<p class="score" hidden></p></section>`
        : ""
    }
    <section class="block sources"><h2>📚 Sources et pour aller plus loin</h2><ul>${(l.sources || [])
      .map((s) => `<li><a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">${esc(s.nom)}${s.titre ? " : " + esc(s.titre) : ""}</a></li>`)
      .join("")}</ul></section>
    <button class="done ${p.lues[id] ? "is-done" : ""}" id="markRead">${p.lues[id] ? "✓ Leçon lue" : "Marquer comme lue"}</button>
    ${suiv ? `<p class="footer">Leçon suivante : <a href="#/apprendre/${suiv.id}">${esc(suiv.titre)}</a></p>` : ""}
  </article>`;

  const answered = {};
  app.querySelectorAll(".choice").forEach((b) =>
    b.addEventListener("click", () => {
      const qi = +b.dataset.q, ci = +b.dataset.c;
      if (qi in answered) return;
      const bonne = l.quiz[qi].reponse;
      answered[qi] = ci === bonne;
      noter(`geo:${id}:${qi}`, answered[qi]);
      app.querySelectorAll(`.choice[data-q="${qi}"]`).forEach((x) => {
        x.disabled = true;
        if (+x.dataset.c === bonne) x.classList.add("good");
        else if (x === b) x.classList.add("bad");
      });
      app.querySelector(`.q[data-q="${qi}"] .expl`).hidden = false;
      if (Object.keys(answered).length === l.quiz.length) {
        const n = Object.values(answered).filter(Boolean).length;
        const el = app.querySelector(".score");
        el.textContent = `Score : ${n}/${l.quiz.length}`;
        el.hidden = false;
        const pr = prog();
        pr.quiz[id] = `${n}/${l.quiz.length}`;
        pr.lues[id] = true;
        saveProg(pr);
        const mr = document.getElementById("markRead");
        mr.textContent = "✓ Leçon lue";
        mr.classList.add("is-done");
      }
    })
  );
  document.getElementById("markRead").addEventListener("click", (e) => {
    const pr = prog();
    if (pr.lues[id]) delete pr.lues[id];
    else pr.lues[id] = true;
    saveProg(pr);
    e.target.textContent = pr.lues[id] ? "✓ Leçon lue" : "Marquer comme lue";
    e.target.classList.toggle("is-done", !!pr.lues[id]);
  });
  window.scrollTo(0, 0);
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
function lancerSerie(titre, questions, retour) {
  let i = 0, score = 0;
  const etape = () => {
    if (i >= questions.length) {
      app.innerHTML = `
        <a class="back" href="${retour}">← Retour</a>
        <h1>Série terminée</h1>
        <p class="bigscore">${score} / ${questions.length}</p>
        <p class="meta">${score === questions.length ? "Parfait ! " : ""}Les questions ratées reviendront demain, les autres un peu plus tard : c'est ce qui ancre la mémoire.</p>
        <a class="done" href="${retour}">Continuer</a>`;
      return;
    }
    const q = questions[i];
    app.innerHTML = `
      <a class="back" href="${retour}">← Arrêter</a>
      <p class="dateline">${esc(titre)} · ${i + 1}/${questions.length}</p>
      <div class="progress"><div style="width:${(100 * i) / questions.length}%"></div></div>
      <div class="qcard">${q.intitule}</div>
      ${q.choix.map((c, ci) => `<button class="choice" data-c="${ci}">${esc(c)}</button>`).join("")}
      <p class="expl" hidden></p>
      <button class="done" id="suivant" hidden>Suivant →</button>`;
    app.querySelectorAll(".choice").forEach((b) =>
      b.addEventListener("click", () => {
        const juste = +b.dataset.c === q.bonne;
        if (juste) score++;
        noter(q.id, juste);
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

/* ---------- Pays et capitales ---------- */

// Ordre d'apprentissage : notre région, puis les grandes puissances, puis le reste.
const PRIORITE = ["KM", "MG", "MU", "SC", "MZ", "TZ", "KE", "ZA", "FR", "US", "CN", "RU", "GB", "DE", "IN", "JP", "BR", "CA", "IT", "ES", "SA", "IR", "IL", "PS", "UA", "TR", "EG", "NG", "ET", "DZ", "MA", "TN", "AU", "MX", "AR", "KR", "KP", "ID", "PK", "QA", "AE", "SN", "CI", "CD", "ML", "NE", "BF", "TD", "SO", "DJ", "YE", "SD"];
const NOUVEAUX_PAR_JOUR = 6;

async function getPays() {
  const d = await getJSON("pays/pays.json");
  const rang = (p) => (PRIORITE.includes(p.id) ? PRIORITE.indexOf(p.id) : 100 + d.pays.indexOf(p));
  return [...d.pays].sort((a, b) => rang(a) - rang(b));
}

const statsPays = (pays) => {
  const s = srs();
  const vus = pays.filter((p) => s["cap:" + p.id] || s["drap:" + p.id]);
  const maitrise = pays.filter((p) => (s["cap:" + p.id]?.box || 0) >= 3 && (s["drap:" + p.id]?.box || 0) >= 3);
  return { vus: vus.length, maitrise: maitrise.length, dues: dues("cap:").length + dues("drap:").length };
};

function questionPays(p, type, tous) {
  const memes = tous.filter((x) => x.continent === p.continent && x.id !== p.id);
  const autres = shuffle(memes.length >= 3 ? memes : tous.filter((x) => x.id !== p.id)).slice(0, 3);
  if (type === "cap") {
    const choix = shuffle([p, ...autres]);
    return {
      id: "cap:" + p.id,
      intitule: `<p class="meta">Capitale</p><h2 class="qtitle">${p.drapeau} ${esc(p.nom)}</h2>`,
      choix: choix.map((x) => x.capitale),
      bonne: choix.indexOf(p),
      explication: `${p.nom} (${p.continent}) : capitale ${p.capitale}.${p.note ? " " + p.note : ""}`,
    };
  }
  const choix = shuffle([p, ...autres]);
  return {
    id: "drap:" + p.id,
    intitule: `<p class="meta">À quel pays appartient ce drapeau ?</p><div class="bigflag">${p.drapeau}</div>`,
    choix: choix.map((x) => x.nom),
    bonne: choix.indexOf(p),
    explication: `${p.nom}, capitale ${p.capitale}.${p.note ? " " + p.note : ""}`,
  };
}

async function viewPays() {
  const pays = await getPays();
  const st = statsPays(pays);
  const s = srs();
  const parCont = {};
  pays.forEach((p) => {
    const c = (parCont[p.continent] ||= { total: 0, ok: 0 });
    c.total++;
    if ((s["cap:" + p.id]?.box || 0) >= 3 && (s["drap:" + p.id]?.box || 0) >= 3) c.ok++;
  });
  app.innerHTML = `
    <a class="back" href="#/">← Accueil</a>
    <h1>Pays et capitales</h1>
    <p class="meta">Chaque jour : tes révisions, plus ${NOUVEAUX_PAR_JOUR} nouveaux pays. On commence par notre région et les grandes puissances.</p>
    <div class="figures">
      <div class="figure"><b>${st.maitrise}</b><span>pays maîtrisés sur ${pays.length}</span></div>
      <div class="figure"><b>${st.dues}</b><span>question${st.dues > 1 ? "s" : ""} à réviser aujourd'hui</span></div>
    </div>
    <a class="done" href="#/pays/session">Lancer la série du jour</a>
    <a class="done ghost" href="#/pays/libre">Entraînement libre (20 questions au hasard)</a>
    <h2 class="section-title">Par continent</h2>
    ${Object.entries(parCont)
      .map(([c, v]) => `<div class="controw"><span>${esc(c)}</span><span class="meta">${v.ok}/${v.total}</span></div><div class="progress"><div style="width:${(100 * v.ok) / v.total}%"></div></div>`)
      .join("")}
    <p class="footer">Un pays est « maîtrisé » quand tu as réussi sa capitale et son drapeau plusieurs fois, à quelques jours d'intervalle.</p>`;
  window.scrollTo(0, 0);
}

async function seriePays(libre) {
  const pays = await getPays();
  const s = srs();
  let qs = [];
  if (libre) {
    qs = shuffle(pays).slice(0, 20).map((p) => questionPays(p, Math.random() < 0.5 ? "cap" : "drap", pays));
  } else {
    const byId = Object.fromEntries(pays.map((p) => [p.id, p]));
    const aReviser = [...dues("cap:"), ...dues("drap:")].map((k) => {
      const [type, id] = k.split(":");
      return questionPays(byId[id], type, pays);
    });
    const dejaNouveaux = pays.filter((p) => s["drap:" + p.id]?.debut === today() || s["cap:" + p.id]?.debut === today()).length;
    const nouveaux = pays.filter((p) => !s["cap:" + p.id] && !s["drap:" + p.id]).slice(0, Math.max(0, NOUVEAUX_PAR_JOUR - dejaNouveaux));
    const neufs = nouveaux.flatMap((p) => [questionPays(p, "drap", pays), questionPays(p, "cap", pays)]);
    qs = [...shuffle(aReviser).slice(0, 30), ...neufs];
    if (!qs.length) {
      app.innerHTML = `<a class="back" href="#/pays">← Retour</a><h1>Tout est à jour 🎉</h1><p>Plus rien à réviser aujourd'hui et tes nouveaux pays du jour sont faits. Reviens demain, ou lance un entraînement libre.</p><a class="done" href="#/pays/libre">Entraînement libre</a>`;
      return;
    }
  }
  lancerSerie(libre ? "Entraînement libre" : "Série du jour", qs, "#/pays");
}

/* ---------- Révision de la géopolitique ---------- */

async function serieGeo() {
  const ids = [...new Set(dues("geo:").map((k) => k.split(":")[1]))];
  const qs = [];
  for (const id of ids) {
    try {
      const l = await getJSON(`apprendre/lecons/${id}.json`);
      dues(`geo:${id}:`).forEach((k) => {
        const qi = +k.split(":")[2];
        const q = l.quiz[qi];
        if (!q) return;
        const ordre = shuffle(q.choix.map((c, ci) => ci));
        qs.push({
          id: k,
          intitule: `<p class="meta">${esc(l.titre)}</p><h2 class="qtitle">${esc(q.question)}</h2>`,
          choix: ordre.map((ci) => q.choix[ci]),
          bonne: ordre.indexOf(q.reponse),
          explication: q.explication,
        });
      });
    } catch (e) {}
  }
  if (!qs.length) {
    app.innerHTML = `<a class="back" href="#/apprendre">← Retour</a><h1>Rien à réviser aujourd'hui</h1><p>Les questions des leçons que tu as lues reviendront ici au bon moment.</p>`;
    return;
  }
  lancerSerie("Révisions géopolitique", shuffle(qs), "#/apprendre");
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
  let st = { maitrise: 0, dues: 0 }, nbPays = 197;
  try {
    const pays = await getPays();
    nbPays = pays.length;
    st = statsPays(pays);
  } catch (e) {}
  const estDuJour = dernier && dernier.date === today();

  app.innerHTML = `
    <p class="dateline">${esc(cap(new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })))}</p>
    <h1>Bonjour Axel</h1>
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
        <span class="tico">🌍</span>
        <span class="ttitle">Pays et capitales</span>
        <span class="tsub">Drapeaux et capitales, avec des révisions au bon moment pour retenir.</span>
        <span class="tmeta">${st.maitrise}/${nbPays} maîtrisés${st.dues ? ` · <b>${st.dues} à réviser</b>` : ""}</span>
      </a>
      <a class="tile t-arch" href="#/archives">
        <span class="tico">🗂️</span>
        <span class="ttitle">Archives</span>
        <span class="tsub">Tous les briefings précédents.</span>
        <span class="tmeta">${idx.dates.length} briefing${idx.dates.length > 1 ? "s" : ""}</span>
      </a>
    </div>`;
  window.scrollTo(0, 0);
}

async function route() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
  try {
    if (parts[0] === "archives") return await viewArchives();
    if (parts[0] === "pays" && parts[1] === "session") return await seriePays(false);
    if (parts[0] === "pays" && parts[1] === "libre") return await seriePays(true);
    if (parts[0] === "pays") return await viewPays();
    if (parts[0] === "apprendre" && parts[1] === "revision") return await serieGeo();
    if (parts[0] === "briefing" && parts[2]) return await viewFiche(parts[1], parts[2]);
    if (parts[0] === "briefing") return await viewDay(parts[1]);
    if (parts[0] === "apprendre" && parts[1]) return await viewLecon(parts[1]);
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
