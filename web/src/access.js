import { supabase } from "./supabase.js";
import "./touch-keyboard.js";
import vivusMark from "./assets/logo-vivus.png";
import "./vivus-design.css";
import "./access.css";

const BASE = "/fichas-vivus/";
const LOGIN = `${BASE}entrar/`;
const PORTAL = `${BASE}inicio/`;
const RETURN_KEY = "fichas-vivus-return";
const page = document.documentElement.dataset.accessPage || "guard";
const app = document.querySelector("#access-app");
let loginMethod = "password";
let passwordFormOpen = false;
let accessManagerOpen = false;

function node(tag, className, value) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (value !== undefined) item.textContent = value;
  return item;
}
function svgIcon(paths) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "20");
  svg.setAttribute("height", "20");
  svg.setAttribute("aria-hidden", "true");
  for (const [d, fill] of paths) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    if (fill) path.setAttribute("fill", fill);
    else {
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", "currentColor");
      path.setAttribute("stroke-width", "1.8");
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
    }
    svg.append(path);
  }
  return svg;
}
function googleIcon() {
  return svgIcon([
    ["M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z", "#4285F4"],
    ["M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z", "#34A853"],
    ["M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z", "#FBBC05"],
    ["M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z", "#EA4335"]
  ]);
}

function getReturnPath() {
  const saved = sessionStorage.getItem(RETURN_KEY);
  if (!saved) return PORTAL;
  try {
    const target = new URL(saved, location.origin);
    if (target.origin !== location.origin || !target.pathname.startsWith(BASE) || target.pathname.startsWith(LOGIN)) return PORTAL;
    return target.pathname + target.search + target.hash;
  } catch {
    return PORTAL;
  }
}

function toLogin() {
  if (page === "guard") sessionStorage.setItem(RETURN_KEY, location.pathname + location.search + location.hash);
  location.replace(LOGIN);
}

function enterApp() {
  const destination = getReturnPath();
  sessionStorage.removeItem(RETURN_KEY);
  location.replace(destination);
}

async function profileFor(user) {
  const { data, error } = await supabase.from("profiles")
    .select("id,email,display_name,role,therapist_name,active")
    .eq("id", user.id).maybeSingle();
  if (error) throw error;
  return data?.active === true && data.email?.trim().toLowerCase() === user.email?.trim().toLowerCase()
    && ["admin", "therapist"].includes(data.role)
    ? { ...data, displayName: data.display_name, therapistName: data.therapist_name }
    : null;
}

function shell(title, description) {
  app.replaceChildren();
  const layout = node("main", "access-layout");
  const header = node("header", "access-header");
  const mark = node("span", "access-mark");
  const markImage = node("img", "");
  markImage.src = vivusMark;
  markImage.alt = "";
  mark.append(markImage);
  header.append(mark, node("span", "access-brand", "VivusFisio"));
  const panel = node("section", "access-panel");
  panel.append(node("h1", "access-title", title), node("p", "access-description", description));
  layout.append(header, panel);
  app.append(layout);
  return panel;
}

function notice(panel, text, isError = false) {
  const message = panel.querySelector(".access-notice") ?? node("p", "access-notice");
  message.classList.toggle("access-error", isError);
  message.setAttribute("role", isError ? "alert" : "status");
  message.textContent = text;
  panel.append(message);
}

function button(text, className, action) {
  const item = node("button", className, text);
  item.type = "button";
  item.addEventListener("click", action);
  return item;
}

function passwordField(id, labelText, autocomplete) {
  const field = node("div", "access-password-field");
  const label = node("label", "access-label", labelText);
  label.htmlFor = id;
  const wrap = node("div", "access-password-wrap");
  const input = node("input", "access-input access-password-input");
  input.id = id;
  input.type = "password";
  input.autocomplete = autocomplete;
  input.name = id;
  input.required = true;
  const toggle = button("Mostrar", "access-password-toggle", () => {
    const visible = input.type === "text";
    input.type = visible ? "password" : "text";
    toggle.textContent = visible ? "Mostrar" : "Ocultar";
    toggle.setAttribute("aria-label", `${visible ? "Mostrar" : "Ocultar"} ${labelText.toLowerCase()}`);
  });
  toggle.setAttribute("aria-label", `Mostrar ${labelText.toLowerCase()}`);
  wrap.append(input, toggle);
  field.append(label, wrap);
  return { field, input };
}

