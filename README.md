# Sanju SK Live

Website and business system for SK Digital: shop, print studio, calendars, digital invitations and the staff workspace.

| Folder | What it is |
|---|---|
| `IDFrontend` | Storefront, print studio and admin screens (React, Vite) |
| `IDBackend` | Store API (Express, MongoDB, Cloudinary) |
| `modules/calendar` | Table and wall calendars (Next.js) |
| `modules/einvite` | Digital invitations (Next.js, Prisma) |
| `unified`, `scripts` | Join the parts into the one app that is deployed |

## Run locally (Node 22)

```bash
npm run install-all
npm run dev        # store API and storefront
npm test           # store API tests
```

`npm run test:database --prefix IDBackend` runs the API against a real, disposable MongoDB replica set
(see `IDBackend/tests/database`). It only accepts a database on your own machine.

Copy `IDBackend/.env.example` to `IDBackend/.env` and `IDFrontend/.env.example` to `IDFrontend/.env` first.
Use a separate test database, never the live one.

## Deploy

Render builds from `main` using `render.yaml`. More detail is in `docs/` and `IDBackend/docs/`.

The newer shop pages, their staff screens and the release steps are described in `docs/shop-front.md`.

## WhatsApp security

Set **App Secret** in Admin → Settings (or `WHATSAPP_APP_SECRET` on the server). Until it is set, the
website cannot check that incoming WhatsApp messages really come from Meta. Keys saved in Settings are
never shown again; leave a box blank to keep the saved value.
