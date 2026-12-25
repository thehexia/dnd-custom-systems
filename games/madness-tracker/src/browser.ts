const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const status = element("status");
let credential = "";
const token = () => credential;
const link = (code: string) => new URL("/?room=" + encodeURIComponent(code), location.origin).href;
const remembered = (code: string) => "madness:lastUsername:" + code;
type Effect = {
  id: string;
  category: string;
  roll: number;
  description: string;
  duration: number | null;
  resolution: "expired" | "cured" | null;
};
type Character = { id: string; name: string; effects: Effect[] };
const labels: Record<string, string> = { short: "Short-term", long: "Long-term", indefinite: "Indefinite" };
const panels = new Map<string, HTMLElement>();
const snapshots = new WeakMap<HTMLElement, string>();
let renderId = 0;
let appliedRender = 0;

async function request<T>(path: string, body?: object): Promise<T> {
  const headers: Record<string, string> = {};
  if (token()) headers.Authorization = "Bearer " + token();
  if (body) headers["Content-Type"] = "application/json";
  const response = await fetch("/api/" + path, {
    headers,
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json();
  if (response.status === 401 && path === "session" && headers.Authorization === "Bearer " + token()) resetRoom();
  if (!response.ok) throw new Error(data.error);
  return data;
}

async function render() {
  const current = ++renderId;
  const credential = token();
  if (!credential) {
    element("welcome").hidden = false;
    return;
  }
  const session = await request<
    { role: "dm"; characters: Character[] } |
    { role: "player"; character: Character }
  >("session");
  if (credential !== token() || current < appliedRender) return;
  appliedRender = current;
  if (session.role === "dm") {
    for (const character of session.characters) {
      let panel = panels.get(character.id);
      if (!panel) {
        const row = document.createElement("li");
        const heading = document.createElement("h3");
        heading.textContent = character.name;
        panel = document.createElement("div");
        row.append(heading, assignmentForm(character.id), panel);
        panels.set(character.id, panel);
        const roster = element("roster");
        const next = session.characters.slice(session.characters.indexOf(character) + 1)
          .map(({ id }) => panels.get(id)?.parentElement).find(Boolean);
        roster.insertBefore(row, next ?? null);
      }
      renderEffects(panel, character.effects, true);
    }
    element("empty").hidden = session.characters.length > 0;
    element("dm").hidden = false;
  } else {
    element("character-name").textContent = session.character.name;
    renderEffects(element("player-effects"), session.character.effects, false);
    element("player").hidden = false;
  }
}

function describe(effect: Pick<Effect, "category" | "roll" | "description" | "duration">) {
  const duration = effect.duration === null ? "until cured" :
    `${effect.duration} ${effect.category === "short" ? "min" : "hr"}`;
  return `${labels[effect.category]} · d100 ${effect.roll} · ${duration}. ${effect.description}`;
}

function renderEffects(panel: HTMLElement, effects: Effect[], dm: boolean) {
  const snapshot = JSON.stringify(effects);
  if (snapshots.get(panel) === snapshot) return;
  snapshots.set(panel, snapshot);
  panel.replaceChildren();
  for (const [label, resolved] of [["Active effects", false], ["History", true]] as const) {
    const heading = document.createElement("h4");
    heading.textContent = label;
    const list = document.createElement("ul");
    for (const effect of effects.filter((item) => Boolean(item.resolution) === resolved)) {
      const entry = document.createElement("li");
      entry.textContent = describe(effect);
      if (effect.resolution) entry.append(` (${effect.resolution})`);
      if (dm && !effect.resolution) {
        const actions = document.createElement("div");
        actions.className = "row";
        for (const resolution of effect.category === "indefinite" ? ["cured"] : ["expired", "cured"]) {
          const button = document.createElement("button");
          button.textContent = resolution === "expired" ? "Mark expired" : "Mark cured";
          button.onclick = async () => {
            button.disabled = true;
            await perform(async () => {
              try {
                await request(`effects/${effect.id}/resolve`, { resolution });
              } finally {
                await render();
              }
            }, `Effect marked ${resolution}.`);
            button.disabled = false;
          };
          actions.append(button);
        }
        entry.append(actions);
      }
      list.append(entry);
    }
    const empty = document.createElement("p");
    empty.textContent = resolved ? "No resolved effects." : "No active effects.";
    panel.append(heading, list.childElementCount ? list : empty);
  }
}

function assignmentForm(characterId: string) {
  const form = document.createElement("form");
  form.className = "assignment";
  form.innerHTML = `
    <label>Category <select name="category">
      <option value="short">Short-term</option>
      <option value="long">Long-term</option>
      <option value="indefinite">Indefinite</option>
    </select></label>
    <label>d100 result (blank to roll) <input name="roll" type="number" min="1" max="100"></label>
    <label data-duration><span></span> <input name="duration" type="number"></label>
    <div class="row"><button>Preview effect</button><button type="button" data-confirm hidden>Record effect</button></div>
    <p data-preview role="status"></p>`;
  const category = form.querySelector("select")!;
  const duration = form.querySelector<HTMLInputElement>('[name="duration"]')!;
  const durationLabel = form.querySelector<HTMLElement>("[data-duration]")!;
  const confirm = form.querySelector<HTMLButtonElement>("[data-confirm]")!;
  const previewButton = form.querySelector<HTMLButtonElement>('button:not([type])')!;
  const preview = form.querySelector<HTMLElement>("[data-preview]")!;
  type Preview = Pick<Effect, "category" | "roll" | "description" | "duration"> & { recordId: string };
  let result: Preview | undefined;
  let revision = 0;
  function invalidate() {
    revision++;
    result = undefined;
    preview.textContent = "";
    confirm.hidden = true;
    const long = category.value === "long";
    durationLabel.hidden = category.value === "indefinite";
    duration.disabled = durationLabel.hidden;
    durationLabel.querySelector("span")!.textContent = long ? "Hours (blank to roll)" : "Minutes (blank to roll)";
    duration.min = duration.step = long ? "10" : "1";
    duration.max = long ? "100" : "10";
  }
  form.addEventListener("input", invalidate);
  category.addEventListener("change", () => { duration.value = ""; invalidate(); });
  invalidate();
  form.onsubmit = async (event) => {
    event.preventDefault();
    const current = ++revision;
    const values = new FormData(form);
    const body = {
      category: category.value,
      roll: values.get("roll") ? Number(values.get("roll")) : undefined,
      duration: values.get("duration") ? Number(values.get("duration")) : undefined,
    };
    result = undefined;
    preview.textContent = "";
    confirm.hidden = true;
    previewButton.disabled = true;
    await perform(async () => {
      const effect = await request<Preview>(`characters/${characterId}/effects/preview`, body);
      if (current !== revision) return;
      result = effect;
      preview.textContent = describe(effect);
      confirm.hidden = false;
    });
    previewButton.disabled = false;
  };
  confirm.onclick = async () => {
    if (!result) return;
    confirm.disabled = true;
    previewButton.disabled = true;
    const { category, roll, duration, recordId } = result;
    await perform(async () => {
      await request(`characters/${characterId}/effects/record`, { category, roll, duration: duration ?? undefined, recordId });
      invalidate();
      await render();
    }, "Effect recorded.");
    confirm.disabled = false;
    previewButton.disabled = false;
  };
  return form;
}

async function perform(action: () => Promise<void>, message = "") {
  status.textContent = "";
  try {
    await action();
    status.textContent = message;
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : "The tracker could not complete that request.";
  }
}

const join = element<HTMLFormElement>("join-room");
const codeInput = join.elements.namedItem("code") as HTMLInputElement;
const nameInput = join.elements.namedItem("username") as HTMLInputElement;
const leave = element<HTMLButtonElement>("leave");

function fillName() {
  nameInput.value = localStorage.getItem(remembered(codeInput.value.trim().toUpperCase())) ?? "";
}

codeInput.value = new URLSearchParams(location.search).get("room")?.slice(0, 6) ?? "";
fillName();
codeInput.addEventListener("change", fillName);

function hidePassword() {
  element<HTMLInputElement>("room-password").value = "";
  element("credentials").hidden = true;
}

function resetRoom() {
  credential = "";
  hidePassword();
  leave.hidden = true;
  element("dm").hidden = true;
  element("player").hidden = true;
  element("welcome").hidden = false;
  element("roster").replaceChildren();
  panels.clear();
}

type RoomAccess = { token: string; code: string; password?: string };

function connect(form: HTMLFormElement, path: string) {
  form.onsubmit = async (event) => {
    event.preventDefault();
    const button = form.querySelector("button")!;
    button.disabled = true;
    await perform(async () => {
      const values = Object.fromEntries(new FormData(form));
      const room = await request<RoomAccess>(path, values);
      credential = room.token;
      history.replaceState(null, "", link(room.code));
      localStorage.setItem(remembered(room.code), String(values.username).trim());
      codeInput.value = room.code;
      fillName();
      element<HTMLInputElement>("room-code").value = room.code;
      element<HTMLInputElement>("join-link").value = link(room.code);
      if (room.password) {
        element<HTMLInputElement>("room-password").value = room.password;
        element("credentials").hidden = false;
      }
      const passwordInput = join.elements.namedItem("password") as HTMLInputElement;
      passwordInput.value = "";
      element("welcome").hidden = true;
      leave.hidden = false;
      await render();
    });
    button.disabled = false;
  };
}
connect(element<HTMLFormElement>("create-room"), "rooms");
connect(join, "rooms/join");

element("dismiss-password").onclick = hidePassword;
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-copy]")) {
  button.onclick = () => void perform(async () => {
    const field = element<HTMLInputElement>(button.dataset.copy!);
    field.select();
    if (navigator.clipboard) await navigator.clipboard.writeText(field.value);
    else if (!document.execCommand("copy")) throw new Error("Select and copy the highlighted text.");
  }, "Copied.");
}
leave.onclick = () => void perform(async () => {
  await request("session/leave", {});
  resetRoom();
});

window.addEventListener("pagehide", (event) => {
  if (token() && !event.persisted) {
    void fetch("/api/session/leave", {
      method: "POST", headers: { Authorization: "Bearer " + token() }, keepalive: true,
    }).catch(() => {});
  }
});
if (location.hash) {
  history.replaceState(null, "", location.pathname + location.search);
  status.textContent = "This invitation expired. Ask your DM for a new room code.";
}
void render();
window.setInterval(() => { if (token()) void render().catch((error: Error) => { status.textContent = error.message; }); }, 5000);