function showLogin(emailValue = "") {
  const panel = shell("Iniciar sessão", loginMethod === "password"
    ? "Entre com o seu e-mail e palavra-passe."
    : "Receba um link de acesso no seu e-mail profissional.");
  const query = new URLSearchParams(location.search);
  const fragment = new URLSearchParams(location.hash.slice(1));
  const loginError = query.get("error_code") || fragment.get("error_code");
  if (loginError) notice(panel, loginError === "otp_expired"
    ? "Este link expirou ou já foi usado. Peça um novo link abaixo e abra o mais recente."
    : "Não foi possível concluir a entrada. Peça um novo link abaixo.", true);
  const form = node("form", "access-form");
  const label = node("label", "access-label", "E-mail");
  label.htmlFor = "access-email";
  const input = node("input", "access-input");
  input.id = "access-email";
  input.type = "email";
  input.name = "email";
  input.autocomplete = "email";
  input.inputMode = "email";
  input.required = true;
  input.placeholder = "email@exemplo.pt";
  input.value = emailValue;
  const modes = node("div", "access-modes");
  for (const [method, text] of [["password", "Palavra-passe"], ["link", "Link por email"]]) {
    const choice = button(text, "access-mode", () => {
      if (loginMethod === method) return;
      loginMethod = method;
      showLogin(input.value);
    });
    choice.setAttribute("aria-pressed", String(loginMethod === method));
    modes.append(choice);
  }
  panel.append(modes);
  form.append(label, input);
  const password = loginMethod === "password"
    ? passwordField("access-password", "Palavra-passe", "current-password") : null;
  if (password) form.append(password.field);
  const send = node("button", "access-button access-primary",
    loginMethod === "password" ? "Entrar" : "Enviar link de acesso");
  send.type = "submit";
  form.append(send);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = input.value.trim();
    if (!email || !form.reportValidity()) return;
    send.disabled = true;
    try {
      if (loginMethod === "password") {
        const { error } = await supabase.auth.signInWithPassword({ email, password: password.input.value });
        if (error) throw error;
        await updateAccess();
      } else {
        const { error } = await supabase.auth.signInWithOtp({ email, options: {
          emailRedirectTo: `${location.origin}${LOGIN}`, shouldCreateUser: false
        } });
        if (error) throw error;
        notice(panel, "Link pedido. Procure um email de Supabase Auth com o assunto «Your sign-in link» na caixa de entrada, Spam ou Promoções. Abra o link no mesmo telemóvel.");
      }
    } catch (error) {
      notice(panel, error?.status === 429
        ? "Foram feitas demasiadas tentativas. Aguarde alguns minutos antes de tentar novamente."
        : loginMethod === "password"
          ? "Não foi possível entrar. Verifique o e-mail e a palavra-passe."
          : "Não foi possível enviar o link. Verifique a ligação à internet e tente novamente.", true);
    } finally {
      send.disabled = false;
    }
  });
  panel.append(form, node("p", "access-help", loginMethod === "password"
    ? "Primeira entrada ou esqueceu a palavra-passe? Use «Link por email» e depois defina uma palavra-passe em «O seu espaço»."
    : "Acesso reservado a contas previamente autorizadas. Não é necessário Gmail."));
}

function showPasswordSetup(user, profile) {
  const panel = shell("Definir palavra-passe", "Escolha uma palavra-passe com pelo menos 12 caracteres para as próximas entradas.");
  panel.append(node("p", "access-account", user.email || profile.displayName || "Utilizador"));
  const form = node("form", "access-form access-form--setup");
  const next = passwordField("access-new-password", "Nova palavra-passe", "new-password");
  next.input.minLength = 12;
  const confirm = passwordField("access-confirm-password", "Confirmar palavra-passe", "new-password");
  confirm.input.minLength = 12;
  const save = node("button", "access-button access-primary", "Guardar palavra-passe");
  save.type = "submit";
  form.append(next.field, confirm.field, save);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    if (next.input.value !== confirm.input.value) {
      notice(panel, "As palavras-passe não coincidem.", true);
      return;
    }
    save.disabled = true;
    try {
      const { error } = await supabase.auth.updateUser({ password: next.input.value });
      if (error) throw error;
      next.input.value = "";
      confirm.input.value = "";
      notice(panel, "Palavra-passe guardada. Nas próximas entradas pode usar o e-mail e a palavra-passe.");
    } catch {
      notice(panel, "Não foi possível guardar a palavra-passe. Entre novamente por link e tente de novo.", true);
    } finally {
      save.disabled = false;
    }
  });
  panel.append(form, button("Voltar ao meu espaço", "access-button access-secondary access-password-back", () => {
    passwordFormOpen = false;
    showPortal(user, profile);
  }));
}

