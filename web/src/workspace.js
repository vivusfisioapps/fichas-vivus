import { supabase } from "./supabase.js";
import { canAddExerciseGroup, cloneContent, normalizeSessionContent } from "./session-content.js";
import "./touch-keyboard.js";
import vivusMark from "./assets/logo-vivus.png";
import "./vivus-design.css";
import "./workspace.css";

const BASE = "/fichas-vivus/";
const PAGE_SIZE = 50;
const TEST_ENVIRONMENT = false;
const root = document.querySelector("#app");
const demo = import.meta.env.DEV && new URLSearchParams(location.search).has("demo");
const kindNames = { avaliacao: "Ficha de Avaliação", sessao: "Plano de Sessão" };
const fields = {
  avaliacao: [
    ["birthDate", "Data de nascimento", "date"], ["profession", "Profissão"],
    ["symptoms", "Sintomas", "textarea"], ["situation", "Situação atual", "textarea"],
    ["history", "Historial médico", "textarea"], ["posture", "Avaliação postural", "textarea"],
    ["tests", "Testes", "textarea"], ["testObservations", "Observações dos testes", "textarea"],
    ["exercises", "Exercícios", "textarea"], ["exerciseObservations", "Observações dos exercícios", "textarea"],
    ["palpation", "Palpação", "textarea"]
  ],
  sessao: [
    ["homework", "TPC", "textarea"], ["symptoms", "Sintomas da última semana", "textarea"]
  ]
};
const state = {
  user: null, profile: null, view: location.pathname.includes("/clinica/") ? "documentos" : "agenda",
  sessions: [], forms: [], cursor: null, formCursor: null, more: false, formsMore: false, loading: false, error: "",
  syncText: "", editor: null, requestId: 0, syncing: false,
  filters: { agenda: "sessao", documentos: "sessao" }
};

function sessionFromRow(row) {
  return {
    id: row.id, code: row.code, businessCode: row.business_code,
    contactCode: row.contact_code, patientName: row.patient_name,
    service: row.service, businessType: row.business_type, kind: row.kind,
    sessionNumber: row.session_number, therapistName: row.therapist_name,
    therapistUid: row.therapist_uid, startsAtLocal: row.starts_at_local,
    status: row.status, eligible: row.eligible, hasForm: row.has_form
  };
}
function formFromRow(row) {
  return {
    id: row.session_id, sessionId: row.session_id, sessionCode: row.session_code,
    therapistUid: row.therapist_uid, therapistName: row.therapist_name,
    patientName: row.patient_name, service: row.service,
    startsAtLocal: row.starts_at_local, type: row.type, status: row.status,
    content: row.content, createdAt: row.created_at, updatedAt: row.updated_at
  };
}

