"use strict";
const $ = (id) => document.getElementById(id);
const key = "pt-demo-2026-v1";
const today = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
const hour = (n) =>
  String(Math.floor(n / 2)).padStart(2, "0") + (n % 2 ? ":30" : ":00");
const fmt = (d) => d.split("-").reverse().join("/");
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const money = (c) =>
  (c / 100).toLocaleString("es-ES", { style: "currency", currency: "EUR" });
const names = ["Álex", "Lara", "Bruno", "Vega"];
function seed() {
  return {
    open: 16,
    end: 44,
    price: 1800,
    courts: ["Pista 1", "Pista 2", "Pista 3"],
    side: "Derecha",
    fields: [],
    values: [],
    bookings: [
      { day: today(), start: 35, court: 0, owner: 1 },
      { day: today(), start: 38, court: 1, owner: 2 },
    ],
    events: [{ title: "Torneo de bienvenida", date: today(), joined: false }],
    games: [{ score: "6-4 / 6-3", win: true, event: "Amistoso", review: 0 }],
  };
}
function read() {
  try {
    const data = JSON.parse(localStorage.getItem(key)) || seed();
    // Las dos reservas ficticias permiten probar ambos límites sin borrar la demo guardada.
    for (const b of data.bookings) {
      if (b.owner === 1 && b.start === 35 && !b.game)
        b.game = { min: 3, max: 4, guests: [2, 3] };
      if (b.owner === 2 && b.start === 38 && !b.game)
        b.game = { min: 3.8, max: 5, guests: [] };
    }
    return data;
  } catch {
    return seed();
  }
}
let db = read(),
  page = "Inicio",
  day = today(),
  pending = null;
const admin = () => $("role").value === "Administrador";
const free = (c, t) =>
  !db.bookings.some(
    (b) => b.day === day && b.court === c && Math.abs(b.start - t) < 3,
  );
function save(message) {
  try {
    localStorage.setItem(key, JSON.stringify(db));
  } catch {
    message += " · Cambios solo en memoria.";
  }
  render(message);
}
function ratings() {
  let scores = [3.5, 3.7, 4, 3.4];
  for (const m of db.games) {
    const expected =
      1 / (1 + 10 ** ((scores[2] + scores[3] - scores[0] - scores[1]) / 3.2));
    scores = scores.map((n, i) =>
      Math.min(
        7,
        Math.max(
          0,
          Number(
            (
              n +
              0.12 *
                (0.9 * (Number(m.win) - expected) * (i < 2 ? 1 : -1) +
                  0.05 * (i === 2 ? (m.review || 3) - 3 : 0))
            ).toFixed(3),
          ),
        ),
      ),
    );
  }
  return scores;
}
function agenda() {
  const rows = db.bookings
    .filter(
      (b) =>
        !b.owner || b.game?.guests.includes(0) || $("role").value !== "Cliente",
    )
    .sort((a, b) => a.day.localeCompare(b.day) || a.start - b.start);
  return (
    "<section><h2>" +
    ($("role").value === "Cliente" ? "Mis reservas" : "Agenda del club") +
    "</h2>" +
    (rows
      .map(
        (b) =>
          "<p>" +
          fmt(b.day) +
          " · " +
          hour(b.start) +
          " – " +
          hour(b.start + 3) +
          " · " +
          esc(db.courts[b.court]) +
          " · " +
          names[b.owner] +
          (b.price != null ? " · " + money(b.price) + " · Pago simulado" : "") +
          "</p>" +
          (b.game
            ? "<p>" +
              (b.game.guests.length + 1) +
              "/4 · Nivel " +
              b.game.min +
              "–" +
              b.game.max +
              (b.game.guests.includes(0) ? " · Te has unido" : "") +
              (b.game.guests.length === 3 ? " · Completa" : "") +
              "</p>"
            : !b.owner
              ? '<button data-open="' +
                db.bookings.indexOf(b) +
                '">Partida privada · Abrir plazas</button>'
              : ""),
      )
      .join("") || "Aún no hay reservas.") +
    "</section>"
  );
}
const levelFields =
  '<div class="levels"><label>Nivel mínimo<input type="number" step="0.001" min="0" max="7" required id="low" value="0"></label><label>Nivel máximo<input type="number" step="0.001" min="0" max="7" required id="high" value="7"></label></div><p>El titular paga la pista. Los demás verán tu nombre y podrán unirse hasta completar cuatro.</p>';
