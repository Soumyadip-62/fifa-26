export function storageAuthHeaders(): Record<string, string> | null {
  const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (secret?.startsWith('sb_secret_')) return { apikey: secret };
  const legacy = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (legacy) return { apikey: legacy, Authorization: `Bearer ${legacy}` };
  return null;
}