function showPending(user) {
  const panel = shell("Acesso por ativar", "A entrada foi confirmada, mas esta conta ainda não tem permissão para consultar sessões ou fichas.");
  panel.append(node("p", "access-account", user.email || "Conta sem email"));
  panel.append(node("p", "access-uid", `ID da conta: ${user.id}`));
  panel.append(node("p", "access-help", "Envie este ID ao administrador para associar a sua conta à fisioterapeuta correta."));
  panel.append(button("Sair", "access-button access-secondary", async () => {
    await supabase.auth.signOut();
    showLogin();
  }));
}

function showError() {
  const panel = shell("Não foi possível validar o acesso", "A autorização não pôde ser consultada. Volte a carregar a página.");
  panel.append(button("Tentar novamente", "access-button access-primary", () => location.reload()));
}

function accessField(id, labelText, type = "text") {
  const field = node("div", "access-field");
  const label = node("label", "access-label", labelText);
  label.htmlFor = id;
  const input = node("input", "access-input");
  input.id = id;
  input.name = id;
  input.type = type;
  input.required = true;
  input.autocomplete = type === "email" ? "email" : "off";
  if (type === "email") input.inputMode = "email";
  field.append(label, input);
  return { field, input };
}

async function showAccessManager(user, profile) {
  const panel = shell("Gerir acessos", "Adicione fisioterapeutas à lista de pessoas autorizadas.");
  panel.append(button("Voltar ao meu espaço", "access-button access-secondary access-back", () => {
    accessManagerOpen = false;
    showPortal(user, profile);
  }));
  const section = node("section", "access-manage-section");
  section.append(node("h2", "access-section-title", "Novo acesso"));
  const form = node("form", "access-form");
  const email = accessField("manage-email", "E-mail profissional", "email");
  const displayName = accessField("manage-name", "Nome da fisioterapeuta");
  const therapistName = accessField("manage-therapist", "Nome na lista de sessões");
  email.input.maxLength = 254;
  displayName.input.maxLength = 120;
  therapistName.input.setAttribute("list", "manage-therapist-options");
  therapistName.input.maxLength = 120;
  const suggestions = node("datalist", "");
  suggestions.id = "manage-therapist-options";
  const help = node("p", "access-field-help", "Use o nome da coluna «fisioterapeuta» da lista de sessões. O primeiro acesso depende do envio de email no Supabase.");
  const save = node("button", "access-button access-primary", "Adicionar acesso");
  save.type = "submit";
  form.append(email.field, displayName.field, therapistName.field, suggestions, help, save);
  section.append(form);
  const listSection = node("section", "access-manage-section");
  listSection.append(node("h2", "access-section-title", "Pessoas com acesso"));
  const list = node("div", "access-user-list");
  list.setAttribute("aria-live", "polite");
  listSection.append(list);
  panel.append(section, listSection);

  async function loadUsers() {
    list.replaceChildren(node("p", "access-field-help", "A carregar acessos…"));
    const { data, error } = await supabase.from("profiles")
      .select("email,display_name,role,therapist_name,active").order("display_name");
    if (error) {
      list.replaceChildren(node("p", "access-error-text", "Não foi possível carregar os acessos."),
        button("Tentar novamente", "access-button access-secondary", loadUsers));
      return;
    }
    list.replaceChildren();
    for (const person of data ?? []) {
      const card = node("div", "access-user");
      const heading = node("div", "access-user-heading");
      heading.append(node("strong", "", person.display_name || person.email),
        node("span", "access-role", person.role === "admin" ? "Admin" : person.active ? "Ativo" : "Inativo"));
      card.append(heading, node("span", "access-user-email", person.email));
      if (person.therapist_name) card.append(node("span", "access-user-source", `Sessões: ${person.therapist_name}`));
      list.append(card);
    }
    if (!data?.length) list.append(node("p", "access-field-help", "Ainda não existem acessos."));
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    save.disabled = true;
    try {
      const { data, error } = await supabase.functions.invoke("manage-access", { body: {
        email: email.input.value.trim(), displayName: displayName.input.value.trim(),
        therapistName: therapistName.input.value.trim()
      } });
      if (error || !data?.created) {
        const status = error?.context?.status ?? data?.status;
        throw new Error(status === 409 ? "Este e-mail ou nome de fisioterapeuta já está associado a um acesso."
          : "Não foi possível adicionar o acesso. Verifique os dados e tente novamente.");
      }
      form.reset();
      notice(section, "Acesso adicionado. A fisioterapeuta poderá pedir um link por e-mail para definir a sua palavra-passe.");
      await loadUsers();
      supabase.functions.invoke("sync-sessions", { body: {} }).catch(() => {});
    } catch (error) {
      notice(section, error.message, true);
    } finally {
      save.disabled = false;
    }
  });
  loadUsers();
  const { data: sessions } = await supabase.from("sessions").select("therapist_name").limit(1000);
  for (const name of new Set((sessions ?? []).map((row) => row.therapist_name?.trim()).filter(Boolean))) {
    const option = node("option", "");
    option.value = name;
    suggestions.append(option);
  }
}

