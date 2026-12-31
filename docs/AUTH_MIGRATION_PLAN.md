# Clerk → Custom Auth Migration Plan (FlyPic/NanoCanvas)

**Goal:** Swap Clerk authentication to a self-hosted/custom solution while **preserving all database data**.

**Current State:**
- Auth: Clerk (`@clerk/nextjs` v7.0.8)
- Database: Neon PostgreSQL (already using it - the DB stays!)
- User IDs: Clerk format (`user_xxxxx`)
- Framework: Next.js 16 App Router

**Clarification:** Neon is your database, not an auth provider. This migration swaps **Clerk** → **custom auth** (likely NextAuth.js v5, Lucia, or Supabase Auth) while keeping the Neon DB.

---

## 📊 Current Clerk Usage Analysis

### Surface Area Count: ~527+ references

| Category | Files | Usage |
|----------|-------|-------|
| **Middleware** | 1 | `clerkMiddleware`, `createRouteMatcher`, `auth.protect()` |
| **Layout** | 1 | `ClerkProvider` wraps entire app |
| **Sign-in/out Pages** | 2 | `SignIn`, `SignUp` components |
| **API Routes** | ~30+ | `auth()`, `currentUser()` server-side |
| **Frontend Components** | ~20+ | `useAuth`, `UserButton`, `currentUser` |
| **Webhooks** | 1 | `/api/webhooks/clerk` - user.created/updated/deleted |

### Protected Routes (via middleware.ts)
```
/dashboard(.*), /admin(.*), /app(.*), /api/fix-workflows
```

### Public Routes
```
/sign-in(.*), /sign-up(.*), /sso-callback(.*), /
```

### User Data Schema (Prisma)
The User table uses Clerk's ID as primary key:
```prisma
model User {
  id                     String   @id  // clerk's user_xxx
  email                  String   @unique
  credits                Int      @default(50)
  subscriptionStatus     String   @default("free")
  role                   String   @default("user")
  stripeCustomerId       String?  @unique
  whopUserId             String?  @unique
  createdAt              DateTime @default(now())
  updatedAt              DateTime @updatedAt
  // ... 15+ relations (Generations, Projects, etc.)
}
```

---

## 🏗️ Migration Options

### Option 1: **NextAuth.js v5 (Auth.js)** ⭐ RECOMMENDED
Best balance of features, ecosystem, and Next.js 14+ support.

**Pros:**
- Official Next.js auth solution
- JWT or database sessions
- OAuth providers (Google, GitHub, etc.)
- Email/password with bcrypt
- Type-safe
- Keeps Neon DB (just adds session tables)

**Cons:**
- Need to build own sign-in UI
- Manual webhook handling for user creation

**Database Impact:**
- New tables: `Account`, `Session`, `VerificationToken`
- Modify `User` table: add `password`, `emailVerified` fields
- Keep existing Clerk IDs as-is (just add new auth method)

---

### Option 2: **Supabase Auth**
If you want auth + real-time features.

**Pros:**
- Built-in OAuth, magic links, MFA
- Row-level security (RLS)
- Realtime subscriptions

**Cons:**
- Vendor lock-in (though less than Clerk)
- Requires Supabase client integration
- Schema changes needed (Supabase manages `auth.users`)

**Database Impact:**
- Significant: Supabase Auth uses its own `auth` schema
- Need foreign key bridge between Supabase auth.users and your Users table
- **Risk:** Data migration complexity

---

### Option 3: **Lucia v3** (Self-hosted)
Most minimal, maximum control.

**Pros:**
- No vendor lock-in
- Minimal bundle size
- You own all the code

**Cons:**
- More implementation work
- Need to handle sessions, OAuth, password reset yourself
- Smaller ecosystem

---

## 🎯 Recommended Migration: NextAuth.js v5

### Phase 1: Database Preparation (Zero Data Loss)

