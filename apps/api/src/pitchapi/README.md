# PitchAPI match data

The integration is optional and server-side. Configure `PITCH_API_KEY` (also accepts the documented alias `PITCHAPI_API_KEY`), `PITCHAPI_ENABLED`, and optionally `PITCHAPI_BASE_URL`. The key is never returned to the web client or written to logs. `PITCHAPI_MATCH_OVERRIDES` accepts an exact JSON map from our match ID to a PitchAPI `m_...` ID for administrative corrections.

The backend discovers leagues using both competition name and country code, then matches fixtures only when normalized home/away names and kickoff within five minutes produce exactly one result. Ambiguous and unmatched records remain unavailable. League and fixture listings and match sections are single-flight cached in process memory; finished data receives a one-year cache lifetime. This repo does not configure Redis, so cache sharing is per API process.

## Verification state (2026-12-16)

Official docs and the OpenAPI contract were reviewed. The API catalogue call using the configured local key could not connect from the implementation environment. Therefore real league IDs, World Cup coverage, actual match stat keys and periods, player stat key samples, crest availability, and lineup coordinate orientation have not been confirmed. The implementation discovers IDs at runtime and does not hardcode unverified IDs or stat keys. World Cup is left unmapped until a catalogue result proves coverage. Pitch coordinates are drawn as delivered; the UI does not claim an attack direction. No sanitized response fixtures were captured because the authenticated request was blocked.

After network access is available, capture a covered finished match's catalogue, summary, lineups, stats, players, and events response as sanitized fixtures. Confirm the country-qualified league mappings, period values, stat keys, and pitch orientation before treating those as verified.
