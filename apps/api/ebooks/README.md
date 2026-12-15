Keep the four purchased PDFs here for the one-time upload script. The files are intentionally outside Next.js `public`.

Run `npm run ebooks:upload --workspace=api` after configuring the Supabase service role key. The script creates `digital-products` as a private bucket when missing, refuses a public bucket, and uploads each PDF to `products/`.
