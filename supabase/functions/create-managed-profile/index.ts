import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Método no permitido." }, 405);

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer "))
    return json({ error: "Debes iniciar sesión." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey)
    return json({ error: "El servicio no está configurado." }, 500);

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const token = authorization.slice("Bearer ".length);
  const { data: authData, error: authError } = await admin.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "La sesión no es válida." }, 401);

  const { data: owner, error: ownerError } = await admin
    .from("profiles")
    .select("id,role")
    .eq("id", authData.user.id)
    .single();
  if (ownerError || owner?.role !== "owner")
    return json({ error: "Solo el propietario puede crear perfiles." }, 403);

  let input: { displayName?: string; email?: string; password?: string };
  try {
    input = await request.json();
  } catch {
    return json({ error: "Solicitud no válida." }, 400);
  }
  const displayName = input.displayName?.trim() || "";
  const email = input.email?.trim().toLocaleLowerCase() || "";
  const password = input.password || "";
  if (displayName.length < 2 || displayName.length > 80)
    return json({ error: "El nombre debe tener entre 2 y 80 caracteres." }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return json({ error: "Escribe un correo válido." }, 400);
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password))
    return json({ error: "La contraseña debe tener mínimo 8 caracteres, letras y números." }, 400);

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: displayName },
    app_metadata: { role: "member" },
  });
  if (createError || !created.user) {
    const duplicate = /already|registered|exists/i.test(createError?.message || "");
    return json(
      { error: duplicate ? "Ya existe un perfil con ese correo." : "No pudimos crear el perfil." },
      duplicate ? 409 : 400,
    );
  }

  const { error: relationError } = await admin.from("managed_profiles").insert({
    owner_id: authData.user.id,
    profile_id: created.user.id,
  });
  if (relationError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return json({ error: "No pudimos vincular el perfil al propietario." }, 500);
  }

  const { data: contact, error: contactError } = await admin
    .from("financial_contacts")
    .insert({
      owner_user_id: authData.user.id,
      linked_profile_id: created.user.id,
      name: displayName,
      email,
    })
    .select("id,linked_profile_id,name,email,created_at,updated_at")
    .single();
  if (contactError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return json({ error: "No pudimos conectar el perfil contigo." }, 500);
  }

  const { data: profile } = await admin
    .from("profiles")
    .select("id,email,display_name,role,created_at")
    .eq("id", created.user.id)
    .single();
  return json({ profile, contact }, 201);
});
