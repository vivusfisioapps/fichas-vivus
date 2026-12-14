import { supabase } from "./supabase.js";
import vivusMark from "./assets/logo-vivus.png";
import "./vivus-design.css";
import "./access.css";

const BASE = "/fichas-vivus/";
const LOGIN = `${BASE}entrar/`;
const PORTAL = `${BASE}inicio/`;
const RETURN_KEY = "fichas-vivus-return";
const page = document.documentElement.dataset.accessPage || "guard";
const app = document.querySelector("#access-app");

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
  return data?.active === true && ["admin", "therapist"].includes(data.role)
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

function showLogin() {
  const panel = shell("Iniciar sessão", "Receba um link de acesso no seu e-mail profissional.");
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
  input.placeholder = "nome@vivusfisio.pt";
  const send = node("button", "access-button access-primary", "Enviar link de acesso");
  send.type = "submit";
  form.append(label, input, send);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = input.value.trim();
    if (!email || !input.reportValidity()) return;
    send.disabled = true;
    try {
      const { error } = await supabase.auth.signInWithOtp({ email, options: {
        emailRedirectTo: `${location.origin}${LOGIN}`, shouldCreateUser: false
      } });
      if (error) throw error;
      notice(panel, "Link pedido. Procure um email de Supabase Auth com o assunto «Your sign-in link» na caixa de entrada, Spam ou Promoções. Abra o link no mesmo telemóvel.");
    } catch (error) {
      notice(panel, error?.status === 429
        ? "Foram pedidos demasiados links. Aguarde alguns minutos antes de tentar novamente."
        : "Não foi possível enviar o link. Verifique a ligação à internet e tente novamente.", true);
    } finally {
      send.disabled = false;
    }
  });
  panel.append(form, node("p", "access-help", "Acesso reservado a contas previamente autorizadas. Não é necessário Gmail."));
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
  panel.append(account, links, button("Sair", "access-button access-secondary access-logout", async () => {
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
    else showPortal(user, profile);
  } catch { if (page === "guard") toLogin(); else showError(); }
}
supabase.auth.onAuthStateChange(() => setTimeout(updateAccess, 0));
updateAccess();
