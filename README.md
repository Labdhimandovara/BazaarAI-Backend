# Bazaar AI — Backend API

The Node.js + Express + TypeScript REST API and Supabase PostgreSQL database for Bazaar AI.

## Features
- **NLU Intent Parser**: Dual Gemini / OpenAI support with conversational memory.
- **6-Factor Scoring Engine**: Multi-objective ranking across preference, budget, quality, seller, delivery, and offer score.
- **Spend Governance & Policy Gates**: 15-minute price lock token generation and dynamic price-spike detection.
- **Razorpay Orders & Verification**: Server-side order creation and HMAC SHA256 signature verification.
- **Supabase PostgreSQL & Prisma**: Full relational schema, migrations, and seed scripts for 1,000+ multi-merchant offers.

## Getting Started

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure Environment Variables**:
   Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
   Add your `DATABASE_URL`, `DIRECT_URL`, `AI_PROVIDER`, `GEMINI_API_KEY`, and `RAZORPAY` keys.

3. **Migrate and Seed Database**:
   ```bash
   npx prisma db push
   npm run seed
   ```

4. **Run Server**:
   ```bash
   npm run dev
   ```
   Server starts at [http://localhost:8000](http://localhost:8000).
