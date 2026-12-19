# Sney3i 🇹🇳

**A full-stack home services marketplace connecting clients with local service providers across Tunisia.**

![Angular](https://img.shields.io/badge/Angular-16-DD0031?logo=angular&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-11-E0234E?logo=nestjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)

## Overview

Sney3i simplifies the process of finding and managing local home services. Clients can explore services, discover providers, send service requests and leave reviews. Providers can manage their profiles, publish services and handle incoming requests. Administrators oversee the platform, validate provider applications and moderate content.

The application brings together a responsive Angular frontend, a modular NestJS REST API and a PostgreSQL database. This repository combines the two original project repositories into one convenient development workspace.

## Key features

| Clients | Service providers | Administrators |
| --- | --- | --- |
| Browse and search services | Manage provider profiles | Manage users and categories |
| View provider profiles | Apply for provider verification | Review provider applications |
| Submit and track service requests | Publish and manage services | Moderate services and reviews |
| Review completed services | Manage incoming requests and mission history | Handle reports and administrative actions |
| Manage personal profiles | View received reviews | Access administrative dashboards |

Additional functionality includes JWT authentication, role-based access control, email verification and password reset flows, file uploads, and interactive Swagger API documentation. The included demo database covers all 24 Tunisian governorates.

## Technology stack

| Layer | Technologies |
| --- | --- |
| Frontend | Angular 16, TypeScript, Angular Material, SCSS, RxJS, Chart.js |
| Backend | NestJS 11, TypeScript, REST, class-validator |
| Database | PostgreSQL 16, TypeORM |
| Authentication | Passport, JWT, bcrypt |
| Email | Nodemailer / SMTP |
| API documentation | Swagger / OpenAPI |
| Infrastructure | Docker, Docker Compose, pgAdmin 4 |
| Package management | npm with committed lockfiles |

## Architecture

```mermaid
flowchart TD
    U[Browser] --> F[Angular frontend :4200]
    F -->|REST API / JWT| B[NestJS backend :3000]
    B -->|TypeORM| P[PostgreSQL 16]
    B -->|SMTP, optional| M[Mail server]
    B --> S[Local file storage]
    subgraph Docker Compose
        P
        A[pgAdmin :8080] --> P
    end
```

During local development, Angular and NestJS run on the host machine. Docker Compose runs PostgreSQL and pgAdmin. PostgreSQL listens on port `5432` inside Docker and is published on the host at `127.0.0.1:5433`.

## Repository structure

```text
Sney3i/
├── frontend/
│   ├── src/
│   │   ├── app/                 # Angular features, services, guards and layouts
│   │   ├── assets/
│   │   └── environments/
│   ├── angular.json
│   ├── package.json
│   └── package-lock.json
├── backend/
│   ├── src/                     # NestJS modules and database seeder
│   ├── docker/db/init.sql        # Database schema and demo data
│   ├── .env.example
│   ├── API_DOCUMENTATION.md
│   ├── docker-compose.yml
│   ├── Dockerfile
│   ├── package.json
│   └── package-lock.json
├── .gitignore
└── README.md
```

## Getting started

### Prerequisites

- Git
- Node.js and npm (the backend requires Node.js 20 or newer; Node.js 22 is a suitable starting point)
- Docker Desktop or Docker Engine with Docker Compose v2

> The frontend uses legacy Angular 16, whose official Node.js compatibility range differs from the backend's. If your newer Node.js runtime causes Angular build issues, use a version manager and an isolated compatible legacy Node.js 18 environment for the frontend only. Node.js 18 is end-of-life; do not use it for production. No globally installed Angular CLI, Nest CLI or PostgreSQL server is required.

### 1. Clone the repository

```bash
git clone https://github.com/adambsr/Sney3i.git
cd Sney3i
```

### 2. Configure the backend

From the repository root, using PowerShell on Windows:

```powershell
cd backend
npm ci
Copy-Item .env.example .env
```

On macOS/Linux, use `cp .env.example .env` instead of `Copy-Item`.

Generate a private JWT signing secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Open `backend/.env` and replace the `JWT_SECRET` placeholder with the generated value. The template includes local development settings for the API, database, CORS and Swagger.

The default database connection is:

```dotenv
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5433/home_service
```

The PostgreSQL service in `backend/docker-compose.yml` should publish `127.0.0.1:5433:5432`. If you choose another host port, update `DATABASE_URL` accordingly. Keep real secrets in `.env`, which is excluded from Git.

### 3. Start PostgreSQL and pgAdmin

Make sure Docker is running. From the `backend/` directory:

```bash
docker compose up -d
docker compose ps
docker compose exec db pg_isready -U postgres -d home_service
```

On the first startup of a new database volume, PostgreSQL imports `docker/db/init.sql`, which contains the schema and demonstration data. To check the loaded users:

```bash
docker compose exec db psql -U postgres -d home_service -c "SELECT COUNT(*) FROM users;"
```

### 4. Run the backend

Still inside `backend/`:

```bash
npm run start:dev
```

The API runs at `http://localhost:3000`. Swagger UI is available at [http://localhost:3000/docs](http://localhost:3000/docs).

A public endpoint can be tested at [http://localhost:3000/categories](http://localhost:3000/categories).

### 5. Run the frontend

Open a second terminal at the repository root:

```bash
cd frontend
npm ci
npm start
```

Open [http://localhost:4200](http://localhost:4200) in your browser. The frontend's development API URL is already configured to `http://localhost:3000` in `frontend/src/environments/environment.ts`.

## Local services

| Service | Address |
| --- | --- |
| Angular frontend | [localhost:4200](http://localhost:4200) |
| NestJS API | [localhost:3000](http://localhost:3000) |
| Swagger UI | [localhost:3000/docs](http://localhost:3000/docs) |
| pgAdmin | [localhost:8080](http://localhost:8080) |
| PostgreSQL (host) | `127.0.0.1:5433` |

### Optional: pgAdmin connection

The included Compose configuration uses `admin@local.com` / `admin` for the local pgAdmin login. Register a server with host `db`, port `5432`, maintenance database `home_service`, username `postgres` and password `postgres`. The `db` hostname is used because both containers share the Docker network.

### Optional: email configuration

Without SMTP credentials, the backend simulates email sending and does not deliver actual verification or password-reset emails. To enable real delivery, configure `MAIL_HOST`, `MAIL_PORT`, `MAIL_SECURE`, `MAIL_USER`, `MAIL_PASS` and `MAIL_FROM` in your private `.env` file.

## Demo accounts

The database seeder defines the following **local demonstration accounts**:

| Role | Email | Demo password |
| --- | --- | --- |
| Administrator | `admin@sney3i.tn` | `Admin1234!` |
| Client | `client.tunis@sney3i.tn` | `Client1234!` |
| Service provider | `provider.tunis@sney3i.tn` | `Provider1234!` |

Try these with the included demo database. If you intentionally want to regenerate the demo records, first start the backend so the database schema exists, then run the following from `backend/` in a separate terminal:

```bash
npm run seed
```

**Warning:** the seeder clears existing application data. Run it only against a disposable local development database. Never expose demo accounts or their passwords in a production deployment.

## API documentation

The optional administrator Text-to-SQL assistant setup, safeguards and evaluation protocol are documented in [backend/AI_ASSISTANT.md](backend/AI_ASSISTANT.md).

The backend includes an interactive Swagger interface and a detailed [API reference](backend/API_DOCUMENTATION.md). Its modules cover authentication, users, providers, categories, services, service requests, reviews, reports and administration.

## Useful commands

| Directory | Command | Purpose |
| --- | --- | --- |
| `backend/` | `docker compose up -d` | Start PostgreSQL and pgAdmin |
| `backend/` | `npm run start:dev` | Run the NestJS API |
| `backend/` | `npm run build` | Compile the backend |
| `frontend/` | `npm start` | Run Angular development server |
| `frontend/` | `npm run build` | Build the Angular application |
| `frontend/` | `npm test` | Run configured frontend unit tests |
| `backend/` | `docker compose down` | Stop containers while preserving database volumes |

Stop the Angular and NestJS processes using `Ctrl+C`. Avoid `docker compose down -v` unless you intentionally want to delete the database volume.

## Development and security notes

This is a local-development/academic project configuration, not a production deployment. TypeORM schema synchronization is enabled, the database and pgAdmin use demo credentials, and email delivery is optional. For production, review access controls, use secure secrets and proper database migrations, restrict published ports, replace demo data and credentials, and update unsupported dependencies.

## Project credits

Sney3i was originally developed as a collaborative project. This repository consolidates the frontend and backend for easier setup and development.

- [Original frontend repository](https://github.com/Bisas11/Sney3i)
- [Original backend repository](https://github.com/Bisas11/Sney3i_Backend)

Credit belongs to the original project contributors.
