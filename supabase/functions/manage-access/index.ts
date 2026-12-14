import { withSupabase } from "npm:@supabase/server@1.10.0";

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "authorization, apikey, x-client-info, content-type",
  "content-type": "application/json"
};

function reply(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: cors });
}

const handle = withSupabase({ auth: ["user"] }, async (request, ctx) => {
  if (request.method !== "POST") return reply({ error: "Método não permitido" }, 405);
  const { data: caller, error: callerError } = await ctx.supabase.from("profiles")
    .select("role,active").eq("id", ctx.userClaims?.id).maybeSingle();
  if (callerError || !caller?.active || caller.role !== "admin") {
    return reply({ error: "Apenas o administrador pode gerir acessos" }, 403);
  }

  let input: Record<string, unknown>;
  try {
    input = await request.json();
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid body");
  } catch {
    return reply({ error: "Pedido inválido" }, 400);
  }
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const displayName = typeof input.displayName === "string" ? input.displayName.trim() : "";
  const therapistName = typeof input.therapistName === "string" ? input.therapistName.trim() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
      !displayName || displayName.length > 120 || !therapistName || therapistName.length > 120) {
    return reply({ error: "E-mail ou nome inválido" }, 400);
  }

  const admin = ctx.supabaseAdmin;
  const { data: existing, error: lookupError } = await admin.from("profiles")
    .select("therapist_name").eq("role", "therapist").eq("active", true);
  if (lookupError) return reply({ error: "Não foi possível verificar os acessos" }, 500);
  if (existing?.some((person) => person.therapist_name?.trim().toLowerCase() === therapistName.toLowerCase())) {
    return reply({ error: "Esta fisioterapeuta já tem um acesso", code: "duplicate" }, 409);
  }

  const { data: created, error: authError } = await admin.auth.admin.createUser({
    email, email_confirm: false
  });
  if (authError || !created?.user) {
    return reply({ error: "Não foi possível criar a conta", code: authError?.code ?? "auth_error" },
      authError?.status === 422 || authError?.code === "email_exists" ? 409 : 500);
  }
  const { error: profileError } = await admin.from("profiles").insert({
    id: created.user.id, email, display_name: displayName, role: "therapist",
    therapist_name: therapistName, active: true
  });
  if (profileError) {
    const { error: rollbackError } = await admin.auth.admin.deleteUser(created.user.id);
    console.error("Falha ao criar perfil", { code: profileError.code, rollbackCode: rollbackError?.code });
    return reply({ error: "Não foi possível guardar o acesso" }, 500);
  }
  return reply({ created: true });
});

export default {
  fetch(request: Request): Promise<Response> | Response {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    return handle(request);
  }
};
