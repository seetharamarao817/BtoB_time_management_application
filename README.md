# BtoB Time Management Application

An enterprise-grade, full-stack time tracking and management system designed for businesses. This platform provides robust role-based access control (RBAC), automated timesheet approval workflows, project-level analytics, and a project-aware AI chatbot for document-based insights.

## 🚀 Features

- **Advanced Time Tracking**: Weekly grid-based timesheet entries with integrated timers and project/task association.
- **Enterprise RBAC**: Defined roles (Admin, Manager, Employee) with specific permissions.
- **Approval Workflows**: Seamless submission and multi-level approval for employee timesheets.
- **Branded Reports**: Generate high-fidelity, professional PDF reports with custom organization branding and logos.
- **Project-Scoped RAG Chatbot**: Upload documents to specific projects and query them using an integrated LLM-powered chatbot.
- **Interactive Dashboards**: Real-time analytics and visualizations for project progress and resource allocation.
- **Notifications System**: In-app alerts for timesheet approvals, rejections, and system updates.

---

## 🛠 Tech Stack

### Backend
- **Framework**: [FastAPI](https://fastapi.tiangolo.com/) (Python)
- **Database**: PostgreSQL with [SQLAlchemy](https://www.sqlalchemy.org/) (Async)
- **Migrations**: Alembic
- **Auth**: Auth0 Integration

### Frontend
- **Core**: [React](https://reactjs.org/) with [Vite](https://vitejs.dev/)
- **State Management**: [TanStack Query](https://tanstack.com/query)
- **Styling**: Tailwind CSS & Vanilla CSS
- **UI Components**: Shadcn/UI (Radix UI)
- **Charts**: Recharts
- **Icons**: Lucide React

### AI Chatbot
- **Logic**: Python (Flask)
- **Vector DB**: ChromaDB for RAG (Retrieval-Augmented Generation)
- **LLM Connectivity**: OpenRouter / HuggingFace

---

## 🏗 Project Structure

```text
.
├── backend/            # FastAPI Backend API
├── frontend/           # React/Vite Frontend Application
├── chatbot/            # RAG-powered AI Chatbot Service
├── docker-compose.yml  # Infrastructure (Postgres, Adminer)
└── README.md           # Project Documentation
```

---

## 🚦 Getting Started

### Prerequisites
- Python 3.10+
- Node.js 18+
- Docker & Docker Compose

### 1. Infrastructure Setup
Spin up the database and administration tools:
```bash
docker-compose up -d
```
Accessible at:
- **Database**: `localhost:5433`
- **Adminer**: `localhost:8080`

### 2. Backend Setup
```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # Or .venv\Scripts\activate on Windows
pip install -r requirements.txt
cp .env.example .env       # Update your credentials
python -m app.main         # Run via FastAPI or your preferred server
```

### 3. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
Accessible at: `http://localhost:5173`

### 4. Chatbot Setup
```bash
cd chatbot
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env       # Add your OpenRouter API Key
python -m backend.app      # Start the chatbot backend
```

---

## 📄 License

Distributed under the MIT License. See `LICENSE` for more information.