function reason(b) {
  if (!b.game) return "Privada";
  if (b.game.guests.length >= 3) return "Completa";
  if (!b.owner || b.game.guests.includes(0)) return "Ya participas";
  if (ratings()[0] < b.game.min || ratings()[0] > b.game.max)
    return "Fuera de nivel";
  if (
    db.bookings.some(
      (x) =>
        x.day === b.day &&
        Math.abs(x.start - b.start) < 3 &&
        (!x.owner || x.game?.guests.includes(0)),
    )
  )
    return "Ya tienes partida";
  return "";
}
function cell(c, t) {
  const i = db.bookings.findIndex(
    (b) => b.day === day && b.court === c && b.start === t,
  );
  const b = db.bookings[i];
  if (b?.game) {
    const msg = reason(b);
    return (
      '<td><button class="openSlot" data-seat="' +
      i +
      '" ' +
      (msg ? "disabled" : "") +
      "><b>" +
      names[b.owner] +
      " · " +
      (1 + b.game.guests.length) +
      "/4</b><br>Nivel " +
      b.game.min +
      "–" +
      b.game.max +
      "<br>" +
      (msg || "Unirme") +
      "</button></td>"
    );
  }
  return (
    '<td><button data-court="' +
    c +
    '" data-start="' +
    t +
    '" ' +
    (free(c, t) ? ">Libre" : "disabled>Ocupada") +
    "</button></td>"
  );
}
function grid() {
  let rows = "";
  for (let t = db.open; t <= db.end - 3; t++) {
    rows +=
      "<tr><td>" +
      hour(t) +
      "</td>" +
      db.courts.map((_, c) => cell(c, t)).join("") +
      "</tr>";
  }
  return (
    '<section><div class="line"><label>Día <input type="date" id="day" min="' +
    today() +
    '" value="' +
    day +
    '"></label><span>' +
    db.courts.length +
    " pistas · 90 min · " +
    money(db.price) +
    " · Hora peninsular</span></div><p>Tu nivel: " +
    ratings()[0].toFixed(3) +
    '. En azul, partidas a las que puedes unirte sin otro pago. La demo simula el día completo.</p><div class="scroll"><table><thead><tr><th>Hora</th>' +
    db.courts.map((n) => "<th>" + esc(n) + "</th>").join("") +
    "</tr></thead><tbody>" +
    rows +
    "</tbody></table></div></section>"
  );
}
const choices = (arr) =>
  arr
    .map((x, i) => '<option value="' + i + '">' + esc(x) + "</option>")
    .join("");
