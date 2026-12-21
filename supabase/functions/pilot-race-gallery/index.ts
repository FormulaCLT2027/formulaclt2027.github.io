import { createClient } from "npm:@supabase/supabase-js@2";

const BUCKET = "race-gallery";
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

const ALLOWED_TYPES: Record<string, { mediaType: "image" | "video"; extension: string }> = {
  "image/jpeg": { mediaType: "image", extension: "jpg" },
  "image/png": { mediaType: "image", extension: "png" },
  "image/webp": { mediaType: "image", extension: "webp" },
  "image/gif": { mediaType: "image", extension: "gif" },
  "video/mp4": { mediaType: "video", extension: "mp4" },
  "video/webm": { mediaType: "video", extension: "webm" },
};

const corsHeaders = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin",
};

const ALLOWED_ORIGINS = new Set([
  "https://bolelliph-star.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);

function jsonResponse(body: Record<string, unknown>, status: number, origin: string | null) {
  const headers = new Headers({
    ...corsHeaders,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  if (origin && ALLOWED_ORIGINS.has(origin)) headers.set("Access-Control-Allow-Origin", origin);
  return new Response(JSON.stringify(body), { status, headers });
}

function getKeyFromEnv(jsonEnv: string | undefined, legacyEnv: string | undefined): string {
  if (jsonEnv) {
    try {
      const parsed = JSON.parse(jsonEnv);
      if (typeof parsed.default === "string") return parsed.default;
    } catch {
      // Fall through to legacy keys.
    }
  }
  return legacyEnv || "";
}

function sanitizeFileName(value: unknown): string {
  const raw = String(value || "midia").split(/[\\/]/).pop() || "midia";
  const safe = raw.replace(/[^\p{L}\p{N}._ -]/gu, "_").trim().slice(0, 160);
  return safe || "midia";
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function verifyPilot(publicClient: ReturnType<typeof createClient>, driverId: string, accessCode: string) {
  const { data: verified, error: verifyError } = await publicClient.rpc("verify_circuit_pilot_access", {
    p_driver_id: driverId,
    p_access_code: accessCode,
  });
  if (verifyError || verified !== true) return { ok: false as const, status: 401, message: "Código de piloto inválido. Entre novamente na Área do Piloto." };

  const { data: driver, error: driverError } = await publicClient
    .from("drivers")
    .select("id, active")
    .eq("id", driverId)
    .eq("active", true)
    .maybeSingle();

  if (driverError || !driver) return { ok: false as const, status: 404, message: "Piloto não encontrado ou inativo." };
  return { ok: true as const };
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
    console.error("Pilot race gallery function is missing Supabase configuration.");
    return jsonResponse({ error: "Serviço da galeria indisponível no momento." }, 503, origin);
  }

  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return jsonResponse({ error: "Origem não autorizada." }, 403, origin);
  }
  if (req.headers.get("apikey") !== publishableKey) {
    return jsonResponse({ error: "Solicitação não autorizada." }, 401, origin);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "Envie uma solicitação válida." }, 400, origin);
  }

  const action = String(body.action || "");
  const driverId = String(body.driverId || "").trim();
  const accessCode = String(body.accessCode || "").trim().toUpperCase();

  if (!isUuid(driverId)) return jsonResponse({ error: "Cadastro de piloto inválido." }, 400, origin);
  if (!/^[A-Z0-9_-]{8,24}$/.test(accessCode)) return jsonResponse({ error: "Código individual inválido." }, 400, origin);
  if (action !== "prepare" && action !== "finalize") return jsonResponse({ error: "Ação inválida." }, 400, origin);

  const publicClient = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const adminClient = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const pilotCheck = await verifyPilot(publicClient, driverId, accessCode);
  if (!pilotCheck.ok) return jsonResponse({ error: pilotCheck.message }, pilotCheck.status, origin);

  if (action === "prepare") {
    const contentType = String(body.contentType || "").toLowerCase();
    const fileInfo = ALLOWED_TYPES[contentType];
    const fileSize = Number(body.fileSize || 0);
    const originalFileName = sanitizeFileName(body.fileName);

    if (!fileInfo) return jsonResponse({ error: "Formato não permitido. Use JPG, PNG, WEBP, GIF, MP4 ou WEBM." }, 415, origin);
    const maxBytes = fileInfo.mediaType === "image" ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
    if (!Number.isSafeInteger(fileSize) || fileSize < 16 || fileSize > maxBytes) {
      return jsonResponse({
        error: fileInfo.mediaType === "image" ? "As fotos podem ter até 10 MB." : "Os vídeos podem ter até 50 MB.",
      }, 413, origin);
    }

    const storagePath = driverId + "/" + crypto.randomUUID() + "." + fileInfo.extension;
    const { data: signedUpload, error: signedError } = await adminClient.storage
      .from(BUCKET)
      .createSignedUploadUrl(storagePath, { upsert: false });

    if (signedError || !signedUpload?.token) {
      console.error("Could not create gallery upload token:", signedError?.message);
      return jsonResponse({ error: "Não foi possível preparar o envio. Tente novamente." }, 500, origin);
    }

    return jsonResponse({
      ok: true,
      path: signedUpload.path,
      token: signedUpload.token,
      mediaType: fileInfo.mediaType,
      contentType,
      fileName: originalFileName,
      maxBytes,
    }, 200, origin);
  }

  const storagePath = String(body.storagePath || "").trim();
  const contentType = String(body.contentType || "").toLowerCase();
  const declaredMedia = String(body.mediaType || "");
  const originalFileName = sanitizeFileName(body.fileName);
  const caption = String(body.caption || "").trim().slice(0, 180);
  const fileInfo = ALLOWED_TYPES[contentType];

  if (!fileInfo || fileInfo.mediaType !== declaredMedia) {
    return jsonResponse({ error: "Tipo de mídia inválido." }, 415, origin);
  }
  const expectedPath = new RegExp("^" + driverId + "/[0-9a-f-]{36}\\." + fileInfo.extension + "$", "i");
  if (!expectedPath.test(storagePath)) {
    return jsonResponse({ error: "Arquivo não pertence à pasta deste piloto." }, 400, origin);
  }

  const { data: storedFile, error: infoError } = await adminClient.storage
    .from(BUCKET)
    .info(storagePath);

  if (infoError || !storedFile) {
    return jsonResponse({ error: "O arquivo ainda não foi recebido. Tente enviar novamente." }, 409, origin);
  }

  const actualSize = Number(storedFile.size || 0);
  const actualContentType = String(storedFile.contentType || contentType).toLowerCase();
  const maxBytes = fileInfo.mediaType === "image" ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;

  if (!Number.isSafeInteger(actualSize) || actualSize < 16 || actualSize > maxBytes || actualContentType !== contentType) {
    await adminClient.storage.from(BUCKET).remove([storagePath]);
    return jsonResponse({ error: "O arquivo enviado não corresponde ao tipo ou limite permitido." }, 415, origin);
  }

  const { data: savedMedia, error: insertError } = await adminClient
    .from("race_gallery_media")
    .insert({
      driver_id: driverId,
      media_type: fileInfo.mediaType,
      storage_path: storagePath,
      original_file_name: originalFileName,
      caption,
      content_type: actualContentType,
      file_size_bytes: actualSize,
    })
    .select("id, driver_id, media_type, storage_path, original_file_name, caption, content_type, file_size_bytes, created_at")
    .single();

  if (insertError || !savedMedia) {
    await adminClient.storage.from(BUCKET).remove([storagePath]);
    console.error("Could not save gallery media record:", insertError?.message);
    return jsonResponse({ error: "O arquivo chegou, mas não foi possível publicá-lo na galeria." }, 500, origin);
  }

  return jsonResponse({ ok: true, media: savedMedia }, 200, origin);
});