```sql
-- 1. Add auth columns to existing User table
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "password" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailVerified" TIMESTAMP;

-- 2. Create NextAuth required tables
CREATE TABLE IF NOT EXISTS "Account" (
    "id" TEXT PRIMARY KEY,
    "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerAccountId" TEXT NOT NULL,
    "refresh_token" TEXT,
    "access_token" TEXT,
    "expires_at" INTEGER,
    "token_type" TEXT,
    "scope" TEXT,
    "id_token" TEXT,
    "session_state" TEXT,
    UNIQUE("provider", "providerAccountId")
);

CREATE TABLE IF NOT EXISTS "Session" (
    "id" TEXT PRIMARY KEY,
    "sessionToken" TEXT UNIQUE NOT NULL,
    "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
    "expires" TIMESTAMP NOT NULL
);

CREATE TABLE IF NOT EXISTS "VerificationToken" (
    "identifier" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expires" TIMESTAMP NOT NULL,
    UNIQUE("identifier", "token")
);
```

**Data Migration Strategy:**
1. **Keep all Clerk users** - Don't delete or modify existing rows
2. **New auth fields are NULL by default** - Existing users need to "claim" their account
3. **Clerk IDs stay as primary keys** - No foreign key cascade issues

---

### Phase 2: Install NextAuth

```bash
npm uninstall @clerk/nextjs
npm install next-auth@beta bcryptjs
npm install -D @types/bcryptjs
```

---

### Phase 3: Core Files Migration

#### 1. Middleware (`src/middleware.ts`)

**Current (Clerk):**
```typescript
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
export default clerkMiddleware((auth, req) => {
  if (isProtectedRoute(req)) auth.protect();
});
```

**New (NextAuth):**
```typescript
import { auth } from "@/lib/auth";
import { NextResponse } from "next/server";

export default auth((req) => {
  const { nextUrl } = req;
  const isLoggedIn = !!req.auth;
  
  const isProtectedRoute = ['/dashboard', '/admin', '/app'].some(route => 
    nextUrl.pathname.startsWith(route)
  );
  const isAuthRoute = ['/sign-in', '/sign-up'].some(route => 
    nextUrl.pathname.startsWith(route)
  );
  
  if (isProtectedRoute && !isLoggedIn) {
    return NextResponse.redirect(new URL('/sign-in', nextUrl));
  }
  
  if (isAuthRoute && isLoggedIn) {
    return NextResponse.redirect(new URL('/dashboard', nextUrl));
  }
  
  return NextResponse.next();
});

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
```

---

#### 2. Root Layout (`src/app/layout.tsx`)

**Current:**
```typescript
import { ClerkProvider } from "@clerk/nextjs";

export default function RootLayout({ children }) {
  return (
    <ClerkProvider>
      {children}
    </ClerkProvider>
  );
}
```

**New:**
```typescript
import { SessionProvider } from "next-auth/react";
import { auth } from "@/lib/auth";

export default async function RootLayout({ children }) {
  const session = await auth();
  return (
    <SessionProvider session={session}>
      {children}
    </SessionProvider>
  );
}
```

---

#### 3. Auth Config (`src/lib/auth.ts` - NEW FILE)

```typescript
import { NextAuthConfig } from "next-auth";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "./db";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import bcrypt from "bcryptjs";

export const config = {
  adapter: PrismaAdapter(prisma),
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" }
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;
        
        const user = await prisma.user.findUnique({
          where: { email: credentials.email }
        });
        
        if (!user || !user.password) return null;
        
        const isValid = await bcrypt.compare(credentials.password, user.password);
        if (!isValid) return null;
        
        return {
          id: user.id,
          email: user.email,
          name: user.displayName,
          image: user.avatarUrl,
        };
      }
    })
  ],
  pages: {
    signIn: "/sign-in",
    signUp: "/sign-up",
    error: "/auth/error",
  },
  session: {
    strategy: "jwt", // or "database" for server-side sessions
  },
  callbacks: {
    async jwt({ token, user, account }) {
      if (user) {
        token.id = user.id;
        // Check if this Clerk user needs account linking
        token.isClerkUser = user.id.startsWith('user_');
      }
      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        session.user.id = token.id as string;
      }
      return session;
    }
  }
} satisfies NextAuthConfig;

export const { handlers: { GET, POST }, auth } = NextAuth(config);
```

---

#### 4. Sign-in Page (`src/app/sign-in/page.tsx`)

**Current:**
```typescript
import { SignIn } from "@clerk/nextjs";
export default function Page() {
  return <SignIn />;
}
```

