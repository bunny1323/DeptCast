# Video-AI Platform

A complete, scalable, and modular AI video generation platform. The system takes user intent via a beautiful web interface, orchestrates a multi-agent AI swarm (Director & Critic) to write structured cinematic scenes, and generates the final video clips asynchronously via OpenAI Sora APIs.

## 🏗️ Architecture Overview

The system is highly decoupled and consists of three main local services working together:

### 1. Client App (Frontend)
- **Tech Stack:** React, Vite, Tailwind CSS v4, Zustand.
- **Role:** Provides the Next-Gen UI for users to select their department, avatar, voice, and dimensions. Displays real-time status of backend video generation. Contains a 3D background using React Three Fiber.

### 2. Main Node.js Backend Server (Orchestrator)
- **Tech Stack:** Node.js, Express, PostgreSQL, Prisma ORM.
- **Role:** Acts as the central nervous system.
  - Receives the frontend requests.
  - Manages database state (Projects, Scenes, Users) using **Prisma** on **PostgreSQL**.
  - Triggers the Python AutoGen microservice.
  - Orchestrates asynchronous polling to the OpenAI Sora API.

### 3. AutoGen Python Microservice (AI Swarm)
- **Tech Stack:** Python, FastAPI (`uvicorn`), PyAutoGen, Google Gemini.
- **Role:** Handles the complex reasoning required to write cinematic prompts.
  - **Director Agent:** Takes the user parameters and writes a structured array of detailed cinematic scenes tailored specifically to OpenAI Sora constraints.
  - **Critic Agent:** An adversarial agent that reviews the Director's output for formatting errors, missing constraints, and strict JSON compliance, forcing revisions if necessary.
  - **UserProxy Agent:** Manages the group chat loop between the agents and returns the final JSON to the Node.js server.

### 4. External APIs
- **OpenAI Sora:** Renders the cinematic text prompts into high-quality MP4 videos.
- **Gemini API:** Powers the AutoGen agent swarm with cost-efficient Gemini 3 models.

---

## 🚀 Setup & Execution (Three Terminals Required)

To run the application locally, you must run all three services simultaneously. Open three separate terminal windows.

### Environment Variables
Ensure you have the following keys in your `server/.env` file:
```env
DATABASE_URL="postgresql://USERNAME:PASSWORD@HOST:5432/DATABASE_NAME"
OPENAI_API_KEY="your_openai_api_key_here"
GEMINI_API_KEY="your_gemini_key_here"
PORT=5000
```
Note: The Python service shares this `.env` file by going up one directory.

---

### Terminal 1: Node.js Backend Server
This runs the primary API and database ORM layer.

```powershell
# 1. Navigate to the server folder
cd server

# 2. Install dependencies
npm install

# 3. Generate Prisma Client from the schema (no database changes)
npx prisma generate

# 4. Safely populate or update the industry, department, and blueprint catalog
npm run db:seed

# 5. Start the Node.js API
npm start
```
*(Runs on http://localhost:5000)*

`npm run db:seed` first reads the existing catalog counts, then performs idempotent upserts and duplicate-safe link creation from the repository's verified catalog records. If interrupted, rerun it to complete the catalog; it does not reset the database or delete user, organization, or project data. The generic templates are retained under General Communications and are not linked to an industry without a verified mapping.

In production, configure `DATABASE_URL`, `AUTOGEN_URL`, and the same non-empty `AUTOGEN_SECRET` on both the Node.js and AutoGen services. The Node service should point `AUTOGEN_URL` to the deployed FastAPI service.

The repository does not include a Render Blueprint manifest. Configure the existing AutoGen web service in the Render dashboard with:

- **Root Directory:** `server/autogen_service`
- **Python version:** `3.11.11` (from `server/autogen_service/.python-version`)
- **Build Command:** `python -m pip install -r requirements.txt`
- **Start Command:** `python -m uvicorn main:app --host 0.0.0.0 --port $PORT`

Set `GEMINI_API_KEY` and `AUTOGEN_SECRET` as service environment variables; never place their values in build commands or logs. Startup logs report the Python executable/version, AutoGen distribution versions, and Google/AutoGen import status without logging secrets.

---

### Terminal 2: AutoGen Python Microservice
This runs the AI Swarm on FastAPI. **Important for Windows Users:** You must activate the virtual environment so PowerShell knows where `uvicorn` is natively installed.

```powershell
# 1. Navigate to the Python service directory
cd server/autogen_service

# 2. Create a virtual environment (if you haven't already)
python -m venv venv

# 3. ACTIVATE THE VIRTUAL ENVIRONMENT (Crucial Step!)
.\venv\Scripts\activate

# 4. Install requirements 
pip install -r requirements.txt

# 5. Run the FastAPI server
uvicorn main:app --port 8000 --host 0.0.0.0 --reload
```
*(Runs on http://localhost:8000)*

---

### Terminal 3: React Frontend Client
This runs the UI layer.

```powershell
# 1. Navigate to the frontend folder
cd client

# 2. Install dependencies
npm install

# 3. Start the Vite development server
npm run dev
```
*(Runs on http://localhost:5173)*

---

## 💡 How the Flow Works
1. From Terminal 3 (React), you submit a Video Request.
2. Terminal 1 (Node.js) saves a Draft Project to PostgreSQL, then sends the prompt to Terminal 2 (Python).
3. Terminal 2 spins up the Gemini-powered Agent Swarm to argue and refine the script, returning valid JSON to Node.js.
4. Terminal 1 saves the Scenes to PostgreSQL, dispatches generation jobs to OpenAI Sora API, and polls the status until completed.
5. Terminal 3 displays the final videos as they complete!
