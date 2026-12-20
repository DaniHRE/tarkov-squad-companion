# README

## About

This is the official Wails React-TS template.

You can configure the project by editing `wails.json`. More information about the project settings can be found
here: https://wails.io/docs/reference/project-config

## Live Development

To run in live development mode, run `wails dev` in the project directory. This will run a Vite development
server that will provide very fast hot reload of your frontend changes. If you want to develop in a browser
and have access to your Go methods, there is also a dev server that runs on http://localhost:34115. Connect
to this in your browser, and you can call your Go code from devtools.

## Building

To build a redistributable, production mode package, use `wails build`.

## Supabase client configuration

The renderer reads `VITE_SUPABASE_PUBLISHABLE_KEY` during the Vite build. Copy
`frontend/.env.example` to `frontend/.env.local`, set the project's current
`sb_publishable_...` key, then build from `ui-wails/frontend` before running or
packaging Wails. Vite embeds this public key in the renderer bundle, so it must
never contain a `service_role` or secret key. Auth sessions are persisted by
the Wails Go binding in a separate Windows DPAPI protected file under the app's
data directory; they are not written to `config.json`.
