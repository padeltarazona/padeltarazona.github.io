import { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/barlow-condensed/800.css";
import "@fontsource/dm-sans/500.css";
import "./style.css";

type Game = {
  id: number;
  host: string;
  count: number;
  minimum: number;
  maximum: number;
  problem: string;
};
type Court = {
  games: Record<string, Game>;
  id: number;
  name: string;
  cents: number;
  times: Record<string, boolean>;
};
type Player = {
  id: number;
  name: string;
  photo: string;
  side: string;
  rating: number;
  phone?: string;
  gender?: string;
  extras?: Record<string, string>;
};
type Session = {
  first?: string;
  last?: string;
  email?: string;
  admin: boolean;
  teacher: boolean;
  profile?: Player;
  fields: { id: number; label: string; required: boolean }[];
};
type Data = {
  players: Player[];
  matches: {
    date: string;
    id: number;
    score: string;
    ids: number[];
    event: number;
  }[];
  tournaments: {
    id: number;
    title: string;
    date: string;
    details: string;
    joined: boolean;
  }[];
  bookings: {
    id: number;
    joined: boolean;
    canOpen: boolean;
    game?: Game;
    roster: string[];
    own: boolean;
    start: string;
    cents: number;
    court: string;
    state: string;
  }[];
};
const today = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
const when = (s: string) =>
  new Date(s).toLocaleString("es-ES", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Madrid",
  });
const euro = (n: number) =>
  (n / 100).toLocaleString("es-ES", { style: "currency", currency: "EUR" });
