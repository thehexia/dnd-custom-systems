const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const status = element("status");
const token = () => location.hash.slice(1);
const link = (credential: string) => new URL("/#" + credential, location.origin).href;

async function request<T>(path: string, body?: object): Promise<T> {
  const headers: Record<string, string> = {};
  if (token()) headers.Authorization = "Bearer " + token();
  if (body) headers["Content-Type"] = "application/json";
  const response = await fetch("/api/" + path, {
    headers,
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

async function render() {
  const credential = token();
  if (!credential) {
    element("welcome").hidden = false;
    return;
  }
  const session = await request<
    { role: "dm"; characters: { name: string }[] } |
    { role: "player"; character: { name: string } }
  >("session");
  if (credential !== token()) return;
  if (session.role === "dm") {
    element<HTMLInputElement>("return-link").value = link(credential);
    const rows = session.characters.map(({ name }) => {
      const item = document.createElement("li");
      item.textContent = name;
      return item;
    });
    element("roster").replaceChildren(...rows);
    element("empty").hidden = rows.length > 0;
    element("dm").hidden = false;
  } else {
    element("character-name").textContent = session.character.name;
    element("player").hidden = false;
  }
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

const createButton = element<HTMLButtonElement>("create");
createButton.addEventListener("click", async () => {
  const button = createButton;
  button.disabled = true;
  await perform(async () => {
    const room = await request<{ token: string }>("rooms", {});
    history.replaceState(null, "", link(room.token));
    element("welcome").hidden = true;
    await render();
  }, "Room created. Save your DM return link.");
  button.disabled = false;
});

const form = element<HTMLFormElement>("new-character");
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = form.querySelector("button")!;
  button.disabled = true;
  await perform(async () => {
    const created = await request<{ token: string }>("characters", { name: element<HTMLInputElement>("name").value });
    element<HTMLInputElement>("invite-link").value = link(created.token);
    element("invitation").hidden = false;
    form.reset();
    await render();
  }, "Character added.");
  button.disabled = false;
});

for (const id of ["return-link", "invite-link"]) {
  const input = element<HTMLInputElement>(id);
  input.addEventListener("focus", () => input.select());
}

window.addEventListener("hashchange", () => location.reload());
void perform(render);
