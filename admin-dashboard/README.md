# Pibixo Studio Control

Private React + TypeScript admin dashboard for the Pibixo API.

## Local development

1. Start the API from the repository root: `npm run dev` (default `http://localhost:4000`).
2. In this directory run `npm install` and `npm run dev`.
3. Open `http://localhost:5173` and sign in with the admin account created in Supabase.

Vite proxies `/api/*` requests to the local API. The dashboard stores the short-lived JWT in `sessionStorage` and sends it as a Bearer token. It does not contain database credentials or server secrets.

## Production build

Run `npm run build`. Deploy the generated `dist/` directory as a static site and configure the hosting platform to proxy `/api/*` to the deployed Pibixo API. Use HTTPS and set the API's `CORS_ORIGIN` to the dashboard's exact origin if requests are not same-origin.
