# S1000D Studio

S1000D Studio turns technical PDFs into S1000D Issue 4.2 data modules. You can edit each module as XML or as a visual document, validate it, take it through review, and publish it as a PDF or a ZIP package.

## Features

- **PDF import**: extracts text blocks, measurements and repeated headers or footers from digital PDFs up to 25 MB. Scanned PDFs are flagged as needing OCR, which the app doesn't do itself.
- **Content classification**: sorts blocks into types such as procedures, warnings, cautions, notes and tables, and flags the ambiguous ones for review.
- **Two-way authoring**: keeps a Monaco XML editor and a Tiptap visual editor in sync, with a live PDF preview.
- **XML import**: opens existing S1000D files, handles duplicates and blocks XXE payloads. Malformed files open as drafts you can repair.
- **Validation**: checks each module in five layers and links findings to XML lines.
- **Human review**: tracks review stages, comments, approvals and version history with XML diffs.
- **Export**: builds a ZIP with the XML, PDFs, reports and a manifest that lists anything missing.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, Zustand |
| Editors | Monaco (XML), Tiptap (visual) |
| Server | Express, run with `tsx` |
| Database | PostgreSQL with Drizzle ORM |
| Sign-in | Firebase Authentication (Google) |
| PDF and XML | pdf.js, pdf-lib, xmldom, xpath |

## Run it

You need [Bun](https://bun.sh) and Node.js. Install with Bun, because `npm install` currently stops on a dependency conflict.

```bash
git clone https://github.com/thedirtyastro/s1000d-converter.git
cd s1000d-converter
bun install
bun run dev        # http://localhost:3000
```

The app opens in a local sandbox, so you can try it without a database or an account. Sign in when you want to save projects to PostgreSQL.

| Command | What it does |
| --- | --- |
| `bun run dev` | Starts the Express server with Vite |
| `bun run build` | Builds the frontend into `dist/` |
| `bun run lint` | Type-checks the project |
| `bunx tsx --test src/s1000d/s1000d.test.ts` | Runs the conversion engine tests |

To serve the production build:

```bash
bun run build
NODE_ENV=production bunx tsx server.ts
```

Use this instead of `bun run start` or `npm start`. The `start` script runs `server.ts` with plain Node.js, which can't resolve the project's imports.

## Save projects to a database

1. Create a PostgreSQL database.
2. Add these values to a `.env` file:

   | Variable | Used for |
   | --- | --- |
   | `SQL_HOST` | Database host |
   | `SQL_DB_NAME` | Database name |
   | `SQL_USER`, `SQL_PASSWORD` | The app's connection |
   | `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` | Creating and changing tables |

3. Create the tables:

   ```bash
   bunx drizzle-kit push --config src/db/drizzle.config.ts
   ```

4. To use your own Firebase project, replace the values in `firebase-applet-config.json` and turn on Google sign-in.

`.env.example` also lists `GEMINI_API_KEY` and `APP_URL`, which come from the AI Studio template. The current code doesn't read either one.

## Validation

| Layer | What it checks |
| --- | --- |
| Well-formedness | XML syntax and duplicate IDs |
| Schema | Required structure, data module code, language, issue and security values |
| BREX | Business rules, evaluated as XPath |
| References | Internal links and graphic (ICN) references |
| Completeness | Titles, originator, responsible partner and unclassified source content |

The official S1000D Issue 4.2 XSD schemas and default BREX file aren't included. Until you load them in **Settings**, the schema and BREX layers can't pass: they show as pending, or as failed if a check finds an error.

Loaded BREX rules are run against each module. XSD files are only checked for being present, so a schema pass means the built-in structure checks passed, not that the module was validated against the official XSD.

## Project structure

```
server.ts           Express server and API routes
src/components/     Screens and editors
src/s1000d/         Conversion engine: extraction, classification, XML, validation, export
src/db/             Drizzle schema and database connection
src/store/          Zustand state
src/contexts/       Sign-in state
src/middleware/     Firebase token check for the API
```

The `/api/engine/*` routes need no sign-in and don't use the database. The project, document, conversion and data module routes need a Firebase ID token.

Press `Alt` + `/` in the app to see the keyboard shortcuts.
