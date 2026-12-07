<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="frontend/src/assets/logo-white.png">
    <source media="(prefers-color-scheme: light)" srcset="frontend/src/assets/logo.png">
    <img src="frontend/src/assets/logo.png" alt="Sney3i — صنايعي" width="320">
  </picture>

  <h3>Local expertise. One platform.</h3>

  <p>A full-stack marketplace connecting people with local home-service professionals across Tunisia.</p>

  <p>
    <img src="https://img.shields.io/badge/Angular-16-DD0031?style=flat-square&logo=angular&logoColor=white" alt="Angular 16">
    <img src="https://img.shields.io/badge/NestJS-11-E0234E?style=flat-square&logo=nestjs&logoColor=white" alt="NestJS 11">
    <img src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript">
    <img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL 16">
    <img src="https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker">
  </p>

  <p>
    <a href="#features">Features</a> &nbsp;·&nbsp;
    <a href="#technology-stack">Tech stack</a> &nbsp;·&nbsp;
    <a href="#architecture">Architecture</a> &nbsp;·&nbsp;
    <a href="#getting-started">Getting started</a> &nbsp;·&nbsp;
    <a href="#demo-accounts">Demo accounts</a> &nbsp;·&nbsp;
    <a href="backend/API_DOCUMENTATION.md">API reference</a>
  </p>
</div>

---

## About

Finding the right professional for a home repair shouldn't be complicated. **Sney3i (صنايعي)** brings clients, service providers and platform administrators together in a single web application, from discovering a service to managing a request and reviewing the completed work.

The project combines an Angular client, a modular NestJS REST API and a PostgreSQL database in one development workspace. Its included demonstration dataset spans all **24 Tunisian governorates**.

## Features

| Clients | Service providers | Administrators |
| :--- | :--- | :--- |
| Discover and filter local services | Create and manage professional profiles | Manage users and service categories |
| Explore provider profiles | Submit verification applications | Validate provider applications |
| Send and track service requests | Publish and manage service listings | Moderate services and reviews |
| Review completed services | Handle requests and mission history | Handle reports and administrative actions |
| Manage personal profiles | View received reviews | Monitor activity through dashboards |

The platform also implements JWT authentication, role-based authorization, account verification, password recovery, file uploads and interactive API documentation.

## Technology stack

| Layer | Tools |
| :--- | :--- |
| **Frontend** | Angular 16, Angular Material, TypeScript, SCSS, RxJS, Chart.js |
| **Backend** | NestJS 11, TypeScript, REST API, class-validator |
| **Persistence** | PostgreSQL 16, TypeORM |
| **Authentication** | Passport, JWT, bcrypt |
| **Infrastructure** | Docker, Docker Compose, pgAdmin 4 |
| **Integrations** | Nodemailer / SMTP, Swagger / OpenAPI |

## Architecture

```mermaid
flowchart LR
    U([User]) --> F["Angular<br/>:4200"]
    F -->|REST / JWT| B["NestJS API<br/>:3000"]
    B -->|TypeORM| DB[("PostgreSQL 16")]
    B --> M["SMTP (optional)"]
    B --> S["Local file storage"]
    subgraph Docker["Docker Compose"]
        DB
        PG["pgAdmin :8080"] --> DB
    end
```

Angular and NestJS run locally during development. Docker Compose hosts PostgreSQL and pgAdmin. The database is accessible from the host on `127.0.0.1:5433`, mapped to PostgreSQL's internal port `5432`.

<details>
<summary><strong>Repository structure</strong></summary>

```text
Sney3i/
├── frontend/                   # Angular application
│   └── src/
│       ├── app/                # Features, services, guards and layouts
│       ├── assets/             # Branding and visual assets
│       └── environments/       # API configuration
├── backend/                    # NestJS REST API
│   ├── src/                    # Domain modules and database seeder
│   ├── docker/db/init.sql      # Schema and demonstration data
│   ├── .env.example            # Local environment template
│   ├── docker-compose.yml      # PostgreSQL and pgAdmin
│   ├── Dockerfile              # Backend image build
│   └── API_DOCUMENTATION.md    # API reference
└── README.md
```

</details>

## Getting started

### Prerequisites

