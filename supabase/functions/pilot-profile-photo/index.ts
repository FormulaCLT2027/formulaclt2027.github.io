import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
};

function jsonResponse(body: Record<string, unknown>, status: number, origin: string | null) {
  const allowedOrigins = new Set([
    "https://bolelliph-star.github.io",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
  ]);
  const headers = new Headers({
    ...corsHeaders,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  if (origin && allowedOrigins.has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return new Response(JSON.stringify(body), { status, headers });
}

function matchesSignature(bytes: Uint8Array, mime: string): boolean {
  if (mime === "image/png") {
    return bytes.length >= 8 &&
      bytes[0] === 0x89 && bytes[1] === 0x50 &&
      bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a &&
      bytes[6] === 0x1a && bytes[7] === 0x0a;
  }
  if (mime === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff &&
      bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mime === "image/webp") {
    return bytes.length >= 12 &&
      String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  }
  return false;
}

function getKeyFromEnv(jsonEnv: string | undefined, legacyEnv: string | undefined): string {
  if (jsonEnv) {
    try {
      const parsed = JSON.parse(jsonEnv);
      if (typeof parsed.default === "string") return parsed.default;
    } catch {
      // Fall through to legacy keys below.
    }
  }
  return legacyEnv || "";
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");

  if (req.method === "OPTIONS") return jsonResponse({ ok: true }, 200, origin);
  if (req.method !== "POST") return jsonResponse({ error: "Método não permitido." }, 405, origin);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const publishableKey = getKeyFromEnv(
    Deno.env.get("SUPABASE_PUBLISHABLE_KEYS"),
    Deno.env.get("SUPABASE_ANON_KEY"),
  );
  const secretKey = getKeyFromEnv(
    Deno.env.get("SUPABASE_SECRET_KEYS"),
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  );

  if (!supabaseUrl || !publishableKey || !secretKey) {
    console.error("Pilot photo upload function is missing required Supabase configuration.");
    return jsonResponse({ error: "Serviço de fotos indisponível no momento." }, 503, origin);
  }

  // The API key identifies the public app, not the pilot. The individual code is checked below.
  if (req.headers.get("apikey") !== publishableKey) {
    return jsonResponse({ error: "Solicitação não autorizada." }, 401, origin);
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonResponse({ error: "Envie um formulário de foto válido." }, 400, origin);
  }

  const driverId = String(form.get("driverId") || "").trim();
  const accessCode = String(form.get("accessCode") || "").trim().toUpperCase();
  const photo = form.get("photo");

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(driverId)) {
    return jsonResponse({ error: "Cadastro de piloto inválido." }, 400, origin);
  }
  if (!/^[A-Z0-9_-]{8,24}$/.test(accessCode)) {
    return jsonResponse({ error: "Código individual inválido." }, 400, origin);
  }
  if (!(photo instanceof File)) {
    return jsonResponse({ error: "Selecione uma foto PNG, JPG ou WEBP." }, 400, origin);
  }
  if (photo.size < 16 || photo.size > 5 * 1024 * 1024) {
    return jsonResponse({ error: "A foto deve ter entre 16 bytes e 5 MB." }, 413, origin);
  }

  const mimeToExtension: Record<string, string> = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
  };
  const extension = mimeToExtension[photo.type];
  if (!extension) return jsonResponse({ error: "Use uma foto PNG, JPG ou WEBP." }, 415, origin);

  const bytes = new Uint8Array(await photo.arrayBuffer());
  if (!matchesSignature(bytes, photo.type)) {
    return jsonResponse({ error: "O conteúdo do arquivo não corresponde ao formato da imagem." }, 415, origin);
  }

  const publicClient = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const adminClient = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: verified, error: verifyError } = await publicClient.rpc(
    "verify_circuit_pilot_access",
    { p_driver_id: driverId, p_access_code: accessCode },
  );
  if (verifyError || verified !== true) {
    return jsonResponse({ error: "Código de piloto inválido. Entre novamente para trocar sua foto." }, 401, origin);
  }

  const { data: currentDriver, error: driverError } = await publicClient
    .from("drivers")
    .select("id, photo_url, active")
    .eq("id", driverId)
    .eq("active", true)
    .maybeSingle();
  if (driverError || !currentDriver) {
    return jsonResponse({ error: "Piloto não encontrado ou inativo." }, 404, origin);
  }

  const storagePath = driverId + "/profile-" + crypto.randomUUID() + "." + extension;
  const { error: uploadError } = await adminClient.storage
    .from("driver-photos")
    .upload(storagePath, new Blob([bytes], { type: photo.type }), {
      cacheControl: "3600",
      contentType: photo.type,
      upsert: false,
    });
  if (uploadError) {
    console.error("Pilot photo storage upload failed:", uploadError.message);
    return jsonResponse({ error: "Não foi possível enviar a foto. Tente novamente." }, 500, origin);
  }

  const { data: publicPhoto } = adminClient.storage
    .from("driver-photos")
    .getPublicUrl(storagePath);

  const { data: updated, error: updateError } = await publicClient.rpc(
    "update_driver_photo_profile",
    {
      p_driver_id: driverId,
      p_access_code: accessCode,
      p_photo_url: publicPhoto.publicUrl,
    },
  );

  if (updateError || updated !== true) {
    await adminClient.storage.from("driver-photos").remove([storagePath]);
    const message = updateError?.message || "Não foi possível atualizar a foto do perfil.";
    const status = message.includes("Aguarde") ? 429 : 400;
    return jsonResponse({ error: status === 429 ? message : "Não foi possível vincular a foto ao seu perfil." }, status, origin);
  }

  // Remove the previous file only if it belongs to this driver's folder in the same bucket.
  const previousUrl = String(currentDriver.photo_url || "");
  const storageMarker = "/storage/v1/object/public/driver-photos/";
  const markerIndex = previousUrl.indexOf(storageMarker);
  if (markerIndex >= 0) {
    const oldPath = decodeURIComponent(previousUrl.slice(markerIndex + storageMarker.length).split("?")[0]);
    if (oldPath.startsWith(driverId + "/") && oldPath !== storagePath && !oldPath.includes("..")) {
      const { error: cleanupError } = await adminClient.storage
        .from("driver-photos")
        .remove([oldPath]);
      if (cleanupError) console.warn("Previous pilot photo could not be cleaned up:", cleanupError.message);
    }
  }

  return jsonResponse({ ok: true, photoUrl: publicPhoto.publicUrl }, 200, origin);
});