function el(tag, className = "", value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = String(value);
  return node;
}
function button(label, className, action) {
  const node = el("button", className, label);
  node.type = "button";
  node.addEventListener("click", action);
  return node;
}
function todayLisbon() {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Lisbon", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(new Date());
}
function dateLabel(value) {
  const [day, time = ""] = String(value || "").split("T");
  const [year, month, date] = day.split("-");
  return year && month && date ? `${date}/${month}/${year} · ${time}` : "Data por confirmar";
}
function mobileDateLabel(value) {
  const [day, time = ""] = String(value || "").split("T");
  if (!time) return "Data por confirmar";
  if (day === todayLisbon()) return time;
  const [year, month, date] = day.split("-");
  if (!year || !month || !date) return "Data por confirmar";
  const yearSuffix = year === todayLisbon().slice(0, 4) ? "" : `/${year.slice(-2)}`;
  return `${date}/${month}${yearSuffix} · ${time}`;
}
function formKind(session) {
  if (session.kind) return session.kind;
  const label = `${session.businessType || ""} ${session.service || ""}`.toLowerCase();
  return label.includes("avalia") ? "avaliacao" : "sessao";
}
function emptyContent(kind) {
  return Object.fromEntries(fields[kind].map(([key]) => [key, ""]));
}
function editorContent(kind, stored = {}) {
  const content = { ...emptyContent(kind), ...stored };
  return kind === "sessao" ? normalizeSessionContent(content) : content;
}
function allowedSession(session) {
  return state.profile.role === "admin" || session.therapistUid === state.user.id;
}
function route(view) {
  return `${BASE}${view === "agenda" ? "agenda" : "clinica"}/${demo ? `?demo=1&role=${state.profile.role}` : ""}`;
}
function setView(view) {
  if (state.editor && !leaveEditor()) return;
  state.view = view;
  history.replaceState(null, "", route(view));
  render();
  if (view === "agenda") loadAgenda(true);
  else loadForms(true);
}
function setFilter(kind) {
  if (state.filters[state.view] === kind) return;
  state.filters[state.view] = kind;
  if (state.view === "agenda") loadAgenda(true);
  else loadForms(true);
}
function header() {
  const head = el("header", "workspace-header");
  const inner = el("div", "workspace-header-inner");
  const brand = el("a", "workspace-brand");
  brand.href = `${BASE}inicio/`;
  const logo = el("img");
  logo.src = vivusMark;
  logo.alt = "";
  brand.append(logo, el("span", "", "VivusFisio"));
  const account = el("span", "workspace-account", `${state.profile.displayName || state.user.email || "Utilizador"} · ${state.profile.role === "admin" ? "Admin" : "Fisioterapeuta"}`);
  const identity = el("div", "workspace-identity");
  identity.append(brand, account);
  const logout = button("Sair", "workspace-quiet", async () => {
    if (state.editor?.dirty && !window.confirm("Tem alterações por guardar. Quer sair sem gravar?")) return;
    await supabase.auth.signOut();
    location.replace(`${BASE}entrar/`);
  });
  const nav = el("nav", "workspace-nav");
  nav.setAttribute("aria-label", "Navegação principal");
  for (const [view, label] of [["agenda", "Agenda"], ["documentos", "Em edição"]]) {
    const item = button(label, state.view === view ? "is-active" : "", () => setView(view));
    if (state.view === view) item.setAttribute("aria-current", "page");
    nav.append(item);
  }
  inner.append(identity, nav, logout);
  head.append(inner);
  return head;
}
function card(item, isForm) {
  const card = el("article", "workspace-row");
  const actionLabel = isForm ? "Continuar edição" : "Abrir ficha";
  const patientName = item.patientName || "Pessoa sem nome";
  let opening = false;
  const open = async () => {
    if (opening) return;
    opening = true;
    card.setAttribute("aria-busy", "true");
    try { await (isForm ? openForm(item) : openSession(item)); }
    finally { opening = false; card.removeAttribute("aria-busy"); }
  };
  card.setAttribute("role", "button");
  card.tabIndex = 0;
  card.setAttribute("aria-label", `${actionLabel}: ${patientName}, ${dateLabel(item.startsAtLocal)}`);
  card.addEventListener("click", open);
  card.addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && !event.repeat) {
      event.preventDefault();
      open();
    }
  });
  const kind = isForm ? item.type : formKind(item);
  const leading = el("div", "workspace-row-leading");
  const fullDate = el("time", "workspace-row-date workspace-row-date--desktop", dateLabel(item.startsAtLocal));
  const mobileDate = el("time", "workspace-row-date workspace-row-date--mobile", mobileDateLabel(item.startsAtLocal));
  if (item.startsAtLocal) {
    fullDate.dateTime = item.startsAtLocal;
    mobileDate.dateTime = item.startsAtLocal;
  }
  leading.append(fullDate, mobileDate);
  leading.append(el("span", "workspace-row-kind", isForm
    ? kind === "avaliacao" ? "Avaliação em edição" : "Plano em edição"
    : kind === "avaliacao" ? "Avaliação" : item.sessionNumber ? `Sessão ${item.sessionNumber}` : "Sessão"));
  const details = el("div", "workspace-row-details");
  details.append(el("h2", "", patientName));
  const context = el("p");
  context.append(document.createTextNode([
    item.service || item.businessType || "Serviço por confirmar",
    item.therapistName || "Fisioterapeuta por associar"
  ].join(" · ")));
  if (!item.therapistUid) context.append(el("span", "workspace-row-mapping", " · sem conta associada"));
  details.append(context);
  const action = el("span", "workspace-primary workspace-row-action", isForm ? "Continuar" : "Abrir");
  action.setAttribute("aria-hidden", "true");
  card.append(leading, details, action);
  return card;
}
function overview(main) {
  const isAgenda = state.view === "agenda";
  const toolbar = el("div", isAgenda ? "workspace-toolbar workspace-toolbar--agenda" : "workspace-toolbar workspace-toolbar--documents");
  const heading = el("div", "workspace-heading");
  if (isAgenda && state.syncText) heading.append(el("p", "workspace-sync workspace-sync--desktop", state.syncText));
  const headingRow = el("div", "workspace-heading-row");
  headingRow.append(el("h1", "", isAgenda ? "Agenda" : "Fichas em edição"));
  heading.append(headingRow);
  if (!isAgenda)
    heading.append(el("p", "", "Fichas já guardadas para continuar a preencher."));
  const controls = el("div", "workspace-controls");
  const filters = el("div", isAgenda ? "workspace-filters workspace-filters--agenda" : "workspace-filters");
  filters.setAttribute("role", "group");
  filters.setAttribute("aria-label", "Filtrar por tipo de ficha");
  const filterOptions = [["sessao", "Sessões"], ["avaliacao", "Avaliações"]];
  for (const [kind, label] of filterOptions) {
    const filter = button(label, state.filters[state.view] === kind ? "is-active" : "", () => setFilter(kind));
    filter.setAttribute("aria-pressed", String(state.filters[state.view] === kind));
    filters.append(filter);
  }
  controls.append(filters);
  if (isAgenda && state.profile.role === "admin" && !demo && !TEST_ENVIRONMENT) {
    const refresh = button(state.syncing ? "A sincronizar…" : "Sincronizar", "workspace-secondary workspace-refresh", syncNow);
    refresh.disabled = state.syncing;
    controls.append(refresh);
  }
  toolbar.append(heading, controls);
  main.append(toolbar);
  if (isAgenda && state.syncText) {
    const mobileSync = state.syncText
      .replace(/^Última atualização:\s*/, "")
      .replace(/ fisioterapeutas sem conta associada$/, " fisioterapeutas sem conta");
    main.append(el("p", "workspace-sync workspace-sync--mobile", mobileSync));
  }
  const layout = el("div", isAgenda ? "workspace-results-layout workspace-results-layout--agenda" : "workspace-results-layout");
  const results = el("div", "workspace-results");
  if (state.error) {
    results.append(el("p", "workspace-error", state.error));
    results.append(button("Tentar novamente", "workspace-secondary workspace-retry",
      state.error === "Não foi possível sincronizar. Verifique a configuração do serviço."
        ? syncNow
        : () => {
          if (isAgenda) loadAgenda(true);
          else loadForms(true);
        }));
  }
  if (state.loading) results.append(el("p", "workspace-feedback", "A carregar…"));
  const list = el("div", "workspace-list");
  const items = (isAgenda ? state.sessions : state.forms).filter((item) =>
    (isAgenda ? formKind(item) : item.type) === state.filters[state.view]);
  for (const item of items) list.append(card(item, !isAgenda));
  results.append(list);
  if (!state.loading && !state.error && items.length === 0) {
    const filter = state.filters[state.view];
    const otherKind = filter === "sessao" ? "avaliacao" : "sessao";
    const empty = el("section", "workspace-empty");
    const title = filter === "avaliacao"
      ? isAgenda ? "Não há avaliações por preencher" : "Não há avaliações em edição"
      : isAgenda ? "Não há sessões por preencher" : "Não há planos de sessão em edição";
    empty.append(el("h2", "", title));
    empty.append(el("p", "", isAgenda
      ? "Pode consultar o outro tipo de ficha ou atualizar a agenda."
      : "Pode consultar o outro tipo de ficha ou atualizar esta lista."));
    const actions = el("div", "workspace-empty-actions");
    actions.append(button(otherKind === "avaliacao" ? "Ver avaliações" : "Ver sessões",
      "workspace-primary", () => setFilter(otherKind)));
    actions.append(button(isAgenda ? "Atualizar agenda" : "Atualizar fichas", "workspace-secondary", () => {
      if (isAgenda) loadAgenda(true);
      else loadForms(true);
    }));
    empty.append(actions);
    results.append(empty);
  }
  if (isAgenda && state.more)
    results.append(button(state.filters.agenda === "avaliacao" ? "Carregar mais avaliações" : "Carregar mais sessões",
      "workspace-secondary workspace-more", () => loadAgenda(false)));
  if (!isAgenda && state.formsMore)
    results.append(button("Carregar mais fichas", "workspace-secondary workspace-more", () => loadForms(false)));
  layout.append(results);
  if (isAgenda) {
    const summary = el("aside", "workspace-summary");
    summary.setAttribute("aria-label", "Resumo da agenda");
    summary.append(el("span", "workspace-summary-label", "Resumo da agenda"));
    const noun = state.filters.agenda === "avaliacao"
      ? items.length === 1 ? "avaliação" : "avaliações"
      : items.length === 1 ? "sessão" : "sessões";
    summary.append(el("strong", "workspace-summary-count", `${items.length} ${noun}`));
    summary.append(el("span", "workspace-summary-caption", items.length === 1 ? "carregada nesta lista" : "carregadas nesta lista"));
    const summaryDetails = el("div", "workspace-summary-details");
    summaryDetails.append(el("span", "", "Tipo de ficha"),
      el("strong", "", state.filters.agenda === "avaliacao" ? "Avaliações" : "Sessões"));
    if (state.more) summaryDetails.append(el("span", "", "Mais registos"), el("strong", "", "Por carregar"));
    summary.append(summaryDetails);
    layout.append(summary);
  }
  main.append(layout);
}
function markDirty() {
  state.editor.dirty = JSON.stringify(state.editor.content) !== JSON.stringify(state.editor.savedContent);
}
function leaveEditor() {
  if (!state.editor) return true;
  if (state.editor.dirty && !window.confirm("Tem alterações por guardar. Quer sair sem gravar?")) return false;
  state.editor = null;
  history.replaceState(null, "", route(state.view));
  render();
  return true;
}
function startEditor(session, form = null) {
  const kind = form?.type || formKind(session);
  const content = editorContent(kind, form?.content || {});
  state.editor = {
    session, form, kind, content, savedContent: cloneContent(content), dirty: false,
    saving: false, error: "", notice: "", registryOpen: true,
    openExercises: new Set(content.exerciseGroups?.length > 1 ? [content.exerciseGroups.length - 1] : [])
  };
  history.pushState({ editor: true }, "", `${location.pathname}${location.search}#ficha=${encodeURIComponent(session.id)}`);
  render();
}
async function openSession(session) {
  if (!allowedSession(session)) { state.error = "Esta sessão já não está associada à sua conta."; render(); return; }
  if (demo) { startEditor(session); return; }
  try {
    const { data: fresh, error } = await supabase.from("sessions").select("*").eq("id", session.id).maybeSingle();
    if (error) throw error;
    if (!fresh || !allowedSession(sessionFromRow(fresh)) || fresh.eligible !== true) {
      state.error = "A sessão mudou na origem. Atualize a agenda."; render(); return;
    }
    if (fresh.has_form) {
      state.error = "Já existe uma ficha para esta sessão. Consulte Em edição."; render(); return;
    }
    startEditor(sessionFromRow(fresh));
  } catch { state.error = "Não foi possível abrir esta sessão."; render(); }
}
async function openForm(form) {
  if (demo) { startEditor(form, form); return; }
  try {
    const [{ data: fresh, error: formError }, { data: source, error: sessionError }] = await Promise.all([
      supabase.from("clinical_forms").select("*").eq("session_id", form.id).maybeSingle(),
      supabase.from("sessions").select("*").eq("id", form.id).maybeSingle()
    ]);
    if (formError || sessionError) throw formError || sessionError;
    if (!fresh) { state.error = "Esta ficha já não está disponível."; render(); return; }
    const current = formFromRow(fresh);
    const session = source ? sessionFromRow(source) : {
      id: current.id, code: current.sessionCode, therapistUid: current.therapistUid,
      therapistName: current.therapistName, patientName: current.patientName,
      service: current.service, startsAtLocal: current.startsAtLocal
    };
    startEditor(session, current);
  } catch { state.error = "Não foi possível abrir esta ficha."; render(); }
}
function accordionToggle(title, summary, open, onToggle, panelId) {
  const toggle = button("", "workspace-accordion-toggle", () => {
    const expanded = toggle.getAttribute("aria-expanded") !== "true";
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.closest(".workspace-accordion").classList.toggle("is-open", expanded);
    toggle.querySelector(".workspace-accordion-action").textContent = expanded ? "Fechar" : "Abrir";
    onToggle(expanded);
  });
  toggle.setAttribute("aria-controls", panelId);
  toggle.setAttribute("aria-expanded", String(open));
  toggle.append(el("span", "workspace-accordion-copy"));
  toggle.firstChild.append(el("strong", "", title), el("span", "workspace-accordion-summary", summary));
  toggle.append(el("span", "workspace-accordion-action", open ? "Fechar" : "Abrir"));
  return toggle;
}
function exerciseSummary(value) {
  return String(value || "").trim().split(/\r?\n/)[0] || "Por preencher";
}
function appendExerciseGroups(form, editor) {
  const section = el("section", "workspace-exercises");
  section.append(el("h2", "", "Exercícios e técnicas"));
  const list = el("div", "workspace-exercise-list");
  let add;
  let help;
  const updateAddState = () => {
    if (!add) return;
    const ready = canAddExerciseGroup(editor.content.exerciseGroups);
    add.disabled = !ready;
    help.hidden = ready;
  };
  editor.content.exerciseGroups.forEach((groupContent, index) => {
    const group = el("section", `workspace-exercise-group workspace-accordion${editor.openExercises.has(index) ? " is-open" : ""}`);
    const panelId = `exercise-group-${index}`;
    const toggle = accordionToggle(`Exercício ou técnica ${index + 1}`,
      exerciseSummary(groupContent.exercise), editor.openExercises.has(index), (expanded) => {
        if (expanded) editor.openExercises.add(index);
        else editor.openExercises.delete(index);
      }, panelId);
    group.append(toggle);
    const panel = el("div", "workspace-accordion-panel workspace-exercise-panel");
    panel.id = panelId;
    const heading = el("div", "workspace-exercise-heading");
    heading.append(el("h3", "", `Exercício ou técnica ${index + 1}`));
    if (editor.content.exerciseGroups.length > 1) {
      const remove = button("Remover", "workspace-secondary workspace-exercise-remove", () => {
        editor.content.exerciseGroups.splice(index, 1);
        editor.openExercises = new Set([Math.min(index, editor.content.exerciseGroups.length - 1)]);
        markDirty();
        render();
        const nextIndex = Math.min(index, editor.content.exerciseGroups.length - 1);
        if (!window.matchMedia("(max-width: 767px)").matches)
          root.querySelector(`[name="exerciseGroups[${nextIndex}].exercise"]`)?.focus();
      });
      remove.setAttribute("aria-label", `Remover exercício ou técnica ${index + 1}`);
      heading.append(remove);
    }
    panel.append(heading);
    for (const [key, label] of [["exercise", "Exercício ou técnica"], ["observation", "Observação"]]) {
      const field = el("label", "workspace-field");
      field.append(el("span", "", label));
      const control = el("textarea");
      control.name = `exerciseGroups[${index}].${key}`;
      control.rows = 3;
      control.value = groupContent[key];
      control.addEventListener("input", () => {
        groupContent[key] = control.value;
        markDirty();
        if (key === "exercise") {
          toggle.querySelector(".workspace-accordion-summary").textContent = exerciseSummary(control.value);
          updateAddState();
        }
      });
      field.append(control);
      panel.append(field);
    }
    group.append(panel);
    list.append(group);
  });
  section.append(list);
  add = button("+ Adicionar exercício ou técnica", "workspace-secondary workspace-add-exercise", () => {
    if (!canAddExerciseGroup(editor.content.exerciseGroups)) return;
    editor.content.exerciseGroups.push({ exercise: "", observation: "" });
    editor.openExercises = new Set([editor.content.exerciseGroups.length - 1]);
    markDirty();
    render();
    const index = editor.content.exerciseGroups.length - 1;
    if (!window.matchMedia("(max-width: 767px)").matches)
      root.querySelector(`[name="exerciseGroups[${index}].exercise"]`)?.focus();
  });
  help = el("p", "workspace-exercise-help", "Preencha o exercício ou técnica anterior para adicionar outro.");
  section.append(add, help);
  updateAddState();
  form.append(section);
}
function appendEditorFields(form, editor) {
  const groups = editor.kind === "avaliacao" ? [
    ["Dados gerais", fields.avaliacao.slice(0, 2)],
    ["Situação clínica", fields.avaliacao.slice(2, 5)],
    ["Avaliação física", [...fields.avaliacao.slice(5, 8), fields.avaliacao[10]]],
    ["Intervenção", fields.avaliacao.slice(8, 10)]
  ] : [["Registo da sessão", fields.sessao]];
  for (const [title, definitions] of groups) {
    const isSession = editor.kind === "sessao";
    const section = el("section", isSession
      ? `workspace-form-section workspace-session-registry workspace-accordion${editor.registryOpen ? " is-open" : ""}`
      : "workspace-form-section");
    section.append(el("h2", "", title));
    const panel = isSession ? el("div", "workspace-accordion-panel workspace-registry-panel") : section;
    if (isSession) {
      panel.id = "session-registry-panel";
      const summary = editor.content.homework?.trim() ? "TPC preenchido · Sintomas" : "TPC · Sintomas";
      section.append(accordionToggle(title, summary, editor.registryOpen,
        (expanded) => { editor.registryOpen = expanded; }, panel.id));
    }
    for (const [key, label, type] of definitions) {
      const wrap = el("label", "workspace-field");
      wrap.append(el("span", "", label));
      const control = type === "textarea" ? el("textarea") : el("input");
      if (type !== "textarea") control.type = type || "text";
      else control.rows = 4;
      control.name = key;
      control.value = editor.content[key] || "";
      control.addEventListener("input", () => {
        editor.content[key] = control.value;
        markDirty();
        if (isSession && key === "homework")
          section.querySelector(".workspace-accordion-summary").textContent =
            control.value.trim() ? "TPC preenchido · Sintomas" : "TPC · Sintomas";
      });
      wrap.append(control);
      panel.append(wrap);
    }
    if (isSession) section.append(panel);
    form.append(section);
  }
}
function editorView(main) {
  const editor = state.editor;
  const panel = el("section", editor.kind === "sessao" ? "workspace-editor workspace-editor--session" : "workspace-editor");
  const head = el("div", "workspace-editor-head");
  head.append(button("← Voltar", "workspace-back", () => leaveEditor()));
  head.append(el("span", "workspace-badge", editor.form ? "Em edição" : "Por criar"));
  panel.append(head, el("h1", "", kindNames[editor.kind]),
    el("p", "workspace-editor-patient", editor.session.patientName || "Pessoa sem nome"));
  panel.append(el("p", "workspace-editor-context",
    `${dateLabel(editor.session.startsAtLocal)} · ${editor.session.service || "Sessão"} · ${editor.session.therapistName || "Fisioterapeuta por associar"}`));
  const form = el("form", editor.kind === "sessao" ? "workspace-form workspace-form--session" : "workspace-form");
  form.addEventListener("submit", (event) => { event.preventDefault(); saveEditor(); });
  appendEditorFields(form, editor);
  if (editor.kind === "sessao") appendExerciseGroups(form, editor);
  if (editor.error) form.append(el("p", "workspace-error", editor.error));
  if (editor.notice) form.append(el("p", "workspace-success", editor.notice));
  const save = el("button", "workspace-primary workspace-save", editor.saving ? "A guardar…" : "Guardar ficha");
  save.type = "submit";
  save.disabled = editor.saving;
  const saveBar = el("div", "workspace-save-bar");
  saveBar.append(save);
  form.append(saveBar);
  panel.append(form);
  main.append(panel);
}
async function saveEditor() {
  const editor = state.editor;
  if (!editor || editor.saving) return;
  editor.saving = true;
  editor.error = "";
  editor.notice = "";
  render();
  const content = cloneContent(editor.content);
  try {
    if (!editor.form) {
      const session = editor.session;
      const form = {
        sessionId: session.id, sessionCode: session.code,
        therapistUid: session.therapistUid ?? null, therapistName: session.therapistName || "",
        patientName: session.patientName || "", service: session.service || "",
        startsAtLocal: session.startsAtLocal, type: editor.kind,
        status: "em_edicao", content
      };
      if (!demo) {
        const { data: saved, error } = await supabase.from("clinical_forms")
          .insert({ session_id: session.id, type: editor.kind, content }).select("*").single();
        if (error) throw error;
        editor.form = formFromRow(saved);
      } else session.hasForm = true;
      if (demo) editor.form = { id: session.id, ...form };
      state.sessions = state.sessions.filter((item) => item.id !== session.id);
      state.forms.unshift(editor.form);
      state.view = "documentos";
      history.replaceState({ editor: true }, "", `${route("documentos")}#ficha=${encodeURIComponent(session.id)}`);
    } else {
      if (!demo) {
        const { data: saved, error } = await supabase.from("clinical_forms")
          .update({ content }).eq("session_id", editor.form.id).select("*").single();
        if (error) throw error;
        editor.form = formFromRow(saved);
      } else editor.form.content = content;
    }
    editor.savedContent = cloneContent(content);
    markDirty();
    editor.notice = editor.dirty
      ? "Ficha guardada. Ainda existem alterações por guardar."
      : "Ficha guardada. Pode continuar a edição.";
  } catch (error) {
    editor.error = error?.code === "42501" || error?.code === "PGRST116"
      ? "A sessão ou a fisioterapeuta mudou. Atualize a página antes de guardar."
      : "Não foi possível guardar. As alterações continuam neste ecrã.";
  } finally { editor.saving = false; render(); }
}
function render() {
  if (!state.user || !state.profile) { root.replaceChildren(el("main", "workspace-loading", "A verificar acesso…")); return; }
  const shell = el("div", state.editor?.kind === "sessao"
    ? "workspace-shell workspace-shell--session-editor" : "workspace-shell");
  shell.append(header());
  const main = el("main", "workspace-main");
  if (state.editor) editorView(main);
  else overview(main);
  shell.append(main);
  root.replaceChildren(shell);
}
async function loadSyncTime() {
  if (demo) { state.syncText = "Pré-visualização com dados fictícios"; render(); return; }
  if (TEST_ENVIRONMENT) { state.syncText = "Ambiente de testes · sessões fictícias. A sincronização com a VivusApp 26 ainda não está ativa."; render(); return; }
  try {
    const { data: result, error } = await supabase.from("sync_state").select("*").eq("id", "current").maybeSingle();
    if (error) throw error;
    if (!result) state.syncText = "A agenda ainda não foi sincronizada.";
    else if (result.status !== "ok") state.syncText = "A última sincronização falhou. A agenda pode estar desatualizada.";
    else {
      const last = new Intl.DateTimeFormat("pt-PT", { timeZone: "Europe/Lisbon", dateStyle: "short", timeStyle: "short" }).format(new Date(result.finished_at));
      const missing = state.profile.role === "admin" ? result.unmapped_therapists?.length || 0 : 0;
      state.syncText = `Última atualização: ${last}${missing ? ` · ${missing} fisioterapeutas sem conta associada` : ""}`;
    }
  } catch { state.syncText = "Não foi possível consultar a última atualização."; }
  render();
}
async function syncNow() {
  if (state.syncing) return;
  state.syncing = true;
  state.error = "";
  render();
  try {
    const { error } = await supabase.functions.invoke("sync-sessions");
    if (error) throw error;
    if (state.view === "agenda") await Promise.all([loadSyncTime(), loadAgenda(true)]);
    else await loadSyncTime();
  } catch {
    if (state.view === "agenda") state.error = "Não foi possível sincronizar. Verifique a configuração do serviço.";
  } finally { state.syncing = false; render(); }
}
async function loadAgenda(reset) {
  const requestId = ++state.requestId;
  state.loading = true;
  state.error = "";
  if (reset) { state.sessions = []; state.cursor = null; state.more = false; }
  render();
  try {
    if (demo) {
      if (reset) state.sessions = demoSessions().filter((item) =>
        (state.profile.role === "admin" || item.therapistUid === state.user.id) &&
        !state.forms.some((form) => form.id === item.id));
      state.more = false;
    } else {
      let request = supabase.from("sessions").select("*")
        .eq("eligible", true).eq("has_form", false)
        .gte("starts_at_local", `${todayLisbon()}T00:00`)
        .order("starts_at_local").order("id")
        .range(state.cursor ?? 0, (state.cursor ?? 0) + PAGE_SIZE - 1);
      if (state.profile.role !== "admin") request = request.eq("therapist_uid", state.user.id);
      if (state.filters.agenda !== "all") request = request.eq("kind", state.filters.agenda);
      const { data: result, error } = await request;
      if (requestId !== state.requestId) return;
      if (error) throw error;
      state.sessions.push(...result.map(sessionFromRow));
      state.cursor = (state.cursor ?? 0) + result.length;
      state.more = result.length === PAGE_SIZE;
    }
  } catch {
    if (requestId === state.requestId) state.error = "Não foi possível carregar a agenda. Verifique a ligação e volte a tentar.";
  } finally {
    if (requestId === state.requestId) { state.loading = false; render(); }
  }
}
async function loadForms(reset) {
  const requestId = ++state.requestId;
  state.loading = true;
  state.error = "";
  if (reset && !demo) { state.forms = []; state.formCursor = 0; state.formsMore = false; }
  render();
  try {
    if (demo) state.forms = state.forms.filter((item) => state.profile.role === "admin" || item.therapistUid === state.user.id);
    else {
      let request = supabase.from("clinical_forms").select("*")
        .order("starts_at_local", { ascending: false }).order("session_id")
        .range(state.formCursor ?? 0, (state.formCursor ?? 0) + PAGE_SIZE - 1);
      if (state.profile.role !== "admin") request = request.eq("therapist_uid", state.user.id);
      if (state.filters.documentos !== "all") request = request.eq("type", state.filters.documentos);
      const { data: result, error } = await request;
      if (requestId !== state.requestId) return;
      if (error) throw error;
      state.forms.push(...result.map(formFromRow));
      state.formCursor = (state.formCursor ?? 0) + result.length;
      state.formsMore = result.length === PAGE_SIZE;
    }
  } catch {
    if (requestId === state.requestId) state.error = "Não foi possível carregar as fichas. Verifique a ligação e volte a tentar.";
  } finally {
    if (requestId === state.requestId) { state.loading = false; render(); }
  }
}
function demoSessions() {
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  return [
    { id: "demo-1", code: "TESTE-AV-001", patientName: "Pessoa de Teste A", service: "Avaliação", businessType: "Avaliação", therapistUid: "demo-fisio", therapistName: "Ana Pereira", startsAtLocal: `${tomorrow}T10:00`, eligible: true, hasForm: false },
    { id: "demo-2", code: "TESTE-SE-002", patientName: "Pessoa de Teste B", service: "Sessão individual", businessType: "Sessão", sessionNumber: 2, therapistUid: "demo-fisio", therapistName: "Ana Pereira", startsAtLocal: `${tomorrow}T11:00`, eligible: true, hasForm: false }
  ];
}
window.addEventListener("beforeunload", (event) => {
  if (state.editor?.dirty) { event.preventDefault(); event.returnValue = ""; }
});
window.addEventListener("popstate", () => {
  if (!state.editor) return;
  if (state.editor.dirty && !window.confirm("Tem alterações por guardar. Quer sair sem gravar?")) {
    history.pushState({ editor: true }, "", `${location.pathname}${location.search}#ficha=${encodeURIComponent(state.editor.session.id)}`);
    return;
  }
  state.editor = null;
  render();
});

