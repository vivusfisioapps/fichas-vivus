import { withSupabase } from "npm:@supabase/server@1.10.0";
import { rowsToSessions, todayInLisbon } from "./sync-core.js";

const SHEET_RANGE = "sessoes!A1:P";
const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
const SHEET_COLUMNS = [
  "codigosessao", "codigonegocios", "codigolead", "codigocontacto",
  "nome", "servico", "negocio", "concelho", "telefone", "numerosessao",
  "fechada", "fisioterapeuta", "data", "horasessao", "datahora", "estadosessao"
];

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function googleAccessToken(): Promise<string> {
  const raw = Deno.env.get("GOOGLE_SERVICE_ACCOUNT_JSON");
  if (!raw) throw new Error("Credencial Google não configurada");
  const account = JSON.parse(raw);
  if (!account.client_email || !account.private_key) throw new Error("Credencial Google incompleta");
  const pem = account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, "");
  const der = Uint8Array.from(atob(pem), (char) => char.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, {
    name: "RSASSA-PKCS1-v1_5", hash: "SHA-256"
  }, false, ["sign"]);
  const now = Math.floor(Date.now() / 1000);
  const header = encodeBase64Url(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const payload = encodeBase64Url(new TextEncoder().encode(JSON.stringify({
    iss: account.client_email, scope: SHEETS_SCOPE,
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600
  })));
  const unsigned = `${header}.${payload}`;
  const signature = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned)));
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${encodeBase64Url(signature)}`
    })
  });
  if (!response.ok) throw new Error(`Google OAuth respondeu ${response.status}`);
  const data = await response.json();
  if (!data.access_token) throw new Error("Google OAuth não devolveu token");
  return data.access_token;
}

async function sourceRows(): Promise<unknown[][]> {
  const sheetId = Deno.env.get("SOURCE_SHEET_ID");
  if (!sheetId) throw new Error("SOURCE_SHEET_ID não configurado");
  const token = await googleAccessToken();
  const url = new URL(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/${encodeURIComponent(SHEET_RANGE)}`);
  url.searchParams.set("valueRenderOption", "UNFORMATTED_VALUE");
  url.searchParams.set("dateTimeRenderOption", "SERIAL_NUMBER");
  const response = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`Google Sheets respondeu ${response.status}`);
  const body = await response.json();
  const [header, ...rows] = body.values ?? [];
  if (!header || SHEET_COLUMNS.some((column, index) => String(header[index] ?? "").trim() !== column)) {
    throw new Error("A estrutura da folha de sessões mudou");
  }
  return rows;
}

export default {
  fetch: withSupabase({ auth: ["user", "secret"] }, async (request, ctx) => {
    if (request.method !== "POST") return Response.json({ error: "Método não permitido" }, { status: 405 });
    if (ctx.authMode === "user") {
      const { data: profile, error } = await ctx.supabase.from("profiles")
        .select("role,active").eq("id", ctx.userClaims?.id).maybeSingle();
      if (error || !profile?.active || profile.role !== "admin") {
        return Response.json({ error: "Só o admin pode sincronizar" }, { status: 403 });
      }
    }
    const admin = ctx.supabaseAdmin;
    try {
      const [rows, profilesResult] = await Promise.all([
        sourceRows(), admin.from("profiles").select("id,role,active,therapist_name")
      ]);
      if (profilesResult.error) throw profilesResult.error;
      if (rows.length === 0) throw new Error("A folha de sessões está vazia");
      const profiles = (profilesResult.data ?? []).map((row) => ({
        uid: row.id, role: row.role, active: row.active, therapistName: row.therapist_name
      }));
      const { sessions, assignments, unmapped, invalidRows } = rowsToSessions(rows, profiles, todayInLisbon());
      if (invalidRows > Math.max(10, rows.length * 0.05)) {
        throw new Error("Demasiadas linhas inválidas na folha");
      }
      const { error } = await admin.rpc("apply_session_sync", {
        p_sessions: [...sessions].map(([id, session]) => ({ id, ...session })),
        p_assignments: Object.fromEntries(assignments),
        p_source_rows: rows.length, p_invalid_rows: invalidRows, p_unmapped: unmapped
      });
      if (error) throw error;
      console.info("Sincronização concluída", { sourceRows: rows.length, upcomingSessions: sessions.size,
        unmappedCount: unmapped.length, invalidRows });
      return Response.json({ upcomingSessions: sessions.size, unmappedTherapists: unmapped });
    } catch (error) {
      const details = error && typeof error === "object"
        ? error as { message?: unknown; code?: unknown } : null;
      const message = error instanceof Error ? error.message
        : typeof details?.message === "string" ? details.message : "Erro desconhecido";
      const code = typeof details?.code === "string" ? details.code : undefined;
      console.error("Sincronização falhou", { message, code });
      await admin.from("sync_state").upsert({ id: "current", status: "error", finished_at: new Date().toISOString() });
      return Response.json({ error: "A sincronização falhou. Consulte os registos do serviço." }, { status: 500 });
    }
  })
};
