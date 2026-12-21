Keep the purchased guide PDFs in this folder locally for the one-time
upload script only. **Never commit the PDFs** — they are gitignored
(`apps/api/ebooks/*.pdf`) because this repository is public and the
products are sold through the store; the only hosted copies belong in
the private Supabase `digital-products` bucket.

Run `npm run ebooks:upload --workspace=api` after configuring the
Supabase service role key. The script creates `digital-products` as a
private bucket when missing, refuses a public bucket, and uploads each
PDF to `products/`.