render();
if (demo) {
  const admin = new URLSearchParams(location.search).get("role") === "admin";
  state.user = { id: admin ? "demo-admin" : "demo-fisio", email: admin ? "admin@exemplo.pt" : "fisio@exemplo.pt" };
  state.profile = { role: admin ? "admin" : "therapist", active: true, displayName: admin ? "Admin de demonstração" : "Ana Pereira" };
  render();
  loadSyncTime();
  if (state.view === "agenda") loadAgenda(true);
  else loadForms(true);
} else (async () => {
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError && !user) { location.replace(`${BASE}entrar/`); return; }
  if (!user) { sessionStorage.setItem("fichas-vivus-return", location.pathname); location.replace(`${BASE}entrar/`); return; }
  try {
    const { data: row, error } = await supabase.from("profiles")
      .select("id,email,display_name,role,therapist_name,active").eq("id", user.id).maybeSingle();
    if (error) throw error;
    const profile = row ? { ...row, displayName: row.display_name, therapistName: row.therapist_name } : null;
    if (!profile?.active || profile.email?.trim().toLowerCase() !== user.email?.trim().toLowerCase()
      || !["admin", "therapist"].includes(profile.role)) { location.replace(`${BASE}entrar/`); return; }
    state.user = user;
    state.profile = profile;
    render();
    if (state.view === "agenda") { loadSyncTime(); loadAgenda(true); }
    else loadForms(true);
  } catch {
    const errorPage = el("main", "workspace-loading");
    errorPage.append(el("h1", "", "Não foi possível validar o acesso"),
      el("p", "", "Verifique a ligação e tente novamente."),
      button("Tentar novamente", "workspace-primary", () => location.reload()));
    root.replaceChildren(errorPage);
  }
})();