const status: Record<string, string> = {
  pending: "Pendiente de pago",
  confirmed: "Confirmada",
  expired: "Caducada",
};
async function api(action: string, body?: FormData) {
  const csrf =
    document.cookie
      .split("; ")
      .find((x) => x.startsWith("csrftoken="))
      ?.split("=")[1] || "";
  const res = await fetch("/api/" + action, {
    method: body ? "POST" : "GET",
    body,
    headers: { "X-CSRFToken": csrf },
  });
  if (res.status === 403) throw Error("Sesión caducada. Recarga la página.");
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Operación fallida");
  return data;
}
function form(values: Record<string, string | number> = {}) {
  const f = new FormData();
  Object.entries(values).forEach(([k, v]) => f.set(k, String(v)));
  return f;
}
function RangeFields() {
  return (
    <>
      <p>
        Los jugadores del club verán tu nombre y podrán unirse hasta completar
        cuatro. El titular paga la pista.
      </p>
      <div className="levels">
        <label>
          Nivel mínimo
          <input
            name="minimum"
            required
            type="number"
            step="0.001"
            min="0"
            max="7"
            defaultValue="0"
          />
        </label>
        <label>
          Nivel máximo
          <input
            name="maximum"
            required
            type="number"
            step="0.001"
            min="0"
            max="7"
            defaultValue="7"
          />
        </label>
      </div>
    </>
  );
}
function App() {
  const [s, setS] = useState<Session>(),
    [data, setData] = useState<Data>(),
    [page, go] = useState("Inicio"),
    [error, alert] = useState(""),
    [date, setDate] = useState(today),
    [courts, update] = useState<Court[]>(),
    [selected, select] = useState<{ c: Court; t: string }>(),
    [player, show] = useState<number>(),
    [busy, wait] = useState(false);
  const [isOpen, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const p = s?.profile;
  async function refresh() {
    const session: Session = await api("session");
    setS(session);
    setData(session.email ? await api("data") : undefined);
  }
  useEffect(() => {
    refresh().catch((e) => alert(e.message));
  }, []);
  useEffect(() => {
    if (!s?.email || page !== "Reservar" || !date) return;
    update(undefined);
    const stream = new EventSource("/api/live?date=" + date);
    stream.onmessage = (e) => {
      update(JSON.parse(e.data));
      alert("");
    };
    stream.onerror = () => {
      update(undefined);
      alert("Reconectando al cuadrante…");
    };
    return () => stream.close();
  }, [date, page, s?.email]);
  async function send(action: string, f: FormData, next = page) {
    if (busy) return;
    if (
      f.has("minimum") &&
      Number(f.get("minimum")) > Number(f.get("maximum"))
    ) {
      alert("El mínimo no puede superar al máximo.");
      return;
    }
    wait(true);
    alert("");
    try {
      const res = await api(action, f);
      if (res.url) {
        location.assign(res.url);
        return;
      }
      await refresh();
      go(next);
      if (action === "logout") show(undefined);
      if (action === "join-game") alert("Ya formas parte de la partida.");
      if (action === "open-game")
        alert("Partida abierta. Tus compañeros ya pueden unirse.");
      if (action === "profile" || action === "review")
        alert("Cambios guardados.");
    } catch (e) {
      alert((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const register = page === "Alta",
    editing = page === "Mi perfil";
  const profile = (
    <form
      key={page}
      onSubmit={(e) => {
        e.preventDefault();
        send(
          editing ? "profile" : register ? "signup" : "login",
          new FormData(e.currentTarget),
          "Inicio",
        );
      }}
    >
      <h2>{editing ? page : register ? "Crea tu cuenta" : "Acceso al club"}</h2>
      <label>
        Correo electrónico
        <input name="email" type="email" defaultValue={s?.email} required />
      </label>
      {!editing && (
        <label>
          Contraseña
          <input name="password" type="password" required />
        </label>
      )}
      {(register || editing) && (
        <>
          <label>
            Nombre
            <input name="first" defaultValue={s?.first} required />
          </label>
          <label>
            Apellidos
            <input name="last" defaultValue={s?.last} required />
          </label>
          <label>
            Teléfono
            <input name="phone" type="tel" defaultValue={p?.phone} required />
          </label>
          <label>
            Lado preferido
            <select name="side" defaultValue={p?.side}>
              <option value="derecha">Derecha</option>
              <option value="izquierda">Izquierda</option>
            </select>
          </label>
          <label>
            Género
            <select name="gender" defaultValue={p?.gender}>
              <option value="femenino">Femenino</option>
              <option value="masculino">Masculino</option>
            </select>
          </label>
          {register && (
            <label>
              Nivel inicial (0–7)
              <input
                name="level"
                type="number"
                step=".01"
                min="0"
                max="7"
                required
              />
            </label>
          )}
          <label>
            Foto opcional
            <input
              name="photo"
              type="file"
              accept="image/png,image/jpeg,image/webp"
            />
          </label>
          {s?.fields.map((x) => (
            <label key={x.id}>
              {x.label}
              <input
                name={"extra" + x.id}
                required={x.required}
                defaultValue={p?.extras?.[x.id]}
              />
            </label>
          ))}
        </>
      )}
      <button disabled={busy} className="active">
        {editing ? "Guardar" : register ? "Crear cuenta" : "Entrar"}
      </button>
      {!editing && (
        <button
          type="button"
          onClick={() => {
            alert("");
            go(register ? "Inicio" : "Alta");
          }}
        >
          {register ? "Ya tengo cuenta" : "Registrarme"}
        </button>
      )}
    </form>
  );
  const times = Array.from(
    new Set(courts?.flatMap((c) => Object.keys(c.times))),
  ).sort();
  const names = (ids: number[]) =>
    ids
      .map((id) => data?.players.find((x) => x.id === id)?.name || "Jugador")
      .join(" / ");
  const games =
    data?.matches.filter((m) =>
      page === "Jugadores"
        ? m.ids.includes(player || 0)
        : page === "Torneos"
          ? m.event
          : !m.event,
    ) || [];
  return (
    <>
      <header>
        <strong>Pádel Tarazona</strong>
        {s?.email && (
          <button onClick={() => send("logout", form(), "Inicio")}>
            Salir
          </button>
        )}
      </header>
      <main>
        {error && (
          <p role="status" className="bg-white p-3 mb-4 text-red-800">
            {error}
          </p>
        )}
        {!s ? (
          "Conectando…"
        ) : !s.email ? (
          profile
        ) : !data ? (
          "Cargando…"
        ) : (
          <>
            <nav>
              {[
                "Inicio",
                "Reservar",
                "Reservas",
                "Partidas",
                "Torneos",
                "Jugadores",
                ...(p ? ["Mi perfil"] : []),
              ].map((x) => (
                <button
                  key={x}
                  className={page === x ? "active" : ""}
                  onClick={() => {
                    go(x);
                    alert("");
                    refresh().catch((e) => alert(e.message));
                  }}
                >
                  {x}
                </button>
              ))}
              {s.admin && <a href="/admin/">Administración</a>}
            </nav>
            <h1>{page === "Inicio" ? "Hola, " + s.first : page}</h1>
            {page === "Inicio" && (
              <section>
                <h2>¿Cuándo jugamos?</h2>
                <p>Tarazona de la Mancha, Albacete · 3 pistas</p>
                {p && (
                  <p>
                    Nivel {p.rating.toFixed(2)} · {p.side}
                  </p>
                )}
                <button className="active" onClick={() => go("Reservar")}>
                  Reservar pista →
                </button>
              </section>
            )}
            {(page === "Inicio" || page === "Reservas") && (
              <section>
                <h2>
                  {s.teacher || s.admin ? "Agenda del club" : "Mis reservas"}
                </h2>
                {!data.bookings.length && "Todavía no hay reservas."}
                {data.bookings.map((b, i) => (
                  <div key={b.id} className="border-b border-stone-200 py-2">
                    {when(b.start)} · {b.court} ·{" "}
                    {b.joined
                      ? "Te has unido"
                      : euro(b.cents) + " · " + status[b.state]}
                    {b.game && (
                      <p>
                        Reserva de {b.game.host} · {b.game.count}/4 · Nivel{" "}
                        {b.game.minimum}–{b.game.maximum}{" "}
                        {b.game.count === 4 ? "· Completa" : ""}
                      </p>
                    )}
                    {b.roster.length > 0 && (
                      <p>Se han unido: {b.roster.join(", ")}</p>
                    )}
                    {b.canOpen && (
                      <details>
                        <summary>Partida privada · Abrir plazas</summary>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            send(
                              "open-game",
                              new FormData(e.currentTarget),
                              "Reservas",
                            );
                          }}
                        >
                          <input type="hidden" name="booking" value={b.id} />
                          <RangeFields />
                          <button disabled={busy} className="active">
                            Abrir partida
                          </button>
                        </form>
                      </details>
                    )}
                  </div>
                ))}
              </section>
            )}
            {page === "Reservar" && (
              <>
                <label>
                  Día de juego · 90 min · Hora peninsular
                  <input
                    type="date"
                    min={today()}
                    value={date}
                    onChange={(e) => {
                      update(undefined);
                      setDate(e.target.value);
                    }}
                  />
                </label>
                <p className="my-3">
                  En azul, partidas abiertas. Tu nivel:{" "}
                  {p?.rating ?? "sin perfil"}. Unirte no genera otro cobro.
                </p>
                <div className="overflow-auto my-4">
                  {!courts ? (
                    "Consultando disponibilidad…"
                  ) : !courts.length ? (
                    "Sin pistas configuradas"
                  ) : (
                    <table>
                      <thead>
                        <tr>
                          <th>Inicio</th>
                          {courts.map((c) => (
                            <th key={c.id}>
                              {c.name}
                              <br />
                              {euro(c.cents)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {times.map((t) => (
                          <tr key={t}>
                            <td>{t.slice(11, 16)}</td>
                            {courts.map((c) => (
                              <td key={c.id}>
                                {c.games[t] ? (
                                  (() => {
                                    const game = c.games[t];
                                    return (
                                      <button
                                        className="openSlot"
                                        disabled={busy || !!game.problem}
                                        onClick={() => {
                                          select({ c, t });
                                          dialog.current?.showModal();
                                        }}
                                      >
                                        <b>
                                          {game.host} · {game.count}/4
                                        </b>
                                        <br />
                                        Nivel {game.minimum}–{game.maximum}
                                        <br />
                                        {game.count === 4
                                          ? "Completa"
                                          : game.problem || "Unirme"}
                                      </button>
                                    );
                                  })()
                                ) : t in c.times ? (
                                  <button
                                    disabled={!c.times[t]}
                                    onClick={() => {
                                      setOpen(false);
                                      select({ c, t });
                                      dialog.current?.showModal();
                                    }}
                                  >
                                    {c.times[t] ? "Libre" : "Cerrado"}
                                  </button>
                                ) : (
                                  "—"
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
                <dialog ref={dialog}>
                  {selected && (
                    <>
                      <h2>{selected.c.name}</h2>
                      {selected.c.games[selected.t] ? (
                        <>
                          <p className="my-4">{when(selected.t)} · 90 min</p>
                          <p>
                            Reserva de {selected.c.games[selected.t].host} ·{" "}
                            {selected.c.games[selected.t].count}/4
                          </p>
                          <p>
                            Nivel {selected.c.games[selected.t].minimum}–
                            {selected.c.games[selected.t].maximum} · Tu nivel{" "}
                            {p?.rating}
                          </p>
                          <p className="my-4">
                            Te unirás a la partida sin realizar otro pago.
                          </p>
                          <button onClick={() => dialog.current?.close()}>
                            Volver
                          </button>{" "}
                          <button
                            className="active"
                            disabled={busy}
                            onClick={() => {
                              dialog.current?.close();
                              send(
                                "join-game",
                                form({
                                  booking: selected.c.games[selected.t].id,
                                }),
                                "Reservas",
                              );
                            }}
                          >
                            Confirmar plaza
                          </button>
                        </>
                      ) : (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const f = new FormData(e.currentTarget);
                            if (
                              Number(f.get("minimum")) >
                              Number(f.get("maximum"))
                            ) {
                              const el =
                                e.currentTarget.querySelector<HTMLInputElement>(
                                  "input[name=maximum]",
                                )!;
                              el.setCustomValidity(
                                "El máximo debe ser igual o mayor que el mínimo.",
                              );
                              el.reportValidity();
                              el.setCustomValidity("");
                              return;
                            }
                            dialog.current?.close();
                            send("book", f, "Reservas");
                          }}
                        >
                          <input
                            type="hidden"
                            name="court"
                            value={selected.c.id}
                          />
                          <input
                            type="hidden"
                            name="start"
                            value={selected.t}
                          />
                          <p>
                            {when(selected.t)} · 90 min ·{" "}
                            {euro(selected.c.cents)}
                          </p>
                          <label className="toggle">
                            <input
                              type="checkbox"
                              name="open"
                              value="yes"
                              checked={isOpen}
                              onChange={(e) => setOpen(e.target.checked)}
                            />{" "}
                            Abrir partida a otros jugadores
                          </label>
                          {isOpen ? (
                            <RangeFields />
                          ) : (
                            <p>
                              Privada. Puedes abrirla después desde Reservas.
                            </p>
                          )}
                          <button
                            type="button"
                            onClick={() => dialog.current?.close()}
                          >
                            Volver
                          </button>
                          <button className="active" disabled={busy}>
                            {selected.c.cents ? "Ir al pago" : "Confirmar"}
                          </button>
                        </form>
                      )}
                    </>
                  )}
                </dialog>
              </>
            )}
            {editing && profile}
            {page === "Jugadores" && (
              <section>
                {data.players.map((x) => (
                  <button
                    className={player === x.id ? "active" : ""}
                    key={x.id}
                    onClick={() => show(x.id)}
                  >
                    {x.photo && (
                      <img
                        alt=""
                        className="inline size-9 rounded-full object-cover"
                        src={x.photo}
                      />
                    )}{" "}
                    {x.name} · {x.side} · {x.rating.toFixed(2)}
                  </button>
                ))}
                {player && <h2>Historial de {names([player])}</h2>}
              </section>
            )}
            {page === "Torneos" &&
              (!data.tournaments.length
                ? "Aún no hay torneos."
                : data.tournaments.map((t) => (
                    <section key={t.id}>
                      <h2>{t.title}</h2>
                      {t.date}
                      <p>{t.details}</p>
                      {p && t.date >= today() && (
                        <button
                          disabled={busy || t.joined}
                          onClick={() => send("join", form({ id: t.id }))}
                        >
                          {t.joined ? "Inscripción registrada" : "Inscribirme"}
                        </button>
                      )}
                    </section>
                  )))}
            {(page === "Partidas" ||
              page === "Torneos" ||
              (page === "Jugadores" && player !== undefined)) &&
              (!games.length ? (
                <section>Sin partidos registrados.</section>
              ) : (
                games.map((m) => (
                  <section key={m.id}>
                    {when(m.date)} ·{" "}
                    {data.tournaments.find((t) => t.id === m.event)?.title ||
                      "Amistoso"}
                    <h2>
                      {names(m.ids.slice(0, 2))} vs. {names(m.ids.slice(2))}
                    </h2>
                    {m.score || "Resultado pendiente"}
                    {p &&
                      m.score &&
                      m.ids.includes(p.id) &&
                      m.ids
                        .filter(
                          (_, i) =>
                            Math.floor(i / 2) !==
                            Math.floor(m.ids.indexOf(p.id) / 2),
                        )
                        .map((id) => (
                          <form
                            key={id}
                            onSubmit={(e) => {
                              e.preventDefault();
                              send("review", new FormData(e.currentTarget));
                            }}
                          >
                            <input type="hidden" name="match" value={m.id} />
                            <input type="hidden" name="target" value={id} />
                            <label>
                              Valora a {names([id])}
                              <input
                                type="number"
                                min="1"
                                max="5"
                                name="value"
                                required
                                placeholder="1–5"
                              />
                            </label>
                            <button>Enviar valoración</button>
                          </form>
                        ))}
                  </section>
                ))
              ))}
          </>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