Install [Git](https://git-scm.com/), [Node.js](https://nodejs.org/) with npm, and [Docker](https://www.docker.com/products/docker-desktop/) with Docker Compose v2. Start Docker before running the database.

Node.js 22 is a practical starting point for local development; NestJS 11 requires Node.js 20 or later. Angular 16 is a legacy release with a different official compatibility range. If necessary, use an isolated Node.js 18 environment for the frontend only (end-of-life, not suitable for production). No global Angular or Nest CLI is required.

### 1. Clone the project

```bash
git clone https://github.com/adambsr/Sney3i.git
cd Sney3i
```

### 2. Configure and launch the backend

In your first terminal, install the dependencies and create the environment file:

```powershell
cd backend
npm ci
Copy-Item .env.example .env
```

On macOS/Linux, use `cp .env.example .env` instead.

Generate a JWT secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Replace the `JWT_SECRET` placeholder in `backend/.env` with the generated value. The supplied template already defines the local database connection, CORS and Swagger settings.

Start PostgreSQL and pgAdmin, verify that the database accepts connections, then launch NestJS:

```bash
docker compose up -d
docker compose exec db pg_isready -U postgres -d home_service
npm run start:dev
```

On a fresh database volume, PostgreSQL automatically imports the schema and demonstration records from `docker/db/init.sql`. No manual migration or seed step is required for the initial setup.

### 3. Launch the frontend

Open a second terminal at the repository root:

```bash
cd frontend
npm ci
npm start
```

**Open [http://localhost:4200](http://localhost:4200) to use Sney3i.**

### Local endpoints

| Service | Address |
| :--- | :--- |
| Web application | [localhost:4200](http://localhost:4200) |
| REST API | [localhost:3000](http://localhost:3000) |
| Swagger UI | [localhost:3000/docs](http://localhost:3000/docs) |
| pgAdmin | [localhost:8080](http://localhost:8080) |
| PostgreSQL | `127.0.0.1:5433` |

<details>
<summary><strong>Environment configuration, pgAdmin and email</strong></summary>

The [environment template](backend/.env.example) includes all required local settings. The default database connection is:

```dotenv
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5433/home_service
```

The frontend API URL is configured in [environment.ts](frontend/src/environments/environment.ts). Keep real secrets in the ignored `backend/.env` file.

**pgAdmin:** Sign in with `admin@local.com` / `admin`, then register a server using host `db`, port `5432`, maintenance database `home_service` and username/password `postgres` / `postgres`. These are local demo credentials.

**Email:** The application simulates email delivery when SMTP credentials are missing. To enable real delivery, configure `MAIL_HOST`, `MAIL_PORT`, `MAIL_SECURE`, `MAIL_USER`, `MAIL_PASS` and `MAIL_FROM` in your private environment file.

</details>

## Demo accounts

Explore the application from each role using the local demonstration accounts defined by the seeder.

| Role | Email | Demo password |
| :--- | :--- | :--- |
| Administrator | `admin@sney3i.tn` | `Admin1234!` |
| Client | `client.tunis@sney3i.tn` | `Client1234!` |
| Service provider | `provider.tunis@sney3i.tn` | `Provider1234!` |

These accounts are intended for local demonstrations only. Never deploy them to a public production environment.

<details>
<summary><strong>Reset the demonstration database</strong></summary>

After the backend has initialized the schema, run the following from `backend/`:

```bash
npm run seed
```

**Warning:** The seeder clears existing application data before generating demo records. Use it only on a disposable local database.

</details>

## API reference

The REST API is organized into domain modules for authentication, users, providers, categories, services, service requests, reviews, reports and administration.

- [Interactive Swagger documentation](http://localhost:3000/docs) — available when the backend is running.
- [Detailed API reference](backend/API_DOCUMENTATION.md) — endpoints, request bodies and response formats.
- [Public categories endpoint](http://localhost:3000/categories) — quick API connectivity check.

<details>
<summary><strong>Development commands and troubleshooting</strong></summary>

| Directory | Command | Action |
| :--- | :--- | :--- |
| `backend/` | `docker compose up -d` | Start database services |
| `backend/` | `npm run start:dev` | Start the API |
| `backend/` | `npm run build` | Compile the backend |
| `frontend/` | `npm start` | Start Angular |
| `frontend/` | `npm run build` | Build the frontend |
| `frontend/` | `npm test` | Run configured frontend tests |
| `backend/` | `docker compose down` | Stop containers, retain data |

Use Ctrl+C to stop the frontend and backend processes.

If the API cannot connect to PostgreSQL, verify that Docker publishes host port `5433` to container port `5432`, and that `DATABASE_URL` matches. Avoid `docker compose down -v` unless you intend to delete the database volume.

This is an academic/local-development configuration. Before a production deployment, replace demo credentials and data, review access controls, disable automatic TypeORM schema synchronization in favor of migrations, restrict exposed ports and update legacy dependencies.

</details>

## Credits

Originally developed as a collaborative academic project. This repository reunites the two original codebases into a single full-stack workspace.

[Original frontend](https://github.com/Bisas11/Sney3i) · [Original backend](https://github.com/Bisas11/Sney3i_Backend)

---

<div align="center">
  <sub>Built for local communities in Tunisia 🇹🇳</sub>
</div>
