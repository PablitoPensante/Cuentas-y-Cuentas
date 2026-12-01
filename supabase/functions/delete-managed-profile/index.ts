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
    .select("role")
    .eq("id", authData.user.id)
    .single();
  if (ownerError || owner?.role !== "owner")
    return json({ error: "Solo el propietario puede eliminar perfiles." }, 403);

  let input: { profileId?: string };
  try {
    input = await request.json();
  } catch {
    return json({ error: "Solicitud no válida." }, 400);
  }
  const profileId = input.profileId?.trim() || "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(profileId))
    return json({ error: "El perfil no es válido." }, 400);
  if (profileId === authData.user.id)
    return json({ error: "No puedes eliminar tu propio perfil propietario." }, 400);

  const { data: managed, error: managedError } = await admin
    .from("managed_profiles")
    .select("profile_id")
    .eq("owner_id", authData.user.id)
    .eq("profile_id", profileId)
    .maybeSingle();
  if (managedError || !managed)
    return json({ error: "Ese perfil no fue creado por ti o ya no existe." }, 404);

  const { error: contactError } = await admin
    .from("financial_contacts")
    .delete()
    .eq("owner_user_id", authData.user.id)
    .eq("linked_profile_id", profileId);
  if (contactError)
    return json({ error: "No pudimos desvincular el perfil de tus contactos." }, 500);

  const { error: deleteError } = await admin.auth.admin.deleteUser(profileId);
  if (deleteError)
    return json({ error: "No pudimos eliminar el perfil." }, 500);

  return json({ deletedProfileId: profileId });
});