**New (Custom UI):**
```typescript
"use client";
import { signIn } from "next-auth/react";
import { useState } from "react";

export default function SignInPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await signIn("credentials", {
      email,
      password,
      callbackUrl: "/dashboard",
    });
  };

  return (
    <div className="flex h-screen items-center justify-center">
      <form onSubmit={handleSubmit} className="space-y-4">
        <input 
          type="email" 
          value={email} 
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email"
        />
        <input 
          type="password" 
          value={password} 
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
        />
        <button type="submit">Sign In</button>
        
        {/* OAuth buttons */}
        <button onClick={() => signIn("google", { callbackUrl: "/dashboard" })}>
          Sign in with Google
        </button>
      </form>
    </div>
  );
}
```

---

#### 5. API Routes Migration

**Current:**
```typescript
import { auth } from '@clerk/nextjs/server';

export async function GET() {
  const { userId } = auth();
  if (!userId) return new Response("Unauthorized", { status: 401 });
  // ...
}
```

**New:**
```typescript
import { auth } from "@/lib/auth";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });
  const userId = session.user.id;
  // ...
}
```

---

#### 6. Frontend Components

**Current:**
```typescript
import { useAuth, UserButton } from '@clerk/nextjs';

function Header() {
  const { userId } = useAuth();
  return userId ? <UserButton /> : <SignInButton />;
}
```

**New:**
```typescript
import { useSession, signIn, signOut } from "next-auth/react";

function Header() {
  const { data: session } = useSession();
  return session ? (
    <button onClick={() => signOut()}>Sign Out</button>
  ) : (
    <button onClick={() => signIn()}>Sign In</button>
  );
}
```

---

### Phase 4: Account Migration Strategy

**The Challenge:** Existing Clerk users have data (generations, projects, etc.) but no password in your DB.

**Solution: "Claim Your Account" Flow**

1. **New sign-in page detects Clerk users:**
   - Check if email exists in DB with a Clerk-style ID
   - If yes → Show "Set Password" flow
   - If no → Normal sign-up

2. **Password claim flow:**
   - Send magic link to email
   - Link takes them to "/claim-account"
   - Set password → Update `User.password` field

3. **OAuth linking:**
   - If they sign in with Google and email matches Clerk user → Link accounts
   - Update `Account` table with OAuth credentials

**Code for Detection:**
```typescript
// In your sign-in API/check
const existingUser = await prisma.user.findUnique({
  where: { email }
});

if (existingUser && existingUser.id.startsWith('user_') && !existingUser.password) {
  // This is a legacy Clerk user without a password
  return { needsClaim: true, email };
}
```

---

### Phase 5: Webhook Replacement

**Current:** `/api/webhooks/clerk` → handles user.created, user.updated

**New:** `/api/auth/callback` or handle in sign-up flow

Since NextAuth doesn't have webhooks by default, move user creation to the auth flow:

```typescript
// In auth.ts callbacks
async signIn({ user, account, profile }) {
  // This runs when user signs in
  const existingUser = await prisma.user.findUnique({
    where: { email: user.email! }
  });
  
  if (!existingUser) {
    // Create new user (was handled by Clerk webhook before)
    await prisma.user.create({
      data: {
        id: user.id, // NextAuth generates uuid
        email: user.email!,
        displayName: user.name,
        avatarUrl: user.image,
        credits: 50,
        role: 'free',
      }
    });
  }
  
  return true;
}
```

**Note:** Referral tracking (your `/r/{code}` flow) needs to be moved to the sign-in callback or captured in session and processed post-auth.

---

### Phase 6: Referral System Update

Your current referral system uses Clerk webhooks for attribution. With NextAuth:

1. **Keep the `/r/{code}` middleware** (it already sets the cookie)
2. **Read cookie in sign-in callback:**
```typescript
async signIn({ user, account, profile, email, credentials }) {
  const referralCode = await getReferralCookie(); // from middleware or context
  
  if (referralCode && user) {
    await ReferralService.attributeSignup(user.id, referralCode);
  }
  
  return true;
}
```

---

## 📋 Migration Checklist

### Pre-Migration
- [ ] Backup database (already have SQL exports)
- [ ] Set up Google OAuth credentials
- [ ] Create `AUTH_SECRET` (run `npx auth secret`)
- [ ] Review all API routes using Clerk's `auth()` or `currentUser()`