function showPortal(user, profile) {
  const isAdmin = profile.role === "admin";
  const panel = shell("O seu espaço", "Aceda à agenda e às fichas em edição.");
  const account = node("div", "access-account-row");
  account.append(node("span", "access-account", user.email || profile.displayName || "Utilizador"), node("span", "access-role", isAdmin ? "Admin" : "Fisioterapeuta"));
  const links = node("div", "access-links");
  const agenda = node("a", "access-tile");
  agenda.href = `${BASE}agenda/`;
  agenda.append(node("strong", "", "Agenda de marcações"), node("span", "", isAdmin ? "Todas as sessões" : "As minhas sessões"));
  const fichas = node("a", "access-tile");
  fichas.href = `${BASE}clinica/`;
  fichas.append(node("strong", "", "Fichas em edição"), node("span", "", "Avaliações e planos de sessão guardados"));
  const legacy = node("a", "access-tile");
  legacy.href = BASE;
  legacy.append(node("strong", "", "Protótipo antigo"), node("span", "", "Exportação original com dados fictícios"));
  links.append(fichas, agenda, legacy);
  if (isAdmin) {
    const manage = button("Gerir acessos", "access-tile access-tile-button", () => {
      accessManagerOpen = true;
      showAccessManager(user, profile);
    });
    links.append(manage);
  }
  panel.append(account, links, button("Definir ou alterar palavra-passe", "access-button access-secondary access-password-action", () => {
    passwordFormOpen = true;
    showPasswordSetup(user, profile);
  }), button("Sair", "access-button access-secondary access-logout", async () => {
    await supabase.auth.signOut();
    location.replace(LOGIN);
  }));
}

async function updateAccess() {
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error && !user) { if (page === "login") showLogin(); else toLogin(); return; }
  if (!user) { if (page === "login") showLogin(); else toLogin(); return; }
  try {
    const profile = await profileFor(user);
    if (page === "guard") {
      if (profile) document.documentElement.dataset.access = "granted";
      else toLogin();
    } else if (!profile) showPending(user);
    else if (page === "login") enterApp();
    else if (passwordFormOpen) showPasswordSetup(user, profile);
    else if (accessManagerOpen && profile.role === "admin") showAccessManager(user, profile);
    else showPortal(user, profile);
  } catch { if (page === "guard") toLogin(); else showError(); }
}
supabase.auth.onAuthStateChange((event) => {
  if (passwordFormOpen && event !== "SIGNED_OUT") return;
  setTimeout(updateAccess, 0);
});
updateAccess();
