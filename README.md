# Band

Local TradingView-style market charting terminal for Indian markets powered by Angel One SmartAPI.

## Setup (Phase 1)

1. Copy `.env.example` to `backend/.env` and fill in your Angel One SmartAPI credentials.
2. Backend:
   ```bash
   cd backend
   npm install
   npm run dev
   ```
3. Check health: `http://127.0.0.1:3001/api/health`