function games() {
  return (
    "<section><h2>Álex y Lara contra Bruno y Vega</h2>" +
    db.games
      .map(
        (g, i) =>
          "<hr><b>" +
          esc(g.event) +
          "</b><p>" +
          (g.win ? "Victoria" : "Derrota") +
          " · " +
          esc(g.score) +
          "</p>" +
          (g.review
            ? "Valoración de Bruno · " + g.review + "/5"
            : '<form data-action="review"><input type="hidden" name="id" value="' +
              i +
              '"><label>Valora a Bruno<select name="rating">' +
              [1, 2, 3, 4, 5]
                .map((x) => "<option>" + x + "</option>")
                .join("") +
              "</select></label><button>Valorar</button></form>"),
      )
      .join("") +
    "</section>" +
    (admin()
      ? '<section><h2>Nuevo resultado</h2><form data-action="match"><label>Partida<select name="event">' +
        choices(["Amistoso", ...db.events.map((t) => t.title)]) +
        '</select></label><label>Marcador<input required name="score" maxlength="35" placeholder="6-4 / 6-2"></label><label>Ganadores<select name="win"><option value="1">Álex y Lara</option><option value="0">Bruno y Vega</option></select></label><button>Registrar resultado</button></form></section>'
      : "")
  );
}
function settings() {
  const times = Array.from({ length: 48 }, (_, i) => hour(i));
  return (
    '<section><h2>Horario y tarifa de ejemplo</h2><form data-action="settings"><label>Apertura<select name="open">' +
    choices(times) +
    '</select></label><label>Cierre<select name="end">' +
    choices(times) +
    '</select></label><label>Euros por pista<input name="price" type="number" step=".01" min="0" max="999" value="' +
    db.price / 100 +
    '" required></label><button>Aplicar</button></form></section><section><h2>Pistas</h2><p>' +
    db.courts.map(esc).join(" · ") +
    '</p><form data-action="court"><label>Nombre de pista<input name="title" required maxlength="24"></label><button>Añadir pista</button></form></section><section><h2>Perfil de jugador</h2><form data-action="field"><label>Nuevo campo de texto<input name="title" required maxlength="30"></label><button>Añadir campo</button></form></section>'
  );
}
function render(message = "") {
  const menu = [
    "Inicio",
    "Reservar",
    "Reservas",
    "Partidas",
    "Torneos",
    "Jugadores",
    "Mi perfil",
    ...(admin() ? ["Ajustes"] : []),
  ];
  if (!menu.includes(page)) page = "Inicio";
  $("menu").innerHTML = menu
    .map(
      (x) =>
        '<button data-page="' +
        x +
        '" aria-current="' +
        (page === x) +
        '">' +
        x +
        "</button>",
    )
    .join("");
  $("message").textContent = message;
  let html = "";
  switch (page) {
    case "Inicio":
      html =
        '<section class="hero"><h2>¿Cuándo jugamos?</h2><p>Álex · Nivel ' +
        ratings()[0].toFixed(2) +
        " · " +
        esc(db.side) +
        '</p><button class="red" data-page="Reservar">Reservar pista →</button></section>' +
        agenda();
      break;
    case "Reservar":
      html = grid();
      break;
    case "Reservas":
      html = agenda();
      break;
    case "Partidas":
      html = games();
      break;
    case "Jugadores":
      html =
        '<div class="grid">' +
        ratings()
          .map(
            (n, i) =>
              "<section><h2>" +
              names[i] +
              "</h2>Nivel " +
              n.toFixed(3) +
              " · " +
              db.games.length +
              " partidos<p>" +
              db.games.filter((g) => g.win === i < 2).length +
              ' victorias</p><button data-page="Partidas">Ver historial</button></section>',
          )
          .join("") +
        "</div>";
      break;
    case "Torneos":
      html =
        db.events
          .map(
            (t, i) =>
              "<section><h2>" +
              esc(t.title) +
              '</h2><div class="line">' +
              fmt(t.date) +
              '<button data-join="' +
              i +
              '" ' +
              (t.joined ? "disabled>Inscripción simulada" : ">Inscribirme") +
              "</button></div></section>",
          )
          .join("") +
        (admin()
          ? '<section><h2>Crear torneo</h2><form data-action="event"><label>Nombre<input name="title" required maxlength="45"></label><label>Fecha<input name="date" type="date" min="' +
            today() +
            '" required></label><button>Crear torneo</button></form></section>'
          : "");
      break;
    case "Mi perfil":
      html =
        "<section><h2>Álex · Nivel " +
        ratings()[0].toFixed(3) +
        '</h2><form data-action="profile"><label>Lado preferido<select name="side"><option>Derecha</option><option>Izquierda</option></select></label>' +
        db.fields
          .map(
            (x, i) =>
              "<label>" +
              esc(x) +
              '<input maxlength="50" name="f' +
              i +
              '" value="' +
              esc(db.values[i] || "") +
              '"></label>',
          )
          .join("") +
        "<button>Guardar</button></form></section>";
      break;
    case "Ajustes":
      html = settings();
  }
  $("screen").innerHTML =
    "<p>Tarazona de la Mancha, Albacete</p><h1>" +
    (page === "Inicio" ? "Hola, Álex" : page) +
    "</h1>" +
    html;
  if ($("day"))
    $("day").onchange = (e) => {
      if (e.target.value >= today()) day = e.target.value;
      render();
    };
  for (const k of ["open", "end", "side"]) {
    const el = document.querySelector('[name="' + k + '"]');
    if (el) el.value = db[k];
  }
}
$("role").onchange = () => render();
$("reset").onclick = () => {
  db = seed();
  db.bookings[0].game = { min: 3, max: 4, guests: [2, 3] };
  db.bookings[1].game = { min: 3.8, max: 5, guests: [] };
  day = today();
  page = "Inicio";
  $("role").selectedIndex = 0;
  save("Demo reiniciada.");
};
$("close").onclick = () => $("confirmation").close();
document.addEventListener("click", (e) => {
  const d = e.target.closest("button")?.dataset || {};
  if (d.seat !== undefined || d.open !== undefined) {
    const index = Number(d.seat ?? d.open),
      b = db.bookings[index];
    const join = d.seat !== undefined;
    pending = { index, join, day: b.day, start: b.start, court: b.court };
    $("summary").innerHTML =
      "<h2>" +
      esc(db.courts[b.court]) +
      "</h2><p>" +
      fmt(b.day) +
      " · " +
      hour(b.start) +
      " – " +
      hour(b.start + 3) +
      "</p>" +
      (join
        ? "<p>Reserva de " +
          names[b.owner] +
          " · " +
          (1 + b.game.guests.length) +
          "/4</p><p>Nivel " +
          b.game.min +
          "–" +
          b.game.max +
          " · Tu nivel " +
          ratings()[0].toFixed(3) +
          "</p><p>Te unirás sin otro pago.</p>"
        : levelFields);
    $("confirm").textContent = join ? "Confirmar plaza" : "Abrir partida";
    $("confirmation").showModal();
    return;
  }
  if (d.page) {
    page = d.page;
    render();
  }
  if (d.join !== undefined) {
    db.events[+d.join].joined = true;
    save("Inscripción de prueba guardada.");
  }
  if (d.court !== undefined) {
    pending = {
      day,
      court: +d.court,
      start: +d.start,
      owner: 0,
      price: db.price,
    };
    $("summary").innerHTML =
      "<h2>" +
      esc(db.courts[pending.court]) +
      "</h2><p>" +
      fmt(day) +
      " · " +
      hour(pending.start) +
      " – " +
      hour(pending.start + 3) +
      "</p><p>" +
      money(db.price) +
      ' · Simulación sin cargo.</p><label class="toggle"><input id="publicGame" type="checkbox"> Abrir partida a otros jugadores</label><div id="levels"><p>Privada. Puedes abrirla después desde Reservas.</p></div>';
    $("publicGame").onchange = () => {
      $("levels").innerHTML = $("publicGame").checked
        ? levelFields
        : "<p>Privada. Puedes abrirla después desde Reservas.</p>";
    };
    $("confirm").textContent = "Simular pago";
    $("confirmation").showModal();
  }
});
$("confirm").onclick = () => {
  let game;
  if ($("low")) {
    if (!$("low").reportValidity() || !$("high").reportValidity()) return;
    if (+$("low").value > +$("high").value) {
      $("high").setCustomValidity("El máximo no puede ser inferior al mínimo.");
      $("high").reportValidity();
      $("high").setCustomValidity("");
      return;
    }
    game = { min: +$("low").value, max: +$("high").value, guests: [] };
  }
  $("confirmation").close();
  if (pending.index !== undefined) {
    const b = db.bookings[pending.index];
    if (
      !b ||
      b.day !== pending.day ||
      b.start !== pending.start ||
      b.court !== pending.court
    )
      return render("La disponibilidad ha cambiado.");
    if (pending.join) {
      if (reason(b)) return render(reason(b));
      b.game.guests.push(0);
    } else if (!b.owner && !b.game) {
      b.game = game;
    } else return render("La reserva ha cambiado.");
    page = "Reservas";
    return save(
      pending.join ? "Ya formas parte de la partida." : "Partida abierta.",
    );
  }
  if (game) pending.game = game;
  if (
    db.bookings.some(
      (x) =>
        x.day === pending.day &&
        Math.abs(x.start - pending.start) < 3 &&
        x.game?.guests.includes(0),
    )
  )
    return render("Ya te has unido a otra partida a esa hora.");
  if (
    !pending ||
    pending.price !== db.price ||
    pending.start < db.open ||
    pending.start + 3 > db.end ||
    !free(pending.court, pending.start)
  )
    return render("La disponibilidad ha cambiado.");
  db.bookings.push(pending);
  pending = null;
  page = "Reservas";
  save("Reserva de prueba confirmada.");
};
document.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = new FormData(e.target),
    value = (k) => String(f.get(k) || "").trim(),
    title = value("title");
  if (f.has("title") && !title) return;
  const action = e.target.dataset.action;
  if (!admin() && !["review", "profile"].includes(action)) return;
  switch (action) {
    case "settings":
      if (+value("end") - +value("open") < 3)
        return render("Deja al menos 90 minutos de apertura.");
      db.open = +value("open");
      db.end = +value("end");
      db.price = Math.round(+value("price") * 100);
      break;
    case "event":
      db.events.push({ title, date: value("date"), joined: false });
      break;
    case "court":
      if (db.courts.includes(title)) return render("La pista ya existe.");
      db.courts.push(title);
      break;
    case "field":
      db.fields.push(title);
      break;
    case "profile":
      db.side = value("side");
      db.values = db.fields.map((_, i) => value("f" + i));
      break;
    case "review":
      db.games[+value("id")].review = +value("rating");
      break;
    case "match":
      db.games.push({
        score: value("score"),
        win: value("win") === "1",
        event: db.events[+value("event") - 1]?.title || "Amistoso",
        review: 0,
      });
      break;
  }
  save("Cambios guardados en la demo.");
});
window.addEventListener("storage", (e) => {
  if (e.key === key) {
    db = read();
    render("Datos de prueba actualizados desde otra pestaña.");
  }
});
render();