### Database
- [ ] Run migration SQL (add auth columns)
- [ ] Verify all foreign keys still valid
- [ ] Test with small dataset locally

### Code Changes
- [ ] Uninstall `@clerk/nextjs`
- [ ] Install `next-auth`, `@auth/prisma-adapter`, `bcryptjs`
- [ ] Update `middleware.ts`
- [ ] Update `layout.tsx` (replace ClerkProvider)
- [ ] Rewrite `sign-in/page.tsx`
- [ ] Rewrite `sign-up/page.tsx`
- [ ] Create `lib/auth.ts`
- [ ] Update ALL API routes (~30 files)
- [ ] Update ALL frontend components using `useAuth` or `UserButton`
- [ ] Update webhook handler or migrate to sign-in callback

### Testing
- [ ] Test new user registration
- [ ] Test existing Clerk user claim flow
- [ ] Test OAuth (Google) sign-in
- [ ] Test protected routes
- [ ] Test referral attribution
- [ ] Verify all user data accessible

### Deployment
- [ ] Update environment variables (remove Clerk keys, add NextAuth)
- [ ] Deploy to staging
- [ ] Run full regression test
- [ ] Deploy to production
- [ ] Monitor logs for auth errors
- [ ] Notify users of sign-in method change

---

## ⏱️ Time Estimate

| Task | Hours |
|------|-------|
| Database migration script | 2 |
| Core auth config (auth.ts) | 3 |
| Middleware rewrite | 1 |
| Layout/Provider update | 1 |
| Sign-in/Sign-up UI | 4 |
| API route updates (~30 files) | 6 |
| Frontend component updates | 4 |
| Referral system migration | 2 |
| Testing & bug fixes | 4 |
| **TOTAL** | **~27 hours** |

---

## 🚨 Risk Analysis

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| Data loss during migration | Low | Critical | Full DB backup before any changes |
| User lockout (can't access account) | Medium | High | Account claim flow with email verification |
| Session issues | Medium | Medium | Thorough testing of JWT/session config |
| Referral tracking breaks | Medium | Medium | Test referral flow end-to-end |
| OAuth misconfiguration | Low | Low | Test OAuth in dev environment first |

---

## 💾 Database Preservation Guarantee

**Your data stays intact because:**

1. User IDs are preserved (Clerk IDs stay as primary keys)
2. All relations remain (`Generation.userId`, `Project.userId`, etc.)
3. New columns are additive only (`password`, `emailVerified`)
4. No deletions or type changes to existing data
5. Foreign key constraints remain satisfied

**Verification query:**
```sql
-- Before migration, verify:
SELECT COUNT(*) FROM "User"; -- Should stay same
SELECT COUNT(*) FROM "Generation"; -- Should stay same
SELECT COUNT(*) FROM "User" WHERE id LIKE 'user_%'; -- Clerk users

-- After migration, verify:
SELECT COUNT(*) FROM "User" WHERE password IS NOT NULL; -- New auth users
```

---

## 🎯 Recommended Staged Rollout

### Stage 1: Parallel Auth (1 week)
- Keep Clerk for existing users
- NextAuth for new sign-ups
- Monitor for issues

### Stage 2: Account Claim (1 week)
- Deploy claim flow
- Email existing users: "Set your password to keep access"

### Stage 3: Clerk Removal (1 week)
- Remove ClerkProvider
- Deprecate Clerk webhook
- Full NextAuth only

---

## 🔗 Additional Resources

- [NextAuth.js v5 Docs](https://authjs.dev/guides/upgrade-to-v5)
- [NextAuth Prisma Adapter](https://authjs.dev/reference/adapter/prisma)
- [Clerk → NextAuth Migration Guide](https://authjs.dev/guides/migrate-from-clerk)

---

**Questions to answer before starting:**
1. Do you need OAuth (Google) immediately or can you launch with email/password?
2. Should existing Clerk users be forced to claim their account or have a grace period?
3. Do you want to keep Clerk's beautiful UI or build custom from scratch?
4. Any regulatory requirements (GDPR deletion, etc.) that need webhook replacement?

**Decision needed:** Which auth provider option do you want to pursue? (NextAuth is recommended for minimal disruption while keeping full control.)